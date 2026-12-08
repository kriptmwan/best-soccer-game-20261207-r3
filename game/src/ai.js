// ai.js — team intelligence: pressing, shape, keeper dives, slide tackles.
// One job: decide where every NON-controlled player goes each step. The controlled teal player
// is driven by input.js; everyone else (amber's five, teal's four teammates, both keepers)
// is driven here. Pure logic over world state (no DOM), so the sim test can import it.

import {
  BALL_R,
  CARRIER_SPEED_MULT,
  KEEPER_DIVE_SPEED,
  PITCH,
  PLAYER_R,
  PLAYER_SPEED,
  PRESS_SPEED_MULT,
  TACKLE_LUNGE,
  TACKLE_RECOVER,
  TACKLE_TIME,
} from './config.js';
import { dribbleBall, shootBall } from './physics.js';
import { ballCarrier, keeperOf, movePlayer, teamPlayers, tryTackle } from './world.js';

// Steer one player toward (tx, ty) at `speed`, with a tackle lunge when tackling.
function chase(world, p, tx, ty, dt, speed) {
  let dx = tx - p.x;
  let dy = ty - p.y;
  let s = speed;
  if (p.tackleTimer > 0) s += TACKLE_LUNGE;
  movePlayer(world, p, dx, dy, dt, s);
}

// An outfield player holding its 2-1-2 shape, leaning toward the ball.
function holdShape(world, p, dt, speed) {
  const lean = 0.22; // how far the shape slides toward the ball
  const tx = p.homeX + (world.ball.x - p.homeX) * lean * 0.45;
  const ty = p.homeY + (world.ball.y - p.homeY) * lean;
  const d = Math.hypot(tx - p.x, ty - p.y);
  if (d > 14) chase(world, p, tx, ty, dt, speed * 0.85);
  else p.moving = false;
}

// The keeper: track the ball's height, dive on a closing fast shot, catch slow balls.
function keeperBrain(world, keeper, dt, cfg) {
  const ball = world.ball;
  const ownGoalX = keeper.team === 'teal' ? PITCH.x : PITCH.x + PITCH.w;
  const goalY = PITCH.y + PITCH.h / 2;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const closing =
    keeper.team === 'teal' ? ball.vx < -160 : ball.vx > 160; // ball travelling at this goal
  const distToGoal = Math.abs(ball.x - ownGoalX);

  if (keeper.diving) {
    // A dive carries the keeper along the dive vector, then ends.
    keeper.x += keeper.diveX * dt * 1.5;
    keeper.y += keeper.diveY * dt * 1.5;
    keeper.diveX *= 1 - dt * 3;
    keeper.diveY *= 1 - dt * 3;
    if (Math.hypot(keeper.diveX, keeper.diveY) < 60) {
      keeper.diving = false;
      keeper.diveX = 0;
      keeper.diveY = 0;
      keeper.recoverTimer = 0.3;
    }
    return;
  }

  // Catch a slow ball that reaches the keeper, then clear it upfield after a beat.
  const dBall = Math.hypot(keeper.x - ball.x, keeper.y - ball.y);
  if (dBall < PLAYER_R + BALL_R + 6 && ballSpeed < 420 && keeper.recoverTimer <= 0) {
    ball.x = keeper.x;
    ball.y = keeper.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouch = keeper.team;
    keeper.recoverTimer = 0.8; // hold, then the clear below fires
    return;
  }
  if (keeper.recoverTimer > 0 && ball.lastTouch === keeper.team && dBall < 30) {
    // Clear upfield once the hold timer has run down.
    if (keeper.recoverTimer < 0.15) {
      const dir = keeper.team === 'teal' ? 1 : -1;
      ball.vx = dir * (380 + world.rng() * 120);
      ball.vy = (world.rng() - 0.5) * 300;
      ball.lastTouch = keeper.team;
    }
    return;
  }

  // Dive on a fast shot inside the keeper's range: lead the ball — aim at where it will
  // be when it reaches the goal line, not where it is now.
  if (closing && distToGoal < cfg.keeperDiveRange && ballSpeed > 430 && keeper.recoverTimer <= 0) {
    // Reaction delay, then commit to the ball's line.
    if (!keeper._react) keeper._react = cfg.keeperReaction;
    keeper._react -= dt;
    if (keeper._react <= 0) {
      const tHit = Math.max(0, (ball.x - keeper.x) / (ball.vx || 1));
      const lead = Math.min(0.3, Math.max(0, tHit));
      const px = ball.x + ball.vx * lead;
      const py = ball.y + ball.vy * lead;
      const dx = px - keeper.x;
      const dy = py - keeper.y;
      const len = Math.hypot(dx, dy) || 1;
      keeper.diveX = (dx / len) * KEEPER_DIVE_SPEED;
      keeper.diveY = (dy / len) * KEEPER_DIVE_SPEED;
      keeper.diving = true;
      keeper._react = 0;
      return;
    }
  } else {
    keeper._react = 0;
  }

  // Sweeper-keeper: a slow ball close to the goal is rushed, not waited for.
  if (ballSpeed < 200 && distToGoal < 170 && keeper.recoverTimer <= 0) {
    chase(world, keeper, ball.x, ball.y, dt, PLAYER_SPEED * 1.1);
    return;
  }

  // Otherwise track the ball's height from the goal line.
  const tx = ownGoalX + (keeper.team === 'teal' ? 26 : -26);
  const ty = goalY + (ball.y - goalY) * 0.35;
  chase(world, keeper, tx, ty, dt, PLAYER_SPEED * 0.9);
}

// Nearest outfield player to the ball (keepers excluded — they never press).
function nearestOutfield(world, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(world, team)) {
    if (p.idx === 0) continue;
    const d = Math.hypot(p.x - world.ball.x, p.y - world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// One AI step for every non-controlled player. `controlled` is the teal player input drives.
export function stepAI(world, dt, controlled) {
  const cfg = world.tierCfg;
  const carrier = ballCarrier(world);
  const ball = world.ball;

  for (const p of world.players) {
    if (p === controlled) continue;
    if (p.recoverTimer > 0 && p.idx !== 0) continue; // staggering after a tackle

    if (p.idx === 0) {
      keeperBrain(world, p, dt, cfg);
      continue;
    }

    const speed = PLAYER_SPEED * (p.team === 'amber' ? cfg.aiSpeed : 1.0);
    const mates = teamPlayers(world, p.team);
    // Pressing is an outfield job: the keeper never leaves the goal to press.
    const nearest = nearestOutfield(world, p.team);

    // The carrier drives at the opponent's goal and shoots in range (this is how the
    // amber AI scores; the teal carrier is the human-controlled player instead).
    if (carrier === p) {
      p._carry = (p._carry || 0) + dt;
      const goalX = p.team === 'teal' ? PITCH.x + PITCH.w : PITCH.x;
      const goalY = PITCH.y + PITCH.h / 2;
      const distGoal = Math.hypot(goalX - ball.x, goalY - ball.y);
      dribbleBall(ball, p, goalX - p.x, goalY - p.y, dt);
      movePlayer(world, p, goalX - p.x, goalY - p.y, dt, speed * CARRIER_SPEED_MULT);
      // Settle first: a carrier needs a touch before shooting, or every loose ball
      // in front of goal becomes an instant point-blank shot.
      if (p._carry > 0.4 && distGoal < 340 && world.rng() < 0.015) {
        const power = 0.5 + world.rng() * 0.4;
        const spread = (world.rng() - 0.5) * power * 130;
        // Aim at the corners, not the keeper's chest: a shot straight at the keeper is saved.
        const aimY = goalY + (world.rng() - 0.5) * 110;
        shootBall(ball, goalX - ball.x, aimY - ball.y, power, spread);
        ball.lastTouch = p.team;
        world.stats[p.team === 'teal' ? 'shotsTeal' : 'shotsAmber']++;
      }
      return;
    }
    p._carry = 0;

    if (carrier && carrier.team !== p.team) {
      // Defending: the nearest player presses the carrier; the rest hold shape.
      if (p === nearest) {
        chase(world, p, ball.x, ball.y, dt, speed * PRESS_SPEED_MULT);
        // Slide tackle when close: a lunge that wins the ball on contact.
        const d = Math.hypot(p.x - ball.x, p.y - ball.y);
        if (p.tackleTimer > 0) {
          tryTackle(world, p, carrier);
        } else if (d < 46 && p.recoverTimer <= 0 && world.rng() < cfg.tacklePerStep * 3) {
          p.tackleTimer = TACKLE_TIME;
          p.recoverTimer = TACKLE_RECOVER;
        } else if (d < 30 && world.rng() < cfg.tacklePerStep) {
          // Standing tackle: shoulder the carrier off the ball.
          tryTackle(world, p, carrier);
        }
      } else {
        holdShape(world, p, dt, speed);
      }
    } else if (carrier && carrier.team === p.team) {
      // Attacking: make runs ahead of the ball, spread wide.
      if (p === nearest) {
        holdShape(world, p, dt, speed);
      } else {
        const dir = p.team === 'teal' ? 1 : -1;
        const tx = p.homeX + dir * 130;
        const ty = p.homeY + (ball.y - p.homeY) * 0.3;
        chase(world, p, tx, ty, dt, speed * 0.9);
      }
    } else {
      // Loose ball: the nearest of each team chases it; the rest hold shape.
      if (p === nearest) chase(world, p, ball.x, ball.y, dt, speed);
      else holdShape(world, p, dt, speed);
    }
    void mates;
  }
}

// Auto-switch: the controlled teal player is the outfield teal nearest the ball.
// Never switches mid-tackle or while the current player still has the ball.
export function autoSwitch(world) {
  const carrier = ballCarrier(world);
  if (carrier && carrier.team === 'teal') {
    world.controlled = carrier.idx;
    return world.players.find((p) => p.team === 'teal' && p.idx === world.controlled);
  }
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(world, 'teal')) {
    if (p.idx === 0) continue; // never auto-switch to the keeper
    const d = Math.hypot(p.x - world.ball.x, p.y - world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) world.controlled = best.idx;
  return best;
}
