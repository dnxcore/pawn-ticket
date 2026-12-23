import { expect, it } from 'vitest';
import { formatDuration } from './time.ts';

it.each([
  [0, '0 s'],
  [59, '59 s'],
  [90, '1 min 30 s'],
  [3_600, '1 h'],
  [5_400, '1 h 30 min'],
  [86_400, '1 day'],
  [100_000, '1 day 3 h'],
  [604_799, '6 days 23 h'],
  [604_800, '7 days'],
])('%d seconds is %s', (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text);
});
