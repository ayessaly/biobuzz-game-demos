/** Sounds of a practice match, made here from plain tones. They are not the sounds FIRST plays at events. */
import { AUTO, MATCH_END, TELEOP_START } from '../rules';

export type SoundId = 'tick' | 'start' | 'autoEnd' | 'teleop' | 'minute' | 'twenty' | 'end' | 'stop';
/** Match time of every sound; the ticks count down to the start. */
export const CUES: readonly [number, SoundId][] = [[-3, 'tick'], [-2, 'tick'], [-1, 'tick'], [0, 'start'], [AUTO, 'autoEnd'], [TELEOP_START, 'teleop'], [MATCH_END - 60, 'minute'], [MATCH_END - 20, 'twenty'], [MATCH_END, 'end']];

/** start, length, from Hz, to Hz, wave, loudness */
type Note = [number, number, number, number, OscillatorType, number];
const bell = (at: number, hz: number): Note[] => [[at, 0.9, hz, hz, 'sine', 0.5], [at, 0.5, hz * 2.76, hz * 2.76, 'sine', 0.18]];
const NOTES: Record<SoundId, Note[]> = {
  tick: [[0, 0.12, 660, 660, 'square', 0.18]],
  start: [[0, 0.16, 523, 523, 'sawtooth', 0.3], [0.17, 0.16, 659, 659, 'sawtooth', 0.3], [0.34, 0.6, 784, 784, 'sawtooth', 0.35]],
  autoEnd: [[0, 1.1, 150, 150, 'sawtooth', 0.45], [0, 1.1, 156, 156, 'square', 0.2]],
  teleop: [...bell(0, 880), ...bell(0.35, 880), ...bell(0.7, 1175)],
  minute: [...bell(0, 1047), ...bell(0.45, 784)],
  twenty: [[0, 0.35, 740, 780, 'triangle', 0.5], [0, 0.35, 932, 980, 'triangle', 0.4], [0.5, 0.9, 740, 700, 'triangle', 0.5], [0.5, 0.9, 932, 880, 'triangle', 0.4]],
  end: [[0, 1.8, 130, 130, 'sawtooth', 0.5], [0, 1.8, 196, 196, 'square', 0.2]],
  stop: [[0, 1.5, 330, 82, 'sawtooth', 0.5]],
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private playing: { osc: OscillatorNode; ends: number }[] = [];
  on = true;
  /** Browsers allow sound only after a press: call this from the button. */
  wake() { try { this.ctx ??= new AudioContext(); void this.ctx.resume(); } catch { /* a computer without sound still has the clock */ } }
  /** Play it after so many seconds. The browser keeps this time even when the page is behind another window. */
  play(id: SoundId, delay = 0) {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    this.playing = this.playing.filter((q) => q.ends > now);
    for (const [at, length, from, to, wave, loud] of NOTES[id]) {
      const t = now + Math.max(0, delay) + at + 0.02, osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(from, t); osc.frequency.linearRampToValueAtTime(to, t + length);
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(loud * 0.5, t + 0.015);
      if (wave === 'sine') gain.gain.exponentialRampToValueAtTime(0.001, t + length); else { gain.gain.setValueAtTime(loud * 0.5, t + length - 0.05); gain.gain.linearRampToValueAtTime(0, t + length); }
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + length + 0.02);
      this.playing.push({ osc, ends: t + length });
    }
  }
  /** Everything of a match that begins after so many seconds. */
  plan(startsIn: number) { for (const [at, id] of CUES) if (startsIn + at >= -0.05) this.play(id, startsIn + at); }
  /** Play what lies between two match times; for a match whose clock may be slow. */
  between(before: number, now: number) { for (const [at, id] of CUES) if (before < at && at <= now) this.play(id); }
  silence() { for (const { osc } of this.playing) { try { osc.stop(); osc.disconnect(); } catch { /* it had ended */ } } this.playing = []; }
}
