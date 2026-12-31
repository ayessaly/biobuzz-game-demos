/** The buttons of "You are the referee" and the answer behind them. */
import type { Clock } from '../player/clock';
import { REF_CASES, type RefScene, type Vote } from '../scenarios/referee';
import { button, el, ltr } from './dom';
import { setRaw, text, type Key } from './i18n';
import type { Ui } from './index';

const KEEP = 'referee';
/** Right or wrong for every case so far. Forgotten when the tab closes. */
const recall = (): Record<string, boolean> => { try { return JSON.parse(sessionStorage.getItem(KEEP) ?? '{}'); } catch { return {}; } };
const keep = (v: Record<string, boolean>) => { try { sessionStorage.setItem(KEEP, JSON.stringify(v)); } catch { /* storage may be blocked */ } };
const NAMES: [Vote, Key][] = [['ok', 'refOk'], ['warning', 'refWarning'], ['foul', 'refFoul']];

export class RefPanel {
  private readonly card = el('section', 'refcard');
  private vote: Vote | null = null;

  /** `onOpen`: the answer is there, so the picture may show signals and points. */
  constructor(private readonly ui: Ui, private readonly scene: RefScene, private readonly clock: Clock, private readonly n: number, private readonly onOpen: () => void) {
    this.card.setAttribute('role', 'status');
    ui.stage.parentElement!.classList.add('refereeing');
    ui.controls.prepend(this.card);
    ui.onLang(() => this.draw());
    this.draw();
  }
  /** Called for every picture: the clock may not run past the moment of the call. */
  hold() { if (this.vote === null && this.clock.time > this.scene.stop) { this.clock.pause(); this.clock.seek(this.scene.stop); } }

  private call(v: Vote) {
    this.vote = v;
    this.scene.open = true;
    keep({ ...recall(), [this.n]: v === this.scene.answer });
    this.clock.pause();
    this.clock.seek(this.scene.stop);
    this.onOpen();
    this.draw();
    this.card.querySelector<HTMLElement>('.primary')?.focus();
  }
  private draw() {
    const { lang } = this.ui, { answer, severity, rule } = this.scene, all = REF_CASES.length;
    const say = <E extends HTMLElement>(e: E, key: Key, values: Record<string, string | number> = {}) => { setRaw(e, lang, Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), text(lang, key))); return e; };
    const head = say(el('b', 'nr'), 'refCase', { n: this.n, all }), again = say(button(), 'refAgain');
    again.addEventListener('click', () => { this.clock.restart(); this.clock.play(); });
    if (this.vote === null) {
      const votes = NAMES.map(([v, key]) => { const b = say(button(`vote ${v}`), key); b.addEventListener('click', () => this.call(v)); return b; });
      this.card.replaceChildren(head, el('div', 'votes', ...votes), again);
      return;
    }
    const right = this.vote === answer, results = Object.values(recall()), last = this.n === all;
    const verdict = el('p', 'verdict', say(el('b', right ? 'good' : 'bad'), right ? 'refRight' : 'refWrong'), ' ', say(el('span'), 'refAnswer', { what: text(lang, NAMES.find(([v]) => v === answer)![1]) }), ' ', ltr(rule));
    const cost = severity ? say(el('p', 'cost'), severity === 'warning' ? 'refCostWarning' : severity === 'minor' ? 'refCostMinor' : 'refCostMajor') : null;
    const next = say(button('primary'), last ? 'refRestart' : 'refNext');
    next.addEventListener('click', () => { if (last) keep({}); location.hash = `referee-${last ? 1 : this.n + 1}`; });
    this.card.replaceChildren(head, el('div', 'answer', verdict, ...(answer === 'ok' ? [say(el('p'), this.scene.why)] : []) /* else the caption above says it */, ...(cost ? [cost] : [])), say(el('span', 'score'), 'refScore', { n: results.filter(Boolean).length, all: results.length }), again, next);
  }
}
