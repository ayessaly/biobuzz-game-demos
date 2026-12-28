/** Java source text → tokens. */
export type TokenKind = 'word' | 'int' | 'long' | 'float' | 'double' | 'char' | 'string' | 'op' | 'end';
export interface Token { kind: TokenKind; text: string; value?: number | string; line: number; col: number; at: number; end: number }

/** A mistake in the pasted program. `hint` names an explanation in the page's language. */
export class CompileError extends Error {
  constructor(readonly line: number, readonly col: number, message: string, readonly hint?: Hint) { super(message); }
}
export type Hint = 'hintSemicolon' | 'hintBracket' | 'hintName' | 'hintImport' | 'hintLossy' | 'hintTypes' | 'hintNotHere' | 'hintLambda' | 'hintReturn' | 'hintInit' | 'hintChecked' | 'hintOpMode' | 'hintOtherFile' | 'hintNewJava' | 'hintStrings' | 'hintDisabled';

const OPS = ['<<=', '...', '->', '::', '++', '--', '&&', '||', '==', '!=', '<=', '+=', '-=', '*=', '/=', '&=', '|=', '^=', '%=', '<<',
  '(', ')', '{', '}', '[', ']', ';', ',', '.', '@', '=', '>', '<', '!', '~', '?', ':', '+', '-', '*', '/', '&', '|', '^', '%'];
const ESC: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', s: ' ', '0': '\0', '"': '"', "'": "'", '\\': '\\' };

export function lex(src: string): Token[] {
  const out: Token[] = [];
  let i = 0, line = 1, start = 0;
  const fail = (m: string, h?: Hint): never => { throw new CompileError(line, i - start + 1, m, h); };
  const add = (kind: TokenKind, text: string, value?: number | string) => { out.push({ kind, text, value, line, col: i - start + 1, at: i, end: i + text.length }); i += text.length; };
  const escape = (k: number): [string, number] => {
    if (src[k] !== '\\') return [src[k]!, k + 1];
    const u = /^\\u+([0-9a-fA-F]{4})/.exec(src.slice(k, k + 12));
    if (u) return [String.fromCharCode(parseInt(u[1]!, 16)), k + u[0].length];
    const c = ESC[src[k + 1] ?? ''];
    if (c === undefined) fail('illegal escape character');
    return [c!, k + 2];
  };
  while (i < src.length) {
    const c = src[i]!;
    if (c === '\n') { i++; line++; start = i; continue; }
    if (/[\s\u00a0\ufeff\u200b]/.test(c)) { i++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) fail('unclosed comment');
      for (; i < e + 2; i++) if (src[i] === '\n') { line++; start = i + 1; }
      continue;
    }
    const rest = src.slice(i, i + 400);
    const word = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(rest);
    if (word) { add('word', word[0]); continue; }
    const num = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:\d[\d_]*)?\.?\d[\d_]*\.?(?:[eE][+-]?\d+)?)([lLfFdD]?)/.exec(rest);
    if (num && /[\d]/.test(c === '.' ? rest[1] ?? '' : c)) {
      let body = num[1]!, suffix = num[2]!.toLowerCase();
      const based = /^0[xXbB]/.test(body);
      const plain = body.replaceAll('_', '');
      if (!based && suffix !== 'l' && (suffix || /[.eE]/.test(plain))) add(suffix === 'f' ? 'float' : 'double', num[0], suffix === 'f' ? Math.fround(Number(plain)) : Number(plain));
      else {
        const v = !based && /^0\d/.test(plain) ? parseInt(plain, 8) : Number(plain);
        if (suffix === 'l') add('long', num[0], v);
        else {
          if (v > (based ? 0xffffffff : 2147483648)) fail('integer number too large');
          add('int', num[0], based ? v | 0 : v);
        }
      }
      if (/^[\p{L}_]/u.test(src[i] ?? '')) fail("';' expected", 'hintSemicolon');
      continue;
    }
    if (c === '"') {
      let k = i + 1, s = '';
      if (rest.startsWith('"""')) fail('text blocks are not supported in Java 8', 'hintNewJava');
      while (src[k] !== '"') { if (k >= src.length || src[k] === '\n') fail('unclosed string literal'); const [ch, n] = escape(k); s += ch; k = n; }
      add('string', src.slice(i, k + 1), s); continue;
    }
    if (c === "'") {
      const [ch, n] = escape(i + 1);
      if (src[n] !== "'") fail('unclosed character literal');
      add('char', src.slice(i, n + 1), ch.charCodeAt(0)); continue;
    }
    if (c === '\u201c' || c === '\u201d' || c === '\u2018' || c === '\u2019') fail(`illegal character: '${c}' (curly quotes; type straight ones)`);
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) fail(`illegal character: '${c}'`);
    add('op', op!);
  }
  out.push({ kind: 'end', text: 'end of file', line, col: i - start + 1, at: i, end: i });
  return out;
}
