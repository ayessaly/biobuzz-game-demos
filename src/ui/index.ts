/** HTML around the 3D picture. Knows the clock and the list of views, nothing about three.js. */
import type { Team } from '../config/teams';
import { isLocalCopy, type Alliance } from '../data';
import { SPEEDS, type Clock } from '../player/clock';
import type { OfflineState } from '../offline';
import type { Call, Scenario, SceneKey, ViewId } from '../state';
import { button, el, ltr } from './dom';
import { setRaw, setText, text, type Key, type Lang } from './i18n';
import { clockText, manualName, Scoreboard } from './scoreboard';
import './style.css';

export interface UiActions { selectView(id: ViewId): void; selectDemo(key: SceneKey): void; update(): void }
/** A scoring event on the timeline. */
export interface TimelineMark { t: number; alliance: Alliance; clock: number; label: Key }

const VIEW_NAME: Record<string, Key> = {
  hives: 'hives', 'hive:red': 'hiveRed', 'hive:blue': 'hiveBlue', 'garden:red': 'gardenRed', 'garden:blue': 'gardenBlue', 'loading:red': 'loadingRed', 'loading:blue': 'loadingBlue',
};
/** Names in the list of demos; two pages share their address with a word of the scoreboard. */
const sceneName = (key: SceneKey): Key => (key === 'referee' ? 'refTitle' : key === 'match' ? 'matchTitle' : key);
const viewName = (id: ViewId): Key => (id.startsWith('flower:') ? 'flower' : VIEW_NAME[id]!);

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4v15H6zM14 4.5h4v15h-4z"/></svg>',
  restart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h3v15H5zM20 4.5v15L9 12z"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 3h3v8.5H18l-6 6-6-6h4.5zM4 19h16v2.5H4z"/></svg>',
  code: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 6 2.5 12l6.1 6 1.7-1.8L6 12l4.3-4.2zm6.8 0-1.7 1.8L18 12l-4.3 4.2 1.7 1.8 6.1-6z"/></svg>',
  timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 1.5h6v2.3H9zM12 5a8.6 8.6 0 1 0 0 17.2A8.6 8.6 0 0 0 12 5zm0 2.4a6.2 6.2 0 1 1 0 12.4 6.2 6.2 0 0 1 0-12.4zm-1.1 2v5h4.6v-2.1h-2.4V9.400z" fill-rule="evenodd"/></svg>',
  robot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v3h6v12H5V5h6zM8 9v3h3V9zm5 0v3h3V9zM3 19h18v2.5H3z" fill-rule="evenodd"/></svg>',
};

/** One file with the whole site, made by scripts/single.mjs next to index.html. */
const DOWNLOAD = 'BIOBUZZ-all-demos.html';
/** The Control Hub's own web page, reachable only on the robot's Wi-Fi. SDK 12.0: port 8080, no CORS headers, so a page can open it but not talk to it. */
const ROBOT_PAGE = 'http://192.168.43.1:8080/';

/** A referee: flag pointed for a warning, waved for a foul, arms crossed overhead for a MAJOR, arm counting for a pin. */
const person = (arms: string) => `<svg viewBox="0 0 64 72" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M32 34v20M32 54l-8 14M32 54l8 14"/>${arms}</g><circle cx="32" cy="22" r="7" fill="currentColor"/></svg>`;
const flag = (x: number, y: number) => `<path class="flag" d="M${x} ${y}h11v9h-11z"/>`;
const SIGNAL = {
  warning: person(`<path d="M32 38L18 46M32 38l18 2"/>${flag(50, 36)}`), minor: person(`<path d="M32 38L18 46M32 38L46 22"/>${flag(46, 10)}`),
  major: person('<path d="M32 38L20 26 40 5M32 38l12-12L24 5"/>'), count: person('<path d="M32 38L18 46M32 38l16-6"/>'),
};

export class Ui {
  readonly canvas = el('canvas');
  readonly stage = el('main', 'stage');
  readonly scoreboard: Scoreboard;
  readonly controls: HTMLElement;
  lang: Lang = 'en';
  private readonly langListeners: (() => void)[] = [];
  private readonly texts: [HTMLElement, Key][] = [];
  private readonly names: [HTMLElement, Key, string?][] = [];
  private readonly views = new Map<ViewId, HTMLButtonElement>();
  private readonly labels: HTMLElement[];
  private readonly teamBtns: HTMLButtonElement[] = [];
  private readonly pins: HTMLElement[];
  private readonly caption = el('p', 'caption');
  private captionKey: Key | null = null;
  private readonly hubTexts: HTMLElement[] = [];
  private readonly demos = el('select', 'clip');
  private readonly options: [HTMLOptionElement, SceneKey][] = [];
  private readonly groups: [HTMLOptGroupElement, Key][];
  private readonly call = el('section', 'call');
  private readonly slow = el('p', 'slow');
  private called = '';
  private readonly teams: readonly Team[];
  private readonly marks = el('div', 'marks');
  private markList: readonly TimelineMark[] = [];
  private live = false;
  private readonly playerBox: HTMLElement;
  private readonly manual = el('span', 'manual');
  private readonly status = el('p', 'status');
  private readonly toast = el('div', 'toast');
  private readonly offline = el('p', 'small');
  private readonly time = el('span', 'time');
  private readonly range = el('input');
  private readonly playBtn = button('icon primary');
  private readonly speedBtns: HTMLButtonElement[];
  private readonly langBtn = button('lang');

  constructor(root: HTMLElement, teams: readonly Team[], scenario: Scenario, private readonly clock: Clock, private readonly actions: UiActions, groups: readonly [Key, readonly SceneKey[]][], marks: readonly TimelineMark[]) {
    this.teams = teams;
    const { robots: present, labelKey: sceneKey, program } = scenario;
    const t = <E extends HTMLElement>(e: E, key: Key): E => { this.texts.push([e, key]); return e; };
    const name = <E extends HTMLElement>(e: E, key: Key, suffix?: string): E => { this.names.push([e, key, suffix]); return e; };

    // header
    this.langBtn.addEventListener('click', () => this.setLang(this.lang === 'en' ? 'ar' : 'en'));
    const about = t(button('about'), 'unofficial');
    about.setAttribute('aria-haspopup', 'dialog');
    const header = el('header', 'bar', t(el('h1'), 'title'), el('p', 'note', about, ' · ', this.manual));
    const icon = (svg: string) => { const i = el('i'); i.innerHTML = svg; return i; };
    const tools = el('div', 'tools');
    if (!isLocalCopy) {
      const save = name(el('a', 'tool', icon(ICON.download), t(el('span'), 'download')), 'downloadHint');
      save.href = DOWNLOAD;
      save.download = DOWNLOAD;
      // Browsers download from the network, not from the saved copy. Once the site is saved, hand the file over ourselves: works without internet.
      save.addEventListener('click', (e) => {
        if (!navigator.serviceWorker?.controller || save.href.startsWith('blob:')) return;
        e.preventDefault();
        void fetch(DOWNLOAD).then((r) => r.blob()).then((b) => {
          save.href = URL.createObjectURL(b);
          save.click();
          const used = save.href;
          save.href = DOWNLOAD;
          setTimeout(() => URL.revokeObjectURL(used), 60_000);
        });
      });
      tools.append(save);
    }
    const robotLink = (cls: string, ...content: Node[]) => {
      const a = el('a', cls, ...content);
      a.href = ROBOT_PAGE;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    };
    // One press opens the robot's page. The help stays behind in this tab, for when that page does not load.
    const robot = name(robotLink('tool', icon(ICON.robot), t(el('span'), 'robotPage')), 'robotHint');
    const dialog = (opener: HTMLElement, title: Key, ...content: HTMLElement[]) => {
      const close = t(button(), 'close');
      const d = name(el('dialog', 'panel', t(el('h2'), title), ...content, close), title);
      opener.addEventListener('click', () => d.showModal());
      close.addEventListener('click', () => d.close());
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
      d.addEventListener('keydown', (e) => e.stopPropagation());
      return d;
    };
    const robotPanel = dialog(robot, 'robotPage', t(el('p'), 'robotIntro'), el('ol', '', t(el('li'), 'robotStep1'), t(el('li'), 'robotStep2')), el('p', 'go', robotLink('tool primary', t(el('span'), 'robotOpen')), ltr(ROBOT_PAGE)), t(el('p', 'small'), 'robotNote'), ...(isLocalCopy ? [] : [t(this.offline, 'offlineNot')]));
    const aboutPanel = dialog(about, 'about', t(el('p'), 'about1'), t(el('p'), 'about2'), el('ul', '', t(el('li'), 'creditFirst'), t(el('li'), 'creditGobilda'), t(el('li'), 'creditRev')));
    // The way to "Your code" from every page, not only from the list.
    const code = name(el('a', 'tool primary', icon(ICON.code), t(el('span'), 'codeButton')), 'lab');
    code.href = '#lab';
    code.hidden = sceneKey === 'lab';
    const match = name(el('a', 'tool', icon(ICON.timer), t(el('span'), 'matchTitle')), 'matchTitle');
    match.href = '#match';
    tools.prepend(code, match);
    tools.append(robot, this.langBtn);
    header.append(tools, robotPanel, aboutPanel);
    this.scoreboard = new Scoreboard(teams, present);

    // 3D
    this.canvas.tabIndex = -1;
    this.canvas.setAttribute('role', 'img');
    name(this.canvas, 'scene');
    this.labels = present.map((i) => { const tm = teams[i]!; const l = el('div', `tag ${tm.alliance}`, ltr(tm.number)); l.hidden = true; l.setAttribute('aria-hidden', 'true'); return l; });
    this.pins = (scenario.pins ?? []).map((q) => { const e = t(el('div', q.key === 'red' || q.key === 'blue' ? `pin ${q.key}` : 'pin'), q.key); e.hidden = true; return e; });
    this.status.setAttribute('role', 'status');
    const ball = (kind: string, key: Key) => el('li', kind, t(el('span'), key));
    const legend = el('ul', 'legend', ball('pollen', 'pollen'), ball('nectar_red', 'nectarRed'), ball('nectar_blue', 'nectarBlue'));
    this.groups = groups.map(([label, keys]) => {
      const g = el('optgroup');
      for (const key of keys) { const o = el('option'); o.value = key; o.selected = key === sceneKey; this.options.push([o, key]); g.append(o); }
      this.demos.append(g);
      return [g, label];
    });
    this.demos.addEventListener('change', () => this.actions.selectDemo(this.demos.value as SceneKey));
    name(this.demos, 'chooseDemo');
    const corner = el('div', 'corner', this.demos, legend);
    if (scenario.kinds?.includes('generic')) corner.append(t(el('p', 'invented'), 'invented'));
    if (scenario.note) corner.append(t(el('p', 'assumed'), scenario.note));
    this.stage.append(this.canvas, ...this.labels, ...this.pins, corner, this.scoreboard.callouts);
    if (program) {
      this.stage.classList.add('code');
      for (const q of program.parts) {
        const screen = el('pre'), tm = teams[q.team]!;
        screen.dir = 'ltr';
        this.hubTexts.push(screen);
        const whose = program.parts.length > 1 ? [el('b', `badge ${tm.alliance}`, ltr(tm.number)), ' '] : [t(el('b'), 'driverHub'), ' '];
        corner.append(el('section', 'hub', el('p', '', ...whose, ...(q.file ? [ltr(q.file)] : [])), screen));
      }
      const s = program.summary;
      if (s) {
        const part = (key: Key, n: number) => el('span', '', t(el('span'), key), ' ', ltr(`${n}/${s.runs}`));
        corner.append(el('p', 'repeats', t(el('b'), 'repeats'), part('hive_tip', s.tip), part('leave', s.leave), part('park', s.park)));
      }
    }
    this.call.hidden = this.slow.hidden = true;
    this.call.setAttribute('role', 'status');
    if (scenario.calls?.length || scenario.referee) { this.stage.classList.add('fouls'); this.stage.append(this.call, t(this.slow, 'slowMotion')); }
    this.toast.hidden = true;
    this.toast.setAttribute('role', 'status');
    this.stage.append(this.status, this.toast);

    // cameras
    const nav = name(el('nav', 'views'), 'views');
    const add = (id: ViewId, b: HTMLButtonElement) => {
      b.addEventListener('click', () => this.actions.selectView(id));
      b.setAttribute('aria-keyshortcuts', String(this.views.size + 1));
      this.views.set(id, b);
      nav.append(b);
    };
    if (scenario.guide) add('guided', t(button(), 'guided'));
    add('overview', t(button(), 'overview'));
    add('top', t(button(), 'top'));
    for (const id of scenario.closeUps ?? ['hive:red', 'hive:blue'] as const) add(id, t(button(), viewName(id)));
    present.forEach((i) => {
      const tm = teams[i]!;
      const b = button(`team ${tm.alliance}`);
      b.append(ltr(tm.number));
      const role = scenario.roles?.[present.indexOf(i)];
      if (role) b.append(' ', t(el('small'), role));
      this.teamBtns.push(b);
      add(`robot:${i}`, name(b, tm.alliance === 'red' ? 'followRed' : 'followBlue', tm.number));
    });

    // player: transport stays left-to-right in both languages, like the time it shows
    const restart = name(button('icon'), 'restart');
    restart.innerHTML = ICON.restart;
    restart.addEventListener('click', () => clock.restart());
    this.playBtn.addEventListener('click', () => clock.toggle());
    this.range.type = 'range';
    Object.assign(this.range, { min: '0', max: String(clock.duration), step: '0.01' });
    this.range.addEventListener('input', () => clock.seek(Number(this.range.value)));
    name(this.range, 'timeline');
    const speeds = name(el('div', 'speeds'), 'speed');
    speeds.setAttribute('role', 'group');
    this.speedBtns = SPEEDS.map((s) => {
      const b = button();
      b.append(ltr(`${s}×`));
      b.addEventListener('click', () => clock.setSpeed(s));
      speeds.append(b);
      return b;
    });
    this.setMarks(marks);
    const line = el('div', 'line', this.range, this.marks);
    const player = name(el('section', 'player', restart, this.playBtn, line, this.time, speeds), 'player');
    player.dir = 'ltr';
    this.playerBox = player;

    const keys = t(el('p', 'keys'), 'keys');
    root.replaceChildren(header, this.scoreboard.root, this.stage, this.caption, (this.controls = el('div', 'controls', nav, player, keys)));

    clock.onChange(() => this.showClock());
    window.addEventListener('keydown', (e) => this.onKey(e));
    let saved: string | null = null;
    try { saved = localStorage.getItem('lang'); } catch { /* storage may be blocked */ }
    this.setLang(saved === 'ar' || saved === 'en' ? saved : 'en');
  }

  /** Fill an element with a text, now and after every change of language. */
  words<E extends HTMLElement>(e: E, key: Key): E { const old = this.texts.find(([x]) => x === e); if (old) old[1] = key; else this.texts.push([e, key]); setText(e, this.lang, key); return e; }
  label<E extends HTMLElement>(e: E, key: Key): E { this.names.push([e, key]); e.setAttribute('aria-label', text(this.lang, key)); return e; }
  onLang(f: () => void) { this.langListeners.push(f); }

  /** Points on the timeline. */
  setMarks(marks: readonly TimelineMark[]) {
    this.marks.replaceChildren(...marks.map((m) => {
      const b = el('i', m.alliance);
      b.style.left = `${(100 * m.t) / this.clock.duration}%`;
      b.setAttribute('aria-label', `${text(this.lang, m.label)} ${clockText(m.clock)}`);
      return b;
    }));
    this.markList = marks;
  }
  /** While a person drives, the picture follows real time: the player and its keys rest. */
  setLive(live: boolean) { this.live = live; if (live) this.toast.hidden = true; this.playerBox.inert = live; this.stage.parentElement?.classList.toggle('live', live); }

  /** "Your code": the partner comes and goes. `i` = place in the list of robots of this demo. */
  showRobot(i: number, team: number, on: boolean) { this.teamBtns[i]!.hidden = !on; this.scoreboard.setPresent(team, on); }

  setStatus(key: Key | null, detail = '') {
    this.status.hidden = key === null;
    if (key) { setText(this.status, this.lang, key); if (detail) this.status.append(' ', ltr(detail)); }
  }

  /** Tells people that the page is saved, or that a newer one waits. */
  showOffline(state: OfflineState) {
    const say = (e: HTMLElement, key: Key) => this.words(e, key);
    say(this.offline, 'offlineReady');
    if (state === 'ready') return;
    const close = button();
    close.addEventListener('click', () => { this.toast.hidden = true; });
    const parts: HTMLElement[] = [say(el('p'), state === 'saved' ? 'offlineSaved' : 'offlineUpdate')];
    if (state === 'update') {
      const use = say(button('primary'), 'offlineUse');
      use.addEventListener('click', () => this.actions.update());
      parts.push(use);
    } else setTimeout(() => { if (close.isConnected) this.toast.hidden = true; }, 8000);
    this.toast.replaceChildren(...parts, say(close, 'close'));
    this.toast.hidden = this.live; // not over the sticks
  }

  showView(id: ViewId) {
    for (const [k, b] of this.views) b.setAttribute('aria-pressed', String(k === id));
  }

  /** The sentence under the picture that says what is going on. */
  showCaption(key: Key) {
    if (key === this.captionKey) return;
    this.captionKey = key;
    setText(this.caption, this.lang, key);
  }

  /** The referee's signal, or nothing. A pin shows its seconds. */
  showCall(c: Call | null, match: number) {
    const seconds = c?.severity === 'count' ? (match - c.t).toFixed(1) : '', key = c ? `${this.lang}${c.t}${c.severity}${seconds}` : '';
    if (key === this.called) return;
    this.called = key;
    this.call.hidden = c === null;
    if (!c) return;
    const tm = this.teams[c.team]!, name = { warning: 'Warning', minor: 'Minor', major: 'Major', count: 'Count' }[c.severity] as 'Warning' | 'Minor' | 'Major' | 'Count';
    const line = (cls: string, k: Key) => { const e = el('span', cls); setText(e, this.lang, k); return e; };
    this.call.className = `call ${c.severity}`;
    this.call.innerHTML = SIGNAL[c.severity];
    this.call.append(el('div', '', line('who', 'referee'), line('what', `sig${name}`), el('span', 'to', el('b', `badge ${tm.alliance}`, ltr(tm.number)), ' ', ltr(c.rule), ...(seconds ? [' ', ltr(`${seconds} s`)] : [])), line('why', `sign${name}`)));
  }
  showSlow(on: boolean) { this.slow.hidden = !on; }

  /** Text the running program sends to the Driver Hub. */
  showHub(i: number, lines: string) { const e = this.hubTexts[i]!; if (e.textContent !== lines) e.textContent = lines; }

  /** Place a number label over a robot (CSS pixels in the stage), or hide it. */
  showLabel(i: number, at: { x: number; y: number } | null) {
    const l = this.labels[i]!;
    l.hidden = at === null;
    if (at) l.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  showPin(i: number, at: { x: number; y: number } | null) {
    const e = this.pins[i]!;
    e.hidden = at === null;
    if (at) e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`;
  }

  setLang(lang: Lang) {
    this.lang = lang;
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = text(lang, 'title');
    for (const [e, k] of this.texts) setText(e, lang, k);
    for (const [e, k, s] of this.names) {
      e.setAttribute('aria-label', s ? `${text(lang, k)} ${s}` : text(lang, k));
      if (e.classList.contains('tool')) e.title = text(lang, k);
    }
    for (const [o, k] of this.options) o.textContent = text(lang, sceneName(k));
    for (const [g, k] of this.groups) g.label = text(lang, k);
    this.scoreboard.setLang(lang);
    this.called = '';
    setRaw(this.manual, lang, manualName(lang));
    if (this.captionKey) setText(this.caption, lang, this.captionKey);
    this.langBtn.textContent = text(lang, 'language');
    this.langBtn.lang = lang === 'en' ? 'ar' : 'en';
    try { localStorage.setItem('lang', lang); } catch { /* storage may be blocked */ }
    this.setMarks(this.markList);
    this.showClock();
    for (const f of this.langListeners) f();
  }

  private showClock() {
    const { time, playing, speed, duration } = this.clock;
    const mode = playing ? 'pause' : 'play';
    if (this.playBtn.dataset.mode !== mode) { this.playBtn.dataset.mode = mode; this.playBtn.innerHTML = ICON[mode]; }
    this.playBtn.setAttribute('aria-label', text(this.lang, mode));
    if (this.range.max !== String(duration)) this.range.max = String(duration);
    this.range.value = String(time);
    this.range.style.setProperty('--done', `${(100 * time) / duration}%`);
    this.range.setAttribute('aria-valuetext', `${time.toFixed(1)} / ${duration.toFixed(1)}`);
    this.time.textContent = `${time.toFixed(1)} / ${duration.toFixed(1)}`;
    this.speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === speed)));
  }

  private onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || this.live || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    const on = e.target, c = this.clock;
    if (e.key === ' ') { if (on instanceof HTMLButtonElement) return; c.toggle(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') c.seek(c.time + (e.key === 'ArrowLeft' ? -0.5 : 0.5));
    else if (e.code === 'KeyR') c.restart();
    else if (e.code === 'KeyL') this.setLang(this.lang === 'en' ? 'ar' : 'en');
    else if (e.key === '+' || e.key === '=' || e.key === '-') {
      const i = SPEEDS.indexOf(c.speed) + (e.key === '-' ? -1 : 1);
      c.setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i))]!);
    } else if (/^[1-9]$/.test(e.key)) { const id = [...this.views.keys()][Number(e.key) - 1]; if (id) this.actions.selectView(id); }
    else return;
    e.preventDefault();
  }
}
