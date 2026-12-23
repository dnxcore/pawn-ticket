const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 604800 becomes "7 days", 90 becomes "1 min 30 s". Never more than two units. */
export function formatDuration(seconds: number): string {
  const left = Math.max(0, Math.floor(seconds));
  if (left >= DAY) {
    const days = Math.floor(left / DAY);
    return pair(days, days === 1 ? 'day' : 'days', Math.floor((left % DAY) / HOUR), 'h');
  }
  if (left >= HOUR)
    return pair(Math.floor(left / HOUR), 'h', Math.floor((left % HOUR) / MINUTE), 'min');
  if (left >= MINUTE) return pair(Math.floor(left / MINUTE), 'min', left % MINUTE, 's');
  return `${left} s`;
}

export function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const pair = (a: number, unitA: string, b: number, unitB: string) =>
  b ? `${a} ${unitA} ${b} ${unitB}` : `${a} ${unitA}`;
