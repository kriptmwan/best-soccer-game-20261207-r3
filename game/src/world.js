// world.js — the match itself: state, rules, clock, goals, throw-ins, kickoffs, full time.
// One job: what a soccer match IS. Rendering lives in render.js, decisions in ai.js, the ball
// in physics.js. Pure logic over plain state (no DOM), so the headless sim test can import it.

import {
  BALL_R,
  DEFAULT_TIER,
  GOAL_DEPTH,
  GOAL_MOUTH,
  MATCH_SECONDS,
  PITCH,
  PLAYER_R,
  TIERS,
} from './config.js';
import { makeBall, stepBall } from './physics.js';

// Seeded RNG (mulberry32) so posed screenshots and sim tests are reproducible.
export function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2-1-2 formation slots, relative to the pitch (attacking right for teal, left for amber).
// [goalkeeper, left back, right back, midfielder, striker] as fractions of pitch size.
const FORMATION = [
  { fx: 0.06, fy: 0.5 }, // GK
  { fx: 0.28, fy: 0.24 }, // defender
  { fx: 0.28, fy: 0.76 }, // defender
  { fx: 0.52, fy: 0.5 }, // midfielder
  { fx: 0.74, fy: 0.5 }, // striker
];

export function formationSpots(team) {
  return FORMATION.map((s) => {
    const fx = team === 'teal' ? s.fx : 1 - s.fx;
    return { x: PITCH.x + PITCH.w * fx, y: PITCH.y + PITCH.h * s.fy };
  });
}

export function makePlayer(team, idx, x, y) {
  return {
    team,
    idx,
    x,
    y,
    vx: 0,
    vy: 0,
    homeX: x,
    homeY: y,
    stamina: 100,
    tackleTimer: 0, // >0 while lunging
    recoverTimer: 0, // >0 while recovering from a tackle
    stealShield: 0, // brief window after a steal during which the ball can't be stolen back
    sprinting: false,
    moving: false,
    diveX: 0, // keeper dive offset (rendered as a stretched pose)
    diveY: 0,
    diving: false,
  };
}

export function createWorld(seed = 1, tier = DEFAULT_TIER) {
  const rng = createRng(seed);
  const world = {
    rng,
    seed,
    tier,
    tierCfg: TIERS[tier],
    clock: MATCH_SECONDS,
    score: { teal: 0, amber: 0 },
    phase: 'title', // title | playing | goal | over
    phaseTimer: 0,
    ball: makeBall(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2),
    players: [],
    controlled: 4, // teal index under the player's control (auto-switches to nearest the ball)
    banner: null, // { kind: 'GOAL!'|'SAVE!'|'FULL TIME', text, sub, timer }
    shake: 0,
    confetti: [],
    crowdJump: 0, // 0..1 crowd excitement (decays)
    lightning: 0, // 0..1 flash brightness (decays fast)
    lightningTimer: 6 + rng() * 8, // seconds until the next distant flash
    goalScorer: null,
    stats: { shotsTeal: 0, shotsAmber: 0, savesTeal: 0, savesAmber: 0, tackles: 0 },
  };
  for (const team of ['teal', 'amber']) {
    formationSpots(team).forEach((s, i) => world.players.push(makePlayer(team, i, s.x, s.y)));
  }
  return world;
}

export function teamPlayers(world, team) {
  return world.players.filter((p) => p.team === team);
}

export function keeperOf(world, team) {
  return world.players.find((p) => p.team === team && p.idx === 0);
}

export function nearestToBall(world, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of teamPlayers(world, team)) {
    const d = Math.hypot(p.x - world.ball.x, p.y - world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// Who has the ball: the closest player inside dribble range, if any.
export function ballCarrier(world) {
  let best = null;
  let bestD = 26;
  for (const p of world.players) {
    if (p.recoverTimer > 0) continue;
    const d = Math.hypot(p.x - world.ball.x, p.y - world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function resetKickoff(world, concedingTeam) {
  const spots = { teal: formationSpots('teal'), amber: formationSpots('amber') };
  for (const p of world.players) {
    const s = spots[p.team][p.idx];
    p.x = s.x;
    p.y = s.y;
    p.vx = 0;
    p.vy = 0;
    p.tackleTimer = 0;
    p.recoverTimer = 0;
    p.diving = false;
    p.diveX = 0;
    p.diveY = 0;
  }
  world.ball = makeBall(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2);
  world.ball.lastTouch = concedingTeam === 'teal' ? 'amber' : 'teal';
  world.controlled = 4;
}

// A goal happened: score, banner, confetti, crowd, shake, then kickoff.
export function onGoal(world, scoringTeam) {
  world.score[scoringTeam]++;
  world.phase = 'goal';
  world.phaseTimer = 2.2;
  world.goalScorer = scoringTeam;
  world.ball.vx = 0; // freeze the ball in the net for the celebration
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.banner = {
    kind: 'GOAL!',
    text: 'GOAL!',
    sub:
      scoringTeam === 'teal'
        ? 'Monsoon Rovers strike in the rain!'
        : 'Ember City strike in the rain!',
    timer: 2.2,
  };
  world.shake = 11;
  world.crowdJump = 1;
  world.lightning = 0.55;
  spawnConfetti(world, scoringTeam === 'teal' ? 'right' : 'left');
}

export function spawnConfetti(world, side) {
  const gx = side === 'right' ? PITCH.x + PITCH.w - 40 : PITCH.x + 40;
  const gy = PITCH.y + PITCH.h / 2;
  const colors = ['#19b8a6', '#f5a623', '#ffffff', '#ffd94d', '#37e0cd'];
  for (let i = 0; i < 130; i++) {
    world.confetti.push({
      x: gx + (world.rng() - 0.5) * 220,
      y: gy + (world.rng() - 0.5) * 160,
      vx: (world.rng() - 0.5) * 260,
      vy: -60 - world.rng() * 220,
      rot: world.rng() * Math.PI * 2,
      vr: (world.rng() - 0.5) * 12,
      color: colors[i % colors.length],
      size: 4 + world.rng() * 5,
      life: 1.6 + world.rng() * 0.8,
    });
  }
}

function onSave(world, keeperTeam) {
  world.stats[keeperTeam === 'teal' ? 'savesTeal' : 'savesAmber']++;
  world.banner = { kind: 'SAVE!', text: 'SAVE!', sub: 'The keeper flies through the rain!', timer: 1.4 };
  world.shake = 6;
  world.crowdJump = Math.max(world.crowdJump, 0.6);
}

// The match ends when the clock hits zero: FULL TIME + result + restart.
export function endMatch(world) {
  world.phase = 'over';
  world.clock = 0;
  const { teal, amber } = world.score;
  const result = teal > amber ? 'MONSOON ROVERS WIN!' : teal < amber ? 'EMBER CITY WIN!' : 'IT ENDS LEVEL!';
  world.banner = { kind: 'FULL TIME', text: 'FULL TIME', sub: result, timer: Infinity };
  world.crowdJump = teal >= amber ? 1 : 0.3;
}

// One fixed 1/60s step of match rules. `events` is filled by the caller (audio hooks).
// `onEvent` receives 'goal-teal' | 'goal-amber' | 'save-teal' | 'save-amber' | 'post' | 'whistle'.
export function stepWorld(world, dt, onEvent) {
  if (world.phase === 'playing') {
    world.clock -= dt;
    if (world.clock <= 0) {
      endMatch(world);
      if (onEvent) onEvent('whistle');
      return;
    }
  }
  if (world.phase === 'goal') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.phase = 'playing';
      world.banner = null;
      resetKickoff(world, world.goalScorer === 'teal' ? 'amber' : 'teal');
    }
  }
  if (world.banner && world.banner.timer !== Infinity) {
    world.banner.timer -= dt;
    if (world.banner.timer <= 0 && world.phase !== 'goal') world.banner = null;
  }
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 26);
  if (world.crowdJump > 0) world.crowdJump = Math.max(0, world.crowdJump - dt * 0.55);
  if (world.lightning > 0) world.lightning = Math.max(0, world.lightning - dt * 2.4);

  // Distant lightning: a brief additive flash, never during a frozen pose (poses set it to 0).
  if (world.phase === 'playing') {
    world.lightningTimer -= dt;
    if (world.lightningTimer <= 0) {
      world.lightning = 0.35;
      world.lightningTimer = 7 + world.rng() * 9;
    }
  }

  // Confetti falls and fades.
  for (const c of world.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 320 * dt;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < 820);

  for (const p of world.players) {
    if (p.tackleTimer > 0) p.tackleTimer -= dt;
    if (p.recoverTimer > 0) p.recoverTimer -= dt;
    if (p.stealShield > 0) p.stealShield -= dt;
  }

  // Ball motion + line events, only while the ball is live. During the 'goal' phase the
  // ball stays frozen in the net: re-running the line check there would count one goal
  // many times over, since the ball sits past the line inside the mouth.
  if (world.phase === 'playing') {
    const ev = stepBall(world.ball, dt);
    if (ev === 'goal-teal' || ev === 'goal-amber') {
      const team = ev === 'goal-teal' ? 'teal' : 'amber';
      onGoal(world, team);
      if (onEvent) onEvent(ev);
    } else if (ev === 'post') {
      if (onEvent) onEvent('post');
    } else if (ev === 'goalkick-teal' || ev === 'goalkick-amber') {
      // Goal kick: the defending keeper takes it from the edge of their box.
      const team = ev === 'goalkick-teal' ? 'teal' : 'amber';
      const keeper = keeperOf(world, team);
      world.ball.x = keeper.x + (team === 'teal' ? 60 : -60);
      world.ball.y = PITCH.y + PITCH.h / 2;
      world.ball.vx = 0;
      world.ball.vy = 0;
      world.ball.vz = 0;
      world.ball.lastTouch = team;
      if (onEvent) onEvent('goalkick');
    } else if (ev === 'throw-teal' || ev === 'throw-amber') {
      // Throw-in: place the ball just inside the line for the named team.
      const team = ev === 'throw-teal' ? 'teal' : 'amber';
      const taker = nearestToBall(world, team);
      world.ball.x = Math.min(Math.max(world.ball.x, PITCH.x + 30), PITCH.x + PITCH.w - 30);
      world.ball.y = world.ball.y < PITCH.y + PITCH.h / 2 ? PITCH.y + 26 : PITCH.y + PITCH.h - 26;
      world.ball.vx = 0;
      world.ball.vy = 0;
      world.ball.lastTouch = team;
      if (taker) {
        taker.x = world.ball.x + (team === 'teal' ? -20 : 20);
        taker.y = world.ball.y;
      }
      if (onEvent) onEvent('throw');
    }
  }
}

// Keeper save check, called from the main loop after players move: a diving keeper who
// meets a fast ball inside the mouth deflects it; a slow ball is caught and cleared.
export function keeperSaveCheck(world, onEvent) {
  for (const team of ['teal', 'amber']) {
    const keeper = keeperOf(world, team);
    if (!keeper || keeper.recoverTimer > 0) continue; // a keeper who just saved is spent
    const ball = world.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    // Reflex block: a fast ball at point-blank range is parried even without a dive.
    if (!keeper.diving && speed > 430) {
      const d = Math.hypot(keeper.x - ball.x, keeper.y - ball.y);
      if (d < PLAYER_R + BALL_R + 4) {
        deflectSave(world, keeper, team, 0.7);
        if (onEvent) onEvent(team === 'teal' ? 'save-teal' : 'save-amber');
        return;
      }
    }
    if (!keeper.diving) continue;
    const d = Math.hypot(keeper.x + keeper.diveX - ball.x, keeper.y + keeper.diveY - ball.y);
    if (d < PLAYER_R + BALL_R + 22 && speed > 60) {
      deflectSave(world, keeper, team, 1.0);
      if (onEvent) onEvent(team === 'teal' ? 'save-teal' : 'save-amber');
      return;
    }
  }
}

function deflectSave(world, keeper, team, power) {
  const ball = world.ball;
  const dir = team === 'teal' ? 1 : -1; // deflect upfield, away from the keeper's own goal
  ball.vx = dir * (240 + world.rng() * 160) * power;
  ball.vy = (world.rng() - 0.5) * 420;
  ball.vz = 120;
  ball.lastTouch = team;
  keeper.diving = false;
  keeper.diveX = 0;
  keeper.diveY = 0;
  keeper.recoverTimer = 0.4;
  onSave(world, team);
}

// A tackle that lands: the tackler takes the ball, the victim staggers.
export function tryTackle(world, tackler, victim) {
  if (!victim || tackler.recoverTimer > 0 || victim.stealShield > 0) return false;
  const d = Math.hypot(tackler.x - victim.x, tackler.y - victim.y);
  if (d > 34) return false;
  world.ball.lastTouch = tackler.team;
  world.ball.vx = 0;
  world.ball.vy = 0;
  victim.recoverTimer = 0.5;
  tackler.stealShield = 0.6;
  world.stats.tackles++;
  return true;
}

// Move a player, clamped to the pitch (keepers stay near their goal).
export function movePlayer(world, p, dx, dy, dt, speed) {
  const len = Math.hypot(dx, dy);
  if (len < 0.01) {
    p.moving = false;
    return;
  }
  p.moving = true;
  const s = speed * dt;
  p.x += (dx / len) * s;
  p.y += (dy / len) * s;
  const pad = PLAYER_R + 2;
  p.x = Math.min(Math.max(p.x, PITCH.x - GOAL_DEPTH + pad), PITCH.x + PITCH.w + GOAL_DEPTH - pad);
  p.y = Math.min(Math.max(p.y, PITCH.y + pad), PITCH.y + PITCH.h - pad);
  if (p.idx === 0) {
    // Keepers patrol their own box only.
    const gx = p.team === 'teal' ? PITCH.x + 60 : PITCH.x + PITCH.w - 60;
    p.x = Math.min(Math.max(p.x, gx - 70), gx + 70);
  }
}
