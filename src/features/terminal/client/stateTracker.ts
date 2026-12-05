// ============================================================================
// Terminal State Tracker
//
// Tracks running/idle state for terminal sessions based on output activity.
// Requires sustained activity (3s) to transition idle→running, and sustained
// inactivity (2s) to transition running→idle.
//
// Also tracks OSC 9;4 progress state for agent/task indicators.
//
// State machine:
// - "idle"    → No activity (or activity not yet sustained)
// - "running" → Sustained activity confirmed
//
// Progress states (from OSC 9;4):
// - "hidden"        → No progress indicator (state 0)
// - "default"       → Normal progress (state 1)
// - "error"         → Error state (state 2)
// - "indeterminate" → Thinking/working (state 3)
// - "warning"       → Warning state (state 4)
// ============================================================================

type SessionState = "idle" | "running";

/**
 * Progress state from OSC 9;4 escape sequences.
 * Used to show agent activity indicators in tabs.
 */
export type ProgressState =
  "hidden" | "default" | "error" | "indeterminate" | "warning";

type TrackedSession = {
  state: SessionState;
  progressState: ProgressState;
  progressPercent: number;
  pendingWaitRequests: Set<() => void>;

  // What subscribers were last told, which lags while the session is paused.
  announcedState: SessionState;
  announcedProgress: { state: ProgressState; percent: number };

  // Suppress activity that occurs directly after user input
  // under the assumption it's echo or related output.
  inputSuppressionUntil: number | null;

  // running -> idle transition
  runningToIdleTimer: NodeJS.Timeout | null;

  // idle -> running transition (sustained activity detection)
  idleToRunningTimer: NodeJS.Timeout | null;
  sawActivitySinceLastCheck: boolean;
  consecutiveActivitySeconds: number;

  // Runtime tracking timestamps
  runningStartedAt: number | null; // When terminal transitioned to running
  idleSince: number | null; // When terminal transitioned to idle
};

const sessionStateMap = new Map<string, TrackedSession>();
const stateChangeSubscribers = new Set<
  (sessionId: string, state: SessionState) => void
>();
const progressChangeSubscribers = new Set<
  (sessionId: string, state: ProgressState, percent: number) => void
>();
const runtimeResetSubscribers = new Set<(sessionId: string) => void>();
// Sessions no pane shows, like those whose every pane is collapsed. A paused
// session doesn't announce that it started running or showing progress, so
// its tab never shows output it hides. It still announces the end of what it
// already announced, and a resumed session catches up.
let pausedSessions = new Set<string>();

// ============================================================================
// Public API
// ============================================================================

/**
 * Get the state subscribers were last told a session is in, which stays idle
 * while a paused session runs. Returns "idle" if the session is not tracked.
 */
export function getSessionState(sessionId: string): SessionState {
  return sessionStateMap.get(sessionId)?.announcedState ?? "idle";
}

/**
 * Runtime timestamps for a terminal session.
 */
export type RuntimeTimestamps = {
  runningStartedAt: number | null;
  idleSince: number | null;
};

/**
 * Get the runtime timestamps for a session.
 * Returns null values if the session is not tracked.
 */
export function getRuntimeTimestamps(sessionId: string): RuntimeTimestamps {
  const session = sessionStateMap.get(sessionId);
  return {
    runningStartedAt: session?.runningStartedAt ?? null,
    idleSince: session?.idleSince ?? null,
  };
}

/**
 * Start tracking state for a terminal session.
 * Called when a session's first pane is created, or when main reports that a
 * session no pane has shown yet printed. Initializes the session in the
 * "idle" state, and a session that's already tracked keeps its state.
 */
export function trackSession(sessionId: string): void {
  if (sessionStateMap.has(sessionId)) return;
  sessionStateMap.set(sessionId, {
    state: "idle",
    progressState: "hidden",
    progressPercent: 0,
    pendingWaitRequests: new Set(),
    announcedState: "idle",
    announcedProgress: { state: "hidden", percent: 0 },
    inputSuppressionUntil: null,
    runningToIdleTimer: null,
    idleToRunningTimer: null,
    sawActivitySinceLastCheck: false,
    consecutiveActivitySeconds: 0,
    runningStartedAt: null,
    idleSince: null,
  });
}

/**
 * Stop tracking state for a terminal session.
 * Called when a terminal session is closed.
 * Clears all timers and resolves any pending wait requests.
 */
export function untrackSession(sessionId: string): void {
  const session = sessionStateMap.get(sessionId);
  if (!session) return;

  if (session.runningToIdleTimer) clearTimeout(session.runningToIdleTimer);
  if (session.idleToRunningTimer) clearTimeout(session.idleToRunningTimer);

  session.pendingWaitRequests.forEach((resolve) => resolve());
  sessionStateMap.delete(sessionId);
}

/**
 * Notify the tracker that data was received for a session.
 * This is the main entry point for terminal output events.
 *
 * When idle: marks activity and starts checking for sustained activity.
 * When running: resets the inactivity timer.
 */
export function notifyDataReceived(sessionId: string): void {
  const session = sessionStateMap.get(sessionId);
  if (!session) return;

  if (session.state === "idle") {
    // Only suppress echo-driven activity when idle - we don't want
    // user input to accidentally trigger an idle→running transition.
    // When running, we still want output to reset the idle timer.
    if (
      session.inputSuppressionUntil !== null &&
      Date.now() < session.inputSuppressionUntil
    ) {
      return;
    }

    session.sawActivitySinceLastCheck = true;

    if (!session.idleToRunningTimer) {
      // First event - start checking for sustained activity
      session.consecutiveActivitySeconds = 0;
      session.idleToRunningTimer = setTimeout(
        () => checkForSustainedActivity(session, sessionId),
        ACTIVITY_CHECK_INTERVAL_MS,
      );
    }
  } else {
    // running - reset the inactivity timer
    if (session.runningToIdleTimer) {
      clearTimeout(session.runningToIdleTimer);
    }
    startIdleTimer(session, sessionId);
  }
}

// How long to suppress output-driven activity after input is sent to the PTY.
// This filters out echo and prompt redraws from being treated as command output.
const INPUT_ECHO_SUPPRESSION_MS = 500;

/**
 * Signal that input was just sent to the PTY.
 *
 * This temporarily suppresses output-driven activity detection, since the
 * immediate output is likely echo or prompt redraw rather than command output.
 *
 * If the session is idle, also clears the previous runtime since new input
 * represents the start of a new "session" for timing purposes.
 *
 * Called from two places:
 * - terminalViews.ts: when user types directly in a terminal
 * - synchronizeInput.ts: when input is broadcast to synchronized terminals
 */
export function notifyUserInput(sessionId: string): void {
  const session = sessionStateMap.get(sessionId);
  if (!session) return;

  session.inputSuppressionUntil = Date.now() + INPUT_ECHO_SUPPRESSION_MS;

  // Clear previous runtime when idle - new input starts a fresh timing session.
  if (session.state === "idle" && session.runningStartedAt !== null) {
    session.runningStartedAt = null;
    session.idleSince = null;
    // Notify runtime subscribers so timer UI can clear stale display
    runtimeResetSubscribers.forEach((cb) => cb(sessionId));
  }
}

/**
 * Subscribe to state change events for any terminal session.
 * Callback is invoked when a session transitions between idle and running.
 *
 * @param callback - The callback to trigger when a session's state changes.
 * @returns An unsubscribe function.
 */
export function onSessionStateChange(
  callback: (sessionId: string, state: SessionState) => void,
): () => void {
  stateChangeSubscribers.add(callback);
  return () => stateChangeSubscribers.delete(callback);
}

/**
 * Subscribe to progress state change events for any terminal session.
 * Callback is invoked when a session's progress state changes (from OSC 9;4).
 *
 * @param callback - The callback to trigger when a session's progress changes.
 * @returns An unsubscribe function.
 */
export function onProgressStateChange(
  callback: (sessionId: string, state: ProgressState, percent: number) => void,
): () => void {
  progressChangeSubscribers.add(callback);
  return () => progressChangeSubscribers.delete(callback);
}

/**
 * Subscribe to runtime reset events for any terminal session.
 * Callback is invoked when runtime timestamps are cleared (e.g., user input while idle).
 *
 * @param callback - The callback to trigger when a session's runtime is reset.
 * @returns An unsubscribe function.
 */
export function onRuntimeReset(
  callback: (sessionId: string) => void,
): () => void {
  runtimeResetSubscribers.add(callback);
  return () => runtimeResetSubscribers.delete(callback);
}

/**
 * Update the progress state for a session (from OSC 9;4 escape sequence).
 * Called when the terminal parser encounters an OSC 9;4 sequence.
 *
 * @param sessionId - The session ID
 * @param stateNum - The numeric state (0=hidden, 1=default, 2=error, 3=indeterminate, 4=warning)
 * @param percent - The progress percentage (0-100)
 */
export function updateProgressState(
  sessionId: string,
  stateNum: number,
  percent: number,
): void {
  const session = sessionStateMap.get(sessionId);
  if (!session) return;

  const stateMap: Record<number, ProgressState> = {
    0: "hidden",
    1: "default",
    2: "error",
    3: "indeterminate",
    4: "warning",
  };

  const newState = stateMap[stateNum] ?? "hidden";
  session.progressState = newState;
  session.progressPercent = percent;
  announce(sessionId, session);
}

/**
 * Immediately mark a session as idle.
 * Resolves pending wait requests but does not notify UI subscribers.
 *
 * This is used by the CLI `notify` command to signal task completion externally.
 * UI updates are handled separately via the tab state system, so broadcasting
 * to state change subscribers would be redundant.
 */
export function markAsIdle(sessionId: string): void {
  const session = sessionStateMap.get(sessionId);
  if (!session) return;

  if (session.runningToIdleTimer) {
    clearTimeout(session.runningToIdleTimer);
    session.runningToIdleTimer = null;
  }
  clearIdleToRunningCheck(session);

  transitionToIdle(session);
  session.announcedState = "idle";
}

/**
 * Pause the given sessions and resume the rest. A resumed session announces
 * what it couldn't while paused.
 */
export function setPausedSessions(sessionIds: Set<string>): void {
  pausedSessions = sessionIds;
  sessionStateMap.forEach((session, sessionId) => announce(sessionId, session));
}

/**
 * Wait for a terminal session to become idle.
 * Resolves immediately if already idle, otherwise waits for the transition.
 * Returns true if idle was reached, false if timeout was hit.
 *
 * @param sessionId - The session to wait for
 * @param timeout - Optional timeout in milliseconds
 */
export function waitForIdle(
  sessionId: string,
  timeout?: number,
): Promise<boolean> {
  const session = sessionStateMap.get(sessionId);
  if (!session || session.state === "idle") return Promise.resolve(true);

  return new Promise((resolve) => {
    let timeoutId: NodeJS.Timeout | undefined;

    const onIdle = () => {
      session.pendingWaitRequests.delete(onIdle);
      if (timeoutId) clearTimeout(timeoutId);
      resolve(true);
    };

    if (timeout) {
      timeoutId = setTimeout(() => {
        session.pendingWaitRequests.delete(onIdle);
        resolve(false);
      }, timeout);
    }

    session.pendingWaitRequests.add(onIdle);
  });
}

// ============================================================================
// Internal helpers
// ============================================================================

// Idle -> Running

const ACTIVITY_CHECK_INTERVAL_MS = 1000;
const REQUIRED_CONSECUTIVE_SECONDS = 3;

/**
 * Check if activity has been sustained for enough consecutive seconds.
 * Called every 1s while in idle state.
 *
 * If activity was seen since last check:
 *   - Increment consecutive count
 *   - If threshold reached, transition to running
 *   - Otherwise, schedule another check
 *
 * If no activity was seen:
 *   - Clear the check and stay idle
 */
function checkForSustainedActivity(
  session: TrackedSession,
  sessionId: string,
): void {
  if (session.sawActivitySinceLastCheck) {
    session.consecutiveActivitySeconds++;
    session.sawActivitySinceLastCheck = false;

    if (session.consecutiveActivitySeconds >= REQUIRED_CONSECUTIVE_SECONDS) {
      // Sustained activity confirmed - transition to running
      clearIdleToRunningCheck(session);
      session.state = "running";
      session.runningStartedAt = Date.now();
      session.idleSince = null;
      announce(sessionId, session);
      startIdleTimer(session, sessionId);
    } else {
      // Keep checking
      session.idleToRunningTimer = setTimeout(
        () => checkForSustainedActivity(session, sessionId),
        ACTIVITY_CHECK_INTERVAL_MS,
      );
    }
  } else {
    // Activity stopped - stay idle
    clearIdleToRunningCheck(session);
  }
}

/**
 * Clear the idle→running activity check.
 * Cancels the timer and resets tracking state.
 */
function clearIdleToRunningCheck(session: TrackedSession): void {
  if (session.idleToRunningTimer) {
    clearTimeout(session.idleToRunningTimer);
    session.idleToRunningTimer = null;
  }
  session.sawActivitySinceLastCheck = false;
  session.consecutiveActivitySeconds = 0;
}

// Running -> Idle

const RUNNING_TO_IDLE_MS = 2000;

/**
 * Transition session to idle state and resolve all pending wait requests.
 * Captures the idle timestamp for runtime tracking.
 */
function transitionToIdle(session: TrackedSession): void {
  session.state = "idle";
  session.idleSince = Date.now();
  session.pendingWaitRequests.forEach((resolve) => resolve());
  session.pendingWaitRequests.clear();
}

/**
 * Start the running→idle timer.
 * After RUNNING_TO_IDLE_MS of inactivity, transitions to idle.
 */
function startIdleTimer(session: TrackedSession, sessionId: string): void {
  session.runningToIdleTimer = setTimeout(() => {
    transitionToIdle(session);
    announce(sessionId, session);
  }, RUNNING_TO_IDLE_MS);
}

/**
 * Tell subscribers what changed since they last heard about a session. A
 * paused session only announces going idle or hiding its progress.
 */
function announce(sessionId: string, session: TrackedSession): void {
  const paused = pausedSessions.has(sessionId);
  const { state, progressState, progressPercent: percent } = session;

  if (state !== session.announcedState && !(paused && state === "running")) {
    session.announcedState = state;
    stateChangeSubscribers.forEach((cb) => cb(sessionId, state));
  }

  const announced = session.announcedProgress;
  if (
    (progressState !== announced.state || percent !== announced.percent) &&
    !(paused && progressState !== "hidden")
  ) {
    session.announcedProgress = { state: progressState, percent };
    progressChangeSubscribers.forEach((cb) =>
      cb(sessionId, progressState, percent),
    );
  }
}
