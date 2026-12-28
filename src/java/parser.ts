/** Tokens → syntax tree. Java 8 as OnBot Java accepts it, without lambdas and anonymous classes. */
import type { Annotation, Case, ClassDecl, Declarator, Expr, Method, Modifiers, Param, Stmt, TypeParam, TypeRef, Unit } from './ast';
import { CompileError, lex, type Hint, type Token } from './lexer';

export const PRIMITIVES = new Set(['boolean', 'byte', 'short', 'char', 'int', 'long', 'float', 'double']);
const MODIFIERS = new Set(['public', 'private', 'protected', 'static', 'final', 'abstract', 'volatile', 'transient', 'synchronized', 'native', 'strictfp', 'default']);
const KEYWORDS = new Set([...PRIMITIVES, ...MODIFIERS, 'class', 'interface', 'enum', 'extends', 'implements', 'if', 'else', 'while', 'do', 'for', 'return', 'break', 'continue', 'switch', 'case', 'throw', 'throws', 'try', 'catch', 'finally', 'new', 'this', 'super', 'instanceof', 'void', 'import', 'package', 'assert', 'true', 'false', 'null', 'const', 'goto']);
const LEVELS: string[][] = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>=', 'instanceof'], ['<<', '>>', '>>>'], ['+', '-'], ['*', '/', '%']];
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=']);

/** `stub`: declarations as printed by javap, without bodies and parameter names. */
export function parse(src: string, stub = false): Unit { return new Parser(lex(src), stub).unit(); }

class Parser {
  private i = 0;
  constructor(private readonly toks: Token[], private readonly stub: boolean) {}

  private get t() { return this.toks[this.i]!; }
  private look(n: number) { return this.toks[Math.min(this.toks.length - 1, this.i + n)]!; }
  private is(text: string, n = 0) { const t = this.look(n); return t.text === text && (t.kind === 'op' || t.kind === 'word'); }
  private next() { return this.toks[this.i++]!; }
  private eat(text: string): boolean { if (!this.is(text)) return false; this.i++; return true; }
  private fail(message: string, hint?: Hint, t = this.t): never { throw new CompileError(t.line, t.col, message, hint); }
  private ended(): never { return this.fail('reached end of file while parsing', 'hintBracket', this.toks[Math.max(0, this.toks.length - 2)]); }
  /** Like javac, a missing ; ) ] is reported at the end of the token before it. */
  private need(text: string): Token {
    if (this.is(text)) return this.next();
    if (text === ';' && this.is('->')) this.fail('lambda expressions do not run in this simulator', 'hintLambda');
    if (this.t.kind === 'end') this.ended();
    const before = this.toks[Math.max(0, this.i - 1)]!;
    throw new CompileError(before.line, before.col + before.text.length, `'${text}' expected`, text === ';' ? 'hintSemicolon' : 'hintBracket');
  }
  private word(): Token { if (this.t.kind !== 'word' || KEYWORDS.has(this.t.text)) this.fail('<identifier> expected', 'hintBracket'); return this.next(); }
  private isWord(n = 0) { const t = this.look(n); return t.kind === 'word' && !KEYWORDS.has(t.text); }

  unit(): Unit {
    const u: Unit = { imports: [], classes: [] };
    // Several files pasted one after the other: package and import may come again.
    while (this.t.kind !== 'end') {
      if (this.eat('package')) { this.path(); this.need(';'); continue; }
      if (this.is('import')) {
        const p = this.next(), stat = this.eat('static');
        let name = this.word().text, all = false;
        while (this.eat('.')) { if (this.eat('*')) { all = true; break; } name += `.${this.word().text}`; }
        this.need(';');
        u.imports.push({ p, name, all, stat });
        continue;
      }
      if (this.eat(';')) continue;
      const mods = this.modifiers();
      if (!this.is('class') && !this.is('interface') && !this.is('enum')) this.fail('class, interface, or enum expected', 'hintBracket');
      u.classes.push(this.classDecl(mods));
    }
    return u;
  }
  private path() { let s = this.word().text; while (this.eat('.')) s += `.${this.word().text}`; return s; }

  private modifiers(): Modifiers {
    const set = new Set<string>(), notes: Annotation[] = [];
    for (;;) {
      if (this.is('@') && !this.is('interface', 1)) {
        const p = this.next(), name = this.path(), args: Annotation['args'] = {};
        if (this.eat('(')) {
          while (!this.is(')')) {
            const key = this.isWord() && this.is('=', 1) ? (this.i += 2, this.look(-2).text) : 'value';
            args[key] = this.is('{') ? this.arrayInit() : this.ternary();
            if (!this.eat(',')) break;
          }
          this.need(')');
        }
        notes.push({ p, name, args });
      } else if (this.t.kind === 'word' && MODIFIERS.has(this.t.text) && !(this.is('default') && this.is(':', 1))) set.add(this.next().text);
      else return { set, notes };
    }
  }

  private typeParams(): TypeParam[] {
    const out: TypeParam[] = [];
    if (!this.eat('<')) return out;
    do { const name = this.word().text; let bound: TypeRef | undefined; if (this.eat('extends')) { bound = this.type(); while (this.eat('&')) this.type(); } out.push({ name, bound }); } while (this.eat(','));
    this.need('>');
    return out;
  }
  private typeList(): TypeRef[] { const out = [this.type()]; while (this.eat(',')) out.push(this.type()); return out; }

  type(): TypeRef {
    const p = this.t;
    let r: TypeRef;
    if (this.eat('?')) {
      if (this.eat('extends')) return { ...this.type(), wild: 'extends' };
      if (this.eat('super')) return { ...this.type(), wild: 'super' };
      return { p, name: 'java.lang.Object', dims: 0, wild: 'any' };
    }
    if (PRIMITIVES.has(p.text) || p.text === 'void') { this.i++; r = { p, name: p.text, dims: 0 }; }
    else {
      let name = this.word().text, args: TypeRef[] | undefined, diamond = false;
      for (;;) {
        if (this.is('<')) { this.i++; if (this.eat('>')) diamond = true; else { args = this.typeList(); this.need('>'); } }
        if (this.is('.') && this.isWord(1)) { this.i++; name += `.${this.word().text}`; } else break;
      }
      r = { p, name, args, dims: 0, diamond };
    }
    while (this.is('[') && this.is(']', 1)) { this.i += 2; r.dims++; }
    return r;
  }
  /** Is there a type here, followed by a name? Then a variable is declared. */
  private declares(): boolean {
    if (PRIMITIVES.has(this.t.text)) return !this.is('.', 1) && !(this.is('[', 1) && this.is(']', 2) && this.is('.', 3));
    if (!this.isWord()) return false;
    const from = this.i;
    try { this.type(); return this.isWord(); } catch { return false; } finally { this.i = from; }
  }

  private classDecl(mods: Modifiers): ClassDecl {
    const kind = this.next().text as ClassDecl['kind'];
    const p = this.t, name = this.stub ? this.path() : this.word().text;
    const c: ClassDecl = { p, mods, kind, name, tparams: this.typeParams(), ext: [], impl: [], constants: [], fields: [], methods: [], inner: [] };
    if (this.eat('extends')) c.ext = this.typeList();
    if (this.eat('implements')) c.impl = this.typeList();
    this.need('{');
    if (kind === 'enum' && !this.stub) {
      while (this.isWord()) {
        const n = this.word(), args = this.is('(') ? this.args() : [];
        if (this.is('{')) this.fail('enum constants with their own body do not run in this simulator', 'hintNotHere');
        c.constants.push({ p: n, name: n.text, args });
        if (!this.eat(',')) break;
      }
      if (!this.is('}')) this.need(';');
    }
    while (!this.eat('}')) {
      if (this.t.kind === 'end') this.ended();
      if (this.eat(';')) continue;
      this.member(c);
    }
    return c;
  }
  private member(c: ClassDecl) {
    const mods = this.modifiers(), p = this.t;
    if (this.is('{')) { c.fields.push({ p, stat: mods.set.has('static'), block: this.block() }); return; }
    if (this.is('class') || this.is('interface') || this.is('enum')) { c.inner.push(this.classDecl(mods)); return; }
    if (this.is('@')) this.fail('annotation types do not run in this simulator', 'hintNotHere');
    const tparams = this.typeParams();
    // constructor
    const long = this.stub && this.isWord() ? this.peekPath() : null;
    if (long === c.name) { this.path(); c.methods.push(this.rest(p, mods, tparams, null, '<init>')); return; }
    if (!this.stub && this.isWord() && this.is('(', 1)) {
      if (this.t.text !== c.name) this.fail('invalid method declaration; return type required', 'hintBracket');
      this.i++; c.methods.push(this.rest(p, mods, tparams, null, '<init>')); return;
    }
    if (this.t.kind !== 'word' || (KEYWORDS.has(this.t.text) && !PRIMITIVES.has(this.t.text) && this.t.text !== 'void')) this.fail('illegal start of type', 'hintBracket');
    const type = this.type(), n = this.word();
    if (this.is('(')) { c.methods.push(this.rest(n, mods, tparams, type, n.text)); return; }
    this.i--;
    const vars = this.declarators();
    this.need(';');
    c.fields.push({ p, mods, type, vars });
  }
  private peekPath() { const from = this.i, s = this.path(); const call = this.is('('); this.i = from; return call ? s : null; }
  private rest(p: Token, mods: Modifiers, tparams: TypeParam[], ret: TypeRef | null, name: string): Method {
    this.need('(');
    const params: Param[] = [];
    let varargs = false;
    while (!this.is(')')) {
      this.modifiers();
      const type = this.type();
      if (this.eat('...')) { varargs = true; type.dims++; }
      const q = this.stub ? this.t : this.word();
      while (this.is('[')) { this.i++; this.need(']'); type.dims++; }
      params.push({ p: q, type, name: q.text });
      if (!this.eat(',')) break;
    }
    this.need(')');
    const throws = this.eat('throws') ? this.typeList() : [];
    if (this.is('{')) return { p, mods, tparams, ret, name, params, varargs, throws, body: this.block() };
    this.need(';');
    return { p, mods, tparams, ret, name, params, varargs, throws, body: null };
  }
  private declarators(): Declarator[] {
    const out: Declarator[] = [];
    do {
      const n = this.word(), d: Declarator = { p: n, name: n.text, dims: 0 };
      while (this.is('[') && this.is(']', 1)) { this.i += 2; d.dims++; }
      if (this.eat('=')) d.init = this.is('{') ? this.arrayInit() : this.expr();
      out.push(d);
    } while (this.eat(','));
    return out;
  }

  // ---- statements ----

  private block(): Stmt {
    const p = this.need('{'), body: Stmt[] = [];
    while (!this.is('}')) { if (this.t.kind === 'end') this.ended(); body.push(this.statement()); }
    return { p, k: 'block', body, end: this.next() };
  }
  private condition(): Expr { this.need('('); const e = this.expr(); this.need(')'); return e; }
  private local(): Stmt {
    const p = this.t, final = this.modifiers().set.has('final'), type = this.type();
    return { p, k: 'local', type, vars: this.declarators(), final };
  }
  private statement(): Stmt {
    const p = this.t;
    if (p.kind === 'word') switch (p.text) {
      case 'if': { this.i++; const c = this.condition(), a = this.inner(); return { p, k: 'if', c, a, b: this.eat('else') ? this.inner() : undefined }; }
      case 'while': { this.i++; return { p, k: 'while', c: this.condition(), body: this.inner() }; }
      case 'do': { this.i++; const body = this.inner(); this.need('while'); const c = this.condition(); this.need(';'); return { p, k: 'do', c, body }; }
      case 'for': return this.forLoop();
      case 'return': { this.i++; const e = this.is(';') ? undefined : this.expr(); this.need(';'); return { p, k: 'return', e }; }
      case 'break': case 'continue': { this.i++; const label = this.isWord() ? this.next().text : undefined; this.need(';'); return { p, k: p.text, label }; }
      case 'switch': return this.switchStmt();
      case 'throw': { this.i++; const e = this.expr(); this.need(';'); return { p, k: 'throw', e }; }
      case 'try': return this.tryStmt();
      case 'synchronized': this.i++; this.condition(); return this.block();
      case 'assert': this.i++; this.expr(); if (this.eat(':')) this.expr(); this.need(';'); return { p, k: 'empty' };
      case 'else': return this.fail("'else' without 'if'", 'hintBracket');
      case 'case': case 'default': return this.fail(`orphaned ${p.text}`, 'hintBracket');
      case 'catch': case 'finally': return this.fail(`'${p.text}' without 'try'`, 'hintBracket');
      case 'class': case 'interface': case 'enum': return this.fail('a class inside a method does not run in this simulator', 'hintNotHere');
      case 'var': if (this.isWord(1) && this.is('=', 2)) this.fail("'var' needs Java 10; the robot uses Java 8", 'hintNewJava'); break;
      case 'this': case 'super': if (this.is('(', 1)) { this.i++; const args = this.args(); this.need(';'); return { p, k: 'ctor', which: p.text, args }; }
    }
    if (this.is('{')) return this.block();
    if (this.eat(';')) return { p, k: 'empty' };
    if (this.isWord() && this.is(':', 1)) { this.i += 2; return { p, k: 'label', label: p.text, body: this.statement() }; }
    if (this.is('final') || this.is('@') || this.declares()) { const s = this.local(); this.need(';'); return s; }
    if (p.kind === 'word' && MODIFIERS.has(p.text)) this.fail('illegal start of expression', 'hintBracket');
    const e = this.expr();
    if (!['assign', 'step', 'call', 'new'].includes(e.k)) this.fail('not a statement', 'hintBracket', e.p);
    this.need(';');
    return { p, k: 'expr', e };
  }
  /** Body of an if or a loop: no declaration directly there. */
  private inner(): Stmt { if (!this.is('{') && this.declares() && !this.is('final')) this.fail('variable declaration not allowed here', 'hintBracket'); return this.statement(); }
  private forLoop(): Stmt {
    const p = this.next();
    this.need('(');
    let init: Stmt[] = [];
    if (this.is('final') || this.declares()) {
      const from = this.i, final = this.modifiers().set.has('final');
      void final;
      const type = this.type(), n = this.word();
      if (this.eat(':')) { const of = this.expr(); this.need(')'); return { p, k: 'each', type, v: { p: n, name: n.text, dims: 0 }, of, body: this.inner() }; }
      this.i = from;
      init = [this.local()];
    } else if (!this.is(';')) do { const e = this.expr(); init.push({ p: e.p, k: 'expr', e }); } while (this.eat(','));
    this.need(';');
    const c = this.is(';') ? undefined : this.expr();
    this.need(';');
    const step: Expr[] = [];
    if (!this.is(')')) do step.push(this.expr()); while (this.eat(','));
    this.need(')');
    return { p, k: 'for', init, c, step, body: this.inner() };
  }
  private switchStmt(): Stmt {
    const p = this.next(), e = this.condition(), cases: Case[] = [];
    this.need('{');
    while (!this.is('}')) {
      const q = this.t, labels: (Expr | null)[] = [];
      if (!this.is('case') && !this.is('default')) this.need('case');
      while (this.is('case') || this.is('default')) {
        if (this.next().text === 'case') labels.push(this.ternary()); else labels.push(null);
        if (this.is('->') || this.is(',')) this.fail('this form of switch needs Java 14; the robot uses Java 8', 'hintNewJava');
        this.need(':');
      }
      const body: Stmt[] = [];
      while (!this.is('case') && !this.is('default') && !this.is('}')) { if (this.t.kind === 'end') this.ended(); body.push(this.statement()); }
      cases.push({ p: q, labels, body });
    }
    return { p, k: 'switch', e, cases, end: this.next() };
  }
  private tryStmt(): Stmt {
    const p = this.next();
    if (this.is('(')) this.fail('try with resources does not run in this simulator', 'hintNotHere');
    const body = this.block(), catches: Extract<Stmt, { k: 'try' }>['catches'] = [];
    while (this.is('catch')) {
      const q = this.next();
      this.need('('); this.modifiers();
      const types = [this.type()];
      while (this.eat('|')) types.push(this.type());
      const name = this.word().text;
      this.need(')');
      catches.push({ p: q, types, name, body: this.block() });
    }
    const fin = this.eat('finally') ? this.block() : undefined;
    if (!catches.length && !fin) this.fail("'try' without 'catch', 'finally' or resource declarations", 'hintBracket', p);
    return { p, k: 'try', body, catches, fin };
  }

  // ---- expressions ----

  private args(): Expr[] {
    this.need('(');
    const out: Expr[] = [];
    if (!this.is(')')) do out.push(this.expr()); while (this.eat(','));
    this.need(')');
    return out;
  }
  private arrayInit(): Expr {
    const p = this.need('{'), items: Expr[] = [];
    while (!this.is('}')) { items.push(this.is('{') ? this.arrayInit() : this.expr()); if (!this.eat(',')) break; }
    this.need('}');
    return { p, k: 'array', items };
  }
  /** Operator here; > signs that stand together count as one. */
  private op(): { text: string; n: number } {
    if (!this.is('>')) return { text: this.t.kind === 'op' || this.t.text === 'instanceof' ? this.t.text : '', n: 1 };
    let text = '>', n = 1;
    while (n < 3 && this.is('>', n) && this.look(n).at === this.look(n - 1).end) { text += '>'; n++; }
    const e = this.look(n);
    if (e.at === this.look(n - 1).end && e.text === '=') return { text: `${text}=`, n: n + 1 };
    if (e.at === this.look(n - 1).end && e.text === '==') return { text: `${text}=`, n: n + 1 };
    return { text, n };
  }
  expr(): Expr {
    const a = this.ternary(), { text, n } = this.op();
    if (this.is('->')) this.fail('lambda expressions do not run in this simulator', 'hintLambda');
    if (!ASSIGN.has(text)) return a;
    const p = this.t;
    this.i += n;
    return { p, k: 'assign', op: text, a, b: this.expr() };
  }
  private ternary(): Expr {
    const c = this.binary(0);
    if (!this.is('?')) return c;
    const p = this.next(), a = this.ternaryOrAssign();
    this.need(':');
    return { p, k: 'cond', c, a, b: this.ternary() };
  }
  private ternaryOrAssign() { return this.expr(); }
  private binary(level: number): Expr {
    if (level === LEVELS.length) return this.unary();
    let a = this.binary(level + 1);
    for (;;) {
      const { text, n } = this.op();
      if (!LEVELS[level]!.includes(text)) return a;
      const p = this.t;
      this.i += n;
      if (text === 'instanceof') { const type = this.type(); if (this.isWord()) this.fail('this form of instanceof needs Java 16; the robot uses Java 8', 'hintNewJava'); a = { p, k: 'is', e: a, type }; } else a = { p, k: 'binary', op: text, a, b: this.binary(level + 1) };
    }
  }
  private unary(): Expr {
    const p = this.t;
    if (p.kind === 'op') {
      if (p.text === '-' && this.look(1).kind === 'int' && this.look(1).value === 2147483648) { this.i += 2; return { p, k: 'lit', t: 'int', v: -2147483648 }; }
      if (['+', '-', '!', '~'].includes(p.text)) { this.i++; return { p, k: 'unary', op: p.text, e: this.unary() }; }
      if (p.text === '++' || p.text === '--') { this.i++; return { p, k: 'step', op: p.text, pre: true, e: this.unary() }; }
      if (p.text === '(') {
        const cast = this.cast();
        if (cast) return cast;
      }
    }
    let e = this.postfix(this.primary());
    while (this.is('++') || this.is('--')) e = { p: this.t, k: 'step', op: this.next().text as '++', pre: false, e };
    return e;
  }
  private cast(): Expr | null {
    const from = this.i, p = this.next();
    if (this.is(')') && this.is('->', 1)) this.fail('lambda expressions do not run in this simulator', 'hintLambda');
    try {
      if (PRIMITIVES.has(this.t.text)) { const type = this.type(); if (this.eat(')')) return { p, k: 'cast', type, e: this.unary() }; }
      else if (this.isWord()) {
        const type = this.type();
        if (this.eat(')')) {
          const t = this.t;
          if (this.is('->')) this.fail('lambda expressions do not run in this simulator', 'hintLambda');
          if (['string', 'char', 'int', 'long', 'float', 'double'].includes(t.kind) || this.isWord() || ['(', '!', '~'].includes(t.text) || ['this', 'super', 'new', 'true', 'false', 'null'].includes(t.text)) return { p, k: 'cast', type, e: this.unary() };
        }
      }
    } catch (e) { if (e instanceof CompileError && e.hint !== 'hintBracket') throw e; }
    this.i = from;
    return null;
  }
  private primary(): Expr {
    const p = this.t;
    switch (p.kind) {
      case 'int': if (p.value === 2147483648) this.fail('integer number too large'); this.i++; return { p, k: 'lit', t: 'int', v: p.value! };
      case 'long': case 'float': case 'double': case 'char': this.i++; return { p, k: 'lit', t: p.kind, v: p.value! };
      case 'string': this.i++; return { p, k: 'lit', t: 'String', v: p.value! };
      case 'op': if (this.eat('(')) { const e = this.expr(); this.need(')'); return e; } break;
      case 'word':
        switch (p.text) {
          case 'true': case 'false': this.i++; return { p, k: 'lit', t: 'boolean', v: p.text === 'true' };
          case 'null': this.i++; return { p, k: 'lit', t: 'null', v: null };
          case 'this': this.i++; return { p, k: 'this' };
          case 'super': this.i++; if (!this.is('.')) this.need('.'); return { p, k: 'super' };
          case 'new': return this.creator();
          case 'switch': this.fail('switch as a value needs Java 14; the robot uses Java 8', 'hintNewJava');
        }
        if (PRIMITIVES.has(p.text) || p.text === 'void') { const type = this.type(); this.need('.'); this.need('class'); return { p, k: 'class', type }; }
        if (this.isWord()) {
          if (this.is('->', 1)) this.fail('lambda expressions do not run in this simulator', 'hintLambda');
          this.i++;
          if (this.is('(')) return { p, k: 'call', on: null, name: p.text, args: this.args() };
          return { p, k: 'name', name: p.text };
        }
    }
    if (p.kind === 'end') this.ended();
    return this.fail('illegal start of expression', 'hintBracket');
  }
  private creator(): Expr {
    const p = this.next(), from = this.t;
    // type() would swallow the empty [] of new int[]{…}
    const type = this.type();
    if (type.dims) { if (!this.is('{')) this.fail('array dimension missing', 'hintBracket'); return { p, k: 'newArray', type, sizes: [], init: this.arrayInit() }; }
    if (this.is('[')) {
      const sizes: Expr[] = [];
      while (this.is('[')) { this.i++; type.dims++; if (this.eat(']')) continue; sizes.push(this.expr()); this.need(']'); }
      return { p, k: 'newArray', type, sizes };
    }
    if (!this.is('(')) this.fail("'(' or '[' expected", 'hintBracket');
    const args = this.args();
    if (this.is('{')) this.fail('anonymous classes do not run in this simulator', 'hintLambda', from);
    return { p, k: 'new', type, args };
  }
  private postfix(e: Expr): Expr {
    for (;;) {
      const p = this.t;
      if (this.eat('.')) {
        if (this.eat('class')) { const name = pathOf(e); if (!name) this.fail('<identifier> expected'); e = { p, k: 'class', type: { p: e.p, name: name!, dims: 0 } }; continue; }
        if (this.eat('this')) { e = { p, k: 'this', of: pathOf(e) ?? undefined }; continue; }
        if (this.is('new')) { const c = this.creator(); if (c.k === 'new') c.outer = e; e = c; continue; }
        if (this.is('<')) { this.i++; this.typeList(); this.need('>'); }
        const n = this.word();
        e = this.is('(') ? { p: n, k: 'call', on: e, name: n.text, args: this.args() } : { p: n, k: 'field', on: e, name: n.text };
      } else if (this.is('[')) {
        if (this.is(']', 1)) { const name = pathOf(e); this.i += 2; let dims = 1; while (this.is('[')) { this.i++; this.need(']'); dims++; } this.need('.'); this.need('class'); e = { p, k: 'class', type: { p: e.p, name: name ?? '', dims } }; continue; }
        this.i++; const at = this.expr(); this.need(']'); e = { p, k: 'index', on: e, at };
      } else if (this.is('::')) this.fail('method references do not run in this simulator', 'hintLambda');
      else return e;
    }
  }
}
/** a.b.c as text, if it is only names. */
export function pathOf(e: Expr): string | null {
  if (e.k === 'name') return e.name;
  if (e.k === 'field') { const a = pathOf(e.on); return a === null ? null : `${a}.${e.name}`; }
  return null;
}
