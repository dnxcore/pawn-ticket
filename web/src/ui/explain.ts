/**
 * The refusals of Stellar's own asset contract that a person can run into here. Our contracts number
 * theirs from 101, and those already arrive as sentences.
 */
const ASSET_ERRORS: Record<string, string> = {
  '6': "This account doesn't exist on the network yet. Press Get test tokens first.",
  '10': "This account doesn't have enough of the token for that.",
  '11': "The token's issuer has frozen one of the accounts involved.",
  '13': "This account can't hold one of the tokens yet. Press Get test tokens first.",
};

/** Turns whatever went wrong into one sentence for the person who pressed the button. */
export function explain(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1] ?? '';
  if (ASSET_ERRORS[code]) return ASSET_ERRORS[code];
  if (/failed to fetch|networkerror/i.test(message)) {
    return "The network didn't answer. Check your connection and try again.";
  }
  return message.split('\n')[0]!.slice(0, 240);
}
