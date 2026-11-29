import test from 'node:test';
import assert from 'node:assert/strict';
import { createSleepTimer, remainingFromDeadline, restoreSleepState } from '../src/sleepTimer.mjs';

function fakeClock(startAt = 0) {
  let now = startAt;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = ++seq;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
        }
      }
    },
    get pending() { return timers.size; }
  };
}

test('remainingFromDeadline returns the ms left, clamped at zero', () => {
  assert.equal(remainingFromDeadline(4_000, 1_000), 3_000);
  assert.equal(remainingFromDeadline(4_000, 5_000), 0);
  assert.equal(remainingFromDeadline(null, 4_000), 0);
});

test('restoreSleepState resumes a timer that has not expired yet', () => {
  const clock = fakeClock(10_000);
  const saved = { deadline: 70_000, atEnd: false, savedAt: 10_000 };
  const restored = restoreSleepState(saved, clock);
  assert.equal(restored.active, true);
  assert.equal(restored.deadline, 70_000);
  assert.equal(restored.minutes, 1);
});

test('restoreSleepState drops a timer whose deadline already passed', () => {
  const clock = fakeClock(100_000);
  const saved = { deadline: 70_000, atEnd: false, savedAt: 10_000 };
  const restored = restoreSleepState(saved, clock);
  assert.equal(restored.active, false);
  assert.equal(restored.deadline, null);
});

test('restoreSleepState handles a missing or malformed record', () => {
  const clock = fakeClock(0);
  assert.equal(restoreSleepState(null, clock).active, false);
  assert.equal(restoreSleepState({}, clock).active, false);
  assert.equal(restoreSleepState({ deadline: 'x' }, clock).active, false);
});

test('restoreSleepState keeps the "end of track" mode without a deadline', () => {
  const clock = fakeClock(0);
  const restored = restoreSleepState({ atEnd: true, savedAt: 0 }, clock);
  assert.equal(restored.active, true);
  assert.equal(restored.atEnd, true);
  assert.equal(restored.deadline, null);
});

test('a restored timer still fires when the remaining time elapses', () => {
  const clock = fakeClock(10_000);
  let fired = 0;
  const timer = createSleepTimer(clock);
  const restored = restoreSleepState({ deadline: 40_000, savedAt: 10_000 }, clock);
  // resume: sisa 30 detik
  timer.start(restored.minutes, () => { fired++; });
  clock.advance(29_000);
  assert.equal(fired, 0);
  clock.advance(2_000);
  assert.equal(fired, 1);
});
