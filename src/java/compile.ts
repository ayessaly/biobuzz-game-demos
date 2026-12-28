/**
 * Checks a pasted program like the Java compiler on the robot does, with the same words, and turns it into JavaScript.
 * Every method of the program becomes a generator, so that a running program can wait for the simulated robot.
 */
import type { ClassDecl, Expr, Method, Stmt, TypeRef } from './ast';
import { CompileError, type Hint, type Token } from './lexer';
import { parse, pathOf, PRIMITIVES } from './parser';
import {
  ANY, as, binding, boxOf, cls, elsewhere, field, isString, lib, libNames, member, methods, NULL, OBJECT, prim, put, same, show, simple, STRING, sub, supers, unboxed, VOID, widens,
  type Cls, type Field, type Fun, type Prim, type Ty,
} from './types';

export interface Problem { line: number; col: number; message: string; hint?: Hint; warning?: boolean }
export interface OpModeInfo { cls: string; name: string; group: string; kind: 'auto' | 'teleop'; disabled: boolean; linear: boolean }
export interface Compiled { problems: Problem[]; opModes: OpModeInfo[]; code: string; /** Superclass and interfaces of each class of the program. */ parents: Record<string, string[]> }
/** What the simulator offers of an SDK class; the compiler asks before it lets a program use something. */
export interface Offer {
  has(bin: string): boolean;
  method(bin: string, name: string, stat: boolean): 'no' | 'plain' | 'waits';
  field(bin: string, name: string, stat: boolean): boolean;
}

type Const = number | string | boolean;
interface R { s: string; t: Ty; c?: Const; v?: Var | Field }
interface Var { name: string; js: string; t: Ty; final: boolean; c?: Const; p: Token }
/** Variables that may still be without a value; null = this place is never reached. */
type Open = Set<Var> | null;
interface Target { label?: string; loop: boolean; breaks: Open[]; hit: boolean }
interface Scope { vars: Map<string, Var>; up: Scope | null }

const BOOL = prim('boolean'), INT = prim('int'), MAX = 12;
const RANK: Prim[] = ['byte', 'short', 'char', 'int', 'long', 'float', 'double'];
const num = (p: Prim | null): p is Prim => p !== null && p !== 'boolean';
const integral = (p: Prim | null) => p === 'byte' || p === 'short' || p === 'char' || p === 'int' || p === 'long';
const merge = (a: Open, b: Open): Open => (!a ? b : !b ? a : new Set([...a, ...b]));

export function compile(source: string, offer: Offer): Compiled {
  try { return new Compiler(source, offer).run(); } catch (e) {
    if (!(e instanceof CompileError)) throw e;
    return { problems: [{ line: e.line, col: e.col, message: e.message, hint: e.hint }], opModes: [], code: '', parents: {} };
  }
}

class Compiler {
  private readonly problems: Problem[] = [];
  private readonly top = new Map<string, Cls>();
  private readonly named = new Map<string, string>();
  private readonly packs = ['java.lang'];
  private readonly unit;
  // where the compiler is now
  private c!: Cls;
  private f: Fun | null = null;
  private stat = false;
  private scope: Scope = { vars: new Map(), up: null };
  private open: Open = new Set();
  private targets: Target[] = [];
  private temps = 0;
  private serial = 0;
  /** Checked exceptions that somebody here takes care of, innermost last; each collects what is thrown. */
  private guards: { types: Ty[]; seen: Ty[] }[] = [];
  private tvars = new Map<string, Ty>();

  constructor(source: string, private readonly offer: Offer) { this.unit = parse(source); }

  // ---- messages ----

  private fail(p: Token, message: string, hint?: Hint): never { throw new CompileError(p.line, p.col, message, hint); }
  private report(p: Token, message: string, hint?: Hint) { this.note({ line: p.line, col: p.col, message, hint }); }
  private warn(p: Token, message: string, hint?: Hint) { this.note({ line: p.line, col: p.col, message, hint, warning: true }); }
  private note(q: Problem) { if (!this.problems.some((o) => o.line === q.line && o.message === q.message)) this.problems.push(q); }
  /** Go on after a mistake, so that several are found at once. */
  private guard(f: () => void) { try { f(); } catch (e) { if (!(e instanceof CompileError)) throw e; this.note({ line: e.line, col: e.col, message: e.message, hint: e.hint }); } }

  // ---- classes ----

  run(): Compiled {
    for (const d of this.unit.classes) {
      if (this.top.has(d.name)) this.report(d.p, `duplicate class: ${d.name}`);
      this.top.set(d.name, this.shell(d, null));
    }
    for (const i of this.unit.imports) this.guard(() => this.addImport(i.p, i.name, i.all, i.stat));
    const all: Cls[] = [], collect = (c: Cls) => { all.push(c); c.inner.forEach(collect); };
    this.top.forEach(collect);
    for (const c of all) this.guard(() => this.heads(c));
    for (const c of all) this.guard(() => this.members(c));
    for (const c of all) this.guard(() => this.contracts(c));
    // superclasses first
    const order: Cls[] = [], visit = (c: Cls) => { if (order.includes(c)) return; for (const s of supers(c)) if (s.k === 'c' && s.c.user) visit(s.c); order.push(c); };
    all.forEach(visit);
    const code = order.map((c) => this.classCode(c)).join('\n');
    const opModes = all.flatMap((c) => this.opMode(c));
    if (!opModes.length && !this.problems.some((q) => !q.warning)) this.note({ line: this.unit.classes[0]?.p.line ?? 1, col: 1, message: 'No OpMode found: the class needs @Autonomous or @TeleOp and "extends LinearOpMode" or "extends OpMode"', hint: 'hintOpMode' });
    const errors = this.problems.filter((q) => !q.warning).sort((a, b) => a.line - b.line).slice(0, MAX), warnings = this.problems.filter((q) => q.warning);
    return { problems: [...errors, ...warnings], opModes, code: errors.length ? '' : code, parents: Object.fromEntries(all.map((c) => [c.bin, supers(c).flatMap((s) => (s.k === 'c' ? [s.c.bin] : []))])) };
  }

  private addImport(p: Token, name: string, all: boolean, stat: boolean) {
    const known = (n: string) => { let q = n; for (;;) { if (lib(q)) return q; const i = q.lastIndexOf('.'); if (i < 0) return null; q = `${q.slice(0, i)}$${q.slice(i + 1)}`; } };
    if (stat) {
      const i = name.lastIndexOf('.'), from = known(all ? name : name.slice(0, i));
      if (!from) this.fail(p, `cannot find symbol: ${name}`, 'hintNotHere');
      this.statics.push({ c: lib(from!)!, name: all ? null : name.slice(i + 1) });
      return;
    }
    if (all) { const c = known(name); if (c) lib(c)!.bin && this.packs.push(`${c}$`); else this.packs.push(name); return; }
    const bin = known(name), short = name.slice(name.lastIndexOf('.') + 1);
    if (bin) { this.named.set(short, bin); return; }
    if (this.top.has(short)) return;
    if (elsewhere.get(short) === name.slice(0, name.lastIndexOf('.'))) { this.named.set(short, name); return; }
    // An import alone does no harm; the class is reported where it is used.
    this.named.set(short, name);
    if (/^(com\.qualcomm|org\.firstinspires\.ftc\.robotcore)\./.test(name)) this.fail(p, `cannot find symbol: class ${short} in ${name.slice(0, name.lastIndexOf('.'))}`, 'hintName');
  }
  private readonly statics: { c: Cls; name: string | null }[] = [];

  private shell(d: ClassDecl, outer: Cls | null): Cls {
    const c: Cls = {
      bin: outer ? `${outer.bin}$${d.name}` : d.name, name: d.name, kind: d.kind, user: true, abstract: d.mods.set.has('abstract') || d.kind === 'interface', final: d.mods.set.has('final'),
      stat: !outer || d.mods.set.has('static') || d.kind !== 'class' || outer.kind === 'interface', outer, tparams: d.tparams.map((t) => t.name), sup: null, ifs: [], fields: new Map(), funs: [], ctors: [], inner: new Map(), decl: d,
    };
    for (const i of d.inner) c.inner.set(i.name, this.shell(i, c));
    return c;
  }
  private classVars(c: Cls): Map<string, Ty> { const m = new Map<string, Ty>(c.outer && !c.stat ? this.classVars(c.outer) : []); for (const t of c.tparams) m.set(t, { k: 'v', n: t, up: null }); return m; }
  private enter(c: Cls) { this.c = c; this.tvars = this.classVars(c); }

  private heads(c: Cls) {
    this.enter(c);
    const d = c.decl!, obj = OBJECT();
    c.sup = obj;
    for (const t of d.tparams) if (t.bound) { const v = this.tvars.get(t.name) as Ty & { k: 'v' }; v.up = this.type(t.bound); }
    if (d.kind === 'interface') { c.ifs = d.ext.map((r) => this.type(r)); return; }
    c.ifs = d.impl.map((r) => this.type(r));
    if (d.kind === 'enum') { c.sup = cls('java.lang.Enum', { k: 'c', c, args: [] }); return; }
    if (!d.ext[0]) return;
    const s = this.type(d.ext[0]);
    if (s.k !== 'c') this.fail(d.ext[0].p, 'unexpected type');
    const t = s as Ty & { k: 'c' };
    if (t.c.kind === 'interface') this.fail(d.ext[0].p, `no interface expected here: ${t.c.name}`);
    if (t.c.final || t.c.kind === 'enum') this.fail(d.ext[0].p, `cannot inherit from final ${t.c.name}`);
    for (let u: Ty | null = t; u?.k === 'c'; u = u.c.sup) if (u.c === c) this.fail(d.ext[0].p, 'cyclic inheritance');
    if (!t.c.user && !as(t, 'java.lang.Throwable') && !as(t, 'com.qualcomm.robotcore.eventloop.opmode.OpMode') && t.c.bin !== 'java.lang.Object') this.fail(d.ext[0].p, `a class that extends ${t.c.name} does not run in this simulator`, 'hintNotHere');
    c.sup = t;
  }

  private members(c: Cls) {
    this.enter(c);
    const d = c.decl!, inIf = c.kind === 'interface';
    for (const k of d.constants) c.fields.set(k.name, { name: k.name, owner: c, type: { k: 'c', c, args: [] }, stat: true, final: true, priv: false, p: k.p });
    for (const f of d.fields) {
      if ('block' in f) continue;
      this.guard(() => {
        const t = this.type(f.type);
        for (const v of f.vars) {
          if (c.fields.has(v.name)) this.report(v.p, `variable ${v.name} is already defined in class ${c.name}`);
          c.fields.set(v.name, { name: v.name, owner: c, type: dims(t, v.dims), stat: inIf || f.mods.set.has('static'), final: inIf || f.mods.set.has('final'), priv: f.mods.set.has('private'), init: v.init, p: v.p });
          if (f.mods.set.has('static') && !c.stat) this.report(v.p, `Illegal static declaration in inner class ${c.name}`);
        }
      });
    }
    for (const m of d.methods) this.guard(() => {
      const before = this.tvars;
      this.tvars = new Map(before);
      for (const t of m.tparams) this.tvars.set(t.name, { k: 'v', n: t.name, up: null });
      const params = m.params.map((q) => this.type(q.type));
      const fun: Fun = {
        name: m.name, owner: c, params, varargs: m.varargs, ret: m.ret ? this.type(m.ret, true) : VOID, tparams: m.tparams.map((t) => t.name), throws: m.throws.map((t) => this.type(t)),
        stat: m.mods.set.has('static'), final: m.mods.set.has('final'), abstract: m.mods.set.has('abstract') || (inIf && !m.body), priv: m.mods.set.has('private'), pub: inIf || m.mods.set.has('public'), js: '', decl: m,
      };
      this.tvars = before;
      fun.js = m.name === '<init>' ? `init$${c.bin}$${sig(params)}` : `${m.name}$${sig(params)}`;
      const list = m.name === '<init>' ? c.ctors : c.funs;
      if (list.some((o) => o.name === fun.name && o.params.map(show).join() === params.map(show).join())) this.report(m.p, `${m.name === '<init>' ? 'constructor' : 'method'} ${this.sigOf(fun)} is already defined in class ${c.name}`);
      if (!m.body && !fun.abstract) this.report(m.p, 'missing method body, or declare abstract');
      if (m.body && m.mods.set.has('abstract')) this.report(m.p, 'abstract methods cannot have a body');
      list.push(fun);
    });
    if (!c.ctors.length && c.kind !== 'interface') c.ctors.push({ name: '<init>', owner: c, params: [], varargs: false, ret: VOID, tparams: [], throws: [], stat: false, final: false, abstract: false, priv: false, pub: true, js: `init$${c.bin}$` });
    if (c.kind === 'enum') {
      const me: Ty = { k: 'c', c, args: [] }, make = (name: string, params: Ty[], ret: Ty): Fun => ({ name, owner: c, params, varargs: false, ret, tparams: [], throws: [], stat: true, final: false, abstract: false, priv: false, pub: true, js: `${name}$${sig(params)}` });
      c.funs.push(make('values', [], { k: 'a', e: me }), make('valueOf', [STRING()], me));
    }
  }
  private sigOf(f: Fun) { return `${f.name === '<init>' ? f.owner.name : f.name}(${f.params.map(show).join(',')})`; }

  /** Overriding rules, and nothing abstract left open. */
  private contracts(c: Cls) {
    const d = c.decl!, me: Ty = { k: 'c', c, args: [] };
    const inherited = (name: string) => supers(c).flatMap((s) => methods(s, name));
    for (const f of c.funs) {
      if (!f.decl) continue;
      const over = inherited(f.name).find((g) => g.params.map((t) => show(erase(t))).join() === f.params.map((t) => show(erase(t))).join());
      if (!over || over.priv) { if (f.decl.mods.notes.some((n) => n.name === 'Override')) this.report(f.decl.p, 'method does not override or implement a method from a supertype', 'hintName'); continue; }
      const head = `${this.sigOf(f)} in ${c.name} cannot ${over.owner.kind === 'interface' ? 'implement' : 'override'} ${this.sigOf(over)} in ${over.owner.name}`;
      if (over.final) this.report(f.decl.p, `${head}; overridden method is final`);
      else if (over.stat !== f.stat) this.report(f.decl.p, `${head}; ${over.stat ? 'overridden method is static' : 'overriding method is static'}`);
      else if (over.pub && !f.pub) this.report(f.decl.p, `${head}; attempting to assign weaker access privileges; was public`);
      else if (!(over.ret.k === 'p' || over.ret.k === 'void' ? same(over.ret, f.ret) : sub(f.ret, over.ret))) this.report(f.decl.p, `${head}; return type ${show(f.ret)} is not compatible with ${show(over.ret)}`);
    }
    if (c.abstract) return;
    const names = new Set<string>(), gather = (t: Ty) => { if (t.k === 'c') { t.c.funs.forEach((f) => names.add(f.name)); supers(t.c).forEach(gather); } };
    gather(me);
    for (const n of names) for (const m of methods(me, n)) if (m.abstract && !(c.kind === 'enum')) { this.report(d.p, `${c.name} is not abstract and does not override abstract method ${this.sigOf(m)} in ${m.owner.name}`, m.owner.user ? undefined : 'hintOpMode'); return; }
  }

  private opMode(c: Cls): OpModeInfo[] {
    const me: Ty = { k: 'c', c, args: [] }, linear = !!as(me, 'com.qualcomm.robotcore.eventloop.opmode.LinearOpMode'), any = !!as(me, 'com.qualcomm.robotcore.eventloop.opmode.OpMode');
    const note = c.decl!.mods.notes.find((n) => ['Autonomous', 'TeleOp'].includes(simple(n.name))), disabled = c.decl!.mods.notes.some((n) => simple(n.name) === 'Disabled');
    if (!note) { if (any && !c.abstract) this.warn(c.decl!.p, `${c.name} has no @Autonomous or @TeleOp above it: the Driver Hub does not list it`, 'hintOpMode'); return []; }
    if (!any) { this.report(note.p, `${c.name} must extend LinearOpMode or OpMode`, 'hintOpMode'); return []; }
    if (disabled) this.warn(c.decl!.p, `${c.name} is @Disabled: the Driver Hub does not list it`, 'hintDisabled');
    const text = (k: string) => { const e = note.args[k]; let s: Const | undefined; if (e) this.guard(() => { this.enter(c); this.stat = true; s = this.expr(e).c; }); return typeof s === 'string' ? s : ''; };
    return [{ cls: c.bin, name: text('name') || c.name, group: text('group'), kind: simple(note.name) === 'TeleOp' ? 'teleop' : 'auto', disabled, linear }];
  }

  // ---- types ----

  private type(r: TypeRef, voidOk = false): Ty {
    let t: Ty;
    if (PRIMITIVES.has(r.name)) t = prim(r.name as Prim);
    else if (r.name === 'void') { if (!voidOk || r.dims) this.fail(r.p, 'illegal start of type'); t = VOID; }
    else if (r.wild === 'any') t = { ...(OBJECT() as Ty & { k: 'c' }), wild: true };
    else {
      const v = this.tvars.get(r.name);
      if (v) t = v; else {
        const c = this.findClass(r.name) ?? this.noClass(r.p, r.name);
        for (const a of r.args ?? []) if (PRIMITIVES.has(a.name) && !a.dims) this.fail(a.p, `unexpected type; required: reference, found: ${a.name}`, 'hintTypes');
        const args = (r.args ?? []).map((a) => this.type(a));
        if (args.length && args.length !== c.tparams.length) this.fail(r.p, c.tparams.length ? `wrong number of type arguments; required ${c.tparams.length}` : `type ${c.name} does not take parameters`);
        t = { k: 'c', c, args, diamond: r.diamond, wild: r.wild ? true : undefined };
      }
    }
    return dims(t, r.dims);
  }
  private findClass(path: string): Cls | undefined {
    const parts = path.split('.');
    let c = this.simpleClass(parts[0]!);
    if (!c) {
      // written with its package
      for (let n = parts.length; n > 1; n--) { const q = lib(parts.slice(0, n).join('.')); if (q) { c = q; parts.splice(0, n - 1); break; } }
      if (!c) return undefined;
    }
    for (const q of parts.slice(1)) { c = member(c!, q); if (!c) return undefined; }
    return c;
  }
  private simpleClass(name: string): Cls | undefined {
    for (let c: Cls | null = this.c ?? null; c; c = c.outer) { if (c.name === name) return c; const m = member(c, name); if (m) return m; }
    const mine = this.top.get(name);
    if (mine) return mine;
    const given = this.named.get(name);
    if (given) return lib(given);
    for (const q of this.packs) { const c = lib(q.endsWith('$') ? q + name : `${q}.${name}`); if (c) return c; }
    return undefined;
  }
  private noClass(p: Token, path: string): never {
    const name = path.split('.')[0]!, full = this.named.get(name), pack = elsewhere.get(name);
    if (full && !lib(full) && !full.startsWith('org.firstinspires.ftc.teamcode')) this.fail(p, `${name} is not in this simulator`, 'hintNotHere');
    const can = libNames().find((n) => !n.includes('$') && n.endsWith(`.${name}`));
    if (can) this.fail(p, `cannot find symbol: class ${name}. Add at the top: import ${can};`, 'hintImport');
    if (pack) this.fail(p, `${name} is not in this simulator`, 'hintNotHere');
    return this.fail(p, `cannot find symbol: class ${path}`, 'hintOtherFile');
  }

  // ---- code of a class ----

  private classCode(c: Cls): string {
    this.enter(c);
    const d = c.decl!, out: string[] = [], sup = c.sup as Ty & { k: 'c' }, base = sup.c.user ? `U[${q(sup.c.bin)}]` : `$.impl[${q(c.kind === 'enum' ? 'java.lang.Enum' : sup.c.bin)}]`;
    if (c.kind === 'interface') out.push(`U[${q(c.bin)}]=class{`); else {
      out.push(`U[${q(c.bin)}]=class extends ${base}{constructor(){super();`);
      for (const f of c.fields.values()) if (!f.stat) out.push(`this.${fjs(f)}=${zero(f.type)};`);
      out.push('}');
    }
    // values that are assigned directly in the declaration, and { } blocks
    for (const stat of [true, false]) {
      if (!stat && c.kind === 'interface') continue;
      this.begin(null, stat);
      const body: string[] = [];
      if (stat) d.constants.forEach((k, i) => this.guard(() => { this.statStart(body, k.p); const args = this.pick(c.ctors, k.args, k.p, c.name); body.push(`U[${q(c.bin)}].f$${k.name}=yield* $.make(U[${q(c.bin)}],${q(args.f.js)},[${args.s}],null,${q(k.name)},${i});`); }));
      for (const f of d.fields) {
        if ('block' in f) { if (f.stat === stat) body.push(this.stmt(f.block)); continue; }
        for (const v of f.vars) {
          const t = c.fields.get(v.name);
          if (!t || t.stat !== stat || !v.init) continue;
          this.guard(() => { this.statStart(body, v.p); body.push(`${stat ? `U[${q(c.bin)}]` : 'this'}.${fjs(t)}=${this.conv(this.expr(v.init!, t.type), t.type, v.init!.p)};`); });
        }
      }
      out.push(`${stat ? 'static ' : ''}*${stat ? 'clinit' : `fields$${c.bin}`}(){${this.locals()}${body.join('')}}`);
    }
    for (const f of [...c.ctors, ...c.funs]) this.guard(() => out.push(this.method(c, f)));
    out.push('};');
    out.push(`U[${q(c.bin)}].prototype.$c=${q(c.bin)};`);
    for (const f of c.fields.values()) if (f.stat) out.push(`U[${q(c.bin)}].${fjs(f)}=${zero(f.type)};`);
    return out.join('\n');
  }
  private begin(f: Fun | null, stat: boolean) { this.f = f; this.stat = stat; this.scope = { vars: new Map(), up: null }; this.open = new Set(); this.targets = []; this.temps = 0; this.guards = []; }
  private locals() { return this.temps ? `let ${Array.from({ length: this.temps }, (_, i) => `t${i + 1}`).join(',')};` : ''; }
  private temp() { return `t${++this.temps}`; }

  private method(c: Cls, f: Fun): string {
    const m = f.decl as Method | undefined;
    if (f.abstract) return '';
    if (!m) {
      if (f.name !== '<init>') return `static *${f.js}(a){return $.enum(U[${q(c.bin)}],${f.name === 'values' ? 'null' : 'a'});}`;
      return `*${f.js}(){${this.superInit(c, [], c.decl!.p)}yield* this.fields$${c.bin}();}`;
    }
    this.begin(f, f.stat);
    const outer = this.tvars;
    this.tvars = new Map(outer);
    for (const t of m.tparams) this.tvars.set(t.name, { k: 'v', n: t.name, up: null });
    const names = m.params.map((p, i) => this.declare(p.p, p.name, f.params[i]!, false).js);
    let head = '', body = m.body as Stmt & { k: 'block' };
    if (f.name === '<init>') {
      const first = body.body[0];
      if (first?.k === 'ctor') {
        body = { ...body, body: body.body.slice(1) };
        if (first.which === 'this') { const a = this.pick(c.ctors, first.args, first.p, c.name); head = `yield* this.${a.f.js}(${a.s});`; }
        else head = `${this.superInit(c, first.args, first.p)}yield* this.fields$${c.bin}();`;
      } else head = `${this.superInit(c, [], m.p)}yield* this.fields$${c.bin}();`;
    }
    const code = this.stmt(body);
    if (this.open && f.ret.k !== 'void') this.report(body.end ?? m.p, 'missing return statement', 'hintReturn');
    this.tvars = outer;
    return `${f.stat ? 'static ' : ''}*${f.js}(${names.join(',')}){${this.locals()}${head}${code}}`;
  }
  private superInit(c: Cls, args: Expr[], p: Token): string {
    const s = (c.sup as Ty & { k: 'c' }).c;
    if (c.kind === 'enum' || s.bin === 'java.lang.Object') return '';
    const a = this.pick(s.ctors, args, p, s.name);
    if (s.user) return `yield* this.${a.f.js}(${a.s});`;
    return as({ k: 'c', c: s, args: [] }, 'java.lang.Throwable') ? `this.set(${a.s});` : '';
  }

  // ---- variables ----

  private declare(p: Token, name: string, t: Ty, final: boolean): Var {
    for (let s: Scope | null = this.scope; s; s = s.up) if (s.vars.has(name)) this.report(p, `variable ${name} is already defined in ${this.f ? `method ${this.sigOf(this.f)}` : `class ${this.c.name}`}`);
    const v: Var = { name, js: `v${++this.serial}$${name}`, t, final, p };
    this.scope.vars.set(name, v);
    return v;
  }
  private local(name: string): Var | undefined { for (let s: Scope | null = this.scope; s; s = s.up) { const v = s.vars.get(name); if (v) return v; } return undefined; }
  private within<T>(f: () => T): T { this.scope = { vars: new Map(), up: this.scope }; try { return f(); } finally { this.scope = this.scope.up!; } }

  // ---- statements ----

  private statStart(out: string[], p: Token) { out.push(`$.l=${p.line};`); }

  private stmt(s: Stmt): string {
    if (!this.open) { this.report(s.p, 'unreachable statement'); this.open = new Set(); }
    let code = '';
    this.guard(() => { code = this.stmtCode(s); });
    return code;
  }
  private list(body: Stmt[]): string { return body.map((s) => this.stmt(s)).join(''); }

  private stmtCode(s: Stmt): string {
    const line = `$.l=${s.p.line};`;
    switch (s.k) {
      case 'empty': return '';
      case 'block': return `{${this.within(() => this.list(s.body))}}`;
      case 'local': {
        const out = [line];
        let t: Ty = ANY;
        this.guard(() => { t = this.type(s.type); });
        for (const d of s.vars) {
          const v = this.declare(d.p, d.name, dims(t, d.dims), s.final);
          if (!d.init) { this.open?.add(v); out.push(`let ${v.js};`); continue; }
          this.open?.add(v);
          let code = 'null';
          this.guard(() => { const r = this.expr(d.init!, v.t); code = this.conv(r, v.t, d.init!.p); if (s.final && r.c !== undefined) v.c = r.c; });
          this.open?.delete(v);
          out.push(`let ${v.js}=${code};`);
        }
        return out.join('');
      }
      case 'expr': return `${line}${this.expr(s.e, undefined, true).s};`;
      case 'if': {
        const c = this.cond(s.c);
        this.open = c.yes ?? new Set();
        const a = this.within(() => this.stmt(s.a)), after = this.open;
        // "if (false)" is allowed: both ways count as possible
        this.open = c.no ?? new Set();
        const b = s.b ? this.within(() => this.stmt(s.b!)) : '';
        this.open = merge(after, this.open);
        return `${line}if(${c.s}){${a}}${s.b ? `else{${b}}` : ''}`;
      }
      case 'while': {
        const c = this.cond(s.c);
        if (c.c === false) this.report(s.body.p, 'unreachable statement');
        const tag = this.tag();
        return `${line}${tag}while(${c.s}){${this.loop(c.c === true ? null : c.no, () => { this.open = c.yes ?? new Set(); return this.within(() => this.stmt(s.body)); })}${line}}`;
      }
      case 'do': {
        let test = '';
        const tag = this.tag(), body = this.loop(null, () => {
          const code = this.within(() => this.stmt(s.body));
          this.open ??= new Set();
          const c = this.cond(s.c);
          test = c.s;
          this.open = c.c === true ? null : c.no;
          return code;
        }, true);
        return `${line}${tag}do{${body}${line}}while(${test});`;
      }
      case 'for': return this.within(() => {
        const tag = this.tag(), label = this.pending;
        this.pending = undefined;
        const init = this.list(s.init), c = s.c ? this.cond(s.c) : null, step: string[] = [];
        if (c?.c === false) this.report(s.body.p, 'unreachable statement');
        this.pending = label;
        const body = this.loop(!c || c.c === true ? null : c.no, () => {
          this.open = c ? c.yes ?? new Set() : this.open;
          const code = this.within(() => this.stmt(s.body)), end = this.open;
          this.open ??= new Set();
          for (const e of s.step) step.push(this.expr(e, undefined, true).s);
          this.open = end;
          return code;
        });
        return `{${init}${line}${tag}for(;${c ? c.s : ''};${step.join(',')}){${body}${line}}}`;
      });
      case 'each': return this.within(() => {
        const tag = this.tag(), of = this.expr(s.of), t = this.type(s.type), v = this.declare(s.v.p, s.v.name, t, false);
        const it = of.t.k === 'c' || of.t.k === 'v' ? as(of.t, 'java.lang.Iterable') : null;
        if (of.t.k !== 'a' && of.t.k !== 'any' && !it) this.fail(s.of.p, `for-each not applicable to expression type; required: array or java.lang.Iterable, found: ${show(of.t)}`);
        const item: Ty = of.t.k === 'a' ? of.t.e : it?.args[0] ?? (it ? OBJECT() : ANY), raw = this.temp();
        const after = this.open && new Set(this.open);
        const body = this.loop(after, () => this.within(() => this.stmt(s.body)));
        return `${line}${tag}for(${raw} of $.each(${of.s})){let ${v.js}=${this.conv({ s: raw, t: item }, t, s.v.p)};${body}${line}}`;
      });
      case 'label': {
        const t: Target = { label: s.label, loop: false, breaks: [], hit: false };
        this.pending = s.label;
        this.targets.push(t);
        const code = this.stmt(s.body);
        this.targets.pop();
        this.pending = undefined;
        for (const b of t.breaks) this.open = merge(this.open, b);
        // JavaScript wants the label right before the loop: tag() puts it there.
        return ['while', 'do', 'for', 'each'].includes(s.body.k) ? code : `L$${s.label}:{${code}}`;
      }
      case 'break': case 'continue': {
        const t = [...this.targets].reverse().find((q) => (s.label ? q.label === s.label : s.k === 'break' ? !q.label || q.loop : q.loop));
        if (!t) this.fail(s.p, s.label ? `undefined label: ${s.label}` : `${s.k} outside ${s.k === 'break' ? 'switch or loop' : 'of loop'}`);
        if (s.k === 'break') { t!.breaks.push(this.open); t!.hit = true; }
        this.open = null;
        return `${s.k}${s.label ? ` L$${s.label}` : ''};`;
      }
      case 'return': {
        const want = this.f ? this.f.ret : VOID;
        let code = 'return;';
        if (s.e) {
          if (want.k === 'void') { this.open = null; this.fail(s.e.p, 'incompatible types: unexpected return value', 'hintReturn'); }
          code = `return ${this.conv(this.expr(s.e, want), want, s.e.p)};`;
        } else if (want.k !== 'void') { this.open = null; this.fail(s.p, 'incompatible types: missing return value', 'hintReturn'); }
        this.open = null;
        return line + code;
      }
      case 'throw': {
        const e = this.expr(s.e);
        if (e.t.k !== 'any' && !as(e.t, 'java.lang.Throwable')) this.fail(s.e.p, `incompatible types: ${show(e.t)} cannot be converted to Throwable`, 'hintTypes');
        this.throws(e.t, s.p);
        this.open = null;
        return `${line}throw $.n(${e.s});`;
      }
      case 'switch': return this.switchCode(s, line);
      case 'try': return this.tryCode(s);
      case 'ctor': return this.fail(s.p, `call to ${s.which} must be first statement in constructor`);
    }
  }
  /** Label of the loop that starts here. */
  private pending: string | undefined;
  private tag() { return this.pending ? `L$${this.pending}:` : ''; }

  /** Body of a loop. `exit` = variables still open when the condition ends it; null = only break ends it. */
  private loop(exit: Open, body: () => string, own = false): string {
    const t: Target = { loop: true, breaks: [], hit: false }, label = this.pending;
    // continue L of a labelled loop
    const named = label ? this.targets.find((q) => q.label === label) : undefined;
    if (named) named.loop = true;
    this.pending = undefined;
    this.targets.push(t);
    const code = body();
    this.targets.pop();
    let out = own ? this.open : exit;
    for (const b of t.breaks) out = merge(out, b);
    this.open = out;
    return `if(--$.fuel<0)$.stuck();if($.due)yield;${code}`;
  }

  private switchCode(s: Stmt & { k: 'switch' }, line: string): string {
    const e = this.expr(s.e), p = unboxed(e.t), en = e.t.k === 'c' && e.t.c.kind === 'enum' ? e.t : null;
    if (e.t.k !== 'any' && !en && !isString(e.t) && !(p && ['int', 'char', 'short', 'byte'].includes(p))) this.fail(s.e.p, `incompatible types: ${show(e.t)} cannot be used in a switch`, 'hintTypes');
    const t: Target = { loop: false, breaks: [], hit: false }, start = this.open, out: string[] = [];
    this.targets.push(t);
    const seen = new Set<Const>();
    let fallback = false;
    this.pending = undefined;
    this.open = null;
    this.within(() => {
      for (const c of s.cases) {
        for (const l of c.labels) {
          if (l === null) { fallback = true; out.push('default:'); continue; }
          this.guard(() => {
            let code: string, key: Const | undefined;
            if (en) {
              if (l.k !== 'name') this.fail(l.p, 'an enum switch case label must be the unqualified name of an enumeration constant');
              const f = field(en.c, (l as Expr & { k: 'name' }).name);
              if (!f?.stat) this.fail(l.p, `cannot find symbol: ${show(l.k === 'name' ? { k: 'v', n: l.name, up: null } : ANY)} in ${show(en)}`, 'hintName');
              code = this.staticField(f!);
            } else {
              const keep = this.open;
              this.open = start && new Set(start);
              const r = this.expr(l);
              this.open = keep;
              if (r.c === undefined && r.t.k !== 'any') this.fail(l.p, 'constant expression required');
              code = this.conv(r, p ? prim(p) : e.t, l.p);
              key = r.c;
            }
            key ??= code;
            if (seen.has(key)) this.report(l.p, 'duplicate case label');
            seen.add(key);
            out.push(`case ${code}:`);
          });
        }
        this.open = merge(start && new Set(start), this.open);
        out.push(this.list(c.body));
      }
    });
    this.targets.pop();
    if (!fallback) this.open = merge(this.open, start);
    for (const b of t.breaks) this.open = merge(this.open, b);
    return `${line}switch(${p ? this.conv(e, prim(p), s.e.p) : `$.n(${e.s})`}){${out.join('')}}`;
  }

  private tryCode(s: Stmt & { k: 'try' }): string {
    const start = this.open && new Set(this.open), types = s.catches.map((c) => c.types.map((r) => this.type(r)));
    const guard = { types: types.flat(), seen: [] as Ty[] };
    this.guards.push(guard);
    const body = this.stmt(s.body);
    this.guards.pop();
    let end = this.open;
    let code = `try${body}`;
    if (s.catches.length) {
      code += 'catch(e$){e$=$.caught(e$);';
      s.catches.forEach((c, i) => {
        const ts = types[i]!;
        for (const [k, t] of ts.entries()) {
          if (!as(t, 'java.lang.Throwable')) this.report(c.types[k]!.p, `incompatible types: ${show(t)} cannot be converted to Throwable`);
          else if (checked(t) && !['java.lang.Exception', 'java.lang.Throwable'].includes((t as Ty & { k: 'c' }).c.bin) && !guard.seen.some((q) => sub(q, t) || sub(t, q))) this.report(c.types[k]!.p, `exception ${show(t)} is never thrown in body of corresponding try statement`, 'hintChecked');
          if (types.slice(0, i).flat().some((q) => sub(t, q))) this.report(c.types[k]!.p, `exception ${show(t)} has already been caught`);
        }
        this.open = start && new Set(start);
        this.open ??= new Set();
        code += `${i ? 'else ' : ''}if(${ts.map((t) => `$.is(e$,${q((t as Ty & { k: 'c' }).c.bin)})`).join('||')}){`;
        code += this.within(() => { const v = this.declare(c.p, c.name, ts.length === 1 ? ts[0]! : cls('java.lang.Exception'), false); return `let ${v.js}=e$;${this.stmt(c.body)}`; });
        code += '}';
        end = merge(end, this.open);
      });
      code += 'else throw e$;}';
    }
    if (s.fin) {
      const before = end;
      this.open = start && new Set(start);
      this.open ??= new Set();
      code += `finally${this.stmt(s.fin)}`;
      const after = this.open as Open;
      end = after && before ? new Set([...before].filter((v) => after.has(v))) : null;
    }
    this.open = end;
    return code;
  }
  private throws(t: Ty, p: Token) {
    if (!checked(t)) return;
    for (const g of [...this.guards].reverse()) { g.seen.push(t); if (g.types.some((c) => sub(t, c))) return; }
    if (this.f?.throws.some((c) => sub(t, c))) return;
    this.report(p, `unreported exception ${show(t)}; must be caught or declared to be thrown`, 'hintChecked');
  }

  // ---- expressions ----

  /** A condition, with the variables that still have no value when it is true and when it is false. */
  private cond(e: Expr): { s: string; c?: Const; yes: Open; no: Open } {
    const r = this.boolean(e);
    return r;
  }
  private boolean(e: Expr): { s: string; c?: Const; yes: Open; no: Open } {
    const copy = () => this.open && new Set(this.open);
    if (e.k === 'binary' && (e.op === '&&' || e.op === '||')) {
      const a = this.boolean(e.a), and = e.op === '&&';
      this.open = (and ? a.yes : a.no) ?? new Set();
      const b = this.boolean(e.b), c = typeof a.c === 'boolean' && typeof b.c === 'boolean' ? (and ? a.c && b.c : a.c || b.c) : undefined;
      const yes = and ? b.yes : merge(a.yes, b.yes), no = and ? merge(a.no, b.no) : b.no;
      this.open = merge(yes, no);
      return { s: `(${a.s}${e.op}${b.s})`, c, yes, no };
    }
    if (e.k === 'unary' && e.op === '!') { const a = this.boolean(e.e); return { s: `!${a.s}`, c: typeof a.c === 'boolean' ? !a.c : undefined, yes: a.no, no: a.yes }; }
    const r = this.expr(e);
    if (e.k === 'assign' && e.op === '=' && r.t.k === 'p' && r.t.n !== 'boolean') this.fail(e.p, `incompatible types: ${show(r.t)} cannot be converted to boolean (one = stores a value, two == compare)`, 'hintTypes');
    const s = this.conv(r, BOOL, e.p);
    return { s, c: r.c, yes: r.c === false ? null : copy(), no: r.c === true ? null : copy() };
  }

  private expr(e: Expr, want?: Ty, unused = false): R {
    switch (e.k) {
      case 'lit': {
        if (e.t === 'null') return { s: 'null', t: NULL };
        if (e.t === 'String') return { s: q(e.v as string), t: STRING(), c: e.v as string };
        return { s: this.number(e.v as number), t: prim(e.t), c: e.v as number | boolean };
      }
      case 'name': return this.name(e.p, e.name);
      case 'this': {
        if (this.stat) this.fail(e.p, 'non-static variable this cannot be referenced from a static context');
        if (!e.of) return { s: 'this', t: this.me() };
        const c = this.findClass(e.of);
        return { s: this.outerRef((o) => o === c) ?? this.fail(e.p, `not an enclosing class: ${e.of}`), t: { k: 'c', c: c!, args: [] } };
      }
      case 'super': return this.fail(e.p, "'.' expected");
      case 'field': return this.fieldOf(e);
      case 'index': {
        const a = this.expr(e.on), i = this.index(e.at);
        if (a.t.k === 'any') return { s: 'null', t: ANY };
        if (a.t.k !== 'a') this.fail(e.p, `array required, but ${show(a.t)} found`);
        return { s: `$.at(${a.s},${i})`, t: (a.t as Ty & { k: 'a' }).e };
      }
      case 'call': return this.call(e, unused);
      case 'new': return this.create(e, want);
      case 'newArray': {
        const t = this.type(e.type);
        if (e.init) return this.arrayInit(e.init as Expr & { k: 'array' }, t);
        let inner = t;
        for (const _ of e.sizes) { void _; inner = (inner as Ty & { k: 'a' }).e; }
        return { s: `$.array([${e.sizes.map((s) => this.index(s)).join(',')}],${zero(inner)})`, t };
      }
      case 'array': if (!want || (want.k !== 'a' && want.k !== 'any')) this.fail(e.p, `illegal initializer for ${want ? show(want) : 'this type'}`); return this.arrayInit(e, want!);
      case 'unary': return this.unary(e);
      case 'step': return this.stepCode(e, unused);
      case 'binary': return this.binary(e);
      case 'assign': return this.assign(e);
      case 'cond': {
        const c = this.cond(e.c);
        this.open = c.yes ?? new Set(); const a = this.expr(e.a, want), after = this.open;
        this.open = c.no ?? new Set(); const b = this.expr(e.b, want);
        this.open = merge(after, this.open);
        const pa = unboxed(a.t), pb = unboxed(b.t);
        let t: Ty;
        if (pa && pb && (a.t.k === 'p' || b.t.k === 'p')) t = pa === pb ? prim(pa) : pa === 'boolean' || pb === 'boolean' ? OBJECT() : a.t.k === 'p' && b.t.k === 'p' && b.c !== undefined && pb === 'int' && fits(b.c as number, pa) ? a.t : b.t.k === 'p' && a.c !== undefined && pa === 'int' && fits(a.c as number, pb) ? b.t : prim(promote(pa, pb));
        else if (a.t.k === 'null') t = b.t.k === 'p' ? boxOf(b.t.n) : b.t;
        else if (b.t.k === 'null') t = a.t.k === 'p' ? boxOf(a.t.n) : a.t;
        else t = sub(a.t, b.t) ? b.t : sub(b.t, a.t) ? a.t : OBJECT();
        if (a.t.k === 'void' || b.t.k === 'void') this.fail(e.p, 'incompatible types: bad type in conditional expression', 'hintTypes');
        return { s: `(${c.s}?${this.conv(a, t, e.a.p)}:${this.conv(b, t, e.b.p)})`, t };
      }
      case 'cast': return this.cast(e);
      case 'is': {
        const a = this.expr(e.e), t = this.type(e.type);
        if (a.t.k === 'p') this.fail(e.p, `unexpected type; required: reference, found: ${show(a.t)}`);
        if (t.k !== 'c') this.fail(e.p, 'instanceof with this type does not run in this simulator', 'hintNotHere');
        const c = (t as Ty & { k: 'c' }).c;
        if (!related(a.t, t)) this.fail(e.p, `incompatible types: ${show(a.t)} cannot be converted to ${show(t)}`, 'hintTypes');
        return { s: `$.is(${a.s},${q(c.bin)})`, t: BOOL };
      }
      case 'class': {
        const t = this.type(e.type);
        if (t.k !== 'c') this.fail(e.p, 'this class literal does not run in this simulator', 'hintNotHere');
        return { s: `$.cls(${q((t as Ty & { k: 'c' }).c.bin)})`, t: cls('java.lang.Class', t) };
      }
    }
  }
  private me(): Ty { return { k: 'c', c: this.c, args: this.c.tparams.map((n) => ({ k: 'v', n, up: null })) }; }
  private number(v: number | boolean): string { return typeof v === 'number' && (v < 0 || Object.is(v, -0)) ? `(${v || '-0'})` : v === Infinity ? 'Infinity' : String(v); }
  private index(e: Expr): string {
    const r = this.expr(e), p = unboxed(r.t);
    if (r.t.k !== 'any' && (!p || !widens(p, 'int'))) this.convFail(r.t, INT, e.p);
    return this.conv(r, INT, e.p);
  }
  private arrayInit(e: Expr & { k: 'array' }, t: Ty): R {
    if (t.k === 'any') return { s: 'null', t };
    const of = (t as Ty & { k: 'a' }).e;
    return { s: `$.list([${e.items.map((i) => this.conv(this.expr(i, of), of, i.p)).join(',')}],${zero(of)})`, t };
  }

  /** `this`, or this.$o… for a member of an outer class. */
  private outerRef(owns: (c: Cls) => boolean): string | null {
    let s = 'this', c: Cls | null = this.c;
    while (c) { if (owns(c)) return s; if (c.stat) return null; s += '.$o'; c = c.outer; }
    return null;
  }
  private name(p: Token, name: string): R {
    const v = this.local(name);
    if (v) {
      if (this.open?.has(v)) { this.report(p, `variable ${name} might not have been initialized`, 'hintInit'); this.open.delete(v); }
      return { s: v.js, t: v.t, c: v.c, v };
    }
    for (let c: Cls | null = this.c; c; c = c.outer) { const f = field(c, name); if (f) return this.useField(f, p, c); }
    for (const s of this.statics) if (!s.name || s.name === name) { const f = field(s.c, name); if (f?.stat) return this.useField(f, p, s.c); }
    return this.fail(p, `cannot find symbol: variable ${name}`, 'hintName');
  }
  /** Field found by its simple name in class `c` or one of its superclasses. */
  private useField(f: Field, p: Token, c: Cls): R {
    if (f.stat) return { s: this.staticField(f, p), t: f.type, c: this.constant(f), v: f };
    const on = this.outerRef((o) => o === c);
    if (on === null || this.stat) this.fail(p, `non-static variable ${f.name} cannot be referenced from a static context`);
    this.offered(f, p);
    return { s: `${on}.${fjs(f)}`, t: this.typed(f, { k: 'c', c, args: [] }), v: f };
  }
  /** Type of a field with the type arguments of the object it is taken from. */
  private typed(f: Field, on: Ty): Ty { const s = as(on, f.owner.bin); return s && s.args.length ? put(f.type, binding(s)) : f.type; }
  private offered(f: Field, p: Token) { if (!f.owner.user && f.value === undefined && f.owner.kind !== 'enum' && !this.offer.field(f.owner.bin, f.name, f.stat)) this.fail(p, `${f.owner.name}.${f.name} exists on the robot, but not in this simulator`, 'hintNotHere'); }
  private staticField(f: Field, p?: Token): string {
    if (f.value !== undefined && !f.owner.user) return this.number(f.value as number);
    if (!f.owner.user) { if (p) this.offered(f, p); return `$.impl[${q(f.owner.bin)}].${f.name}`; }
    return `${this.klass(f.owner)}.${fjs(f)}`;
  }
  /** A class of the program; its static values are worked out the first time it is used. */
  private klass(c: Cls): string { return c === this.c ? `U[${q(c.bin)}]` : `(yield* $.ready(U[${q(c.bin)}]))`; }
  /** Value of a static final field that is known when compiling. */
  private constant(f: Field): Const | undefined {
    if (f.value !== undefined) return f.value;
    if (!f.owner.user || !f.final || !f.init || (f.type.k !== 'p' && !isString(f.type)) || this.busy.has(f)) return undefined;
    this.busy.add(f);
    const keep = { c: this.c, stat: this.stat, scope: this.scope, open: this.open, n: this.problems.length, tvars: this.tvars, temps: this.temps };
    try {
      this.enter(f.owner); this.stat = true; this.scope = { vars: new Map(), up: null }; this.open = new Set();
      const r = this.expr(f.init);
      if (r.c !== undefined) f.value = fold(r.c, f.type);
    } catch (e) { if (!(e instanceof CompileError)) throw e; } finally { this.c = keep.c; this.stat = keep.stat; this.scope = keep.scope; this.open = keep.open; this.problems.length = keep.n; this.tvars = keep.tvars; this.temps = keep.temps; }
    return f.value;
  }
  private readonly busy = new Set<Field>();

  /** Is this expression the name of a class? */
  private asClass(e: Expr): Cls | null {
    const path = pathOf(e);
    if (!path) return null;
    const first = path.split('.')[0]!;
    if (this.local(first)) return null;
    for (let c: Cls | null = this.c; c; c = c.outer) if (field(c, first)) return null;
    return this.findClass(path) ?? null;
  }
  /** The part before a dot. A name that is neither a variable nor a class gets a helpful message. */
  private receiver(e: Expr): R {
    if (e.k === 'name' && !this.local(e.name) && /^[A-Z]/.test(e.name)) {
      let known = false;
      for (let c: Cls | null = this.c; c; c = c.outer) if (field(c, e.name)) known = true;
      if (!known && !this.statics.some((s) => field(s.c, e.name))) this.noClass(e.p, e.name);
    }
    return this.expr(e);
  }
  private private_(what: { priv: boolean; owner: Cls; name: string }, p: Token) {
    const top = (c: Cls): Cls => (c.outer ? top(c.outer) : c);
    if (what.priv && top(what.owner) !== top(this.c)) this.report(p, `${what.name} has private access in ${what.owner.name}`);
  }
  private fieldOf(e: Expr & { k: 'field' }): R {
    if (e.on.k === 'super') return this.useField(field((this.c.sup as Ty & { k: 'c' }).c, e.name) ?? this.fail(e.p, `cannot find symbol: variable ${e.name}`, 'hintName'), e.p, this.c);
    const c = this.asClass(e.on);
    if (c) {
      const f = field(c, e.name);
      if (!f) { if (member(c, e.name)) this.fail(e.p, `cannot find symbol: variable ${e.name}`, 'hintName'); this.fail(e.p, `cannot find symbol: variable ${e.name} in ${c.name}`, 'hintName'); }
      if (!f!.stat) this.fail(e.p, `non-static variable ${e.name} cannot be referenced from a static context`);
      this.private_(f!, e.p);
      return { s: this.staticField(f!, e.p), t: f!.type, c: this.constant(f!), v: f };
    }
    const a = this.receiver(e.on);
    if (a.t.k === 'any') return a;
    if (a.t.k === 'a') { if (e.name === 'length') return { s: `$.n(${a.s}).length`, t: INT }; this.fail(e.p, `cannot find symbol: variable ${e.name}`, 'hintName'); }
    if (a.t.k !== 'c') this.fail(e.p, `${show(a.t)} cannot be dereferenced`, 'hintTypes');
    const t = a.t as Ty & { k: 'c' }, f = field(t.c, e.name);
    if (t.c.opaque) this.fail(e.p, `${t.c.name} is not in this simulator`, 'hintNotHere');
    if (!f) this.fail(e.p, `cannot find symbol: variable ${e.name} in ${show(t)}${methods(t, e.name).length ? ` (did you mean ${e.name}()?)` : ''}`, 'hintName');
    this.private_(f!, e.p);
    if (f!.stat) return { s: this.staticField(f!, e.p), t: f!.type, c: this.constant(f!), v: f };
    this.offered(f!, e.p);
    return { s: `$.n(${a.s}).${fjs(f!)}`, t: this.typed(f!, t), v: f };
  }

  // ---- calls ----

  private call(e: Expr & { k: 'call' }, unused: boolean): R {
    if (!e.on) {
      for (let c: Cls | null = this.c; c; c = c.outer) {
        const list = methods({ k: 'c', c, args: c.tparams.map((n) => ({ k: 'v', n, up: null })) }, e.name);
        if (!list.length) continue;
        const a = this.pick(list, e.args, e.p, e.name);
        if (a.f.stat) return this.callStatic(a, e.p);
        const on = this.outerRef((o) => o === c);
        if (on === null || this.stat) this.fail(e.p, `non-static method ${this.sigOf(a.f)} cannot be referenced from a static context`);
        return this.callOn(on!, a, { k: 'c', c, args: [] }, e.p);
      }
      for (const s of this.statics) if (!s.name || s.name === e.name) { const list = methods({ k: 'c', c: s.c, args: [] }, e.name).filter((f) => f.stat); if (list.length) return this.callStatic(this.pick(list, e.args, e.p, e.name), e.p); }
      const types = e.args.map((a) => show(this.expr(a).t));
      return this.fail(e.p, `cannot find symbol: method ${e.name}(${types.join(',')})`, 'hintName');
    }
    if (e.on.k === 'super') {
      const s = this.c.sup as Ty & { k: 'c' }, list = methods(s, e.name);
      if (!list.length) this.fail(e.p, `cannot find symbol: method ${e.name} in ${show(s)}`, 'hintName');
      const a = this.pick(list, e.args, e.p, e.name);
      if (a.f.abstract) this.fail(e.p, `abstract method ${this.sigOf(a.f)} in ${a.f.owner.name} cannot be accessed directly`);
      return this.callOn('super', a, s, e.p);
    }
    const c = this.asClass(e.on);
    if (c) {
      const list = methods({ k: 'c', c, args: [] }, e.name);
      if (!list.length) this.fail(e.p, `cannot find symbol: method ${e.name} in ${c.name}`, c.user || !c.bin.startsWith('java.') ? 'hintName' : 'hintNotHere');
      const a = this.pick(list, e.args, e.p, e.name);
      if (!a.f.stat) this.fail(e.p, `non-static method ${this.sigOf(a.f)} cannot be referenced from a static context`);
      return this.callStatic(a, e.p);
    }
    const on = this.receiver(e.on);
    void unused;
    if (on.t.k === 'any') { for (const a of e.args) this.expr(a); return { s: 'null', t: ANY }; }
    if (on.t.k === 'p' || on.t.k === 'void') this.fail(e.p, `${show(on.t)} cannot be dereferenced`, 'hintTypes');
    if (on.t.k === 'c' && on.t.c.opaque) this.fail(e.p, `${on.t.c.name} is not in this simulator`, 'hintNotHere');
    if (on.t.k === 'a') { if (e.name === 'clone' && !e.args.length) return { s: `$.copy(${on.s})`, t: on.t }; on.t = OBJECT(); }
    const list = methods(on.t, e.name);
    if (!list.length) this.fail(e.p, `cannot find symbol: method ${e.name}(${e.args.map((a) => show(this.expr(a).t)).join(',')}) in ${show(on.t)}`, on.t.k === 'c' && on.t.c.bin.startsWith('java.') ? 'hintNotHere' : 'hintName');
    const a = this.pick(list, e.args, e.p, e.name);
    this.private_(a.f, e.p);
    if (a.f.stat) return this.callStatic(a, e.p);
    return this.callOn(on.s, a, on.t, e.p);
  }
  private callStatic(a: Picked, p: Token): R {
    for (const t of a.f.throws) this.throws(t, p);
    if (a.f.owner.user) return { s: `(yield* ${this.klass(a.f.owner)}.${a.f.js}(${a.s}))`, t: a.ret };
    if (a.f.owner.bin === 'java.lang.String' && a.f.name === 'valueOf') return { s: this.text({ s: a.s, t: a.f.params[0]! }, p), t: a.ret };
    const how = a.f.owner.kind === 'enum' && ['values', 'valueOf'].includes(a.f.name) ? 'plain' : this.offer.method(a.f.owner.bin, a.f.name, true);
    if (how === 'no') this.fail(p, `${a.f.owner.name}.${a.f.name}() exists on the robot, but not in this simulator`, 'hintNotHere');
    if (a.f.owner.bin === 'java.lang.Math' && a.f.name === 'abs' && a.ret.k === 'p' && a.ret.n !== 'long') return { s: `Math.abs(${a.s})`, t: a.ret };
    const e = a.f.owner.bin === 'java.util.Arrays' ? a.f.params[0] : undefined, real = e?.k === 'a' && e.e.k === 'p' && (e.e.n === 'double' || e.e.n === 'float');
    const s = `$.impl[${q(a.f.owner.bin)}].${a.f.name}(${a.s}${real && a.f.name === 'toString' ? ',true' : ''})`;
    return { s: how === 'waits' ? `(yield* ${s})` : a.f.owner.bin === 'java.lang.Math' && a.f.name === 'round' && a.ret.k === 'p' && a.ret.n === 'int' ? `$.toInt(${s})` : s, t: a.ret };
  }
  private callOn(on: string, a: Picked, t: Ty, p: Token): R {
    const { f } = a;
    for (const x of f.throws) this.throws(x, p);
    if (on !== 'this' && on !== 'super') on = `$.n(${on})`;
    if (f.owner.user) return { s: `(yield* ${on}.${f.js}(${a.s}))`, t: a.ret };
    if (f.owner.bin === 'java.lang.Object' || (f.name === 'compareTo' && f.owner.bin.startsWith('java.lang.'))) {
      if (on === 'super') this.fail(p, `super.${f.name}() does not run in this simulator`, 'hintNotHere');
      const own: Record<string, string> = { toString: 'str', equals: 'eq', hashCode: 'hash', getClass: 'classOf', compareTo: 'compare' };
      return { s: `$.${own[f.name]!}(${[on, a.s].filter(Boolean).join(',')})`, t: a.ret };
    }
    const bin = t.k === 'c' && !t.c.user ? t.c.bin : f.owner.bin;
    if (f.owner.kind === 'enum' || f.owner.bin === 'java.lang.Enum') return { s: `${on}.${f.name}(${a.s})`, t: a.ret };
    if (bin === 'java.lang.String' || bin === 'java.lang.CharSequence') return { s: `$.text.${f.name}(${[on, a.s].filter(Boolean).join(',')})`, t: a.ret };
    if (bin === 'java.lang.StringBuilder' && f.name === 'append') return { s: `${on}.append(${this.text({ s: a.s, t: f.params[0]! }, p)})`, t: a.ret };
    const how = this.offer.method(bin, f.name, false);
    if (how === 'no') this.fail(p, `${f.owner.name}.${f.name}() exists on the robot, but not in this simulator`, 'hintNotHere');
    return { s: how === 'waits' ? `(yield* ${on}.${f.name}(${a.s}))` : `${on}.${f.name}(${a.s})`, t: a.ret };
  }

  private create(e: Expr & { k: 'new' }, want?: Ty): R {
    let c: Cls | undefined, t: Ty;
    if (e.outer) { const o = this.expr(e.outer); c = o.t.k === 'c' ? member(o.t.c, e.type.name) : undefined; t = c ? { k: 'c', c, args: [] } : this.fail(e.p, `cannot find symbol: class ${e.type.name}`); const a = this.pick(c!.ctors, e.args, e.p, c!.name); return { s: `(yield* $.make(${this.klass(c!)},${q(a.f.js)},[${a.s}],$.n(${o.s})))`, t }; }
    t = this.type(e.type);
    if (t.k !== 'c') return this.fail(e.p, 'unexpected type');
    c = t.c;
    if (c.kind === 'enum') this.fail(e.p, 'enum types may not be instantiated');
    if (c.abstract) this.fail(e.p, `${c.name} is abstract; cannot be instantiated`);
    if (t.diamond) t = { k: 'c', c, args: want?.k === 'c' && want.args.length ? want.args : c.tparams.map(() => ANY) };
    const m = binding(t as Ty & { k: 'c' });
    const a = this.pick(c.ctors.map((f) => ({ ...f, params: f.params.map((x) => put(x, m)) })), e.args, e.p, c.name);
    for (const x of a.f.throws) this.throws(x, e.p);
    this.private_({ ...a.f, name: this.sigOf(a.f) }, e.p);
    if (c.user) {
      const outer = c.stat ? 'null' : this.stat ? null : this.outerRef((o) => o === c!.outer || (o.sup?.k === 'c' && o.sup.c === c!.outer));
      if (outer === null) this.fail(e.p, 'non-static variable this cannot be referenced from a static context (write "static class")');
      return { s: `(yield* $.make(${this.klass(c)},${q(a.f.js)},[${a.s}],${outer}))`, t };
    }
    if (as(t, 'java.lang.Throwable')) return { s: `$.error(${q(c.bin)}${a.s ? `,${a.s}` : ''})`, t };
    if (!this.offer.has(c.bin)) this.fail(e.p, `${c.name} exists on the robot, but not in this simulator`, 'hintNotHere');
    return { s: `new $.impl[${q(c.bin)}](${a.s})`, t };
  }

  /** Overload resolution: exact types first, then boxing, then a variable number of arguments. */
  private pick(list: Fun[], args: Expr[], p: Token, name: string): Picked {
    const got = args.map((a) => (a.k === 'array' ? this.fail(a.p, 'illegal start of expression') : this.expr(a)));
    for (const g of got) if (g.t.k === 'void') this.fail(p, "'void' type not allowed here", 'hintTypes');
    for (const phase of [1, 2, 3]) {
      const fit = list.flatMap((f) => { const m = this.fits(f, got, phase); return m ? [{ f, m }] : []; });
      if (!fit.length) continue;
      const params = (f: Fun, i: number): Ty => (phase === 3 && i >= f.params.length - 1 ? (f.params.at(-1) as Ty & { k: 'a' }).e : f.params[i]!);
      const best = fit.find(({ f }) => fit.every(({ f: o }) => o === f || got.every((_, i) => sub(erase(params(f, i)), erase(params(o, i)))))) ?? fit[0]!;
      const { f, m } = best, last = f.params.length - 1;
      const code = got.map((g, i) => { const t = put(params(f, i), m); return this.conv(g, t.k === 'v' ? (g.t.k === 'p' ? boxOf(g.t.n) : g.t) : t, args[i]!.p); });
      const s = phase === 3 ? [...code.slice(0, last), `$.list([${code.slice(last).join(',')}],null)`].join(',') : code.join(',');
      for (const n of f.tparams) if (!m.has(n)) m.set(n, f.ret.k === 'v' ? OBJECT() : ANY);
      return { f, s, ret: put(f.ret, m) };
    }
    const found = got.length ? got.map((g) => show(g.t)).join(',') : 'no arguments';
    if (list.length === 1) {
      const f = list[0]!;
      if (f.params.length === got.length && !f.varargs) got.forEach((g, i) => { if (!this.fits({ ...f, params: [f.params[i]!] }, [g], 2)) this.convFail(g.t, f.params[i]!, args[i]!.p); });
      this.fail(p, `${f.name === '<init>' ? `constructor ${f.owner.name}` : `method ${f.name}`} in ${f.owner.kind === 'interface' ? 'interface' : 'class'} ${f.owner.name} cannot be applied to given types; required: ${f.params.map(show).join(',') || 'no arguments'}; found: ${found}`, 'hintTypes');
    }
    return this.fail(p, `no suitable ${list[0]?.name === '<init>' ? 'constructor' : 'method'} found for ${name}(${got.map((g) => show(g.t)).join(',')}); possible: ${list.slice(0, 5).map((f) => this.sigOf(f)).join(', ')}`, 'hintTypes');
  }
  private fits(f: Fun, got: R[], phase: number): Map<string, Ty> | null {
    const n = f.params.length;
    if (phase === 3 ? !f.varargs || got.length < n - 1 : got.length !== n) return null;
    const m = new Map<string, Ty>(), free = new Set(f.tparams);
    for (let i = 0; i < got.length; i++) {
      const g = got[i]!, want = phase === 3 && i >= n - 1 ? (f.params[n - 1] as Ty & { k: 'a' }).e : f.params[i]!;
      infer(want, g.t, free, m);
      const t = put(want, m);
      if (t.k === 'v' && free.has(t.n)) continue;
      if (g.t.k === 'any' || sub(g.t, t)) continue;
      if (phase === 1) return null;
      if (g.t.k === 'p' && t.k !== 'p' && sub(boxOf(g.t.n), t)) continue;
      if (t.k === 'p') { const u = unboxed(g.t); if (g.t.k !== 'p' && u && widens(u, t.n)) continue; }
      return null;
    }
    return m;
  }

  // ---- conversions ----

  private convFail(from: Ty, to: Ty, p: Token): never {
    const a = unboxed(from), b = to.k === 'p' ? to.n : null;
    if (from.k === 'p' && b && num(a) && num(b)) this.fail(p, `incompatible types: possible lossy conversion from ${a} to ${b}`, 'hintLossy');
    if (from.k === 'void') this.fail(p, "incompatible types: this method returns nothing (void)", 'hintTypes');
    return this.fail(p, `incompatible types: ${show(from)} cannot be converted to ${show(to)}`, 'hintTypes');
  }
  /** Code that turns a value into the wanted type, as in an assignment. */
  private conv(r: R, to: Ty, p: Token): string {
    const from = r.t;
    if (from.k === 'any' || to.k === 'any') return r.s;
    if (from.k === 'void') this.convFail(from, to, p);
    if (to.k === 'p') {
      const a = unboxed(from);
      if (from.k === 'null' || !a) return this.convFail(from, to, p);
      const s = from.k === 'p' ? r.s : `$.un(${r.s})`;
      if (a === to.n) return s;
      if (widens(a, to.n)) return to.n === 'float' && a !== 'byte' && a !== 'short' && a !== 'char' ? `Math.fround(${s})` : s;
      if (from.k === 'p' && r.c !== undefined && ['int', 'short', 'char', 'byte'].includes(a) && fits(r.c as number, to.n)) return s;
      return this.convFail(from, to, p);
    }
    if (from.k === 'p') {
      const box = boxOf(from.n);
      if (sub(box, to) || (to.k === 'v')) return `$.box(${q((box as Ty & { k: 'c' }).c.name)},${r.s})`;
      const b = unboxed(to);
      if (b && r.c !== undefined && from.n === 'int' && fits(r.c as number, b)) return `$.box(${q((to as Ty & { k: 'c' }).c.name)},${r.s})`;
      return this.convFail(from, to, p);
    }
    if (!sub(from, to)) this.convFail(from, to, p);
    return r.s;
  }
  private cast(e: Expr & { k: 'cast' }): R {
    const t = this.type(e.type), r = this.expr(e.e, t);
    if (r.t.k === 'any' || t.k === 'any') return { s: r.s, t };
    if (t.k === 'p') {
      const a = unboxed(r.t) ?? (r.t.k === 'c' && ['java.lang.Object', 'java.lang.Number'].includes(r.t.c.bin) ? t.n : null);
      if (!a || (a === 'boolean') !== (t.n === 'boolean') || (r.t.k !== 'p' && !widens(a, t.n))) return this.convFail(r.t, t, e.p);
      const s = r.t.k === 'p' ? r.s : `$.un(${r.s})`;
      return { s: narrow(s, a, t.n), t, c: r.c === undefined ? undefined : fold(r.c, t) };
    }
    if (r.t.k === 'p') { const s = this.conv(r, t, e.p); return { s, t }; }
    if (!related(r.t, t)) this.convFail(r.t, t, e.p);
    return { s: t.k === 'c' && !sub(r.t, t) ? `$.cast(${r.s},${q(t.c.bin)})` : r.s, t };
  }

  // ---- operators ----

  private unary(e: Expr & { k: 'unary' }): R {
    if (e.op === '!') { const b = this.boolean(e); return { s: b.s, t: BOOL, c: b.c }; }
    const r = this.expr(e.e), p = unboxed(r.t);
    if (r.t.k === 'any') return r;
    if (!num(p) || (e.op === '~' && !integral(p))) this.fail(e.p, `bad operand type ${show(r.t)} for unary operator '${e.op}'`, 'hintTypes');
    const t = promote(p as Prim, 'int'), v = this.conv(r, prim(t), e.p), c = typeof r.c === 'number' && e.op !== '~' ? fold(e.op === '-' ? -r.c : r.c, prim(t)) : undefined;
    if (c !== undefined && e.op === '-') return { s: this.number(c as number), t: prim(t), c };
    return { s: e.op === '+' ? v : e.op === '~' ? (t === 'long' ? `(-1-${v})` : `(~${v})`) : t === 'int' ? `(-${v}|0)` : t === 'long' ? `(0-${v})` : `(-${v})`, t: prim(t), c };
  }
  /** Text of a value inside a + with a String. */
  private text(r: R, p: Token): string {
    if (r.t.k === 'void') this.fail(p, "'void' type not allowed here", 'hintTypes');
    if (r.t.k !== 'p') return isString(r.t) && r.c !== undefined ? r.s : `$.str(${r.s})`;
    switch (r.t.n) {
      case 'char': return `String.fromCharCode(${r.s})`;
      case 'float': return `$.floatText(${r.s})`;
      case 'double': return `$.doubleText(${r.s})`;
      case 'long': return `$.longText(${r.s})`;
      default: return `(${r.s}+"")`;
    }
  }
  private binary(e: Expr & { k: 'binary' }): R {
    if (e.op === '&&' || e.op === '||') { const b = this.boolean(e); return { s: b.s, t: BOOL, c: b.c }; }
    // a long a + b + c + … is worked out step by step, without going deep
    return this.apply(e.op, this.expr(e.a), this.expr(e.b), e.p, e.a, e.b);
  }
  private apply(op: string, a: R, b: R, p: Token, ea: Expr, eb: Expr): R {
    if (op === '+' && (isString(a.t) || isString(b.t))) {
      const c = a.c !== undefined && b.c !== undefined && isString(a.t) && isString(b.t) ? `${String(a.c)}${String(b.c)}` : undefined;
      return { s: `(${this.text(a, ea.p)}+${this.text(b, eb.p)})`, t: STRING(), c };
    }
    if (a.t.k === 'any' || b.t.k === 'any') return { s: 'null', t: ['+', '-', '*', '/', '%'].includes(op) ? ANY : BOOL };
    const pa = unboxed(a.t), pb = unboxed(b.t);
    const bad = (): never => this.fail(p, `bad operand types for binary operator '${op}': ${show(a.t)} and ${show(b.t)}`, 'hintTypes');
    if (op === '==' || op === '!=') {
      const js = op === '==' ? '===' : '!==';
      if ((a.t.k === 'p' || b.t.k === 'p') && !(pa && pb && (pa === 'boolean') === (pb === 'boolean'))) this.fail(p, a.t.k === 'null' || b.t.k === 'null' || (pa && pb) ? `bad operand types for binary operator '${op}': ${show(a.t)} and ${show(b.t)}` : `incomparable types: ${show(a.t)} and ${show(b.t)}`, 'hintTypes');
      if (a.t.k === 'p' || b.t.k === 'p') return { s: `(${this.conv(a, prim(pa!), p)}${js}${this.conv(b, prim(pb!), p)})`, t: BOOL, c: a.c !== undefined && b.c !== undefined ? (a.c === b.c) === (op === '==') : undefined };
      if (!related(a.t, b.t)) this.fail(p, `incomparable types: ${show(a.t)} and ${show(b.t)}`, 'hintTypes');
      if (isString(a.t) && isString(b.t)) this.warn(p, `${op} compares String objects, not their letters: use .equals()`, 'hintStrings');
      return { s: `(${a.s}${js}${b.s})`, t: BOOL };
    }
    if (['&', '|', '^'].includes(op) && pa === 'boolean' && pb === 'boolean') { const x = this.conv(a, BOOL, p), y = this.conv(b, BOOL, p); return { s: op === '^' ? `(${x}!==${y})` : `!!(${x}${op}${y})`, t: BOOL }; }
    if (!num(pa) || !num(pb)) return bad();
    if (['<<', '>>', '>>>'].includes(op)) {
      if (!integral(pa) || !integral(pb)) return bad();
      const t = promote(pa, 'int'), x = this.conv(a, prim(t), p), y = this.conv(b, prim(pb), p);
      return { s: t === 'long' ? `$.shift(${x},${y},${q(op)})` : `(${x}${op}${y}${op === '>>>' ? '|0' : ''})`, t: prim(t) };
    }
    const t = promote(pa, pb), x = this.conv(a, prim(t), p), y = this.conv(b, prim(t), p);
    if (['<', '>', '<=', '>='].includes(op)) return { s: `(${x}${op}${y})`, t: BOOL };
    if (['&', '|', '^'].includes(op)) { if (!integral(t)) return bad(); return { s: t === 'long' ? `$.bits(${x},${y},${q(op)})` : `(${x}${op}${y})`, t: prim(t) }; }
    const c = typeof a.c === 'number' && typeof b.c === 'number' ? calc(op, a.c, b.c, t) : undefined;
    if (integral(t) && (op === '/' || op === '%') && b.c === 0) this.warn(p, 'division by zero');
    return { s: arith(op, x, y, t), t: prim(t), c };
  }

  /** Something that can stand left of =. `get` reads it, `set` stores; `pre` works out object and index once. */
  private place(e: Expr, write: boolean): { t: Ty; get: string; set: (v: string) => string; pre: string } {
    if (e.k === 'index') {
      const a = this.expr(e.on), i = this.index(e.at);
      if (a.t.k === 'any') return { t: ANY, get: 'null', set: (v) => v, pre: '' };
      if (a.t.k !== 'a') this.fail(e.p, `array required, but ${show(a.t)} found`);
      const x = this.temp(), y = this.temp();
      return { t: (a.t as Ty & { k: 'a' }).e, pre: `${x}=${a.s},${y}=$.slot(${x},${i}),`, get: `${x}[${y}]`, set: (v) => `${x}[${y}]=${v}` };
    }
    if (e.k !== 'name' && e.k !== 'field') this.fail(e.p, 'unexpected type; required: variable, found: value');
    const v = e.k === 'name' ? this.local(e.name) : undefined;
    if (v) {
      const first = !!this.open?.has(v);
      if (v.final && !first) this.fail(e.p, `cannot assign a value to final variable ${v.name}`);
      if (!write && first) { this.report(e.p, `variable ${v.name} might not have been initialized`, 'hintInit'); }
      v.c = undefined;
      return { t: v.t, get: v.js, set: (x) => `${v.js}=${x}`, pre: '' };
    }
    const r = this.expr(e), f = r.v as Field | undefined;
    if (r.t.k === 'any') return { t: ANY, get: 'null', set: (x) => x, pre: '' };
    if (!f) this.fail(e.p, 'cannot assign a value to final variable length');
    const early = f!.owner === this.c && !f!.init && (this.f === null || this.f.name === '<init>');
    if (f!.final && !early) this.fail(e.p, `cannot assign a value to final variable ${f!.name}`);
    if (e.k === 'field' && !f!.stat) {
      const x = this.temp(), cut = r.s.lastIndexOf('.');
      return { t: r.t, pre: `${x}=${r.s.slice(0, cut)},`, get: `${x}${r.s.slice(cut)}`, set: (w) => `${x}${r.s.slice(cut)}=${w}` };
    }
    const s = f!.stat ? `${this.klass(f!.owner)}.${fjs(f!)}` : r.s;
    return { t: r.t, get: s, set: (w) => `${s}=${w}`, pre: '' };
  }
  private assign(e: Expr & { k: 'assign' }): R {
    const v = e.a.k === 'name' ? this.local(e.a.name) : undefined;
    if (e.op === '=') {
      const left = this.place(e.a, true), r = this.expr(e.b, left.t), code = this.conv(r, left.t, e.b.p);
      if (v) this.open?.delete(v);
      return { s: `(${left.pre}${left.set(code)})`, t: left.t };
    }
    const left = this.place(e.a, false), b = this.expr(e.b), op = e.op.slice(0, -1);
    const r = this.apply(op, { s: left.get, t: left.t }, b, e.p, e.a, e.b);
    // a += b means a = (type of a)(a + b)
    const p = unboxed(left.t), q_ = unboxed(r.t);
    let code: string;
    if (left.t.k === 'p' && r.t.k === 'p') { if ((p === 'boolean') !== (q_ === 'boolean')) this.convFail(r.t, left.t, e.p); code = narrow(r.s, r.t.n, left.t.n); } else code = this.conv(r, left.t, e.p);
    return { s: `(${left.pre}${left.set(code)})`, t: left.t };
  }
  private stepCode(e: Expr & { k: 'step' }, unused: boolean): R {
    const left = this.place(e.e, false), p = unboxed(left.t);
    if (left.t.k === 'any') return { s: 'null', t: ANY };
    if (!num(p)) this.fail(e.p, `bad operand type ${show(left.t)} for unary operator '${e.op}'`, 'hintTypes');
    const n = p as Prim, w = promote(n, 'int'), boxed = left.t.k !== 'p', read = boxed ? `$.un(${left.get})` : left.get;
    const wrap = (s: string) => (boxed ? `$.box(${q((left.t as Ty & { k: 'c' }).c.name)},${s})` : s);
    if (e.pre || unused) return { s: `(${left.pre}${left.set(wrap(narrow(arith(e.op[0]!, read, '1', w), w, n)))})`, t: left.t };
    const old = this.temp();
    return { s: `(${left.pre}${old}=${read},${left.set(wrap(narrow(arith(e.op[0]!, old, '1', w), w, n)))},${wrap(old)})`, t: left.t };
  }
}

interface Picked { f: Fun; s: string; ret: Ty }

// ---- small helpers ----

const q = (s: string) => JSON.stringify(s);
const fjs = (f: Field) => (f.owner.user ? `f$${f.name}` : f.name);
const dims = (t: Ty, n: number): Ty => { for (let i = 0; i < n; i++) t = { k: 'a', e: t }; return t; };
const erase = (t: Ty): Ty => (t.k === 'v' ? t.up ?? OBJECT() : t.k === 'a' ? { k: 'a', e: erase(t.e) } : t.k === 'c' && t.args.length ? { ...t, args: [] } : t);
const sig = (params: Ty[]) => params.map((t) => show(erase(t)).replaceAll('[]', '$a').replaceAll('.', '$')).join('$');
const zero = (t: Ty) => (t.k !== 'p' ? 'null' : t.n === 'boolean' ? 'false' : '0');
const promote = (a: Prim, b: Prim): Prim => { const i = Math.max(RANK.indexOf(a), RANK.indexOf(b), 3); return RANK[i]!; };
const checked = (t: Ty) => !!as(t, 'java.lang.Throwable') && !as(t, 'java.lang.RuntimeException') && !as(t, 'java.lang.Error');
const fits = (v: number, p: Prim) => Number.isInteger(v) && (p === 'byte' ? v >= -128 && v <= 127 : p === 'short' ? v >= -32768 && v <= 32767 : p === 'char' ? v >= 0 && v <= 65535 : p === 'int');
/** May a value of one type turn out to be of the other? */
function related(a: Ty, b: Ty): boolean {
  if (sub(a, b) || sub(b, a)) return true;
  if (a.k === 'v' || b.k === 'v') return true;
  return a.k === 'c' && b.k === 'c' && ((a.c.kind === 'interface' && !b.c.final) || (b.c.kind === 'interface' && !a.c.final) || a.c.bin === b.c.bin);
}
function infer(want: Ty, got: Ty, free: Set<string>, m: Map<string, Ty>) {
  if (want.k === 'v') { if (free.has(want.n) && !m.has(want.n) && got.k !== 'null') m.set(want.n, got.k === 'p' ? boxOf(got.n) : got); return; }
  if (want.k === 'a' && got.k === 'a') infer(want.e, got.e, free, m);
  if (want.k === 'c' && want.args.length && (got.k === 'c' || got.k === 'v')) { const s = as(got, want.c.bin); s?.args.forEach((a, i) => infer(want.args[i]!, a, free, m)); }
}
function narrow(s: string, from: Prim, to: Prim): string {
  if (from === to || (widens(from, to) && to !== 'float')) return s;
  switch (to) {
    case 'float': return `Math.fround(${s})`;
    case 'int': return from === 'long' ? `$.low(${s})` : `$.toInt(${s})`;
    case 'long': return `$.toLong(${s})`;
    case 'char': return `(${narrow(s, from, 'int')}&65535)`;
    case 'short': return `(${narrow(s, from, 'int')}<<16>>16)`;
    case 'byte': return `(${narrow(s, from, 'int')}<<24>>24)`;
    default: return s;
  }
}
function arith(op: string, x: string, y: string, t: Prim): string {
  if (t === 'int') return op === '*' ? `Math.imul(${x},${y})` : op === '/' ? `$.div(${x},${y})` : op === '%' ? `$.mod(${x},${y})` : `(${x}${op}${y}|0)`;
  if (t === 'long') return op === '/' ? `$.longDiv(${x},${y})` : op === '%' ? `$.mod(${x},${y})` : `(${x}${op}${y})`;
  return t === 'float' ? `Math.fround(${x}${op}${y})` : `(${x}${op}${y})`;
}
function calc(op: string, a: number, b: number, t: Prim): number | undefined {
  if (integral(t) && b === 0 && (op === '/' || op === '%')) return undefined;
  const v = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? (t === 'int' ? Math.imul(a, b) : a * b) : op === '/' ? a / b : a % b;
  return t === 'int' ? Math.trunc(v) | 0 : t === 'long' ? Math.trunc(v) : t === 'float' ? Math.fround(v) : v;
}
function fold(c: Const, t: Ty): Const {
  if (typeof c !== 'number' || t.k !== 'p') return c;
  const whole = (v: number, lo: number, hi: number) => (Number.isNaN(v) ? 0 : Math.trunc(Math.min(hi, Math.max(lo, v))));
  const int = whole(c, -2147483648, 2147483647);
  return t.n === 'int' ? int : t.n === 'byte' ? (int << 24) >> 24 : t.n === 'short' ? (int << 16) >> 16 : t.n === 'char' ? int & 65535 : t.n === 'float' ? Math.fround(c) : t.n === 'long' ? Math.trunc(c) : c;
}
