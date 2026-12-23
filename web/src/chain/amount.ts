/** Both test tokens, like almost every asset on Stellar, have 7 decimals. */
const DECIMALS = 7;
export const UNIT = 10n ** BigInt(DECIMALS);

/** "60.5" becomes 605000000n. Returns undefined for anything that isn't a plain positive number. */
export function parseAmount(text: string): bigint | undefined {
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) return undefined;
  const [, whole = '', decimals = ''] = match;
  return BigInt(whole) * UNIT + BigInt(decimals.padEnd(DECIMALS, '0'));
}

/** 605000000n becomes "60.5". */
export function formatAmount(amount: bigint): string {
  const digits = (amount < 0n ? -amount : amount).toString().padStart(DECIMALS + 1, '0');
  const whole = digits.slice(0, -DECIMALS).replace(/\B(?=(\d{3})+$)/g, ',');
  const decimals = digits.slice(-DECIMALS).replace(/0+$/, '');
  return `${amount < 0n ? '-' : ''}${whole}${decimals && `.${decimals}`}`;
}

/** 605000000n becomes "$60.50". */
export function formatDollars(amount: bigint): string {
  const [whole, decimals = ''] = formatAmount(amount < 0n ? -amount : amount).split('.');
  return `${amount < 0n ? '-' : ''}$${whole}${decimals && `.${decimals.padEnd(2, '0')}`}`;
}
