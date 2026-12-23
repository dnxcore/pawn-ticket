import { expect, it } from 'vitest';
import { explain } from './explain.ts';

it('puts refusals and outages in plain words', () => {
  const simulated = (code: number) =>
    new Error(`Transaction simulation failed: "HostError: Error(Contract, #${code})"\nEvent log`);
  expect(explain(simulated(10))).toMatch(/enough of the token/);
  expect(explain(simulated(13))).toMatch(/can't hold/);
  expect(explain(new TypeError('Failed to fetch'))).toMatch(/didn't answer/);
  expect(explain(new Error('The ticket is not for sale.\nmore'))).toBe(
    'The ticket is not for sale.',
  );
});
