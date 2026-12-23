import { useCallback, useState } from 'react';
import { explain } from './explain.ts';

export interface Task {
  /** What is happening right now, for the person waiting. */
  busy: string | undefined;
  error: string | undefined;
  /** Runs one piece of work at a time and keeps its error, if any. */
  run: (label: string, work: (say: (label: string) => void) => Promise<void>) => Promise<void>;
}

export function useTask(): Task {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = useCallback<Task['run']>(async (label, work) => {
    setBusy(label);
    setError(undefined);
    try {
      await work(setBusy);
    } catch (cause) {
      console.error(cause);
      setError(explain(cause));
    } finally {
      setBusy(undefined);
    }
  }, []);
  return { busy, error, run };
}
