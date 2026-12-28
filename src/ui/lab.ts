/** The panel of "Your code": editor, problems, the Driver Station's buttons, gamepad, results. */
import gobildaAuto from '../../autosim/opmodes/StarterBotAuto.java?raw';
import gobildaTeleop from '../examples/BioBuzzStarterBotTeleop.java?raw';
import myAuto from '../examples/MyAuto.java?raw';
import myTeleop from '../examples/MyTeleOp.java?raw';
import type { Compiled, OpModeInfo } from '../java/compile';
import { fromControls, KEYS, merge, readPad, Teacher, type Control, type Layout, type RawPad } from '../player/gamepad';
import { TELEOP_START } from '../rules';
import { STARTS, type Lab, type LabPhase, type StartPlace } from '../scenarios/lab';
import { compile } from '../sim/session';
import { DEVICES, REST, type PadInput } from '../sim/sdk';
import { button, el, ltr } from './dom';
import { setRaw, text, type Key } from './i18n';
import type { Ui } from './index';

/** Lesson programs: src/examples/lessons, copies of the files teams get in class. */
const LESSONS = import.meta.glob<string>('../examples/lessons/*.java', { query: '?raw', import: 'default', eager: true });
const lesson = (file: string) => LESSONS[`../examples/lessons/${file}.java`]!;
/** The last entry is where the robot starts, for programs that need free floor. */
const EXAMPLES: [Key, [string, Key, string, StartPlace?][]][] = [
  ['lesson6', [['L6Drive', 'ex6Drive', lesson('StarterBotDrive'), 'open'], ['L6Square', 'ex6Square', lesson('StarterBotSquare'), 'open']]],
  ['lesson7', [['L7Test', 'ex7Test', lesson('StarterBotTest')], ['L7Servo', 'ex7Servo', lesson('StarterBotServoAngle')]]],
  ['lesson8', [['L8TeleOp', 'ex8TeleOp', lesson('StarterBotTeleOp')], ['L8Plus', 'ex8Plus', lesson('StarterBotTeleOpPlus')]]],
  ['lesson9', [['L9Measure', 'ex9Measure', lesson('StarterBotMeasure'), 'open'], ['L9Route', 'ex9Route', lesson('StarterBotRoute')]]],
  ['labExSmall', [['MyAuto', 'labExAuto', myAuto], ['MyTeleOp', 'labExTeleop', myTeleop]]],
  ['labExGobilda', [['StarterBotAuto', 'labExGobildaAuto', gobildaAuto], ['BioBuzzStarterBotTeleop', 'labExGobildaTeleop', gobildaTeleop]]],
];
const kindOf = (source: string) => (/^\s*@Autonomous/m.test(source) ? 'AUTO' : 'TeleOp');
const PLACE_NAME: Record<StartPlace, Key> = { hive: 'labStartHive', far: 'labStartFar', side: 'labStartSide', open: 'labStartOpen' };
const REPEATS = 20;

const recall = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage may be blocked */ } };
export const savedPlace = (): StartPlace => STARTS.find((p) => p === recall('labStart')) ?? 'hive';

export class LabPanel {
  private readonly root = el('aside', 'lab');
  private readonly code = el('textarea');
  private readonly gutter = el('pre', 'gutter');
  private readonly problems = el('div', 'problems');
  private readonly kind = el('p', 'kind');
  private readonly results = el('div', 'results');
  private readonly op = el('select');
  private readonly place = el('select');
  private readonly runBtn = button('primary');
  private readonly startBtn = button('go');
  private readonly stopBtn = button('stop');
  private readonly padNote = el('p');
  private readonly teach = el('div', 'teach');
  private readonly screenPad: ScreenPad;
  private program: Compiled = { problems: [], opModes: [], code: '', parents: {} };
  private teacher: Teacher | null = null;
  private padShown = '';
  private readonly keysHeld = new Set<string>();
  private timer = 0;

  constructor(private readonly ui: Ui, private readonly lab: Lab, onPhase: (phase: LabPhase) => void) {
    const t = <E extends HTMLElement>(e: E, key: Key) => ui.words(e, key);
    // ---- code ----
    const examples = ui.label(el('select'), 'labExample');
    examples.append(t(el('option'), 'labExample'));
    examples.options[0]!.value = '';
    // Every entry says whether it is AUTO or TeleOp.
    const entries = EXAMPLES.map(([title, list]) => {
      const group = el('optgroup'), options = list.map(([id, key, source]) => { const o = el('option'); o.value = id; return [o, key, kindOf(source)] as const; });
      group.append(...options.map(([o]) => o));
      examples.append(group);
      return { group, title, options };
    });
    const nameAll = () => { for (const { group, title, options } of entries) { group.label = text(ui.lang, title); for (const [o, key, kind] of options) o.textContent = `${text(ui.lang, key)} (${kind})`; } };
    nameAll();
    examples.addEventListener('change', () => {
      const found = EXAMPLES.flatMap(([, list]) => list).find(([id]) => id === examples.value);
      examples.value = '';
      if (found) this.replace(found[2], found[3] ?? 'hive');
    });
    const file = el('input');
    file.type = 'file'; file.accept = '.java,.txt,text/plain'; file.hidden = true;
    file.addEventListener('change', () => { const f = file.files?.[0]; file.value = ''; if (f) void f.text().then((s) => this.replace(s)); });
    const open = t(button(), 'labOpen');
    open.addEventListener('click', () => file.click());
    const close = t(button('shut'), 'close'), show = t(button('show'), 'labCode');
    close.addEventListener('click', () => this.open(false));
    show.addEventListener('click', () => this.open(true));

    this.code.value = recall('labCode') ?? myAuto;
    Object.assign(this.code, { spellcheck: false, wrap: 'off', autocapitalize: 'off', autocomplete: 'off' });
    this.code.setAttribute('autocorrect', 'off');
    this.code.dir = this.gutter.dir = 'ltr';
    ui.label(this.code, 'labEditor');
    this.gutter.setAttribute('aria-hidden', 'true');
    this.code.addEventListener('scroll', () => { this.gutter.scrollTop = this.code.scrollTop; });
    this.code.addEventListener('input', () => { clearTimeout(this.timer); this.timer = window.setTimeout(() => this.check(), 300); });
    this.code.addEventListener('keydown', (e) => {
      // Tab writes four spaces; Escape first lets Tab leave the editor, as people without a mouse need.
      if (e.key === 'Escape') { this.stopBtn.disabled ? this.runBtn.focus() : this.stopBtn.focus(); return; }
      if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.code.setRangeText('    ', this.code.selectionStart, this.code.selectionEnd, 'end');
      this.code.dispatchEvent(new Event('input'));
    });
    this.problems.setAttribute('role', 'status');
    this.results.setAttribute('role', 'status');

    // ---- the buttons of the Driver Station ----
    ui.label(this.op, 'labOpMode');
    ui.label(this.place, 'labStart');
    this.place.append(...STARTS.map((p) => { const o = t(el('option'), PLACE_NAME[p]); o.value = p; return o; }));
    this.place.value = savedPlace();
    this.place.addEventListener('change', () => { keep('labStart', this.place.value); lab.reset(this.place.value as StartPlace); });
    this.op.addEventListener('change', () => this.buttons());
    this.runBtn.addEventListener('click', () => this.run());
    t(this.startBtn, 'labPlay').addEventListener('click', () => { lab.start(); this.stopBtn.focus(); });
    t(this.stopBtn, 'labStop').addEventListener('click', () => lab.stop());
    const bar = el('div', 'runbar', show, this.op, this.place, this.runBtn, this.startBtn, this.stopBtn);

    // ---- gamepad ----
    const setUp = t(button(), 'padSetUp');
    setUp.addEventListener('click', () => { this.teacher = this.teacher ? null : new Teacher(); this.padShown = ''; });
    this.teach.setAttribute('role', 'status');
    this.screenPad = new ScreenPad(ui);
    const list = el('ul', 'names');
    list.dir = 'ltr';
    list.append(...DEVICES.filter(([n]) => n !== 'Control Hub').map(([n, kind]) => el('li', '', el('code', '', n), ` ${kind}`)));
    const more = (key: Key, ...content: HTMLElement[]) => el('details', '', t(el('summary'), key), ...content);

    this.root.append(
      el('div', 'top', t(el('h2'), 'lab'), close), t(el('p', 'small'), 'labIntro'),
      el('div', 'row', examples, open, file), el('div', 'editor', this.gutter, this.code), this.kind, this.problems, this.results,
      el('section', 'pad', t(el('h3'), 'padTitle'), this.padNote, this.teach, setUp, more('padKeys', t(el('p'), 'padKeys1'), t(el('p'), 'padKeys2'))),
      more('labNames', t(el('p'), 'labNames1'), list), more('labLimits', t(el('p'), 'labLimits1'), t(el('p'), 'labLimits2'), t(el('p'), 'labLimits3')),
    );
    ui.label(this.root, 'lab');
    ui.controls.prepend(bar);
    ui.stage.append(this.screenPad.root);
    const app = ui.stage.parentElement!;
    app.classList.add('with-lab');
    app.append(this.root);

    lab.onPhase = () => { this.buttons(); this.showResult(); if (lab.phase !== this.phase) { this.phase = lab.phase; onPhase(lab.phase); } };
    ui.onLang(() => { nameAll(); this.showProblems(); this.showResult(); this.buttons(); this.padShown = ''; });
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keysHeld.clear());
    this.check();
    this.buttons();
  }
  private phase: LabPhase = 'idle';

  private open(on: boolean) { this.ui.stage.parentElement!.classList.toggle('coding', on); if (on) this.code.focus({ preventScroll: true }); }
  private replace(source: string, place = this.place.value as StartPlace) {
    if (this.lab.phase === 'init' || this.lab.phase === 'live') this.lab.stop();
    this.place.value = place;
    keep('labStart', place);
    this.lab.reset(place);
    // Through the editor's own undo list, so that a pasted program is not lost by a wrong press.
    this.code.focus(); this.code.select();
    if (!document.execCommand('insertText', false, source)) this.code.value = source;
    this.code.setSelectionRange(0, 0); this.code.scrollTop = 0;
    this.check();
  }

  // ---- checking ----

  private check() {
    clearTimeout(this.timer);
    keep('labCode', this.code.value);
    this.program = compile(this.code.value);
    const before = this.op.value, ops = this.program.opModes;
    this.op.replaceChildren(...ops.map((o) => { const e = el('option', '', `${o.name} (${o.kind === 'auto' ? 'AUTO' : 'TeleOp'})`); e.value = o.cls; return e; }));
    if (ops.some((o) => o.cls === before)) this.op.value = before;
    this.op.hidden = !ops.length;
    this.showProblems();
    this.buttons();
  }
  private get chosen(): OpModeInfo | undefined { return this.program.opModes.find((o) => o.cls === this.op.value); }

  private showProblems() {
    const { lang } = this.ui, all = [...this.program.problems].sort((a, b) => +!!a.warning - +!!b.warning || a.line - b.line), errors = all.filter((p) => !p.warning).length;
    const head = el('p', errors ? 'bad' : 'good');
    if (!this.code.value.trim()) setRaw(head, lang, text(lang, 'labEmpty'));
    else setRaw(head, lang, errors ? text(lang, 'labErrors').replace('{n}', String(errors)) : text(lang, 'labClean'));
    this.problems.replaceChildren(head, ...(this.code.value.trim() ? all.slice(0, 8) : []).map((p) => this.problem(p.line, p.message, p.hint, p.warning)));
    const count = this.code.value.split('\n').length, marked = new Map(all.map((p) => [p.line, p.warning ? 'warn' : 'err']));
    this.gutter.replaceChildren(...Array.from({ length: count }, (_, i) => { const c = marked.get(i + 1); return c ? el('b', c, `${i + 1}\n`) : `${i + 1}\n`; }));
    this.gutter.scrollTop = this.code.scrollTop;
  }
  private problem(line: number, message: string, hint?: Key, warning?: boolean): HTMLElement {
    const { lang } = this.ui, b = button(`problem${warning ? ' warn' : ''}`), head = el('b');
    setRaw(head, lang, `${text(lang, warning ? 'labWarning' : 'labLine')} ${line}`);
    b.append(head, ' ', ltr(message));
    if (hint) { const h = el('span', 'hint'); setRaw(h, lang, text(lang, hint)); b.append(h); }
    b.addEventListener('click', () => this.jump(line));
    return b;
  }
  private jump(line: number) {
    const lines = this.code.value.split('\n'), at = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    this.open(true);
    this.code.setSelectionRange(at, at + (lines[line - 1]?.length ?? 0));
    this.code.scrollTop = (line - 1) * parseFloat(getComputedStyle(this.code).lineHeight) - this.code.clientHeight / 2;
  }

  // ---- running ----

  private run() {
    this.check();
    const op = this.chosen;
    if (!op || !this.program.code) { this.open(true); this.problems.scrollIntoView({ block: 'nearest' }); return; }
    this.open(false);
    this.keysHeld.clear();
    this.lab.run(this.program, op);
    if (op.kind === 'teleop') this.startBtn.focus();
  }
  private buttons() {
    const { phase } = this.lab, busy = phase === 'init' || phase === 'live' || phase === 'working', teleop = this.chosen?.kind === 'teleop';
    this.kind.hidden = !this.chosen;
    if (this.chosen) {
      const why = el('span');
      setRaw(why, this.ui.lang, text(this.ui.lang, teleop ? 'labKindTeleop' : 'labKindAuto'));
      this.kind.replaceChildren(el('b', teleop ? 'teleop' : 'auto', teleop ? 'TeleOp' : 'AUTO'), ' ', ltr(this.chosen.name), ' ', why);
    }
    this.ui.words(this.runBtn, teleop ? 'labInit' : 'labRun');
    this.runBtn.hidden = busy;
    this.startBtn.hidden = phase !== 'init';
    this.stopBtn.hidden = !busy;
    this.stopBtn.disabled = !busy;
    this.op.disabled = this.place.disabled = busy;
    this.screenPad.root.hidden = phase !== 'init' && phase !== 'live';
  }

  private showResult() {
    const { lang } = this.ui, r = this.lab.result, out: HTMLElement[] = [];
    const say = (key: Key, values: Record<string, string | number> = {}, cls = '') => { const e = el('li', cls); setRaw(e, lang, Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), text(lang, key))); return e; };
    if (r) {
      const sec = (t: number) => (r.kind === 'auto' ? t : t - TELEOP_START).toFixed(1), list = el('ul');
      if (r.error) out.push(this.problem(r.error.line, r.error.text, 'labStopped'));
      if (r.movedInInit > 0.01) list.append(say('labMoved', { cm: (r.movedInInit * 100).toFixed(0) }, 'bad'));
      if (r.kind === 'auto') {
        if (!r.bare) list.append(say(r.leave ? 'labLeave' : 'labNoLeave', {}, r.leave ? 'good' : 'bad'), say(r.park ? 'labPark' : 'labNoPark', {}, r.park ? 'good' : ''));
        if (!r.error) list.append(r.ended === null ? say('labCut') : say('labEnded', { s: sec(r.ended) }));
      }
      if (!r.bare) list.append(say(r.tips ? 'labTip' : 'labNoTip', { n: r.tips }, r.tips ? 'good' : ''));
      list.append(say('labShots', { n: r.shots, held: r.held }));
      const name = (what: string) => text(lang, what === 'wall' ? 'labWall' : what.startsWith('flower') ? 'flower' : 'labStand');
      const hit = r.touches.slice(0, 5).map((q) => `${name(q.what)} ${sec(q.t)} s`).join(lang === 'ar' ? '، ' : ', ');
      if (hit) list.append(say(r.touches.length > 5 ? 'labTouchedMore' : 'labTouched', { list: hit }));
      const head = el('h3');
      setRaw(head, lang, text(lang, r.bare ? 'labResultBare' : 'labResult').replace('{n}', String(r.points)));
      out.unshift(head); out.push(list);
      const q = this.lab.tally;
      if (r.kind === 'auto' && !r.bare && !r.error && (!q || q.done === q.runs)) {
        const b = button();
        setRaw(b, lang, text(lang, 'labRepeat').replace('{n}', String(REPEATS)));
        b.addEventListener('click', () => this.lab.again(REPEATS));
        out.push(b);
      }
      if (q) {
        const p = el('p', 'tally');
        setRaw(p, lang, text(lang, 'labTally').replace('{done}', String(q.done)).replace('{runs}', String(q.runs)).replace('{leave}', String(q.leave)).replace('{park}', String(q.park)).replace('{tip}', String(q.tip)).replace('{touched}', String(q.touched)));
        out.push(p);
        if (q.error) { const e = el('p', 'bad'); setRaw(e, lang, text(lang, 'labTallyError').replace('{n}', String(q.error))); out.push(e); }
      }
    }
    this.results.replaceChildren(...out);
  }

  // ---- driving ----

  private key(e: KeyboardEvent, down: boolean) {
    if (!down) { this.keysHeld.delete(e.code); return; }
    const { phase } = this.lab;
    if (!KEYS[e.code] || (phase !== 'init' && phase !== 'live') || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    this.keysHeld.add(e.code);
    e.preventDefault();
  }

  /** What gamepad1 and gamepad2 say now. Called for every picture. */
  pads(): PadInput[] {
    let raw: (RawPad | null)[] = [];
    try { raw = [...(navigator.getGamepads?.() ?? [])]; } catch { /* not allowed on this page */ }
    const found = raw.filter((p): p is RawPad => p !== null);
    if (this.teacher) this.lesson(found[0]);
    this.describe(found[0]);
    const real = this.teacher ? [] : found.map((p) => readPad(p, this.layoutOf(p)));
    const first = merge([real[0] ?? REST, fromControls([...this.keysHeld].map((k) => KEYS[k]!)), this.screenPad.read()]);
    this.screenPad.show(first);
    return [first, real[1] ?? REST];
  }

  private readonly layouts = new Map<string, Layout | undefined>();
  private layoutOf(p: RawPad): Layout | undefined {
    if (!this.layouts.has(p.id)) { let l: Layout | undefined; try { l = JSON.parse(recall(`pad:${p.id}`) ?? 'null') ?? undefined; } catch { /* a broken note is no note */ } this.layouts.set(p.id, l); }
    return this.layouts.get(p.id);
  }

  private describe(p: RawPad | undefined) {
    const own = p && this.layoutOf(p), key = `${this.ui.lang}|${p?.id}|${!!own}|${this.teacher?.step ?? ''}`;
    if (key === this.padShown) return;
    this.padShown = key;
    const { lang } = this.ui;
    setRaw(this.padNote, lang, text(lang, !p ? 'padNone' : own ? 'padTaught' : p.mapping === 'standard' ? 'padReady' : 'padUnknown'));
    if (p) this.padNote.append(' ', ltr(p.id.replace(/\s*\((STANDARD GAMEPAD )?Vendor.*$/i, '')));
    this.teach.replaceChildren();
    if (!this.teacher) return;
    const ask = el('p', 'ask'), skip = button(), control = this.teacher.control;
    if (!p || !control) { setRaw(ask, lang, text(lang, 'padPress')); this.teach.append(ask); return; }
    setRaw(ask, lang, text(lang, 'padTeach').replace('{what}', text(lang, `ctl_${control}` as Key)));
    setRaw(skip, lang, text(lang, 'padSkip'));
    skip.addEventListener('click', () => this.teacher?.skip());
    this.teach.append(ask, skip);
  }
  private lesson(p: RawPad | undefined) {
    const t = this.teacher!;
    if (!p) return;
    if (t.control) t.watch(p);
    if (t.control) return;
    if (Object.keys(t.layout).length) { keep(`pad:${p.id}`, JSON.stringify(t.layout)); this.layouts.set(p.id, t.layout); }
    this.teacher = null;
  }
}

/** A gamepad drawn over the picture: shows what arrives, and can be used by touch or mouse. */
class ScreenPad {
  readonly root = el('div', 'screenpad');
  private readonly held = new Map<number, [Control, number][]>();
  private readonly spots = new Map<Control, HTMLElement>();
  private readonly knobs: [HTMLElement, 'left' | 'right'][] = [];
  private drawn = '';

  constructor(ui: Ui) {
    const press = (control: Control, face: string, cls = '') => {
      const b = ui.label(el('div', `key ${cls}`, face), `ctl_${control}` as Key);
      this.spots.set(control, b);
      this.grab(b, () => [[control, 1]]);
      return b;
    };
    const stick = (side: 'left' | 'right') => {
      const knob = el('i'), s = ui.label(el('div', 'stick', knob), side === 'left' ? 'ctl_left_stick' : 'ctl_right_stick');
      this.knobs.push([knob, side]);
      this.grab(s, (e) => {
        const r = s.getBoundingClientRect(), v = (d: number, size: number) => Math.min(1, Math.max(-1, d / (size * 0.38)));
        return [[`${side}_stick_x`, v(e.clientX - r.left - r.width / 2, r.width)], [`${side}_stick_y`, v(e.clientY - r.top - r.height / 2, r.height)]];
      });
      return s;
    };
    const cross = (cls: string, ...keys: HTMLElement[]) => el('div', `cross ${cls}`, ...keys);
    this.root.dir = 'ltr';
    this.root.append(
      el('div', 'half', el('div', 'shoulder', press('left_trigger', 'LT'), press('left_bumper', 'LB')), stick('left'), cross('dpad', press('dpad_up', '▲', 'n'), press('dpad_left', '◀', 'w'), press('dpad_right', '▶', 'e'), press('dpad_down', '▼', 's'))),
      el('div', 'half', cross('face', press('y', 'Y △', 'n'), press('x', 'X □', 'w'), press('b', 'B ○', 'e'), press('a', 'A ✕', 's')), stick('right'), el('div', 'shoulder', press('right_trigger', 'RT'), press('right_bumper', 'RB'))),
    );
  }
  private grab(e: HTMLElement, what: (p: PointerEvent) => [Control, number][]) {
    e.addEventListener('pointerdown', (p) => { e.setPointerCapture(p.pointerId); this.held.set(p.pointerId, what(p)); p.preventDefault(); });
    e.addEventListener('pointermove', (p) => { if (this.held.has(p.pointerId)) this.held.set(p.pointerId, what(p)); });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(end, (p) => this.held.delete(p.pointerId));
  }
  read(): PadInput { return fromControls([...this.held.values()].flat()); }
  show(p: PadInput) {
    const key = `${p.left_stick_x},${p.left_stick_y},${p.right_stick_x},${p.right_stick_y},${p.left_trigger},${p.right_trigger},${[...p.buttons]}`;
    if (key === this.drawn || this.root.hidden) return;
    this.drawn = key;
    for (const [k, side] of this.knobs) k.style.transform = `translate(${(p[`${side}_stick_x`] * 60).toFixed(0)}%, ${(p[`${side}_stick_y`] * 60).toFixed(0)}%)`;
    for (const [c, e] of this.spots) e.classList.toggle('on', c === 'left_trigger' || c === 'right_trigger' ? p[c] > 0.05 : p.buttons.has(c as never));
  }
}
