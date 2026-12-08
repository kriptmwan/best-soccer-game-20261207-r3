// physics.js — ball movement only: rolling, friction, bounces, shots, passes, dribbling.
// Pure functions over plain state; no DOM, no canvas, so the headless sim test can import it.
// The ball is a point with velocity; the renderer draws the halo, ring and trail from it.

import {
  BALL_FRICTION,
  BALL_STOP,
  DRIBBLE_DIST,
  GOAL_DEPTH,
  GOAL_MOUTH,
  PITCH,
  POST_BOUNCE,
} from './config.js';

export function makeBall(x, y) {
  return { x, y, vx: 0, vy: 0, z: 0, vz: 0, lastTouch: null, trail: [] };
}

// One fixed 1/60s step of ball motion. Returns an event string or null:
// 'goal-teal' (ball crossed amber's line), 'goal-amber', 'post', 'throw-teal',
// 'throw-amber' (ball over a touchline; the named team takes the throw-in).
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const f = Math.pow(BALL_FRICTION, dt * 60);
  ball.vx *= f;
  ball.vy *= f;
  if (Math.abs(ball.vx) < BALL_STOP) ball.vx = 0;
  if (Math.abs(ball.vy) < BALL_STOP) ball.vy = 0;

  // Height arc for chipped shots: rises, then falls back to the ground.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= 900 * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }

  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();

  const midY = PITCH.y + PITCH.h / 2;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.h;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.w;

  // Goal lines: past the line inside the mouth is a goal; past it near a post bounces
  // off the post; past it anywhere else is out for a goal kick to the defending team.
  if (ball.x < left || ball.x > right) {
    const insideMouth = Math.abs(ball.y - midY) < GOAL_MOUTH / 2;
    const nearPost = Math.abs(Math.abs(ball.y - midY) - GOAL_MOUTH / 2) < 13;
    if (ball.x < left - GOAL_DEPTH || ball.x > right + GOAL_DEPTH) {
      if (insideMouth) return ball.x < left ? 'goal-amber' : 'goal-teal';
      if (nearPost) {
        ball.x = ball.x < left ? left - GOAL_DEPTH : right + GOAL_DEPTH;
        ball.vx = (ball.x < left ? 1 : -1) * Math.abs(ball.vx) * POST_BOUNCE;
        return 'post';
      }
      return ball.x < left ? 'goalkick-teal' : 'goalkick-amber';
    }
    if (insideMouth) return null; // inside the net's mouth, still live
    if (nearPost) {
      ball.vy = -ball.vy * POST_BOUNCE;
      ball.y = midY + Math.sign(ball.y - midY) * (GOAL_MOUTH / 2 + 13);
      return 'post';
    }
    return ball.x < left ? 'goalkick-teal' : 'goalkick-amber';
  }
  // Touchlines (top/bottom): the other team takes the throw-in.
  if (ball.y < top) {
    ball.y = top;
    ball.vy = Math.abs(ball.vy) * POST_BOUNCE;
    return ball.lastTouch === 'teal' ? 'throw-amber' : 'throw-teal';
  }
  if (ball.y > bottom) {
    ball.y = bottom;
    ball.vy = -Math.abs(ball.vy) * POST_BOUNCE;
    return ball.lastTouch === 'teal' ? 'throw-amber' : 'throw-teal';
  }
  return null;
}

// A shot: speed from charge (0..1), direction (dx, dy), slight rise so it reads as a shot.
// `spread` (px, perpendicular) models inaccuracy: a full-power shot is wilder than a placed one.
export function shootBall(ball, dx, dy, power, spread = 0) {
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  dx += nx * spread;
  dy += ny * spread;
  const len2 = Math.hypot(dx, dy) || 1;
  const speed = 420 + power * 560;
  ball.vx = (dx / len2) * speed;
  ball.vy = (dy / len2) * speed;
  ball.vz = 90 + power * 160;
}

// A pass: firm along the ground toward (tx, ty).
export function passBall(ball, tx, ty, speed) {
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const len = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = 0;
}

// The carrier dribbles: the ball sticks just ahead of the carrier's movement.
export function dribbleBall(ball, carrier, moveX, moveY, dt) {
  const len = Math.hypot(moveX, moveY);
  if (len < 0.01) {
    ball.x += (carrier.x - ball.x) * Math.min(1, dt * 14);
    ball.y += (carrier.y - ball.y) * Math.min(1, dt * 14);
    return;
  }
  const tx = carrier.x + (moveX / len) * DRIBBLE_DIST;
  const ty = carrier.y + (moveY / len) * DRIBBLE_DIST;
  ball.x += (tx - ball.x) * Math.min(1, dt * 18);
  ball.y += (ty - ball.y) * Math.min(1, dt * 18);
  ball.vx = 0;
  ball.vy = 0;
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}
