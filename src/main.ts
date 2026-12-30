import * as THREE from 'three';
import { Cameras } from './cameras';
import { teams } from './config/teams';
import { fetchJson, type FieldData, type RobotData } from './data';
import { Clock } from './player/clock';
import { createRobots } from './robots';
import { buildTape, type Tape } from './match/tape';
import { FOULS, tapeFile, TAPES } from './match/tapeList';
import { keepOffline } from './offline';
import { matchClock } from './rules';
import { buildEndgame } from './scenarios/endgame';
import { buildFlower } from './scenarios/flower';
import { buildGarden } from './scenarios/garden';
import { Lab } from './scenarios/lab';
import { buildRecorded, type RunFile } from './scenarios/recorded';
import { buildTipRed } from './scenarios/tipRed';
import { buildTour } from './scenarios/tour';
import { createBalls } from './scene/balls';
import { createField } from './scene/field';
import { Highlights, type Mark } from './scene/highlight';
import { Stage } from './scene/stage';
import { pendingLines, scoreLines, type ScoreLine } from './scoring';
import type { Scenario, SceneKey, ViewId } from './state';
import { Ui, type TimelineMark } from './ui';
import { LabPanel, savedPlace } from './ui/lab';
import type { Key } from './ui/i18n';
import { CALLOUT } from './ui/scoreboard';

/** Below this digit height on screen (CSS px) a plaque is too small to read and the label takes over. */
const READABLE_PX = 13;
const LABEL_HEIGHT = 0.36;

/** Where on the field a score line points to. */
function markOf(l: ScoreLine, flowerNames: string[]): Pick<Mark, 'at'> {
  if (l.category === 'hive_tip' || l.category === 'cell_remaining') return { at: `hive:${l.alliance}` };
  if (l.category === 'park') return { at: `loading:${l.alliance}` };
  if (l.flower !== undefined) return { at: `flower:${flowerNames[l.flower]!}` };
  if (l.category === 'garden') return { at: `garden:${l.alliance}` };
  return { at: 'robot' };
}

let selectView: (id: ViewId) => void = () => {};
let ui: Ui | undefined;
const root = document.getElementById('app')!;

/** Every demo: worked out here, or the recording it plays if real code drives it. */
const DEMOS: Record<Exclude<SceneKey, (typeof TAPES)[number] | 'lab'>, string | ((field: FieldData, robot: RobotData) => { scenario: Scenario })> = {
  tour: buildTour, demoTip: buildTipRed, demoFlower: buildFlower, demoGarden: buildGarden, demoEnd: buildEndgame,
  runGobilda: 'run-gobilda.json', runPark: 'run-park.json', runSide: 'run-side.json', runDuo: 'run-duo.json',
};
const GROUPS: [Key, SceneKey[]][] = [
  ['groupTour', ['tour']], ['groupScore', ['demoTip', 'demoFlower', 'demoGarden', 'demoEnd']], ['groupFoul', FOULS],
  ['groupMatch', ['matchNew', 'matchStrong']], ['groupLab', ['lab']], ['groupCode', ['runGobilda', 'runPark', 'runSide', 'runDuo']],
];
const scenes = GROUPS.flatMap(([, keys]) => keys);
const isTape = (key: SceneKey): key is (typeof TAPES)[number] => (TAPES as readonly SceneKey[]).includes(key);

async function start() {
  const [field, robot] = await Promise.all([fetchJson<FieldData>('field.json'), fetchJson<RobotData>('robot.json')]);
  const wanted = location.hash.slice(1) as SceneKey, key = scenes.includes(wanted) ? wanted : 'tour', demo = isTape(key) || key === 'lab' ? null : DEMOS[key];
  const lab = key === 'lab' ? new Lab(field, robot, savedPlace()) : null;
  let scenario: Scenario;
  if (lab) scenario = lab.scenario;
  else if (demo === null) scenario = buildTape(key, await fetchJson<Tape>(tapeFile(key as (typeof TAPES)[number])), field);
  else if (typeof demo === 'string') {
    const f = await fetchJson<RunFile>(demo);
    scenario = buildRecorded(field, robot, f.parts, key, f.summary).scenario;
  } else scenario = demo(field, robot).scenario;
  const lines = scoreLines(scenario.events);
  const clock = new Clock(scenario.duration);
  const marksOf = (all: readonly ScoreLine[]): TimelineMark[] => all.map((l) => ({ t: scenario.clipTime(l.t), alliance: l.alliance, clock: matchClock(l.t - 1e-6).left, label: l.category }));
  const marks = marksOf(lines);
  for (const q of scenario.placed ?? []) marks.push({ t: scenario.clipTime(q.t), alliance: teams[q.team]!.alliance, clock: matchClock(q.t - 1e-6).left, label: q.category });
  ui = new Ui(root, teams, scenario, clock, {
    selectView: (id) => selectView(id),
    // A fresh start is the simplest way to change everything at once; it also works in the one-file page.
    selectDemo: (next) => { location.hash = next; },
    update: () => { location.reload(); },
  }, GROUPS, marks);
  const panel = lab && new LabPanel(ui, lab, (phase) => {
    // A new run is played from its start; after driving, the picture stays where the drive ended.
    ui!.setLive(phase === 'init' || phase === 'live');
    clock.pause();
    clock.setDuration(lab.duration, lab.result?.kind === 'teleop' ? lab.duration : 0);
    ui!.setMarks(phase === 'replay' ? marksOf(lab.lines) : []);
    if (phase === 'replay' && lab.result?.kind === 'auto') clock.play();
  });
  // Also when somebody opens a link to another demo, or goes back, in a tab where the page is already open.
  window.addEventListener('hashchange', () => { const next = location.hash.slice(1); if (next !== key && (scenes as string[]).includes(next)) location.reload(); });
  await run(ui, clock, field, robot, scenario, () => lab?.lines ?? lines, (dt) => {
    if (!lab || !panel) return 0;
    lab.tick(dt, panel.pads(), 24);
    if (lab.phase === 'init' || lab.phase === 'live') clock.setDuration(lab.duration, lab.duration);
    return lab.version;
  });
}

async function run(ui: Ui, clock: Clock, field: FieldData, robot: RobotData, scenario: Scenario, linesNow: () => ScoreLine[], work: (dt: number) => number) {
  ui.setStatus('loading');
  const stage = new Stage(ui.canvas);
  const present = scenario.robots;
  const [fieldView, robots] = await Promise.all([
    createField(field), createRobots(present.map((i) => teams[i]!), scenario.kinds ?? present.map(() => 'starterbot'), robot, Math.min(8, stage.renderer.capabilities.getMaxAnisotropy())),
  ]);
  const balls = createBalls(field);
  const highlights = new Highlights(field, fieldView);
  stage.scene.add(fieldView.root, balls.root, highlights.root, ...robots.map((r) => r.root));

  const flowerNames = Object.keys(field.flowers);

  const showScore = (t: number) => {
    const match = scenario.matchTime(t);
    const settled = linesNow().filter((l) => l.t <= match);
    const fresh = settled.filter((l) => t - scenario.clipTime(l.t) < CALLOUT);
    const pending = state.bare ? [] : pendingLines(match, scenario.factsAt(match));
    const placed = (scenario.placed ?? []).filter((q) => q.t <= match && t - scenario.clipTime(q.t) < CALLOUT).slice(-1).filter(() => pending.length);
    ui.scoreboard.show({ match, settled, fresh, pending, placed, full: scenario.full });
    ui.showCaption(scenario.captions.filter((c) => c.from <= t).at(-1)!.key);
    ui.showCall((scenario.calls ?? []).filter((c) => c.t <= match && match < c.until).at(-1) ?? null, match);
    ui.showSlow(scenario.slow?.(t) ?? false);
    scenario.program?.parts.forEach((q, i) => ui.showHub(i, q.screen(t)));
    const fade = (from: number) => { const age = t - from; return Math.min(1, (CALLOUT - age) / 0.8) * (0.7 + 0.3 * Math.cos(age * 5)); };
    highlights.show([...(scenario.lit?.(t) ?? []), ...placed.map((q) => ({ at: q.spot, alliance: teams[q.team]!.alliance, strength: fade(scenario.clipTime(q.t)) })), ...fresh.map((l) => {
      const i = l.team === undefined ? 0 : present.indexOf(l.team);
      return { ...markOf(l, flowerNames), pose: state.robots[Math.max(0, i)]!.pose, alliance: l.alliance, strength: fade(scenario.clipTime(l.t)) };
    })]);
  };

  let state = scenario.stateAt(0);
  let version = 0;
  let shown = NaN; // time of the state now in the scene
  let dirty = true;
  const invalidate = () => { dirty = true; };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cameras = new Cameras(ui.canvas, field, (i) => state.robots[present.indexOf(i)]!.pose, () => still.matches, invalidate);

  const labelAt = new THREE.Vector3();
  const drawLabels = () => {
    robots.forEach((r, i) => {
      const p = state.robots[i]!.pose;
      labelAt.set(p.x, LABEL_HEIGHT, p.z);
      // In a hive close-up the hive matters: no label on top of it.
      const covers = cameras.current.startsWith('hive:') && fieldView.hiveBetween(cameras.camera.position, labelAt);
      labelAt.project(cameras.camera);
      const visible = Math.abs(labelAt.x) < 1 && Math.abs(labelAt.y) < 1 && labelAt.z < 1;
      const small = r.digitPixels(cameras.camera, stage.height) < READABLE_PX;
      ui.showLabel(i, visible && small && !covers ? { x: ((labelAt.x + 1) / 2) * stage.width, y: ((1 - labelAt.y) / 2) * stage.height } : null);
    });
  };

  const pins = scenario.pins ?? [];
  const drawPins = () => pins.forEach((q, i) => {
    labelAt.set(...q.at).project(cameras.camera);
    const visible = guided && clock.time >= q.from && clock.time < q.to && labelAt.z < 1;
    ui.showPin(i, visible ? { x: ((labelAt.x + 1) / 2) * stage.width, y: ((1 - labelAt.y) / 2) * stage.height } : null);
  });

  // The guided view follows the scenario's list of cameras until a person picks a view.
  let guided = scenario.guide !== undefined;
  const guide = (instant?: boolean, always = false) => {
    const next = scenario.guide!.filter((g) => g.from <= clock.time).at(-1)!.view;
    if (always || next !== cameras.current) cameras.select(next, instant);
  };

  let frames = 0;
  const frame = (dt: number) => {
    clock.advance(dt);
    const now = work(dt), moved = clock.time !== shown || now !== version;
    if (moved) {
      version = now;
      shown = clock.time;
      state = scenario.stateAt(shown);
      robots.forEach((r, i) => r.apply(state.robots[i]!));
      fieldView.setHiveAngle('red', state.hives.red);
      fieldView.setHiveAngle('blue', state.hives.blue);
      balls.setPositions(state.balls);
      fieldView.setBare(state.bare ?? false);
      showScore(shown);
    }
    if (guided) guide();
    if (cameras.update(dt)) dirty = true;
    if (!moved && !dirty) return;
    dirty = false;
    cameras.camera.updateMatrixWorld();
    stage.scene.updateMatrixWorld();
    stage.render(cameras.camera, moved);
    drawLabels();
    drawPins();
    frames++;
  };

  const show = (id: ViewId, instant?: boolean) => {
    guided = id === 'guided';
    if (guided) guide(instant, true); else cameras.select(id, instant);
    ui.showView(id);
    dirty = true;
  };
  selectView = show;
  if (guided) show('guided', true); else ui.showView(cameras.current);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = ui.stage;
    if (!w || !h) return;
    stage.resize(w, h);
    cameras.resize(w, h);
    dirty = true;
  };
  new ResizeObserver(resize).observe(ui.stage);
  resize();

  const debug = new URLSearchParams(location.search).has('debug');
  if (debug) {
    // Hand control for automatic checks: no loop, one frame per call.
    Object.assign(window, {
      viewer: {
        clock, cameras, step: frame, renderer: stage.renderer,
        view(id: ViewId) { show(id, true); },
        get frames() { return frames; },
      },
    });
    frame(0);
  } else {
    let last = performance.now();
    const loop = (now: number) => {
      frame(Math.min(0.1, (now - last) / 1000)); // a hidden tab does not make the clip jump
      last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  ui.setStatus(null);
}

start().then(() => keepOffline((s) => ui?.showOffline(s))).catch((e: unknown) => {
  console.error(e);
  if (!ui) root.textContent = String(e);
  ui?.setStatus('failed', e instanceof Error ? e.message : String(e));
});
