/** Syntax tree of the Java subset. `p` = the token a message points to. */
import type { Token } from './lexer';

export interface TypeRef { p: Token; name: string; args?: TypeRef[]; dims: number; diamond?: boolean; wild?: 'extends' | 'super' | 'any' }
export interface Annotation { p: Token; name: string; args: Record<string, Expr> }
export interface Modifiers { set: Set<string>; notes: Annotation[] }
export interface TypeParam { name: string; bound?: TypeRef }

export type Expr = { p: Token } & (
  | { k: 'lit'; t: 'int' | 'long' | 'float' | 'double' | 'char' | 'boolean' | 'String' | 'null'; v: number | string | boolean | null }
  | { k: 'name'; name: string }
  | { k: 'field'; on: Expr; name: string }
  | { k: 'index'; on: Expr; at: Expr }
  | { k: 'call'; on: Expr | null; name: string; args: Expr[] }
  | { k: 'new'; type: TypeRef; args: Expr[]; outer?: Expr }
  | { k: 'newArray'; type: TypeRef; sizes: Expr[]; init?: Expr }
  | { k: 'array'; items: Expr[] }
  | { k: 'unary'; op: string; e: Expr }
  | { k: 'step'; op: '++' | '--'; pre: boolean; e: Expr }
  | { k: 'binary'; op: string; a: Expr; b: Expr }
  | { k: 'assign'; op: string; a: Expr; b: Expr }
  | { k: 'cond'; c: Expr; a: Expr; b: Expr }
  | { k: 'cast'; type: TypeRef; e: Expr }
  | { k: 'is'; e: Expr; type: TypeRef }
  | { k: 'class'; type: TypeRef }
  | { k: 'this'; of?: string } | { k: 'super' });
export interface Declarator { p: Token; name: string; dims: number; init?: Expr }
export interface Case { p: Token; labels: (Expr | null)[]; body: Stmt[] }
export type Stmt = { p: Token; end?: Token } & (
  | { k: 'block'; body: Stmt[] }
  | { k: 'local'; type: TypeRef; vars: Declarator[]; final: boolean }
  | { k: 'expr'; e: Expr }
  | { k: 'if'; c: Expr; a: Stmt; b?: Stmt }
  | { k: 'while'; c: Expr; body: Stmt }
  | { k: 'do'; c: Expr; body: Stmt }
  | { k: 'for'; init: Stmt[]; c?: Expr; step: Expr[]; body: Stmt }
  | { k: 'each'; type: TypeRef; v: Declarator; of: Expr; body: Stmt }
  | { k: 'return'; e?: Expr }
  | { k: 'break'; label?: string } | { k: 'continue'; label?: string }
  | { k: 'label'; label: string; body: Stmt }
  | { k: 'switch'; e: Expr; cases: Case[] }
  | { k: 'throw'; e: Expr }
  | { k: 'try'; body: Stmt; catches: { p: Token; types: TypeRef[]; name: string; body: Stmt }[]; fin?: Stmt }
  | { k: 'ctor'; which: 'this' | 'super'; args: Expr[] }
  | { k: 'empty' });
export interface Param { p: Token; type: TypeRef; name: string }
export interface Method { p: Token; mods: Modifiers; tparams: TypeParam[]; ret: TypeRef | null; name: string; params: Param[]; varargs: boolean; throws: TypeRef[]; body: Stmt | null }
export interface FieldDecl { p: Token; mods: Modifiers; type: TypeRef; vars: Declarator[] }
export interface ClassDecl {
  p: Token; mods: Modifiers; kind: 'class' | 'interface' | 'enum'; name: string; tparams: TypeParam[]; ext: TypeRef[]; impl: TypeRef[];
  constants: { p: Token; name: string; args: Expr[] }[];
  /** Fields and initialiser blocks in source order. */
  fields: (FieldDecl | { p: Token; stat: boolean; block: Stmt })[];
  methods: Method[]; inner: ClassDecl[];
}
export interface Unit { imports: { p: Token; name: string; all: boolean; stat: boolean }[]; classes: ClassDecl[] }
