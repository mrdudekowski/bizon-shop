import { expect, it } from "vitest";
import { stepTreadMotion, TREAD_IDLE_SPEED, TREAD_MAX_SPEED } from "./tireMotion";

it("rolls slowly upward when idle and pauses immediately on hover", () => {
  let state = { angle: 0, target: 0, speed: 0 };
  for (let i = 0; i < 60; i++) state = stepTreadMotion(state, 1 / 60, true);
  expect(state.angle).toBeCloseTo(TREAD_IDLE_SPEED);
  const paused = stepTreadMotion(state, 1 / 60, false);
  expect(paused).toEqual(state);
  expect(stepTreadMotion(paused, 1 / 60, true).angle).toBeLessThan(paused.angle);
});

it("limits flick speed and acceleration at different frame rates without queuing a long spin", () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    let state = { angle: 0, target: 100, speed: 0 };
    for (let i = 0; i < Math.ceil(6 / dt); i++) {
      const next = stepTreadMotion(state, dt, false);
      expect(Math.abs(next.speed)).toBeLessThanOrEqual(TREAD_MAX_SPEED);
      expect(Math.abs(next.speed - state.speed)).toBeLessThanOrEqual(.6 * dt + .000001);
      state = next;
    }
    expect(state.angle).toBeCloseTo(.12, 3);
    expect(state.speed).toBe(0);
  }
});

it("resists sudden reversals instead of instantly reversing angular velocity", () => {
  const next = stepTreadMotion({ angle: 1, target: .5, speed: .25 }, 1 / 60, false);
  expect(next.speed).toBeCloseTo(.24);
  expect(next.angle).toBeGreaterThan(1);
});
