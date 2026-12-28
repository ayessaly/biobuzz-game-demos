/**
 * A USB gamepad, read through the browser, in the words of the SDK's Gamepad.
 * Browsers know the usual gamepads ("standard" layout). Any other joystick can be taught: one press per control.
 */
import { BUTTONS, REST, type Button, type PadInput } from '../sim/sdk';

/** What the browser tells about a gamepad. */
export interface RawPad { id: string; mapping: string; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
/** Where a control is found: a button, or an axis that goes from `rest` to `full`. */
export type Source = { b: number } | { a: number; rest: number; full: number };
export const STICKS = ['left_stick_x', 'left_stick_y', 'right_stick_x', 'right_stick_y'] as const;
export const TRIGGERS = ['left_trigger', 'right_trigger'] as const;
export type Control = (typeof STICKS)[number] | (typeof TRIGGERS)[number] | Button;
export type Layout = Partial<Record<Control, Source>>;

const STANDARD: Button[] = ['a', 'b', 'x', 'y', 'left_bumper', 'right_bumper'];
const axis = (a: number, rest = 0, full = 1): Source => ({ a, rest, full });
/** W3C "standard gamepad": 0 is the lower button, 6 and 7 the triggers, 12 to 15 the D-pad. */
export const standard: Layout = {
  left_stick_x: axis(0), left_stick_y: axis(1), right_stick_x: axis(2), right_stick_y: axis(3),
  left_trigger: { b: 6 }, right_trigger: { b: 7 }, ...Object.fromEntries(STANDARD.map((n, b) => [n, { b }])),
  back: { b: 8 }, start: { b: 9 }, left_stick_button: { b: 10 }, right_stick_button: { b: 11 },
  dpad_up: { b: 12 }, dpad_down: { b: 13 }, dpad_left: { b: 14 }, dpad_right: { b: 15 }, guide: { b: 16 }, touchpad: { b: 17 },
};
/** Best guess for a joystick the browser does not know: the common DirectInput order, D-pad as a hat switch on axis 9. */
export const guess = (p: RawPad): Layout => {
  const hat = (full: number): Source => axis(9, 9 / 7, full);
  return {
    left_stick_x: axis(0), left_stick_y: axis(1), right_stick_x: axis(2), right_stick_y: axis(p.axes.length > 5 ? 5 : 3),
    left_trigger: { b: 6 }, right_trigger: { b: 7 }, x: { b: 0 }, a: { b: 1 }, b: { b: 2 }, y: { b: 3 }, left_bumper: { b: 4 }, right_bumper: { b: 5 },
    back: { b: 8 }, start: { b: 9 }, left_stick_button: { b: 10 }, right_stick_button: { b: 11 },
    ...(p.axes.length > 9 ? { dpad_up: hat(-1), dpad_right: hat(-3 / 7), dpad_down: hat(1 / 7), dpad_left: hat(5 / 7) } : {}),
  };
};

/** Old sticks do not come back to exactly 0; the Driver Hub's own limit is not known to us. */
export const DEAD = 0.05;
const limit = (v: number, low: number) => Math.min(1, Math.max(low, v));

export function readPad(p: RawPad, layout: Layout = p.mapping === 'standard' ? standard : guess(p)): PadInput {
  const part = (s: Source | undefined): number => {
    if (!s) return 0;
    if ('b' in s) { const b = p.buttons[s.b]; return b ? Math.max(b.value, b.pressed && !b.value ? 1 : 0) : 0; }
    const v = p.axes[s.a];
    return v === undefined ? 0 : (v - s.rest) / (s.full - s.rest);
  };
  // A D-pad on an axis has one value per direction: only that value counts.
  const pressed = (s: Source | undefined) => (s && 'a' in s ? Math.abs((p.axes[s.a] ?? 9) - s.full) < 0.2 : part(s) > 0.5);
  const stick = (k: Control) => { const v = limit(part(layout[k]), -1); return Math.abs(v) < DEAD ? 0 : v; };
  const trigger = (k: Control) => { const v = limit(part(layout[k]), 0); return v < DEAD ? 0 : v; };
  return {
    left_stick_x: stick('left_stick_x'), left_stick_y: stick('left_stick_y'), right_stick_x: stick('right_stick_x'), right_stick_y: stick('right_stick_y'),
    left_trigger: trigger('left_trigger'), right_trigger: trigger('right_trigger'), buttons: new Set(BUTTONS.filter((b) => pressed(layout[b]))),
  };
}

/** Several ways to drive at once (gamepad, keys, screen): the strongest wins. */
export function merge(all: readonly PadInput[]): PadInput {
  const out = { ...REST, buttons: new Set(all.flatMap((p) => [...p.buttons])) };
  for (const k of [...STICKS, ...TRIGGERS]) out[k] = all.reduce((m, p) => (Math.abs(p[k]) > Math.abs(m) ? p[k] : m), 0);
  return out;
}

/** The order in which a joystick is taught. Sticks: push up, and to the right. */
export const LESSON: Control[] = ['left_stick_y', 'left_stick_x', 'right_stick_y', 'right_stick_x', 'left_trigger', 'right_trigger', 'left_bumper', 'right_bumper', 'y', 'b', 'a', 'x', 'dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'];

/** Finds out which part of a joystick a person moves. */
export class Teacher {
  readonly layout: Layout = {};
  step = 0;
  private rest: RawPad | null = null;
  private calm = 0;
  private waiting = true;

  get control(): Control | null { return LESSON[this.step] ?? null; }
  skip() { this.step++; this.waiting = true; this.calm = 0; }

  /** Call with a fresh reading, many times a second. Returns true when a control was learned. */
  watch(p: RawPad): boolean {
    const control = this.control;
    if (!control) return false;
    if (!this.rest) { this.rest = copy(p); return false; }
    const change = this.find(p, this.rest, control);
    // Between two controls everything has to be let go for a moment.
    if (this.waiting) { this.calm = change ? 0 : this.calm + 1; if (this.calm > 6) this.waiting = false; return false; }
    if (!change) return false;
    this.layout[control] = change;
    this.skip();
    return true;
  }

  private find(p: RawPad, rest: RawPad, control: Control): Source | null {
    const isStick = (STICKS as readonly string[]).includes(control), b = p.buttons.findIndex((q, i) => q.pressed && !rest.buttons[i]?.pressed);
    let a = -1, most = 0;
    // A hat switch rests outside -1 to 1, and its nearest direction is only 0.57 away.
    p.axes.forEach((v, i) => { const r = rest.axes[i] ?? 0, d = Math.abs(v - r); if (d > (Math.abs(r) > 1.01 ? 0.3 : 0.6) && d > most) { a = i; most = d; } });
    if (a >= 0 && (b < 0 || isStick || control.endsWith('trigger'))) {
      const v = p.axes[a]!, r = rest.axes[a]!, sign = Math.sign(v - r);
      if (control.endsWith('_x')) return { a, rest: 0, full: sign };
      if (control.endsWith('_y')) return { a, rest: 0, full: -sign }; // up is negative, as on the robot
      return control.endsWith('trigger') ? { a, rest: Math.abs(r) > 0.5 ? Math.sign(r) : 0, full: sign } : { a, rest: r, full: v };
    }
    return b >= 0 && !isStick ? { b } : null;
  }
}
const copy = (p: RawPad): RawPad => ({ id: p.id, mapping: p.mapping, axes: [...p.axes], buttons: p.buttons.map((b) => ({ pressed: b.pressed, value: b.value })) });

/** Driving with the keyboard. */
export const KEYS: Record<string, [Control, number]> = {
  KeyW: ['left_stick_y', -1], KeyS: ['left_stick_y', 1], KeyA: ['left_stick_x', -1], KeyD: ['left_stick_x', 1],
  ArrowUp: ['right_stick_y', -1], ArrowDown: ['right_stick_y', 1], ArrowLeft: ['right_stick_x', -1], ArrowRight: ['right_stick_x', 1],
  KeyQ: ['left_bumper', 1], KeyE: ['right_bumper', 1], KeyZ: ['left_trigger', 1], KeyC: ['right_trigger', 1],
  KeyI: ['y', 1], KeyL: ['b', 1], KeyK: ['a', 1], KeyJ: ['x', 1], KeyT: ['dpad_up', 1], KeyH: ['dpad_right', 1], KeyG: ['dpad_down', 1], KeyF: ['dpad_left', 1],
};
export function fromControls(held: Iterable<[Control, number]>): PadInput {
  const out = { ...REST, buttons: new Set<Button>() };
  for (const [k, v] of held) {
    if ((STICKS as readonly string[]).includes(k)) out[k as (typeof STICKS)[number]] = limit(out[k as (typeof STICKS)[number]] + v, -1);
    else if ((TRIGGERS as readonly string[]).includes(k)) out[k as (typeof TRIGGERS)[number]] = Math.max(out[k as (typeof TRIGGERS)[number]], v);
    else out.buttons.add(k as Button);
  }
  return out;
}
