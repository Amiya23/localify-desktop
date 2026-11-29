import test from 'node:test';
import assert from 'node:assert/strict';
import { createSleepTimer, formatCountdown } from '../src/sleepTimer.mjs';

function fakeClock() {
  let now = 1_000;
  let nextId = 1;
  const jobs = new Map();
  return {
    now: () => now,
    setTimeout(fn, delay) {
      const id = nextId++;
      jobs.set(id, { fn, at: now + delay });
      return id;
    },
    clearTimeout(id) { jobs.delete(id); },
    advance(ms) {
      now += ms;
      for (const [id, job] of [...jobs]) {
        if (job.at <= now) {
          jobs.delete(id);
          job.fn();
        }
      }
    }
  };
}

test('duration timer stops exactly once when it expires', () => {
  const clock = fakeClock();
  const timer = createSleepTimer(clock);
  let fired = 0;
  timer.start(2, () => fired++);
  clock.advance(119_999);
  assert.equal(fired, 0);
  clock.advance(1);
  assert.equal(fired, 1);
  assert.equal(timer.deadline, null);
});

test('cancel prevents expiry and clears the deadline', () => {
  const clock = fakeClock();
  const timer = createSleepTimer(clock);
  let fired = 0;
  timer.start(1, () => fired++);
  timer.cancel();
  clock.advance(60_000);
  assert.equal(fired, 0);
  assert.equal(timer.deadline, null);
});

test('starting another timer replaces the previous timer', () => {
  const clock = fakeClock();
  const timer = createSleepTimer(clock);
  let first = 0;
  let second = 0;
  timer.start(1, () => first++);
  timer.start(2, () => second++);
  clock.advance(60_000);
  assert.equal(first, 0);
  assert.equal(second, 0);
  clock.advance(60_000);
  assert.equal(second, 1);
});

test('rejects non-positive or non-finite duration', () => {
  const timer = createSleepTimer(fakeClock());
  assert.throws(() => timer.start(0, () => {}), /positive/);
  assert.throws(() => timer.start(Infinity, () => {}), /positive/);
});

test('works with the browser clock surface that has no now method', () => {
  const browserClock = {
    setTimeout: () => 7,
    clearTimeout: () => {}
  };
  const timer = createSleepTimer(browserClock);
  const before = Date.now();
  const deadline = timer.start(1, () => {});
  assert.ok(deadline >= before + 60_000);
  assert.ok(deadline <= Date.now() + 60_000);
  timer.cancel();
});

test('formats countdown with ceiling seconds and clamps negatives', () => {
  assert.equal(formatCountdown(61_000), '1:01');
  assert.equal(formatCountdown(1), '0:01');
  assert.equal(formatCountdown(-10), '0:00');
});
