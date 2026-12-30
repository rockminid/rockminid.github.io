import { BatchRowResult, DeclaredAs, OxideComposition } from '../types/geochem';

/**
 * The work in progress of one browser tab, kept across a reload in session storage:
 * it never leaves the browser and is gone when the tab closes.
 */
const KEY = 'rockmin_session';
const RELOADED_KEY = 'rockmin_reloaded_at';

export interface WorkSession {
  tab?: string;
  name?: string;
  oxides?: OxideComposition;
  trace?: Record<string, number>;
  declared?: DeclaredAs;
  /** Measured values only; the rows are classified again on load. */
  batch?: Array<Pick<BatchRowResult, 'rowNumber' | 'sampleId' | 'rawOxides' | 'traceElements' | 'belowDetection' | 'declaredAs'>>;
}

export function readSession(): WorkSession {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {}; // blocked or unreadable: start fresh
  }
}

export function writeSession(s: WorkSession): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Full or blocked: a reload then starts fresh, as it did before.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored either.
  }
}

/** An open tab asks for a file of the version it was loaded from, which a new release has replaced. */
export const isOutdatedPage = (error: Error | null): boolean =>
  /dynamically imported module|importing a module script failed/i.test(error?.message ?? '');

/** True once a minute at most, so a file that is really missing cannot cause a reload loop. */
export function mayReload(now = Date.now()): boolean {
  try {
    if (now - Number(sessionStorage.getItem(RELOADED_KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(RELOADED_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
