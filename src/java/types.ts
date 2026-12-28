/** Classes and types: those of the SDK (from javap declarations) and those of the pasted program. */
import type { ClassDecl, Expr, Method, Stmt, TypeRef } from './ast';
import type { Token } from './lexer';
import { parse, PRIMITIVES } from './parser';
import jdkText from './jdk.txt?raw';
import sdkText from './sdk.txt?raw';
import sdkNames from './sdkNames.txt?raw';

export type Prim = 'boolean' | 'byte' | 'short' | 'char' | 'int' | 'long' | 'float' | 'double';
export type Ty =
  | { k: 'p'; n: Prim }
  | { k: 'c'; c: Cls; args: Ty[]; wild?: boolean; diamond?: boolean }
  | { k: 'a'; e: Ty }
  | { k: 'v'; n: string; up: Ty | null; wild?: boolean }
  | { k: 'null' } | { k: 'any' } | { k: 'void' };
export const prim = (n: Prim): Ty => ({ k: 'p', n });
export const ANY: Ty = { k: 'any' }, NULL: Ty = { k: 'null' }, VOID: Ty = { k: 'void' };

export interface Fun {
  name: string; owner: Cls; params: Ty[]; varargs: boolean; ret: Ty; tparams: string[]; throws: Ty[];
  stat: boolean; final: boolean; abstract: boolean; priv: boolean; pub: boolean;
  /** Name in the generated code; only for the user's own methods. */
  js: string; decl?: Method;
}
export interface Field { name: string; owner: Cls; type: Ty; stat: boolean; final: boolean; priv: boolean; value?: number | string | boolean; init?: Expr; p?: Token }
export interface Cls {
  /** With $ between outer and inner class. */
  bin: string; name: string; kind: 'class' | 'interface' | 'enum'; user: boolean; abstract: boolean; final: boolean; stat: boolean;
  /** Known only by name. */
  opaque?: boolean;
  outer: Cls | null; tparams: string[]; sup: Ty | null; ifs: Ty[]; fields: Map<string, Field>; funs: Fun[]; ctors: Fun[]; inner: Map<string, Cls>;
  decl?: ClassDecl; blocks?: Stmt[];
}

export const simple = (bin: string) => bin.slice(Math.max(bin.lastIndexOf('.'), bin.lastIndexOf('$')) + 1);
/** SDK classes that are not simulated: simple name → package. */
export const elsewhere = new Map<string, string>(sdkNames.trim().split('\n').flatMap((row) => { const [pack, ...names] = row.trim().split(' '); return names.map((n): [string, string] => [n, pack!]); }));

const decls = new Map<string, ClassDecl>();
const built = new Map<string, Cls>();

/** Library class by its binary name, or undefined. */
export function lib(bin: string): Cls | undefined {
  if (!decls.size) for (const text of [jdkText, sdkText]) for (const c of parse(text, true).classes) decls.set(c.name, c);
  const have = built.get(bin);
  if (have) return have;
  const d = decls.get(bin);
  return d && build(bin, d);
}
export const libNames = (): string[] => { lib('java.lang.Object'); return [...decls.keys()]; };
const opaque = (bin: string): Cls => {
  let c = built.get(bin);
  if (!c) { c = { ...blank(bin), opaque: true }; built.set(bin, c); }
  return c;
};
const blank = (bin: string): Cls => ({ bin, name: simple(bin), kind: 'class', user: false, abstract: false, final: false, stat: true, outer: null, tparams: [], sup: null, ifs: [], fields: new Map(), funs: [], ctors: [], inner: new Map() });

function build(bin: string, d: ClassDecl): Cls {
  const c: Cls = { ...blank(bin), kind: d.kind, abstract: d.mods.set.has('abstract') || d.kind === 'interface', final: d.mods.set.has('final'), tparams: d.tparams.map((t) => t.name) };
  built.set(bin, c);
  const ty = (r: TypeRef, vars: Map<string, Ty | null>): Ty => {
    const own = vars.has(r.name) ? ({ k: 'v', n: r.name, up: vars.get(r.name)! } as Ty) : PRIMITIVES.has(r.name) ? prim(r.name as Prim) : r.name === 'void' ? VOID
      : { k: 'c', c: lib(r.name) ?? opaque(r.name), args: (r.args ?? []).map((a) => ty(a, vars)) } as Ty;
    let t: Ty = r.wild && (own.k === 'c' || own.k === 'v') ? { ...own, wild: true } : own;
    for (let i = 0; i < r.dims; i++) t = { k: 'a', e: t };
    return t;
  };
  const vars = new Map<string, Ty | null>();
  for (const t of d.tparams) { vars.set(t.name, null); if (t.bound && !t.bound.name.endsWith('Enum')) vars.set(t.name, ty(t.bound, vars)); }
  const sup = d.kind === 'interface' ? undefined : d.ext[0];
  c.sup = bin === 'java.lang.Object' ? null : sup ? ty(sup, vars) : { k: 'c', c: lib('java.lang.Object')!, args: [] };
  c.ifs = (d.kind === 'interface' ? d.ext : d.impl).map((r) => ty(r, vars));
  if (sup?.name === 'java.lang.Enum') c.kind = 'enum';
  for (const f of d.fields) {
    if ('block' in f) continue;
    for (const v of f.vars) c.fields.set(v.name, { name: v.name, owner: c, type: ty(f.type, vars), stat: f.mods.set.has('static') || d.kind === 'interface', final: f.mods.set.has('final'), priv: false, value: constant(v.init) });
  }
  for (const m of d.methods) {
    const local = new Map(vars);
    for (const t of m.tparams) local.set(t.name, null);
    const f: Fun = { name: m.name, owner: c, params: m.params.map((p) => ty(p.type, local)), varargs: m.varargs, ret: m.ret ? ty(m.ret, local) : VOID, tparams: m.tparams.map((t) => t.name), throws: m.throws.map((t) => ty(t, local)),
      stat: m.mods.set.has('static'), final: m.mods.set.has('final'), abstract: m.mods.set.has('abstract'), priv: false, pub: true, js: m.name };
    (m.name === '<init>' ? c.ctors : c.funs).push(f);
  }
  return c;
}
function constant(e: Expr | undefined): number | undefined {
  if (e?.k === 'lit') return e.v as number;
  if (e?.k === 'unary' && e.e.k === 'lit') return -(e.e.v as number);
  return undefined;
}
/** Member class DcMotor.Direction: also looks where it is inherited from. */
export function member(c: Cls, name: string): Cls | undefined {
  return c.inner.get(name) ?? (c.user ? undefined : lib(`${c.bin}$${name}`)) ?? supers(c).map((s) => (s.k === 'c' ? member(s.c, name) : undefined)).find(Boolean);
}
export const supers = (c: Cls): Ty[] => (c.sup ? [c.sup, ...c.ifs] : c.ifs);

export const cls = (bin: string, ...args: Ty[]): Ty => ({ k: 'c', c: lib(bin)!, args });
export const STRING = () => cls('java.lang.String'), OBJECT = () => cls('java.lang.Object');
export const isString = (t: Ty) => t.k === 'c' && t.c.bin === 'java.lang.String';
const BOXES: Record<Prim, string> = { boolean: 'Boolean', byte: 'Byte', short: 'Short', char: 'Character', int: 'Integer', long: 'Long', float: 'Float', double: 'Double' };
export const boxOf = (n: Prim): Ty => cls(`java.lang.${BOXES[n]}`);
export const unboxed = (t: Ty): Prim | null => {
  if (t.k === 'p') return t.n;
  if (t.k !== 'c') return null;
  return (Object.keys(BOXES) as Prim[]).find((n) => t.c.bin === `java.lang.${BOXES[n]}`) ?? null;
};

export function show(t: Ty): string {
  switch (t.k) {
    case 'p': case 'v': return t.n;
    case 'a': return `${show(t.e)}[]`;
    case 'c': return t.c.user || !t.c.bin.includes('$') ? t.c.name + (t.args.length ? `<${t.args.map(show).join(',')}>` : '') : simple(t.c.bin.slice(0, t.c.bin.indexOf('$'))) + t.c.bin.slice(t.c.bin.indexOf('$')).replaceAll('$', '.');
    case 'null': return '<null>';
    case 'void': return 'void';
    case 'any': return '?';
  }
}
/** Replace type variables. */
export function put(t: Ty, m: Map<string, Ty>): Ty {
  if (t.k === 'v') return m.get(t.n) ?? t;
  if (t.k === 'a') return { k: 'a', e: put(t.e, m) };
  if (t.k === 'c' && t.args.length) return { ...t, args: t.args.map((a) => put(a, m)) };
  return t;
}
export const binding = (t: Ty & { k: 'c' }): Map<string, Ty> => new Map(t.c.tparams.map((n, i) => [n, t.args[i] ?? OBJECT()]));
/** The type seen as one of its superclasses or interfaces, or null. */
export function as(t: Ty, bin: string): (Ty & { k: 'c' }) | null {
  if (t.k === 'v') return t.up ? as(t.up, bin) : bin === 'java.lang.Object' ? OBJECT() as Ty & { k: 'c' } : null;
  if (t.k !== 'c') return t.k === 'a' && bin === 'java.lang.Object' ? OBJECT() as Ty & { k: 'c' } : null;
  if (t.c.bin === bin) return t;
  const m = binding(t);
  for (const s of supers(t.c)) { const r = as(put(s, m), bin); if (r) return r; }
  return bin === 'java.lang.Object' ? OBJECT() as Ty & { k: 'c' } : null;
}
export const same = (a: Ty, b: Ty): boolean => a.k === 'any' || b.k === 'any' || show(a) === show(b);

const WIDER: Record<Prim, Prim[]> = {
  boolean: [], byte: ['short', 'int', 'long', 'float', 'double'], short: ['int', 'long', 'float', 'double'], char: ['int', 'long', 'float', 'double'],
  int: ['long', 'float', 'double'], long: ['float', 'double'], float: ['double'], double: [],
};
export const widens = (a: Prim, b: Prim) => a === b || WIDER[a].includes(b);
/** Subclass or same, without boxing. */
export function sub(a: Ty, b: Ty): boolean {
  if (a.k === 'any' || b.k === 'any') return true;
  if (a.k === 'p' || b.k === 'p') return a.k === 'p' && b.k === 'p' && widens(a.n, b.n);
  if (a.k === 'void' || b.k === 'void') return false;
  if (a.k === 'null') return true;
  if (b.k === 'v') return a.k === 'v' && a.n === b.n;
  if (b.k === 'a') return a.k === 'a' && (a.e.k === 'p' || b.e.k === 'p' ? same(a.e, b.e) : sub(a.e, b.e));
  if (b.k !== 'c') return false;
  const s = as(a, b.c.bin);
  if (!s) return false;
  // Raw types, wildcards and <> are taken as they come.
  return !s.args.length || !b.args.length || s.args.every((x, i) => { const y = b.args[i]!; return x.k === 'any' || y.k === 'any' || y.k === 'v' || (y.k === 'c' && y.wild ? sub(x, y) : same(x, y)) || (x.k === 'c' && x.wild === true); });
}
/** All methods of this name, with the type arguments of the receiver filled in; overridden ones left out. */
export function methods(t: Ty, name: string): Fun[] {
  const out: Fun[] = [], seen = new Set<string>();
  const walk = (u: Ty) => {
    if (u.k === 'v') { walk(u.up ?? OBJECT()); return; }
    if (u.k !== 'c') return;
    const m = binding(u), raw = u.c.tparams.length > 0 && !u.args.length;
    if (raw) for (const n of u.c.tparams) m.set(n, ANY);
    for (const f of u.c.funs) {
      if (f.name !== name) continue;
      const g = { ...f, params: f.params.map((p) => put(p, m)), ret: put(f.ret, m) }, key = g.params.map(show).join();
      if (!seen.has(key)) { seen.add(key); out.push(g); }
    }
    for (const s of supers(u.c)) walk(put(s, m));
    if (u.c.kind === 'interface' && !u.c.ifs.length) walk(OBJECT());
  };
  walk(t);
  return out;
}
export function field(c: Cls, name: string): Field | undefined {
  return c.fields.get(name) ?? supers(c).map((s) => (s.k === 'c' ? field(s.c, name) : undefined)).find(Boolean);
}
