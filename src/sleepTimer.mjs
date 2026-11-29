export function createSleepTimer(clock = globalThis) {
  let timeoutId = null;
  let deadline = null;

  function cancel() {
    if (timeoutId !== null) clock.clearTimeout(timeoutId);
    timeoutId = null;
    deadline = null;
  }

  function start(minutes, onExpire) {
    const duration = Number(minutes);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new RangeError('Sleep timer duration must be positive and finite');
    }
    if (typeof onExpire !== 'function') {
      throw new TypeError('Sleep timer callback is required');
    }
    cancel();
    const now = typeof clock.now === 'function' ? clock.now() : Date.now();
    deadline = now + duration * 60_000;
    timeoutId = clock.setTimeout(() => {
      timeoutId = null;
      deadline = null;
      onExpire();
    }, duration * 60_000);
    return deadline;
  }

  return {
    start,
    cancel,
    get deadline() { return deadline; }
  };
}

export function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export const SLEEP_TIMER_OPTIONS = [15, 30, 45, 60, 90];

/** Sisa waktu (ms) menuju deadline; 0 kalau sudah lewat/tidak valid. */
export function remainingFromDeadline(deadline, now = Date.now()) {
  const d = Number(deadline);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return Math.max(0, d - Number(now));
}

/**
 * Tafsirkan state tidur yang tersimpan (mis. setelah app ditutup).
 * Mengembalikan { active, deadline, atEnd, minutes }.
 */
export function restoreSleepState(saved, clock = globalThis) {
  const now = typeof clock.now === 'function' ? clock.now() : Date.now();
  if (!saved || typeof saved !== 'object') {
    return { active: false, deadline: null, atEnd: false, minutes: 0 };
  }

  const atEnd = saved.atEnd === true;
  const deadline = Number(saved.deadline);
  const hasDeadline = Number.isFinite(deadline) && deadline > 0;
  const left = hasDeadline ? remainingFromDeadline(deadline, now) : 0;

  if (atEnd) {
    return { active: true, deadline: null, atEnd: true, minutes: 0 };
  }
  if (!hasDeadline || left <= 0) {
    return { active: false, deadline: null, atEnd: false, minutes: 0 };
  }
  return { active: true, deadline, atEnd: false, minutes: left / 60_000 };
}
