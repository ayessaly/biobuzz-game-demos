/** Numbers of the robot model, from autosim/params.json: the best estimate, or a value drawn inside the range for a repeat. */
import raw from '../../autosim/params.json';

interface Entry { value: number; range?: number[] }
const table = new Map<string, Entry>();
const add = (prefix: string, node: object) => {
  for (const [k, v] of Object.entries(node)) {
    if (typeof v !== 'object') continue;
    if ('value' in v) table.set(prefix + k, v as Entry); else add(`${prefix}${k}.`, v);
  }
};
add('', raw);
const names = [...table.keys()].sort();

export class Params {
  private readonly drawn = new Map<string, number>();
  private seed: number;
  /** Run 0 has the best estimates, every other run its own draw. */
  constructor(private readonly run = 0) { this.seed = 90210 + run * 7919; for (const n of names) this.get(n); }
  get(name: string): number { let v = this.drawn.get(name); if (v === undefined) { v = this.fresh(name); this.drawn.set(name, v); } return v; }
  /** A new draw each time, for things that differ from shot to shot. */
  fresh(name: string): number {
    const p = table.get(name);
    if (!p) throw new Error(`params.json has no ${name}`);
    if (!this.run || !p.range) return p.value;
    // Bell shaped around the best estimate; the ends of the range are two standard deviations away.
    const g = Math.max(-2, Math.min(2, Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random()))) / 2;
    return p.value + g * (g < 0 ? p.value - p.range[0]! : p.range[1]! - p.value);
  }
  random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 2 ** 32; }
}
