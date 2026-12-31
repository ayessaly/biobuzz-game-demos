/** Scoreboard and score callouts. Shows what the scoring engine says at one moment; adds nothing itself except sums. */
import type { Team } from '../config/teams';
import type { Alliance } from '../data';
import { AUTO, manual, matchClock } from '../rules';
import { rankingPointsOf, totals, type ScoreLine } from '../scoring';
import type { Placed } from '../state';
import { setRaw, setText, text, type Key, type Lang } from './i18n';

/** Scoreboard columns → scoring categories. */
const COLUMNS: [Key, ScoreLine['category'][]][] = [
  ['leave', ['leave']], ['park', ['park']], ['hive_tip', ['hive_tip']], ['cell_remaining', ['cell_remaining']],
  ['flower', ['flower_bottom', 'flower_owned']], ['garden', ['garden']], ['foul', ['foul']],
];
const SIDES: Alliance[] = ['red', 'blue'];
/** How long a callout stays, seconds of clip time. */
export const CALLOUT = 4.5;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
};
const ltr = (s: string) => { const b = el('bdi', '', s); b.dir = 'ltr'; return b; };
export const clockText = (left: number): string => { const s = Math.ceil(left - 1e-6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export interface Moment { match: number; settled: ScoreLine[]; pending: ScoreLine[]; fresh: ScoreLine[]; placed?: Placed[]; full?: boolean }

export class Scoreboard {
  readonly root = el('section', 'scoreboard');
  readonly callouts = el('ul', 'callouts');
  private readonly timer = el('strong', 'timer');
  private readonly period = el('span', 'period');
  private readonly state = el('span', 'state');
  private readonly total = {} as Record<Alliance, HTMLElement>;
  private readonly plus = {} as Record<Alliance, HTMLElement>;
  private readonly heads: [HTMLElement, Key][] = [];
  private readonly absent: HTMLElement[] = [];
  private readonly numbers = new Map<number, HTMLElement>();
  private readonly cells: Record<Alliance, HTMLElement>[] = [];
  private lang: Lang = 'en';
  private last: Moment | null = null;
  private drawn = '';

  constructor(private readonly teams: readonly Team[], present: readonly number[]) {
    const block = (a: Alliance) => {
      const list = el('span', 'numbers', ...teams.flatMap((t, i) => {
        if (t.alliance !== a) return [];
        const n = el('span', 'number', ltr(t.number)), why = el('small');
        this.absent.push(why); n.append(why);
        this.numbers.set(i, n);
        this.setPresent(i, present.includes(i));
        return [n];
      }));
      const head = el('span', 'side'); this.heads.push([head, a]);
      this.total[a] = el('strong', 'total');
      this.plus[a] = el('span', 'plus');
      return el('div', `block ${a}`, head, list, this.total[a], this.plus[a]);
    };
    const table = el('div', 'cats', ...COLUMNS.map(([key]) => {
      const head = el('span', 'cat'); this.heads.push([head, key]);
      const cell = { red: el('span', 'n red'), blue: el('span', 'n blue') };
      this.cells.push(cell);
      return el('div', 'col', head, el('div', 'pair', cell.red, cell.blue));
    }));
    this.root.append(el('div', 'main', block('red'), el('div', 'clock', this.timer, this.period), block('blue')), table, this.state);
    this.callouts.setAttribute('role', 'status');
  }

  setPresent(team: number, on: boolean) { const n = this.numbers.get(team)!; n.classList.toggle('absent', !on); (n.lastChild as HTMLElement).hidden = on; }

  setLang(lang: Lang) {
    this.lang = lang;
    this.root.setAttribute('aria-label', text(lang, 'scoreboard'));
    for (const [e, k] of this.heads) setText(e, lang, k);
    for (const e of this.absent) setText(e, lang, 'absent');
    this.drawn = '';
    if (this.last) this.show(this.last);
  }

  show(m: Moment) {
    this.last = m;
    const c = matchClock(m.match);
    const key = JSON.stringify([c.period, clockText(c.left), m.settled.length, m.pending.map((l) => [l.category, l.points]), m.fresh.map((l) => l.t + l.category), m.placed?.map((q) => q.t)]);
    if (key === this.drawn) return;
    this.drawn = key;
    this.timer.replaceChildren(ltr(clockText(c.left)));
    setText(this.period, this.lang, c.period);
    const now = totals(m.settled), soon = totals(m.pending);
    for (const a of SIDES) {
      this.total[a].textContent = String(now[a].total);
      this.plus[a].replaceChildren(...(soon[a].total ? [ltr(`+${soon[a].total}`)] : []));
    }
    COLUMNS.forEach(([, cats], i) => {
      for (const a of SIDES) {
        const sum = (by: Partial<Record<ScoreLine['category'], number>>) => cats.reduce((s, k) => s + (by[k] ?? 0), 0);
        const have = sum(now[a].by), may = sum(soon[a].by), cell = this.cells[i]![a];
        cell.replaceChildren(ltr(may ? `${have || ''}+${may}` : String(have)));
        cell.classList.toggle('soon', may > 0);
        cell.classList.toggle('zero', !may && !have);
      }
    });
    const waiting = m.pending.length > 0;
    this.state.classList.toggle('soon', waiting);
    const word: Key | null = waiting ? (m.match < AUTO ? 'provisional' : 'provisionalEnd') : c.period === 'over' ? 'finalMatch' : m.match >= AUTO ? 'finalAuto' : null;
    if (word === 'finalMatch' && m.full) {
      const rp = rankingPointsOf(now);
      setRaw(this.state, this.lang, `${text(this.lang, word)} · ${text(this.lang, 'rankingPoints')}: ${SIDES.map((a) => `${text(this.lang, a)} ${rp[a]}`).join(comma(this.lang) + ' ')}`);
    } else if (word) setText(this.state, this.lang, word); else this.state.replaceChildren('\u00a0');
    // At the end of a match everything is counted at once: then one line per kind and alliance, red beside blue.
    const sums = m.fresh.length > 6;
const same = (a: ScoreLine) => (b: ScoreLine) => a.alliance === b.alliance && a.category === b.category;
    const list = !sums ? m.fresh : m.fresh.filter((l, i) => m.fresh.findIndex(same(l)) === i).map((l) => ({ ...l, team: undefined, points: m.fresh.filter(same(l)).reduce((n, q) => n + q.points, 0) }));
    this.callouts.classList.toggle('many', m.fresh.length > 3);
    this.callouts.classList.toggle('sums', sums);
    this.callouts.replaceChildren(...list.map((l) => this.callout(l)), ...(m.placed ?? []).map((q) => this.maybe(q, m.pending)));
  }

  /** A ball that would score if the match ended now: the whole sum of that kind, dashed. */
  private maybe(q: Placed, pending: readonly ScoreLine[]): HTMLElement {
    const team = this.teams[q.team]!, column = COLUMNS.find(([, cats]) => cats.includes(q.category))!;
    const sum = pending.filter((l) => l.alliance === team.alliance && column[1].includes(l.category)).reduce((s, l) => s + l.points, 0);
    const what = el('span', 'what'), why = el('span', 'why');
    setText(what, this.lang, column[0]);
    setText(why, this.lang, 'ifNow');
    return el('li', `${team.alliance} soon`, el('b', '', ltr(team.number)), what, el('strong', '', ltr(String(sum))), why);
  }

  private callout(l: ScoreLine): HTMLElement {
    const who = l.team === undefined ? el('b', '', text(this.lang, l.alliance)) : el('b', '', ltr(this.teams[l.team]!.number));
    const what = el('span', 'what'), why = el('span', 'why');
    setText(what, this.lang, l.category);
    const page = String(l.ref.page).split(',')[0]!;
    setRaw(why, this.lang, `${text(this.lang, 'rule')} ${l.ref.rule.split(/[,\s]/)[0]}${comma(this.lang)} ${text(this.lang, 'page')} ${page}`);
    return el('li', l.alliance, who, what, el('strong', '', ltr(`+${l.points}`)), why);
  }
}

const comma = (lang: Lang) => (lang === 'ar' ? '،' : ',');
export const manualName = (lang: Lang): string => `${text(lang, 'manual')} ${manual.version}${comma(lang)} ${manual.date}`;
