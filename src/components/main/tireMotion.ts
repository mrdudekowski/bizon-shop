export const TREAD_IDLE_SPEED = -.018;
export const TREAD_MAX_SPEED = .3;
const ACCELERATION = .6;
const MAX_LEAD = .12;

export type TreadMotion = { angle: number; target: number; speed: number };

/** Limit both the queued movement and angular acceleration, including fast flicks. */
export function stepTreadMotion(state: TreadMotion, seconds: number, idle: boolean): TreadMotion {
  const dt = Math.max(0, Math.min(seconds, .1));
  const error = Math.max(-MAX_LEAD, Math.min(MAX_LEAD, state.target - state.angle));
  if (Math.abs(error) < .00001 && Math.abs(state.speed) < .002) {
    const angle = state.angle + (idle ? TREAD_IDLE_SPEED * dt : 0);
    return { angle, target: angle, speed: 0 };
  }
  const desired = Math.sign(error) * Math.min(TREAD_MAX_SPEED, Math.abs(error) * 4);
  const speed = state.speed + Math.max(-ACCELERATION * dt, Math.min(ACCELERATION * dt, desired - state.speed));
  const movement = speed * dt;
  if (Math.sign(movement) === Math.sign(error) && Math.abs(movement) >= Math.abs(error)) {
    const angle = state.angle + error;
    return { angle, target: angle, speed: 0 };
  }
  return { angle: state.angle + movement, target: state.angle + error, speed };
}
