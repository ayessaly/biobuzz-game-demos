/** The time a FLOWER needs for one POLLEN, in seconds. Nobody has measured it. */
export const FLOWER_SECONDS = 0.9;

/** The same file with other numbers, as a team would type them. */
export function edit(source: string, changes: Record<string, string>): string {
  return Object.entries(changes).reduce((s, [name, value]) => {
    const line = new RegExp(`(\\b${name}\\s*=\\s*)[^;]+;`);
    if (!line.test(s)) throw new Error(`no ${name} in the program`);
    return s.replace(line, `$1${value};`);
  }, source);
}
