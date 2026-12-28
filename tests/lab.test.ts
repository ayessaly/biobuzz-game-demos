/** "Your code": buttons, driving, results and the messages people see when a program goes wrong. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guess, readPad, standard, Teacher, type RawPad } from '../src/player/gamepad';
import { Lab, STARTS, startPose } from '../src/scenarios/lab';
import { compile } from '../src/sim/session';
import { fieldObstacles, gap, robotBox } from '../src/collision';
import { REST, type PadInput } from '../src/sim/sdk';
import { field, outline, robot } from './data';

const example = (f: string) => readFileSync(new URL(`../src/examples/${f}.java`, import.meta.url), 'utf8');
const program = (body: string, note = '@Autonomous') => compile(`import com.qualcomm.robotcore.eventloop.opmode.*;\nimport com.qualcomm.robotcore.hardware.*;\n${note} public class T extends LinearOpMode { public void runOpMode() {\n${body}\n} }`);
const start = (p: ReturnType<typeof compile>, place: (typeof STARTS)[number] = 'hive') => { const lab = new Lab(field, robot, place); expect(p.problems.filter((q) => !q.warning)).toEqual([]); lab.run(p, p.opModes[0]!); return lab; };
const auto = (body: string, place?: (typeof STARTS)[number]) => { const lab = start(program(body), place); while (lab.phase === 'working') lab.tick(0, [], 50); return lab; };
const drive = (lab: Lab, seconds: number, pad: Partial<PadInput> = {}) => { for (let i = 0; i < seconds * 60; i++) lab.tick(1 / 60, [{ ...REST, ...pad }], 0); };
const pose = (lab: Lab) => { const s = lab.scenario.stateAt(lab.duration).robots[0]!; return s.pose; };

describe('AUTO', () => {
  it('ends at 30 s even if the program does not', () => {
    const lab = auto('waitForStart(); while (opModeIsActive()) { telemetry.addData("t", getRuntime()); telemetry.update(); }');
    expect(lab.phase).toBe('replay');
    expect(lab.result).toMatchObject({ error: null, ended: null, leave: false, park: false, points: 0 });
  });
  it('names the line of a mistake that shows only while running', () => {
    expect(auto('DcMotor m = hardwareMap.get(DcMotor.class, "left_motor");').result!.error).toMatchObject({ line: 4, text: expect.stringContaining('left_motor') });
    expect(auto('waitForStart();\nint[] a = new int[2];\na[2] = 1;').result!.error).toMatchObject({ line: 6, text: expect.stringContaining('ArrayIndexOutOfBounds') });
    expect(auto('waitForStart();\nwhile (true) { }').result!.error).toMatchObject({ line: 5, text: expect.stringContaining('never ends') });
  });
  it('notices a robot that moves before START', () => {
    const lab = auto('DcMotor l = hardwareMap.get(DcMotor.class, "left_drive"), r = hardwareMap.get(DcMotor.class, "right_drive");\nl.setPower(-0.5); r.setPower(0.5); waitForStart();');
    expect(lab.result!.movedInInit).toBeGreaterThan(0.05);
  });
  it('can be run again with other robots, and the picture stays', () => {
    const lab = start(compile(example('MyAuto')));
    while (lab.phase === 'working') lab.tick(0, [], 50);
    const before = pose(lab);
    lab.again(3);
    while (lab.tally!.done < 3) lab.tick(0, [], 50);
    expect(pose(lab)).toEqual(before);
    expect(lab.tally).toMatchObject({ done: 3, error: 0 });
  });
  it('starts every robot at a free place', () => {
    for (const place of STARTS) for (const o of fieldObstacles(field, outline.height)) expect(gap(robotBox(outline, startPose(place, field, robot)), o.box), `${place} ${o.name}`).toBeGreaterThan(0.005);
  });
});

describe('TeleOp', () => {
  it('waits for START, follows the sticks, stops with STOP and can be played back', () => {
    const lab = start(compile(example('MyTeleOp')), 'open');
    const from = pose(lab);
    expect(lab.phase).toBe('init');
    drive(lab, 1, { left_stick_y: -1 });
    expect(pose(lab)).toEqual(from);
    lab.start();
    drive(lab, 1, { left_stick_y: -1 });
    const far = pose(lab);
    expect(from.z - far.z).toBeGreaterThan(0.4); // stick up = forward = away from the audience
    expect(Math.abs(far.x - from.x)).toBeLessThan(0.05);
    drive(lab, 0.5);
    drive(lab, 0.5, { right_stick_x: 1 });
    expect(pose(lab).yaw).toBeLessThan(-0.3); // right = clockwise
    lab.stop();
    drive(lab, 6);
    expect(lab.phase).toBe('replay');
    expect(lab.result!.error).toBeNull();
    expect(lab.scenario.stateAt(0).robots[0]!.pose.z).toBeCloseTo(from.z, 3);
  });
  it('runs the goBILDA example: bumper held launches all four and tips the HIVE', () => {
    const lab = start(compile(example('BioBuzzStarterBotTeleop')));
    drive(lab, 0.5); lab.start();
    drive(lab, 8, { buttons: new Set(['right_bumper']) });
    lab.stop(); drive(lab, 6);
    expect(lab.result).toMatchObject({ shots: 4, held: 0, tips: 1, error: null });
  });
  it('stops by itself at the end of the match', () => {
    const lab = start(compile(example('MyTeleOp')));
    lab.start(); drive(lab, 127);
    expect(lab.phase).toBe('replay');
    expect(lab.lines.some((l) => l.phase === 'teleop')).toBe(true);
  });
  it('shows an error in INIT at once', () => {
    const lab = start(program('hardwareMap.get(Servo.class, "arm");', '@TeleOp'));
    drive(lab, 0.2);
    expect(lab.phase).toBe('replay');
    expect(lab.result!.error!.line).toBe(4);
  });
});

describe('gamepad', () => {
  const raw = (axes: number[], down: number[] = [], mapping = 'standard'): RawPad => ({ id: 'test', mapping, axes, buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: down.includes(i), value: +down.includes(i) })) });
  it('reads the standard layout', () => {
    const p = readPad(raw([0.02, -1, 0.5, 0], [0, 5, 7, 12]), standard);
    expect(p).toMatchObject({ left_stick_x: 0, left_stick_y: -1, right_stick_x: 0.5, right_trigger: 1, left_trigger: 0 });
    expect([...p.buttons].sort()).toEqual(['a', 'dpad_up', 'right_bumper']);
  });
  it('reads a D-pad that comes as a hat switch', () => {
    const at = (v: number) => [...readPad(raw([0, 0, 0, 0, 0, 0, 0, 0, 0, v], [], '')).buttons];
    expect([at(9 / 7), at(23 / 7), at(-1), at(-3 / 7), at(1 / 7), at(5 / 7)]).toEqual([[], [], ['dpad_up'], ['dpad_right'], ['dpad_down'], ['dpad_left']]);
    expect(guess(raw([0, 0]))).toBeTruthy();
  });
  it('learns a hat switch, all four directions', () => {
    const t = new Teacher(), at = (v: number) => raw([0, 0, v], [], ''), way: Record<string, number> = { dpad_up: -1, dpad_right: -3 / 7, dpad_down: 1 / 7, dpad_left: 5 / 7 };
    while (!t.control!.startsWith('dpad')) t.skip();
    for (let i = 0; t.control && i < 200; i++) t.watch(at(i % 20 < 10 ? 9 / 7 : way[t.control]!));
    for (const [name, v] of Object.entries(way)) expect([...readPad(at(v), t.layout).buttons]).toEqual([name]);
    expect(readPad(at(9 / 7), t.layout).buttons.size).toBe(0);
  });
  it('learns an unknown joystick: axes swapped, triggers from -1 to 1, D-pad on axes', () => {
    const rest = [0, 0, -1, 0, 0, -1, 0, 0], t = new Teacher(), axes = (k: number, v: number) => rest.map((r, i) => (i === k ? v : r));
    const moves: Record<string, RawPad> = {
      left_stick_y: raw(axes(1, 1)), left_stick_x: raw(axes(0, 1)), right_stick_y: raw(axes(4, -1)), right_stick_x: raw(axes(3, 1)), left_trigger: raw(axes(2, 0.4)), right_trigger: raw(axes(5, 1), [7]),
      left_bumper: raw(rest, [4]), right_bumper: raw(rest, [5]), y: raw(rest, [2]), b: raw(rest, [1]), a: raw(rest, [0]), x: raw(rest, [3]), dpad_up: raw(axes(7, -1)), dpad_right: raw(axes(6, 1)), dpad_down: raw(axes(7, 1)),
    };
    for (let i = 0; t.control && i < 400; i++) {
      if (t.control === 'dpad_left') { t.skip(); break; }
      t.watch(i % 20 < 10 ? raw(rest) : moves[t.control]!);
    }
    expect(t.control).toBeNull();
    const read = (p: RawPad) => readPad(p, t.layout);
    expect(read(raw(rest))).toMatchObject({ left_stick_y: 0, left_trigger: 0, right_trigger: 0, buttons: new Set() });
    expect(read(raw(axes(1, 1))).left_stick_y).toBe(-1); // this joystick counts the other way: up is still negative
    expect(read(raw(axes(4, -1))).right_stick_y).toBe(-1);
    expect(read(raw(axes(2, 1))).left_trigger).toBe(1);
    expect(read(raw(axes(2, 0))).left_trigger).toBeCloseTo(0.5);
    expect(read(raw(axes(7, 1))).buttons).toEqual(new Set(['dpad_down']));
    expect(read(raw(rest, [2])).buttons).toEqual(new Set(['y']));
  });
});
