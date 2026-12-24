import type { Alliance } from '../data';
import raw from './teams.json';

export interface Team { id: string; alliance: Alliance; number: string }
export const teams = raw.robots as Team[];
