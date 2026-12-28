/** What a compiled program needs while it runs: Java's numbers, texts, exceptions and collections. The robot's classes are in sim/sdk.ts. */
import type { Offer } from './compile';
import { lib, libNames, simple, supers } from './types';

export type Gen<T = unknown> = Generator<void, T, void>;
type Any = Record<string, any>; // eslint-disable-line
type Ctor = { new (...a: any[]): any } & Any; // eslint-disable-line

/** A number or character that is used as an object, so that 5.0 and 5 stay different. */
export class Box {
  constructor(readonly k: string, readonly v: number | boolean) {}
  get $c() { return `java.lang.${this.k}`; }
  intValue() { return toInt(Number(this.v)); } longValue() { return toLong(Number(this.v)); } doubleValue() { return Number(this.v); } floatValue() { return Math.fround(Number(this.v)); }
  booleanValue() { return this.v; } charValue() { return this.v; } isNaN() { return Number.isNaN(this.v); }
}
export class JavaError extends Error {
  declare $c: string;
  text: string | null = null;
  cause: unknown = null;
  /** Line of the program. */
  line = 0;
  set(text?: string | JavaError | null, cause?: JavaError | null) { if (text instanceof JavaError) { this.cause = text; this.text = describe(text); } else { this.text = text ?? null; this.cause = cause ?? null; } }
  getMessage() { return this.text; } getLocalizedMessage() { return this.text; } getCause() { return this.cause; } printStackTrace() {}
}
JavaError.prototype.$c = 'java.lang.Throwable';
/** Ends a program from outside. Not a Java exception: no catch of the program sees it. */
export class Stopped extends Error {}
export const describe = (e: JavaError) => `${simple(e.$c)}${e.text === null ? '' : `: ${e.text}`}`;

const errors = new Map<string, Ctor>();
function errorClass(bin: string): Ctor {
  let c = errors.get(bin);
  if (!c) { c = class extends JavaError {} as unknown as Ctor; c.prototype.$c = bin; errors.set(bin, c); }
  return c;
}
export function raise(name: string, text?: string): never { const e = new (errorClass(name.includes('.') ? name : `java.lang.${name}`))() as JavaError; e.set(text); throw e; }

// ---- numbers and texts ----

export const toInt = (v: number) => (v !== v ? 0 : v >= 2147483647 ? 2147483647 : v <= -2147483648 ? -2147483648 : Math.trunc(v));
export const toLong = (v: number) => (v !== v ? 0 : Math.trunc(Math.min(9223372036854775807, Math.max(-9223372036854775808, v))) + 0);
/** Digits as Java writes them: 1.0, 1.0E7, 9.99E-4. */
function decimal(shortest: string, v: number): string {
  const a = Math.abs(v), sign = v < 0 || Object.is(v, -0) ? '-' : '';
  if (v !== v) return 'NaN';
  if (a === Infinity) return `${sign}Infinity`;
  if (a === 0) return `${sign}0.0`;
  const [digits, e] = shortest.split('e') as [string, string], n = Number(e), d = digits.replace('.', '');
  if (a >= 1e-3 && a < 1e7) {
    if (n < 0) return `${sign}0.${'0'.repeat(-n - 1)}${d}`;
    const whole = d.slice(0, n + 1).padEnd(n + 1, '0');
    return `${sign}${whole}.${d.slice(n + 1) || '0'}`;
  }
  return `${sign}${d[0]}.${d.slice(1) || '0'}E${n}`;
}
export const doubleText = (v: number) => decimal(Math.abs(v) === 5e-324 ? '4.9e-324' : Math.abs(v).toExponential(), v);
/** Whole numbers beyond 2^53 are not exact here; the largest one is written as Java does. */
export const longText = (v: number) => (v >= 2 ** 63 ? '9223372036854775807' : BigInt(v).toString());
export function floatText(v: number): string {
  const a = Math.abs(v);
  if (Number.isFinite(a)) for (let n = 0; n < 9; n++) { const s = a.toExponential(n); if (Math.fround(Number(s)) === a) return decimal(s.replace(/\.?0+e/, 'e'), v); }
  return decimal(a.toExponential(), v);
}
/** A generator of the program that is only asked for a value, such as toString(): runs to its end. */
function drain(g: Gen): any { for (;;) { const r = g.next(); if (r.done) return r.value; } } // eslint-disable-line

export function str(o: unknown): string {
  if (o === null || o === undefined) return 'null';
  if (typeof o === 'string') return o;
  if (typeof o === 'number' || typeof o === 'boolean') return String(o);
  if (o instanceof Box) return o.k === 'Double' ? doubleText(o.v as number) : o.k === 'Float' ? floatText(o.v as number) : o.k === 'Character' ? String.fromCharCode(o.v as number) : o.k === 'Long' ? longText(o.v as number) : String(o.v);
  if (o instanceof JavaError) return `${o.$c}${o.text === null ? '' : `: ${o.text}`}`;
  const q = o as Any;
  if (q.toString$) return drain(q.toString$());
  if (q.text$) return q.text$();
  if (Array.isArray(o)) return '[array';
  return `${simple(q.$c ?? 'Object')}@${hash(o).toString(16)}`;
}
const ids = new WeakMap<object, number>();
let nextId = 0x1a2b3c;
export function hash(o: unknown): number {
  if (typeof o === 'string') { let h = 0; for (let i = 0; i < o.length; i++) h = (Math.imul(31, h) + o.charCodeAt(i)) | 0; return h; }
  if (o instanceof Box) return typeof o.v === 'boolean' ? (o.v ? 1231 : 1237) : o.v | 0;
  if ((o as Any).hashCode$) return drain((o as Any).hashCode$());
  let h = ids.get(o as object);
  if (h === undefined) { h = nextId += 7919; ids.set(o as object, h); }
  return h;
}
export function eq(a: unknown, b: unknown): boolean {
  if (a === null) raise('NullPointerException', 'equals() on an object that is null');
  if (a === b) return true;
  if (a instanceof Box) return b instanceof Box && a.k === b.k && Object.is(a.v, b.v);
  const f = (a as Any).equals$Object;
  return f ? drain(f.call(a, b)) : false;
}
function compare(a: unknown, b: unknown): number {
  if (b === null) raise('NullPointerException');
  if (typeof a === 'string') { const s = b as string, n = Math.min(a.length, s.length); for (let i = 0; i < n; i++) if (a[i] !== s[i]) return a.charCodeAt(i) - s.charCodeAt(i); return a.length - s.length; }
  if (a instanceof Box) { const x = Number(a.v), y = Number((b as Box).v); return x < y ? -1 : x > y ? 1 : 0; }
  return (a as Any).ordinal() - (b as Any).ordinal();
}

export function format(f: string, args: readonly unknown[]): string {
  let n = 0;
  return f.replace(/%(\d+\$)?([-#+ 0,(]*)(\d+)?(\.\d+)?([a-zA-Z%])|%/g, (all, pos: string | undefined, flags: string, width: string | undefined, prec: string | undefined, c: string | undefined) => {
    if (!c) raise('java.util.UnknownFormatConversionException', "Conversion = '%'");
    const has = (x: string) => (flags ?? '').includes(x), wide = Number(width ?? 0);
    const pad = (s: string) => (s.length >= wide ? s : has('-') ? s.padEnd(wide) : s.padStart(wide));
    if (c === 'n') return '\n';
    if (c === '%') return pad('%');
    const i = pos ? parseInt(pos, 10) - 1 : n++;
    if (i >= args.length) raise('java.util.MissingFormatArgumentException', `Format specifier '${all}'`);
    const a = args[i], k = a instanceof Box ? a.k : a === null ? 'null' : simple((a as Any).$c ?? (typeof a === 'string' ? 'java.lang.String' : 'Object'));
    const wrong = (): never => raise('java.util.IllegalFormatConversionException', `%${c} != java.lang.${k}`);
    const signed = (digits: string, minus: boolean) => {
      const sign = minus ? '-' : has('+') ? '+' : has(' ') ? ' ' : '';
      return has('0') ? sign + digits.padStart(wide - sign.length, '0') : pad(sign + digits);
    };
    const group = (s: string) => (has(',') ? s.replace(/^\d+/, (w) => w.replace(/\B(?=(\d{3})+$)/g, ',')) : s), low = c!.toLowerCase(), upper = (s: string) => (c === low ? s : s.toUpperCase());
    switch (low) {
      case 's': { const s = str(a); return upper(pad(prec ? s.slice(0, Number(prec.slice(1))) : s)); }
      case 'b': return upper(pad(a instanceof Box && k === 'Boolean' ? String(a.v) : String(a !== null)));
      case 'c': if (a === null) return pad('null'); if (k !== 'Character' && k !== 'Integer') wrong(); return upper(pad(String.fromCharCode((a as Box).v as number)));
      case 'd': { if (a === null) return pad('null'); if (!['Integer', 'Long', 'Short', 'Byte'].includes(k)) wrong(); const v = (a as Box).v as number; return signed(group(longText(Math.abs(v))), v < 0); }
      case 'x': { if (!['Integer', 'Long', 'Short', 'Byte'].includes(k)) wrong(); const v = (a as Box).v as number; return upper(signed((v < 0 ? (k === 'Long' ? BigInt.asUintN(64, BigInt(v)) : BigInt(v >>> 0)) : BigInt(v)).toString(16), false)); }
      case 'f': case 'e': case 'g': {
        if (a === null) return pad('null');
        if (k !== 'Double' && k !== 'Float') wrong();
        const v = (a as Box).v as number, p = prec ? Number(prec.slice(1)) : 6, m = Math.abs(v);
        if (!Number.isFinite(v)) return pad(v !== v ? 'NaN' : v < 0 ? '-Infinity' : has('+') ? '+Infinity' : 'Infinity');
        if (low === 'f') return signed(group(fixed(m, p)), v < 0 || Object.is(v, -0));
        const t = m.toExponential(low === 'g' ? Math.max(0, p - 1) : p).replace(/e([+-])(\d)$/, 'e$10$2');
        return upper(signed(t, v < 0));
      }
      default: return raise('java.util.UnknownFormatConversionException', `Conversion = '${c}'`);
    }
  });
}
/** Like toFixed, but the half goes up, judged by the shortest digits as Java does. */
function fixed(v: number, p: number): string {
  const [d, e] = v.toExponential().split('e') as [string, string], digits = d.replace('.', ''), point = Number(e) + 1;
  const cut = point + p;
  const all = digits.padEnd(Math.max(cut + 1, digits.length), '0');
  let n = cut < 0 ? 0n : BigInt(all.slice(0, Math.max(0, cut)) || '0');
  if (cut >= 0 && all[cut]! >= '5') n += 1n;
  const s = n.toString().padStart(p + 1, '0');
  return p ? `${s.slice(0, -p)}.${s.slice(-p)}` : s;
}

// ---- enums and collections ----

export class Enum {
  $name = ''; $at = 0;
  name() { return this.$name; } ordinal() { return this.$at; } text$() { return this.$name; }
}
/** An SDK enum with constants in the order javap prints them. */
export function makeEnum(bin: string, Base: Ctor = class extends Enum {} as Ctor): Ctor {
  Base.prototype.$c = bin;
  const all: Any[] = [];
  for (const f of lib(bin)!.fields.values()) if (f.stat && f.type.k === 'c' && f.type.c.bin === bin) { const e = new Base() as Any; e.$name = f.name; e.$at = all.length; all.push(e); Base[f.name] = e; }
  Base.values = () => [...all];
  Object.assign(Base, { valueOf: (n: string) => all.find((e) => e.$name === n) ?? raise('IllegalArgumentException', `No enum constant ${bin.replaceAll('$', '.')}.${n}`) });
  return Base;
}
const bound = (i: number, n: number) => { if (i < 0 || i >= n) raise('IndexOutOfBoundsException', `Index: ${i}, Size: ${n}`); return i; };
class Coll { $c = 'java.util.Collection'; constructor(readonly all: unknown[] = []) {} size() { return this.all.length; } isEmpty() { return !this.all.length; } contains(o: unknown) { return this.all.some((x) => (o === null ? x === null : eq(o, x))); } add(o: unknown) { this.all.push(o); return true; } clear() { this.all.length = 0; } text$() { return `[${this.all.map(str).join(', ')}]`; } }
export class List extends Coll {
  override $c = 'java.util.ArrayList';
  constructor(from?: number | Coll) { super(from instanceof Coll ? [...from.all] : []); }
  get(i: number) { return this.all[bound(i, this.all.length)]; }
  set(i: number, v: unknown) { const old = this.get(i); this.all[i] = v; return old; }
  override add(i: unknown, v?: unknown) { if (arguments.length === 2) { bound(i as number, this.all.length + 1); this.all.splice(i as number, 0, v); } else this.all.push(i); return true; }
  remove(i: unknown) { if (typeof i === 'number') { const v = this.get(i); this.all.splice(i, 1); return v; } const at = this.indexOf(i); if (at >= 0) this.all.splice(at, 1); return at >= 0; }
  indexOf(o: unknown) { return this.all.findIndex((x) => (o === null ? x === null : eq(o, x))); }
}
class HashMap_ {
  $c = 'java.util.HashMap';
  readonly rows: [unknown, unknown][] = [];
  private find(k: unknown) { return this.rows.find(([q]) => (k === null ? q === null : eq(k, q))); }
  get(k: unknown) { return this.find(k)?.[1] ?? null; } getOrDefault(k: unknown, d: unknown) { const r = this.find(k); return r ? r[1] : d; }
  put(k: unknown, v: unknown) { const r = this.find(k); if (r) { const old = r[1]; r[1] = v; return old; } this.rows.push([k, v]); return null; }
  remove(k: unknown) { const r = this.find(k); if (!r) return null; this.rows.splice(this.rows.indexOf(r), 1); return r[1]; }
  containsKey(k: unknown) { return !!this.find(k); } size() { return this.rows.length; } isEmpty() { return !this.rows.length; } clear() { this.rows.length = 0; }
  keySet() { return new Coll(this.rows.map(([k]) => k)); } values() { return new Coll(this.rows.map(([, v]) => v)); }
  text$() { return `{${this.rows.map(([k, v]) => `${str(k)}=${str(v)}`).join(', ')}}`; }
}
class Builder {
  $c = 'java.lang.StringBuilder'; s = '';
  constructor(s?: string | number) { if (typeof s === 'string') this.s = s; }
  length() { return this.s.length; } charAt(i: number) { return text.charAt(this.s, i); } reverse() { this.s = [...this.s].reverse().join(''); return this; } setLength(n: number) { this.s = this.s.slice(0, n).padEnd(n, '\0'); } text$() { return this.s; }
  append(v: unknown) { this.s += str(v); return this; }
}
const at = (s: string, i: number) => { if (i < 0 || i >= s.length) raise('StringIndexOutOfBoundsException', `length=${s.length}; index=${i}`); return i; };
/** Methods of String; the text itself comes first. */
export const text = {
  length: (s: string) => s.length, isEmpty: (s: string) => !s.length, charAt: (s: string, i: number) => s.charCodeAt(at(s, i)),
  substring(s: string, a: number, b = s.length) { if (a < 0 || b > s.length || a > b) raise('StringIndexOutOfBoundsException', `begin ${a}, end ${b}, length ${s.length}`); return s.slice(a, b); },
  indexOf: (s: string, q: string | number) => s.indexOf(typeof q === 'number' ? String.fromCharCode(q) : q), lastIndexOf: (s: string, q: string) => s.lastIndexOf(q),
  contains: (s: string, q: unknown) => s.includes(str(q)), startsWith: (s: string, q: string) => s.startsWith(q), endsWith: (s: string, q: string) => s.endsWith(q), equalsIgnoreCase: (s: string, q: string | null) => q !== null && s.toLowerCase() === q.toLowerCase(),
  compareToIgnoreCase: (s: string, q: string) => compare(s.toLowerCase(), q.toLowerCase()), toUpperCase: (s: string) => s.toUpperCase(), toLowerCase: (s: string) => s.toLowerCase(), trim: (s: string) => s.trim(), concat: (s: string, q: string) => s + q,
  replace: (s: string, a: unknown, b: unknown) => { const t = (x: unknown) => (typeof x === 'number' ? String.fromCharCode(x) : str(x)); return s.replaceAll(t(a), () => t(b)); },
  split(s: string, q: string) { const r = s.split(new RegExp(q)); while (r.length > 1 && r.at(-1) === '') r.pop(); return r; }, toCharArray: (s: string) => [...Array(s.length).keys()].map((i) => s.charCodeAt(i)),
};
const number = (s: string | null, ok: RegExp) => (s !== null && ok.test(s) ? Number(s) : raise('NumberFormatException', s === null ? 'null' : `For input string: "${s}"`));
const REAL = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;
const order = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);

const JDK: Record<string, Any> = {
  'java.lang.Math': {
    abs: Math.abs, max: Math.max, min: Math.min, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, sqrt: Math.sqrt, cbrt: Math.cbrt, pow: Math.pow,
    hypot: Math.hypot, exp: Math.exp, log: Math.log, log10: Math.log10, floor: Math.floor, ceil: Math.ceil, round: (v: number) => toLong(Math.floor(v + 0.5)), rint: (v: number) => { const f = Math.floor(v), d = v - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 ? f + 1 : f; },
    signum: Math.sign, toRadians: (v: number) => (v / 180) * Math.PI, toDegrees: (v: number) => (v * 180) / Math.PI, random: Math.random, copySign: (a: number, b: number) => (b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a)),
    floorMod: (a: number, b: number) => (b ? ((a % b) + b) % b : raise('ArithmeticException', 'divide by zero')), floorDiv: (a: number, b: number) => (b ? Math.floor(a / b) | 0 : raise('ArithmeticException', 'divide by zero')),
  },
  'java.lang.Integer': {
    parseInt: (s: string) => { const v = number(s, /^[+-]?\d+$/); return v === (v | 0) ? v : raise('NumberFormatException', `For input string: "${s}"`); }, valueOf: (v: number | string) => new Box('Integer', typeof v === 'string' ? JDK['java.lang.Integer']!.parseInt(v) : v), toString: String, compare: order, signum: Math.sign, max: Math.max, min: Math.min,
    toBinaryString: (v: number) => (v >>> 0).toString(2), toHexString: (v: number) => (v >>> 0).toString(16),
  },
  'java.lang.Long': { parseLong: (s: string) => number(s, /^[+-]?\d+$/), valueOf: (v: number) => new Box('Long', v), toString: longText, compare: order },
  'java.lang.Double': { POSITIVE_INFINITY: Infinity, NEGATIVE_INFINITY: -Infinity, NaN, parseDouble: (s: string) => number(s, REAL), valueOf: (v: number) => new Box('Double', v), toString: doubleText, compare: order, isNaN: Number.isNaN, isInfinite: (v: number) => Math.abs(v) === Infinity, max: Math.max, min: Math.min },
  'java.lang.Float': { parseFloat: (s: string) => Math.fround(number(s, REAL)), valueOf: (v: number) => new Box('Float', v), toString: floatText, compare: order, isNaN: Number.isNaN },
  'java.lang.Boolean': { TRUE: new Box('Boolean', true), FALSE: new Box('Boolean', false), parseBoolean: (s: string | null) => s?.toLowerCase() === 'true', valueOf: (v: boolean) => new Box('Boolean', v), toString: String },
  'java.lang.Character': Object.assign(Object.fromEntries(Object.entries({ isDigit: /\p{Nd}/u, isLetter: /\p{L}/u, isUpperCase: /\p{Lu}/u, isLowerCase: /\p{Ll}/u, isWhitespace: /\s/ }).map(([k, r]) => [k, (c: number) => r.test(String.fromCharCode(c))])), {
    toUpperCase: (c: number) => String.fromCharCode(c).toUpperCase().charCodeAt(0), toLowerCase: (c: number) => String.fromCharCode(c).toLowerCase().charCodeAt(0), getNumericValue: (c: number) => { const v = parseInt(String.fromCharCode(c), 36); return v === v ? v : -1; }, toString: (c: number) => String.fromCharCode(c), valueOf: (c: number) => new Box('Character', c),
  }),
  'java.lang.String': { format: (a: unknown, b: unknown, c?: unknown[]) => (typeof a === 'string' ? format(a, b as unknown[]) : format(b as string, c!)), valueOf: str, join: (d: unknown, all: unknown[]) => all.map(str).join(str(d)) },
  'java.lang.Object': class {} as Any, 'java.lang.StringBuilder': Builder, 'java.util.ArrayList': List, 'java.util.List': List, 'java.util.Collection': Coll, 'java.util.Set': Coll, 'java.util.Map': HashMap_, 'java.util.HashMap': HashMap_, 'java.util.LinkedHashMap': HashMap_, 'java.lang.Enum': Enum,
  'java.util.Locale': { US: { $c: 'java.util.Locale' }, ENGLISH: { $c: 'java.util.Locale' }, ROOT: { $c: 'java.util.Locale' }, getDefault: () => ({ $c: 'java.util.Locale' }) },
  'java.util.Arrays': { asList: (a: unknown[]) => { const l = new List(); l.all.push(...a); return l; }, toString: (a: unknown[] | null, real = false) => (a === null ? 'null' : `[${a.map((v) => (real ? doubleText(v as number) : str(v))).join(', ')}]`), fill: (a: unknown[], v: unknown) => { a.fill(v); }, sort: (a: number[]) => { a.sort((x, y) => x - y); } },
  'java.util.Random': class { $c = 'java.util.Random'; private s: number; constructor(seed?: number) { this.s = (seed ?? Math.random() * 2 ** 32) >>> 0; } nextDouble() { this.s = (Math.imul(this.s ^ (this.s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return this.s / 2 ** 32; } nextInt(n: number) { return Math.floor(this.nextDouble() * n); } nextBoolean() { return this.nextDouble() < 0.5; } },
  'java.lang.Class': class { $c = 'java.lang.Class'; constructor(readonly bin: string) {} getSimpleName() { return simple(this.bin); } getName() { return this.bin; } text$() { return this.bin; } },
};
for (const k of ['Integer', 'Long', 'Double', 'Float', 'Boolean', 'Character', 'Number', 'Short', 'Byte']) { const s = (JDK[`java.lang.${k}`] ??= {}); s.$box = true; }

const waits = Object.getPrototypeOf(function* () { /* only its kind matters */ }) as object;

/** The world of one running program: `$` in the generated code. */
export class Runtime {
  /** Line that runs now. */
  l = 0;
  /** Loop turns left before a program that never calls the robot counts as hanging. */
  fuel = 0;
  /** The robot has caught up with real time: hand control back at the next turn of a loop. */
  due = false;
  readonly impl: Record<string, Any>;
  readonly text = text;
  /** Classes of the program. */
  readonly user: Record<string, Any> = {};

  constructor(sdk: Record<string, Any>) {
    this.impl = { ...JDK, ...sdk };
    for (const bin of libNames()) if (!this.impl[bin] && lib(bin)!.kind === 'enum') this.impl[bin] = makeEnum(bin);
    for (const bin of libNames()) if (isError(bin)) this.impl[bin] = errorClass(bin);
    this.refuel();
  }
  load(code: string, parents: Record<string, string[]>) { for (const [k, v] of Object.entries(parents)) this.parents.set(k, v); new Function('$', 'U', `"use strict";${code}`)(this, this.user); }
  refuel() { this.fuel = 3e6; }
  stuck(): never { return raise('RuntimeException', 'this loop never ends: nothing in it lets time pass. Use while (opModeIsActive() && …) or sleep()'); }

  *make(C: Any, init: string, args: unknown[], outer: unknown = null, name?: string, at = 0): Gen { yield* this.ready(C); const o = new (C as Ctor)(); if (outer) o.$o = outer; if (name !== undefined) { o.$name = name; o.$at = at; (C.$all ??= []).push(o); } if (o instanceof JavaError) o.line = this.l; yield* o[init](...args); return o; }
  /** Static values of a class, worked out once, when it is first used. */
  *ready(C: Any): Gen<Any> { if (!Object.hasOwn(C, '$ready')) { C.$ready = true; const up = Object.getPrototypeOf(C) as Any; if (Object.hasOwn(up, 'clinit')) yield* this.ready(up); if (Object.hasOwn(C, 'clinit')) { const l = this.l; yield* C.clinit(); this.l = l; } } return C; }
  enum(C: Any, name: string | null) { const all = (C.$all ?? []) as Enum[]; if (name === null) return [...all]; return all.find((e) => e.$name === name) ?? raise('IllegalArgumentException', `No enum constant ${C.prototype.$c}.${name}`); }
  error(bin: string, ...a: any[]) { const e = new (errorClass(bin))() as JavaError; e.set(...a); e.line = this.l; return e; } // eslint-disable-line
  /** Every thrown thing as a Java exception, with its line. */
  caught(e: unknown): unknown {
    if (e instanceof RangeError && /call stack/i.test(e.message)) e = this.error('java.lang.StackOverflowError');
    if (e instanceof JavaError && !e.line) e.line = this.l;
    return e;
  }
  n<T>(o: T): T { return o ?? raise('NullPointerException', 'a variable is null here: it was never given an object'); }
  un(o: Box | null) { return o === null || o === undefined ? raise('NullPointerException', 'a variable is null here: it was never given an object') : o instanceof Box ? o.v : raise('ClassCastException'); }
  box(k: string, v: number | boolean) { return new Box(k, v); }
  cls(bin: string) { return new (this.impl['java.lang.Class'] as Ctor)(bin); }
  classOf(o: unknown) { return this.cls(this.nameOf(o)); }
  nameOf(o: unknown): string { return typeof o === 'string' ? 'java.lang.String' : (o as Any)?.$c ?? 'java.lang.Object'; }
  is(o: unknown, bin: string): boolean { return o !== null && o !== undefined && !(o instanceof Stopped) && (bin === 'java.lang.Object' || this.kin(this.nameOf(o), bin)); }
  private kin(c: string, bin: string): boolean {
    if (c === bin) return true;
    const u = this.user[c];
    // names of the superclasses of the program's own classes come with the compiler's tables
    if (u) return (this.parents.get(c) ?? []).some((p) => this.kin(p, bin));
    const l = lib(c);
    return !!l && supers(l).some((s) => s.k === 'c' && this.kin(s.c.bin, bin));
  }
  readonly parents = new Map<string, string[]>();
  cast<T>(o: T, bin: string): T { if (o !== null && !this.is(o, bin)) raise('ClassCastException', `${this.nameOf(o)} cannot be cast to ${bin}`); return o; }
  at<T>(a: T[], i: number): T { return a[this.slot(a, i)]!; }
  slot(a: unknown[], i: number): number { if (a === null || a === undefined) raise('NullPointerException', 'the array is null'); if (i < 0 || i >= a.length) raise('ArrayIndexOutOfBoundsException', `length=${a.length}; index=${i}`); return i; }
  array(sizes: number[], zero: unknown): unknown[] { const n = sizes[0]!; if (n < 0) raise('NegativeArraySizeException', String(n)); return Array.from({ length: n }, () => (sizes.length > 1 ? this.array(sizes.slice(1), zero) : zero)); }
  list(items: unknown[], zero: unknown) { void zero; return items; }
  copy(a: unknown[]) { return [...this.n(a)]; }
  each(o: unknown): Iterable<unknown> { this.n(o); return Array.isArray(o) ? o : ((o as Any).all ? [...(o as Any).all] : (o as Iterable<unknown>)); }
  div(a: number, b: number) { return b === 0 ? raise('ArithmeticException', 'divide by zero') : (a / b) | 0; }
  mod(a: number, b: number) { return b === 0 ? raise('ArithmeticException', 'divide by zero') : (a % b) + 0; }
  longDiv(a: number, b: number) { return b === 0 ? raise('ArithmeticException', 'divide by zero') : Math.trunc(a / b) + 0; }
  low(v: number) { return Number(BigInt.asIntN(32, BigInt(v))); }
  shift(a: number, b: number, op: string) { const x = BigInt(a), n = BigInt(b & 63); return Number(BigInt.asIntN(64, op === '<<' ? x << n : op === '>>' ? x >> n : BigInt.asUintN(64, x) >> n)); }
  bits(a: number, b: number, op: string) { const x = BigInt(a), y = BigInt(b); return Number(BigInt.asIntN(64, op === '&' ? x & y : op === '|' ? x | y : x ^ y)); }
  format = format; toInt = toInt; toLong = toLong; str = str; eq = eq; hash = hash; compare = compare; doubleText = doubleText; floatText = floatText; longText = longText;
}
const isError = (bin: string): boolean => { for (let c = lib(bin); c; c = c.sup?.k === 'c' ? c.sup.c : undefined) if (c.bin === 'java.lang.Throwable') return true; return false; };

/** Tells the compiler what is there. */
export function offerOf(sdk: Record<string, Any>): Offer {
  const all: Record<string, Any> = { ...JDK, ...sdk };
  return {
    has: (bin) => bin in all && typeof all[bin] === 'function',
    method(bin, name, stat) {
      const c = all[bin];
      if (!stat && c?.$box) return name in Box.prototype ? 'plain' : 'no';
      if (!stat && isError(bin)) return name in JavaError.prototype ? 'plain' : 'no';
      const f = stat ? c && Object.hasOwn(c, name) && c[name] : c?.prototype?.[name];
      return typeof f !== 'function' ? 'no' : Object.getPrototypeOf(f) === waits ? 'waits' : 'plain';
    },
    field(bin, name, stat) { const c = all[bin]; return !!c && (stat ? Object.hasOwn(c, name) : c.$fields === 'all' || (c.$fields ?? []).includes(name)); },
  };
}
