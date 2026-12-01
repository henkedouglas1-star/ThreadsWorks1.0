export const MAX_CONSECUTIVE_POLL_FAILURES = 4;
export const POLL_INTERVAL_MS = 2200;
export const TERMINAL_JOB_STATES = new Set([
  "ready_for_review",
  "partially_completed",
  "failed",
  "cancelled"
]);

export interface JobPollingState {
  consecutiveFailures: number;
  paused: boolean;
  pollError: string | null;
  productFetchError: string | null;
}

export function createInitialPollingState(): JobPollingState {
  return {
    consecutiveFailures: 0,
    paused: false,
    pollError: null,
    productFetchError: null
  };
}

export function recordPollSuccess(state: JobPollingState): JobPollingState {
  return {
    ...state,
    consecutiveFailures: 0,
    paused: false,
    pollError: null
  };
}

export function recordPollFailure(
  state: JobPollingState,
  errorMessage?: string | null,
  maxFailures = MAX_CONSECUTIVE_POLL_FAILURES
): JobPollingState {
  const nextFailures = state.consecutiveFailures + 1;
  const paused = nextFailures >= maxFailures;
  const cleanDetail = typeof errorMessage === "string" ? errorMessage.trim() : "";
  const pollError = paused
    ? cleanDetail
      ? `Automatic status checks paused after repeated connection errors (${cleanDetail}). Your progress is safely saved on the server—click "Check Status Again" to refresh without starting a new job.`
      : `Automatic status checks paused after repeated connection errors. Your progress is safely saved on the server—click "Check Status Again" to refresh without starting a new job.`
    : state.pollError;

  return {
    ...state,
    consecutiveFailures: nextFailures,
    paused,
    pollError
  };
}

export function recordProductFetchFailure(
  state: JobPollingState,
  errorMessage?: string | null
): JobPollingState {
  const cleanDetail = typeof errorMessage === "string" ? errorMessage.trim() : "";
  return {
    ...state,
    productFetchError: cleanDetail
      ? `Your product finished generating, but loading the saved document failed (${cleanDetail}). Click "Open Product" to try loading it again without regenerating.`
      : `Your product finished generating, but loading the saved document failed. Click "Open Product" to try loading it again without regenerating.`
  };
}

export function clearProductFetchFailure(state: JobPollingState): JobPollingState {
  return {
    ...state,
    productFetchError: null
  };
}

export function isNonTerminalJobStatus(status?: string | null): boolean {
  return Boolean(status && !TERMINAL_JOB_STATES.has(status));
}

export interface GuardedPollController {
  runOnce: (options?: { manual?: boolean }) => Promise<{ skipped: boolean; state: JobPollingState }>;
  getState: () => JobPollingState;
  isInFlight: () => boolean;
  reset: () => void;
}

/**
 * Pure guarded poller used by both ProductWorksStudio and regression tests to
 * strictly prevent overlapping status requests and stop infinite polling loops.
 */
export function createGuardedPollController(
  pollFn: () => Promise<void>,
  options?: {
    maxFailures?: number;
    onStateChange?: (state: JobPollingState) => void;
  }
): GuardedPollController {
  const maxFailures = options?.maxFailures ?? MAX_CONSECUTIVE_POLL_FAILURES;
  let state = createInitialPollingState();
  let inFlight = false;

  const setState = (next: JobPollingState) => {
    state = next;
    options?.onStateChange?.(state);
  };

  return {
    async runOnce(runOpts) {
      if (inFlight) {
        return { skipped: true, state };
      }
      if (!runOpts?.manual && state.paused) {
        return { skipped: true, state };
      }

      inFlight = true;
      try {
        await pollFn();
        setState(recordPollSuccess(state));
      } catch (err: any) {
        const message = err instanceof Error ? err.message : String(err || "Status check failed.");
        if (runOpts?.manual) {
          setState({
            ...state,
            consecutiveFailures: Math.max(state.consecutiveFailures + 1, maxFailures),
            paused: true,
            pollError: `Could not refresh generation status (${message}). Your progress is safely saved—try "Check Status Again" in a moment.`
          });
        } else {
          setState(recordPollFailure(state, message, maxFailures));
        }
      } finally {
        inFlight = false;
      }

      return { skipped: false, state };
    },
    getState: () => state,
    isInFlight: () => inFlight,
    reset: () => {
      inFlight = false;
      setState(createInitialPollingState());
    }
  };
}
