/** Practice match, partner robot, FLOWER pickup and the referee game. Expected points are typed from the lesson plan and the manual. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { edit, FLOWER_SECONDS } from '../src/match/edit';
import { alliances, EMPTY, newRow, scoreOf, type Count } from '../src/match/practice';
import type { Tape } from '../src/match/tape';
import { CODES, tapeFile } from '../src/match/tapeList';
import { buildTape } from '../src/match/tape';
import { pairTape, playPair } from '../src/match/codes';
import { Lab, matesFrom, type Chosen, type StartPlace } from '../src/scenarios/lab';
import { buildReferee, REF_CASES, refNumber } from '../src/scenarios/referee';
import { scoreLines, totals } from '../src/scoring';
import { compile } from '../src/sim/session';
import { REST, type PadInput } from '../src/sim/sdk';
import { clockAt } from '../src/ui/match';
import { field, robot } from './data';

const java = (f: string) => readFileSync(new URL(`../src/examples/lessons/${f}.java`, import.meta.url), 'utf8');
const tape = (key: string) => JSON.parse(readFileSync(`public/models/game-${key}.json`, 'utf8')) as Tape;
const count = (c: Partial<Count>) => scoreOf({ ...EMPTY, ...c });
const partnerC = { LEVEL: "'C'" };
const lab = (place: StartPlace, mate: boolean, flower = 0) => { const l = new Lab(field, robot, place, { mate, flower }); l.setMates(matesFrom(tape('codeRoute'), field)); return l; };
const run = (l: Lab, source: string) => { const p = compile(source); l.run(p, p.opModes[0]!); while (l.phase === 'working') l.tick(0, [], 50); return l.result!; };

describe('counting a match', () => {
  it('gives 79 for the example of Lesson 12', () => {
    expect(count({ autoIn: 4, leave: true, park: true, teleIn: 19, endPark: true })).toMatchObject({ autoTips: 1, teleTips: 2, left: 3, auto: 28, teleop: 51, total: 79, swarm: 13 });
  });
  it('tips at 3, then every 8', () => {
    const tips = (a: number, t: number) => { const s = count({ autoIn: a, teleIn: t }); return [s.autoTips, s.teleTips, s.left]; };
    expect([tips(0, 0), tips(2, 0), tips(0, 3), tips(2, 1), tips(3, 0), tips(3, 8), tips(0, 11), tips(4, 7), tips(8, 4), tips(12, 0)])
      .toEqual([[0, 0, 0], [0, 0, 2], [0, 1, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 2, 0], [1, 0, 7], [1, 1, 0], [2, 0, 0]]);
  });
  it('counts the GARDEN for robots without a launcher', () => { expect(count({ leave: true, park: true, garden: 6, endPark: true }).total).toBe(3 + 5 + 6 + 5); });
  it('adds up alliances from round 2, SWARM at 16', () => {
    const rows = [newRow('one'), newRow('two'), newRow('three')];
    rows[0]!.ally = rows[1]!.ally = 'A';
    rows.forEach((r) => { r.cells = [{ points: 10, swarm: 8 }, { points: 50, swarm: 8 }, null]; });
    expect(alliances(rows)).toEqual([{ letter: 'A', round: 1, teams: ['one', 'two'], points: 100, swarm: true }]);
    rows[1]!.cells[1] = { points: 9, swarm: null };
    expect(alliances(rows)[0]).toMatchObject({ points: 59, swarm: null });
  });
  it('shows 3-2-1, 30 s, 8 s and 2:00', () => {
    expect([-3, -0.1, 0, 29.9, 30, 37.9, 38, 97.95, 98, 157.9, 158].map((t) => Object.values(clockAt(t)).join(' '))).toEqual(
      ['ready 3', 'ready 1', 'auto 0:30', 'auto 0:01', 'transition 0:08', 'transition 0:01', 'teleop 2:00', 'teleop 1:01', 'teleop 1:00', 'teleop 0:01', 'over 0:00']);
  });
});

describe('two real programs', () => {
  it.each(CODES)('%s is the run in the file', (key) => {
    const file = JSON.parse(readFileSync(`public/models/${tapeFile(key)}`, 'utf8')) as Tape, level = key === 'codeRoute' ? 'C' : 'D', red = totals(scoreLines(file.events)).red;
    const fresh = pairTape(level, playPair(level, 0, java('StarterBotRoute'), java('StarterBotPartner'), field, robot), file.program!.summary, robot);
    expect(JSON.parse(JSON.stringify(fresh))).toEqual(file);
    expect([red.total, red.tips]).toEqual(level === 'C' ? [36, 1] : [56, 2]);
    expect(buildTape(key, file, field).program!.parts.map((p) => p.screen(3))).toEqual([expect.stringContaining('Launch'), expect.stringContaining('Wait for the TIP')]);
  });
});

describe('with partner robot', () => {
  it('Partner level C fills the CELL, 36 points for both; with WAIT = 2 every launch misses', () => {
    const good = run(lab('far', true), edit(java('StarterBotPartner'), partnerC));
    expect(good).toMatchObject({ points: 36, landed: 4, shots: 4, leave: true, park: true, mate: { leave: true, park: true }, error: null });
    const early = run(lab('far', true), edit(java('StarterBotPartner'), { ...partnerC, WAIT: '2' }));
    expect(early).toMatchObject({ landed: 0, shots: 4, tips: 1 });
  });
  it('Route level C gets the Partner program at the other wall: also 36', () => {
    expect(run(lab('hive', true), edit(java('StarterBotRoute'), partnerC))).toMatchObject({ points: 36, mate: { leave: true, park: true } });
  });
  it('off means alone', () => {
    const alone = lab('far', false);
    expect(run(alone, edit(java('StarterBotPartner'), partnerC))).toMatchObject({ landed: 0, tips: 0, mate: null });
    expect(alone.scenario.stateAt(5).robots).toHaveLength(1);
  });
});

describe('FLOWER pickup', () => {
  const level = edit(java('StarterBotPartner'), { LEVEL: "'D'" });
  it('runs level D to the end: 4 out of the FLOWER, second TIP, 56 points', () => { expect(run(lab('far', true, FLOWER_SECONDS), level)).toMatchObject({ picked: 4, tips: 2, points: 56, landed: 8 }); });
  it('is off by default', () => { expect(run(lab('far', true), level)).toMatchObject({ picked: 0, tips: 1 }); });
});

describe('practice match with the simulated robot', () => {
  const chosen = (source: string): Chosen => { const program = compile(source); return { program, op: program.opModes[0]!, own: true }; };
  const drive = (l: Lab, seconds: number, pad: Partial<PadInput> = {}) => { for (let i = 0; i < seconds * 60 && l.phase === 'live'; i++) l.tick(1 / 60, [{ ...REST, ...pad }], 0); };
  it('plays AUTO, 8 seconds and TeleOp on one field, and scores the whole match', () => {
    const l = lab('hive', false), at = () => l.scenario.stateAt(l.duration).robots[0]!.pose;
    l.play(chosen(edit(java('StarterBotRoute'), partnerC)), chosen(java('StarterBotTeleOp')));
    expect(l.now).toBeCloseTo(-3);
    drive(l, 3.1, { left_stick_y: -1 });
    expect(l.now).toBeCloseTo(0.1, 1);
    drive(l, 31);
    const parked = at();
    expect(l.now).toBeGreaterThan(30.9);
    drive(l, 6, { left_stick_y: 1 }); // the sticks do nothing before TELEOP
    expect(Math.hypot(at().x - parked.x, at().z - parked.z)).toBeLessThan(0.01);
    drive(l, 3, { left_stick_y: 1 });
    expect(Math.hypot(at().x - parked.x, at().z - parked.z)).toBeGreaterThan(0.3);
    drive(l, 130, { left_stick_y: -1 });
    expect(l.phase).toBe('replay');
    expect(l.result).toMatchObject({ error: null, leave: true, park: true, match: { parkEnd: true, auto: 28 } });
    // The end is counted once: 28 in AUTO, PARK 5 and the 4 POLLEN that lie in the GARDEN from the start.
    expect(l.lines.filter((q) => q.alliance === 'red').map((q) => `${q.category} ${q.points}`).sort()).toEqual(['garden 4', 'hive_tip 20', 'leave 3', 'park 5', 'park 5']);
    expect(l.scenario.duration).toBeGreaterThan(158);
  }, 60_000);
  it('goes on to TeleOp after a crash in AUTO, and can be stopped in AUTO', () => {
    const crash = chosen('import com.qualcomm.robotcore.eventloop.opmode.*;\nimport com.qualcomm.robotcore.hardware.*;\n@Autonomous public class T extends LinearOpMode { public void runOpMode() {\nhardwareMap.get(DcMotor.class, "nope");\n} }');
    const l = lab('hive', false);
    l.play(crash, chosen(java('StarterBotTeleOp')));
    drive(l, 42);
    expect(l.phase).toBe('live');
    l.stop(); drive(l, 6);
    expect(l.result).toMatchObject({ error: { line: 4 }, match: { parkEnd: null } });
    l.play(chosen(java('StarterBotRoute')), chosen(java('StarterBotTeleOp')));
    drive(l, 8); l.stop();
    expect(l.phase).toBe('replay');
    expect(l.result!.match).toMatchObject({ parkEnd: null, auto: 0 });
  }, 60_000);
});

describe('you are the referee', () => {
  it.each(REF_CASES.map((c, i) => [i + 1, c] as const))('call %i hides the answer until the vote', (n, c) => {
    const ref = buildReferee(n, tape(c.key), field), s = ref.scenario;
    expect([s.calls, s.placed]).toEqual([[], []]);
    expect(JSON.stringify(s.captions)).not.toContain('G4');
    expect(ref.stop).toBeGreaterThan(3);
    expect(ref.stop).toBeLessThan(s.duration);
    expect(s.guide![0]!.from).toBe(0);
    ref.open = true;
    const now = s.calls!.filter((q) => q.severity !== 'count' && q.t <= s.matchTime(ref.stop) && s.matchTime(ref.stop) < q.until);
    if (c.right) { expect(ref.answer).toBe('ok'); expect(now).toEqual([]); } else expect(now.map((q) => q.rule)).toEqual([ref.rule]);
  });
  it('has the answers of the manual', () => {
    const answers = Object.fromEntries(REF_CASES.flatMap((c, i) => (c.right ? [] : [[c.key.slice(4), buildReferee(i + 1, tape(c.key), field).severity]])));
    expect(answers).toEqual({ G402: 'major', G403: 'warning', G407: 'warning', G408: 'warning', G409: 'warning', G410: 'major', G421: 'major', G426: 'minor' });
    expect(['referee', 'referee-3', 'referee-99'].map(refNumber)).toEqual([1, 3, 1]);
  });
});
