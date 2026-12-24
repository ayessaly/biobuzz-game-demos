/** The recorded games, by name. Apart from the engine, so that the page does not have to load it. */
import type { SceneKey } from '../state';

export const FOULS = ['foulG402', 'foulG403', 'foulG407', 'foulG408', 'foulG409', 'foulG410', 'foulG421', 'foulG426'] satisfies SceneKey[];
export type FoulKey = (typeof FOULS)[number];
export const TAPES = ['matchNew' as const, 'matchStrong' as const, ...FOULS] satisfies SceneKey[];
export const tapeFile = (key: (typeof TAPES)[number]) => `game-${key}.json`;
