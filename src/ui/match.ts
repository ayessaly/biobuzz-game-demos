/** "Practice match": a clock with sounds, a counter for one match and a scoreboard for the class. For real robots; no 3D. */
import { alliances, EMPTY, MAX_TEAMS, newRow, ROUNDS, scoreOf, type Count, type Row } from '../match/practice';
import { Sounds, type SoundId } from '../player/sounds';
import { AUTO, MATCH_END, points, TELEOP_START } from '../rules';
import { siteBar } from './bar';
import { button, el, ltr } from './dom';
import { setRaw, text, type Key, type Lang } from './i18n';
import { clockText, manualName } from './scoreboard';
import './style.css';

const COUNTDOWN = 3, KEEP = 'practice', FIRST_ROWS = 4;
type Phase = 'idle' | 'ready' | 'auto' | 'transition' | 'teleop' | 'over' | 'stopped';
const PHASE_NAME: Record<Phase, Key> = { idle: 'pmReady', ready: 'pmGet', auto: 'auto', transition: 'transition', teleop: 'teleop', over: 'over', stopped: 'pmStopped' };
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const SOUNDS: [SoundId, Key][] = [['start', 'sndStart'], ['autoEnd', 'sndAutoEnd'], ['teleop', 'sndTeleop'], ['minute', 'sndMinute'], ['twenty', 'sndTwenty'], ['end', 'sndEnd'], ['stop', 'sndStop']];

/** What the big clock shows so many seconds after the start of the match (negative: countdown). */
export function clockAt(t: number): { phase: Phase; shown: string } {
  if (t < 0) return { phase: 'ready', shown: String(Math.ceil(-t)) };
  if (t < AUTO) return { phase: 'auto', shown: clockText(AUTO - t) };
  if (t < TELEOP_START) return { phase: 'transition', shown: clockText(TELEOP_START - t) };
  if (t < MATCH_END) return { phase: 'teleop', shown: clockText(MATCH_END - t) };
  return { phase: 'over', shown: '0:00' };
}

export class MatchPage {
  private lang: Lang = 'en';
  private readonly texts: [HTMLElement, Key][] = [];
  private readonly names: [HTMLElement, Key][] = [];
  private readonly sounds = new Sounds();
  private readonly face = el('div', 'pm-face');
  private readonly digits = el('strong', 'pm-digits');
  private readonly period = el('span', 'pm-period');
  private readonly startBtn = button('go big');
  private readonly stopBtn = button('stop big');
  private readonly resetBtn = button();
  private began = 0;
  private phase: Phase = 'idle';
  private shown = '';
  private count: Count = { ...EMPTY };
  private readonly outs = el('dl', 'pm-out');
  private readonly inputs: (() => void)[] = [];
  private rows: Row[] = [];
  private readonly table = el('div', 'pm-table');
  private readonly sums = el('ul', 'pm-sums');
  private readonly saveTeam = el('select');
  private readonly saveRound = el('select');
  private readonly copyBtn = button();
  private readonly copyText = el('textarea', 'pm-copy');
  private readonly manual = el('span', 'manual');
  private readonly root = el('div', 'pm');

  constructor(root: HTMLElement) {
    const t = <E extends HTMLElement>(e: E, key: Key): E => { this.texts.push([e, key]); return e; };
    const langBtn = t(button('lang'), 'language');
    langBtn.addEventListener('click', () => this.setLang(this.lang === 'en' ? 'ar' : 'en'));
    const { header, note } = siteBar('match', { t, name: (e, key) => this.name(e, key) }, langBtn, this.manual);

    // ---- clock ----
    this.digits.dir = 'ltr';
    this.face.append(this.period, this.digits);
    this.startBtn.addEventListener('click', () => this.start());
    t(this.stopBtn, 'pmStop').addEventListener('click', () => this.stop());
    t(this.resetBtn, 'pmReset').addEventListener('click', () => this.reset());
    const sound = el('input'), big = t(button(), 'pmBig');
    sound.type = 'checkbox'; sound.checked = true;
    sound.addEventListener('change', () => { this.sounds.on = sound.checked; this.sounds.silence(); if (sound.checked && this.running) { this.sounds.wake(); this.sounds.plan(-this.time); } });
    big.addEventListener('click', () => { const on = this.root.classList.toggle('clock-only'); big.setAttribute('aria-pressed', String(on)); });
    const listen = el('details', 'pm-sounds', t(el('summary'), 'pmSounds'), el('div', 'pm-row', ...SOUNDS.map(([id, key]) => { const b = t(button(), key); b.addEventListener('click', () => { this.sounds.wake(); if (!this.running) this.sounds.silence(); this.sounds.play(id); }); return b; })), t(el('p', 'small'), 'pmSoundsNote'));
    const clock = el('section', 'pm-clock', t(el('h2'), 'matchTitle'), this.face, el('div', 'pm-row', this.startBtn, this.stopBtn, this.resetBtn, big, el('label', 'pm-check', sound, t(el('span'), 'pmSound'))), listen);

    // ---- counter ----
    const number = (key: 'autoIn' | 'teleIn' | 'garden', label: Key) => {
      const box = el('input'), less = this.name(button('step'), 'pmLess'), more = this.name(button('step'), 'pmMore');
      box.type = 'number'; box.min = '0'; box.max = '99'; box.inputMode = 'numeric'; box.dir = 'ltr';
      less.textContent = '−'; more.textContent = '+';
      const set = (v: number) => { this.count[key] = Math.min(99, Math.max(0, Math.floor(v) || 0)); this.showCount(); };
      less.addEventListener('click', () => set(this.count[key] - 1)); more.addEventListener('click', () => set(this.count[key] + 1));
      box.addEventListener('input', () => set(Number(box.value)));
      box.addEventListener('focus', () => box.select());
      this.name(box, label);
      this.inputs.push(() => { if (document.activeElement !== box || Number(box.value) !== this.count[key]) box.value = String(this.count[key]); less.disabled = this.count[key] === 0; });
      const row = el('div', 'pm-number', t(el('span'), label), less, box, more);
      row.dir = '';
      return row;
    };
    const tick = (key: 'leave' | 'park' | 'endPark', label: Key, worth: number) => {
      const box = el('input');
      box.type = 'checkbox';
      box.addEventListener('change', () => { this.count[key] = box.checked; this.showCount(); });
      this.inputs.push(() => { box.checked = this.count[key]; });
      return el('label', 'pm-check', box, t(el('span'), label), ltr(`+${worth}`));
    };
    const clear = t(button(), 'pmClear'), save = t(button('primary'), 'pmSave');
    clear.addEventListener('click', () => { this.count = { ...EMPTY }; this.showCount(); });
    save.addEventListener('click', () => {
      const row = this.rows[Number(this.saveTeam.value)], s = scoreOf(this.count);
      if (!row) return;
      row.cells[Number(this.saveRound.value)] = { points: s.total, swarm: s.swarm };
      this.keep(); this.drawTable();
    });
    this.name(this.saveTeam, 'pmTeam'); this.name(this.saveRound, 'pmRound');
    const counter = el('section', 'pm-count', t(el('h2'), 'pmCount'),
      el('div', 'pm-parts',
        el('fieldset', 'auto', t(el('legend'), 'auto'), number('autoIn', 'pmIn'), tick('leave', 'leave', points('leave', 'auto')), tick('park', 'park', points('park', 'auto'))),
        el('fieldset', 'teleop', t(el('legend'), 'teleop'), number('teleIn', 'pmIn'), number('garden', 'pmGarden'), tick('endPark', 'park', points('park', 'teleop')))),
      this.outs, el('div', 'pm-row save', t(el('span'), 'pmSaveTo'), this.saveTeam, this.saveRound, save, clear), t(el('p', 'small'), 'pmRule'));

    // ---- scoreboard ----
    const add = t(button(), 'pmAdd'), print = t(button(), 'pmPrint'), wipe = t(button(), 'pmNew');
    add.addEventListener('click', () => { if (this.rows.length < MAX_TEAMS) { this.rows.push(newRow()); this.keep(); this.drawTable(); this.table.querySelector<HTMLInputElement>('tbody tr:last-child input')?.focus(); } });
    this.inputs.push(() => { add.disabled = this.rows.length >= MAX_TEAMS; });
    t(this.copyBtn, 'pmCopy').addEventListener('click', () => void this.copy());
    print.addEventListener('click', () => window.print());
    let sure = 0;
    wipe.addEventListener('click', () => {
      if (Date.now() - sure > 4000) { sure = Date.now(); setRaw(wipe, this.lang, text(this.lang, 'pmNewSure')); setTimeout(() => setRaw(wipe, this.lang, text(this.lang, 'pmNew')), 4000); return; }
      sure = 0; this.rows = this.rows.map((r) => ({ ...newRow(r.name), ally: r.ally })); this.keep(); this.drawTable(); setRaw(wipe, this.lang, text(this.lang, 'pmNew'));
    });
    this.copyText.readOnly = true; this.copyText.hidden = true; this.copyText.dir = 'auto';
    const board = el('section', 'pm-board', t(el('h2'), 'pmBoard'), this.table, this.sums, t(el('p', 'small'), 'pmAllyHint'), el('div', 'pm-row', add, this.copyBtn, print, wipe), this.copyText, t(el('p', 'small'), 'pmStored'));
    const sim = t(el('a', 'pm-sim'), 'pmSim');
    sim.href = '#labmatch';

    // Clock and counter side by side: both are needed while a match runs.
    this.root.append(el('div', 'pm-cols', clock, counter), board, sim, el('footer', 'foot', note));
    root.classList.add('match-page');
    root.replaceChildren(header, this.root, sheet());

    try { const saved = JSON.parse(localStorage.getItem(KEEP) ?? 'null') as Row[] | null; if (Array.isArray(saved) && saved.length) this.rows = saved.slice(0, MAX_TEAMS).map((r) => ({ name: String(r.name ?? ''), ally: LETTERS.includes(r.ally) ? r.ally : '', cells: Array.from({ length: ROUNDS }, (_, i) => r.cells?.[i] ?? null) })); } catch { /* a broken note is no note */ }
    if (!this.rows.length) this.rows = Array.from({ length: FIRST_ROWS }, () => newRow());
    let lang: string | null = null;
    try { lang = localStorage.getItem('lang'); } catch { /* storage may be blocked */ }
    this.setLang(lang === 'ar' ? 'ar' : 'en');
    // The interval keeps the clock right while the page is behind the Teams window, where browsers stop drawing.
    setInterval(() => this.show(), 100);
    const loop = () => { this.show(); requestAnimationFrame(loop); };
    loop();
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { match: { jump: (t: number) => { this.began = performance.now() - t * 1000; this.phase = 'auto'; } } });
  }

  // ---- clock ----

  private get running() { return this.phase !== 'idle' && this.phase !== 'over' && this.phase !== 'stopped'; }
  /** Match time now. */
  private get time() { return (performance.now() - this.began) / 1000; }
  private start() {
    this.sounds.wake(); this.sounds.silence();
    this.began = performance.now() + COUNTDOWN * 1000;
    this.phase = 'ready';
    this.sounds.plan(COUNTDOWN);
    this.show();
    this.stopBtn.focus();
  }
  private stop() { this.sounds.silence(); this.sounds.play('stop'); this.phase = 'stopped'; this.show(); this.startBtn.focus(); }
  private reset() { this.sounds.silence(); this.phase = 'idle'; this.show(); }
  private show() {
    let digits = this.phase === 'idle' ? clockText(AUTO) : this.digits.textContent!;
    if (this.running) { const c = clockAt(this.time); this.phase = c.phase; digits = c.shown; }
    const key = `${this.lang}${this.phase}${digits}`;
    if (key === this.shown) return;
    this.shown = key;
    this.digits.textContent = digits;
    setRaw(this.period, this.lang, text(this.lang, PHASE_NAME[this.phase]));
    this.face.className = `pm-face ${this.phase}`;
    this.face.classList.toggle('last', this.phase === 'teleop' && MATCH_END - this.time <= 20);
    this.startBtn.hidden = this.running; this.stopBtn.hidden = !this.running;
    this.resetBtn.hidden = this.running || this.phase === 'idle';
    setRaw(this.startBtn, this.lang, text(this.lang, this.phase === 'idle' ? 'pmStart' : 'pmAgain'));
    document.title = this.running ? `${digits} · ${text(this.lang, PHASE_NAME[this.phase])}` : text(this.lang, 'matchTitle');
  }

  // ---- counter ----

  private showCount() {
    const s = scoreOf(this.count), { lang } = this;
    for (const f of this.inputs) f();
    const part = (key: Key, value: number, sum: number) => { const dt = el('dt'), dd = el('dd'); setRaw(dt, lang, text(lang, key)); dd.append(ltr(String(value)), ...(value ? [' ', el('small', '', ltr(`+${sum}`))] : [])); return el('div', '', dt, dd); };
    const total = (key: Key, value: number, cls = '') => { const dt = el('dt'), dd = el('dd', '', ltr(String(value))); setRaw(dt, lang, text(lang, key)); return el('div', cls, dt, dd); };
    this.outs.replaceChildren(
      part('pmTips', s.autoTips + s.teleTips, s.autoTips * points('hive_tip', 'auto') + s.teleTips * points('hive_tip', 'teleop')), part('pmLeft', s.left, s.left * points('cell_remaining', 'teleop')),
      total('auto', s.auto), total('teleop', s.teleop), total('pmTotal', s.total, 'sum'));
  }

  // ---- scoreboard ----

  private name<E extends HTMLElement>(e: E, key: Key): E { this.names.push([e, key]); return e; }
  private keep() { try { localStorage.setItem(KEEP, JSON.stringify(this.rows)); } catch { /* storage may be blocked */ } }
  private teamName(i: number) { return this.rows[i]!.name.trim() || `${text(this.lang, 'pmTeam')} ${i + 1}`; }

  private drawTable() {
    const { lang } = this, word = (e: HTMLElement, key: Key, more = '') => { setRaw(e, lang, text(lang, key) + more); return e; };
    const best = Array.from({ length: ROUNDS }, (_, k) => Math.max(...this.rows.map((r) => r.cells[k]?.points ?? -1)));
    const head = el('tr', '', word(el('th'), 'pmTeam'), ...best.map((_, k) => word(el('th'), 'pmRound', ` ${k + 1}`)), word(el('th'), 'pmAlly'), el('th'));
    const body = this.rows.map((row, i) => {
      const name = el('input'), ally = el('select'), off = button('off');
      name.value = row.name; name.placeholder = `${text(lang, 'pmTeam')} ${i + 1}`; name.maxLength = 24; name.dir = 'auto';
      name.setAttribute('aria-label', name.placeholder);
      name.addEventListener('input', () => { row.name = name.value; this.keep(); this.drawSaveList(); this.drawSums(); });
      const cells = row.cells.map((c, k) => {
        const box = el('input', c && c.points === best[k] && best[k]! > 0 ? 'best' : '');
        box.inputMode = 'numeric'; box.dir = 'ltr'; box.maxLength = 3; box.value = c ? String(c.points) : ''; box.placeholder = '–';
        box.setAttribute('aria-label', `${this.teamName(i)}, ${text(lang, 'pmRound')} ${k + 1}`);
        box.addEventListener('change', () => { const v = parseInt(box.value, 10); row.cells[k] = Number.isFinite(v) && v >= 0 ? { points: v, swarm: null } : null; this.keep(); this.drawTable(); });
        return el('td', '', box);
      });
      ally.append(...['', ...LETTERS].map((l) => { const o = el('option', '', l || '–'); o.value = l; return o; }));
      ally.value = row.ally;
      ally.setAttribute('aria-label', `${text(lang, 'pmAlly')}, ${this.teamName(i)}`);
      ally.addEventListener('change', () => { row.ally = ally.value; this.keep(); this.drawSums(); });
      off.textContent = '×';
      off.setAttribute('aria-label', `${text(lang, 'pmRemove')}: ${this.teamName(i)}`);
      off.disabled = this.rows.length === 1;
      off.addEventListener('click', () => { this.rows.splice(i, 1); this.keep(); this.drawTable(); });
      return el('tr', '', el('td', 'who', name), ...cells, el('td', '', ally), el('td', '', off));
    });
    this.table.replaceChildren(el('table', '', el('thead', '', head), el('tbody', '', ...body)));
    this.drawSaveList(); this.drawSums(); this.showCount();
    this.copyText.hidden = true;
  }
  private drawSaveList() {
    const team = this.saveTeam.value, round = this.saveRound.value;
    this.saveTeam.replaceChildren(...this.rows.map((_, i) => { const o = el('option', '', this.teamName(i)); o.value = String(i); return o; }));
    this.saveRound.replaceChildren(...Array.from({ length: ROUNDS }, (_, i) => { const o = el('option', '', `${text(this.lang, 'pmRound')} ${i + 1}`); o.value = String(i); return o; }));
    if (Number(team) < this.rows.length) this.saveTeam.value = team || '0';
    this.saveRound.value = round || '0';
  }
  private sumLines(): string[] {
    const w = (k: Key) => text(this.lang, k), comma = this.lang === 'ar' ? '، ' : ', ';
    const rows = this.rows.map((r, i) => ({ ...r, name: this.teamName(i) }));
    return alliances(rows).map((a) => `${w('pmAlly')} ${a.letter}${comma}${w('pmRound')} ${a.round + 1}: ${a.teams.join(' + ')} = ${a.points}${a.swarm === null ? '' : `${comma}${w('pmSwarm')}: ${w(a.swarm ? 'yes' : 'no')}`}`);
  }
  private drawSums() { this.sums.replaceChildren(...this.sumLines().map((s) => { const li = el('li'); setRaw(li, this.lang, s); return li; })); }

  private async copy() {
    const w = (k: Key) => text(this.lang, k), used = this.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.name.trim() || r.cells.some(Boolean));
    const lines = [w('matchTitle'), ...used.map(({ r, i }) => `${this.teamName(i)}: ${r.cells.map((c, k) => `${w('pmRound')} ${k + 1} = ${c ? c.points : '–'}`).join(' | ')}`), ...this.sumLines()].join('\n');
    let done = false;
    try { await navigator.clipboard.writeText(lines); done = true; } catch { /* not allowed here: show the text instead */ }
    this.copyText.hidden = done;
    if (!done) { this.copyText.value = lines; this.copyText.rows = lines.split('\n').length + 1; this.copyText.select(); this.copyText.setAttribute('aria-label', w('pmCopyManual')); }
    setRaw(this.copyBtn, this.lang, w(done ? 'pmCopied' : 'pmCopyManual'));
    setTimeout(() => setRaw(this.copyBtn, this.lang, w('pmCopy')), 2500);
  }

  private setLang(lang: Lang) {
    this.lang = lang;
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try { localStorage.setItem('lang', lang); } catch { /* storage may be blocked */ }
    for (const [e, k] of this.texts) setRaw(e, lang, text(lang, k));
    for (const [e, k] of this.names) { e.setAttribute('aria-label', text(lang, k)); if (e.classList.contains('tool')) e.title = text(lang, k); }
    setRaw(this.manual, lang, manualName(lang));
    this.shown = '';
    this.drawTable(); this.show();
  }
}

/** The paper version, in both languages, only for the printer. */
function sheet(): HTMLElement {
  const both = (key: Key) => { const a = el('span', 'ar'); a.dir = 'rtl'; setRaw(a, 'ar', text('ar', key)); return [el('span', 'en', text('en', key)), a]; };
  const line = (key: Key, worth: string, cls = '') => el('tr', cls, el('th', '', ...both(key)), el('td', 'worth', worth), ...Array.from({ length: ROUNDS }, () => el('td')));
  const part = (key: Key) => { const th = el('th', '', ...both(key)); th.colSpan = 2 + ROUNDS; return el('tr', 'part', th); };
  const x = (n: number) => `× ${n}`, blank = (key: Key) => el('p', '', ...both(key), el('i'));
  const round = (n: number) => { const th = el('th', 'round', ...both('pmRound')); for (const s of th.children) s.append(` ${n}`); return th; };
  const page = el('section', 'sheet', el('h1', '', ...both('matchTitle')), el('div', 'who', blank('pmTeam'), blank('pmPartner'), blank('pmDate')),
    el('table', '', el('tr', '', el('th'), el('th'), ...Array.from({ length: ROUNDS }, (_, i) => round(i + 1))),
      part('auto'), line('pmIn', ''), line('pmTips', x(points('hive_tip', 'auto'))), line('leave', x(points('leave', 'auto'))), line('park', x(points('park', 'auto'))),
      part('teleop'), line('pmIn', ''), line('pmTips', x(points('hive_tip', 'teleop'))), line('pmLeft', x(points('cell_remaining', 'teleop'))), line('pmGarden', x(points('garden', 'teleop'))), line('park', x(points('park', 'teleop'))),
      line('pmTotal', '', 'sum')),
    el('div', 'rule', ...both('pmRule')));
  page.dir = 'ltr';
  return page;
}
