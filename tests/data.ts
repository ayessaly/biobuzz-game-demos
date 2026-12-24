import { readFileSync } from 'node:fs';
import { robotOutline } from '../src/collision';
import type { FieldData, RobotData } from '../src/data';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../public/models/${f}`, import.meta.url), 'utf8'));
export const field = load('field.json') as FieldData;
export const robot = load('robot.json') as RobotData;
export const outline = robotOutline(robot);
