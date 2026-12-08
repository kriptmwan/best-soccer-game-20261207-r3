// shots.js — the four scripted screenshot poses. One job: put the world into a frozen,
// legible state for each screenshot and render exactly one frame — no live AI stepping,
// no sim drift, so a code tweak can't silently move the tackle or the save off-frame.
// Poses are deterministic: same seed, same pixels, every run.

import { PITCH, TACKLE_TIME } from './config.js';
import { spawnConfetti } from './world.js';

export const SHOT_NAMES = {
  1: '1-kickoff',
  2: '2-tackle',
  3: '3-save',
  4: '4-goal-fulltime',
};

function place(world, team, idx, x, y) {
  const p = world.players.find((q) => q.team === team && q.idx === idx);
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  p.tackleTimer = 0;
  p.recoverTimer = 0;
  p.diving = false;
  p.diveX = 0;
  p.diveY = 0;
  p.homeX = x;
  p.homeY = y;
  return p;
}

function freeze(world, weather) {
  // Poses never flash, shake or step: the frame is exactly what was staged.
  world.shake = 0;
  world.lightning = 0;
  world.lightningTimer = 999;
  weather.time = 12.5; // fixed rain phase
}

function kickoffPose(world, weather) {
  // Cover: full pitch, both teams in 2-1-2 formation, ball dead centre, 0-0, 02:00,
  // compact title panel top-left (clear of the centre circle and both penalty boxes).
  world.phase = 'title';
  world.clock = 120;
  world.score.teal = 0;
  world.score.amber = 0;
  world.banner = null;
  world.crowdJump = 0;
  world.ball.x = PITCH.x + PITCH.w / 2;
  world.ball.y = PITCH.y + PITCH.h / 2;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.z = 0;
  world.ball.trail = [];
  freeze(world, weather);
}

function tacklePose(world, weather) {
  // Mid-play: the teal striker carries the ball down the right wing while an amber
  // defender slides in — the tackle and the stamina bar are both in frame.
  world.phase = 'playing';
  world.clock = 70; // 01:10
  world.score.teal = 1;
  world.score.amber = 0;
  world.banner = null;
  world.crowdJump = 0.25;
  const cx = PITCH.x + PITCH.w * 0.66;
  const cy = PITCH.y + PITCH.h * 0.34;
  const carrier = place(world, 'teal', 4, cx, cy);
  carrier.stamina = 58;
  world.controlled = 4;
  const tackler = place(world, 'amber', 1, cx + 44, cy + 26);
  tackler.tackleTimer = TACKLE_TIME * 0.6; // mid-lunge, stretched pose
  tackler.vx = -1;
  tackler.vy = -0.4;
  place(world, 'teal', 3, cx - 130, cy + 110);
  place(world, 'teal', 2, cx - 220, cy - 130);
  place(world, 'amber', 3, cx + 130, cy - 90);
  place(world, 'amber', 4, cx + 210, cy + 120);
  place(world, 'amber', 2, cx - 60, cy + 190);
  place(world, 'teal', 1, cx - 300, cy + 60);
  // Keepers hold their lines.
  place(world, 'teal', 0, PITCH.x + 52, PITCH.y + PITCH.h * 0.44);
  place(world, 'amber', 0, PITCH.x + PITCH.w - 52, PITCH.y + PITCH.h * 0.56);
  // The ball is loose just ahead of the carrier, with a short trail.
  world.ball.x = cx + 34;
  world.ball.y = cy - 8;
  world.ball.vx = 260;
  world.ball.vy = -40;
  world.ball.trail = [
    { x: cx + 6, y: cy - 2 },
    { x: cx + 16, y: cy - 5 },
    { x: cx + 26, y: cy - 7 },
  ];
  freeze(world, weather);
}

function savePose(world, weather) {
  // The amber keeper flies through the rain and parries a shot: SAVE! banner,
  // motion streak on the deflected ball, splash where it lands.
  world.phase = 'playing';
  world.clock = 47; // 00:47
  world.score.teal = 1;
  world.score.amber = 0;
  world.banner = { kind: 'SAVE!', text: 'SAVE!', sub: 'The keeper flies through the rain!', timer: Infinity };
  world.crowdJump = 0.6;
  const gx = PITCH.x + PITCH.w - 60;
  const gy = PITCH.y + PITCH.h / 2 - 40;
  const keeper = place(world, 'amber', 0, gx, gy);
  keeper.diving = true;
  keeper.diveX = -380;
  keeper.diveY = -260;
  // The ball, just parried, streaks away from the goal with a long trail.
  world.ball.x = gx - 110;
  world.ball.y = gy - 70;
  world.ball.vx = -520;
  world.ball.vy = -180;
  world.ball.z = 26;
  world.ball.trail = [];
  for (let i = 0; i < 12; i++) {
    world.ball.trail.push({ x: gx - 110 + i * 11, y: gy - 70 + i * 3.6 });
  }
  // The shooter (teal striker) watches from the edge of the box; teammates react.
  place(world, 'teal', 4, gx - 330, gy + 30);
  place(world, 'teal', 3, gx - 420, gy - 110);
  place(world, 'amber', 1, gx - 190, gy + 130);
  place(world, 'amber', 3, gx - 260, gy - 150);
  place(world, 'teal', 0, PITCH.x + 52, PITCH.y + PITCH.h * 0.5);
  place(world, 'amber', 2, gx - 90, gy + 170);
  place(world, 'amber', 4, gx - 380, gy + 140);
  place(world, 'teal', 1, gx - 520, gy - 40);
  place(world, 'teal', 2, gx - 470, gy + 170);
  freeze(world, weather);
  weather.splashes = [{ x: world.ball.x, y: world.ball.y + 8, r: 14, life: 0.4, max: 0.4 }];
}

function goalPose(world, weather) {
  // A last-minute winner: the ball is in the net, GOAL! over the pitch, confetti falling,
  // the crowd jumping — and the FULL TIME card underneath, so one shot proves the goal
  // celebration AND that the match can end.
  world.phase = 'over';
  world.clock = 0;
  world.score.teal = 2;
  world.score.amber = 0;
  world.banner = { kind: 'GOAL!', text: 'GOAL!', sub: 'Monsoon Rovers strike in the rain!', timer: Infinity };
  world.crowdJump = 1;
  world.lightning = 0; // never a white frame in a captured pose
  const gx = PITCH.x + PITCH.w + 6; // just past the line, inside the net, fully in frame
  const gy = PITCH.y + PITCH.h / 2 + 18;
  world.ball.x = gx;
  world.ball.y = gy;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.z = 0;
  world.ball.trail = [];
  for (let i = 0; i < 8; i++) {
    world.ball.trail.push({ x: gx - 30 - i * 16, y: gy - 4 - i * 1.5 });
  }
  // The scorer wheels away; the beaten keeper is down; the crowd is on its feet.
  const scorer = place(world, 'teal', 4, gx - 190, gy + 60);
  scorer.stamina = 34;
  world.controlled = 4;
  const keeper = place(world, 'amber', 0, gx - 60, gy - 60);
  keeper.diving = true;
  keeper.diveX = -200;
  keeper.diveY = 120;
  place(world, 'teal', 3, gx - 300, gy - 120);
  place(world, 'amber', 1, gx - 150, gy + 150);
  place(world, 'amber', 3, gx - 320, gy + 130);
  place(world, 'teal', 0, PITCH.x + 52, PITCH.y + PITCH.h * 0.5);
  place(world, 'amber', 2, gx - 260, gy - 170);
  place(world, 'amber', 4, gx - 430, gy - 60);
  place(world, 'teal', 1, gx - 480, gy + 90);
  place(world, 'teal', 2, gx - 420, gy - 140);
  spawnConfetti(world, 'right');
  // Confetti frozen mid-fall: spread it across the goal mouth and the pitch in front
  // of it (deterministic via world.rng), never in a line and never off-canvas.
  for (const c of world.confetti) {
    c.x = PITCH.x + PITCH.w - 40 - world.rng() * 520;
    c.y = PITCH.y + 90 + world.rng() * 330;
  }
  freeze(world, weather);
  world.lightning = 0;
}

export function applyShot(world, weather, n) {
  // Every pose starts from a clean slate, then stages its moment.
  world.players.forEach((p) => {
    p.stamina = 100;
    p.tackleTimer = 0;
    p.recoverTimer = 0;
    p.stealShield = 0;
    p.diving = false;
    p.diveX = 0;
    p.diveY = 0;
  });
  world.confetti = [];
  if (n === 1) kickoffPose(world, weather);
  else if (n === 2) tacklePose(world, weather);
  else if (n === 3) savePose(world, weather);
  else if (n === 4) goalPose(world, weather);
  else throw new Error(`unknown shot ${n}`);
}

// Points the capture script asserts are inside the frame before writing a PNG.
export function posePoints(world) {
  const carrier = world.players.find((p) => p.team === 'teal' && p.idx === world.controlled);
  const keeper = world.players.find((p) => p.team === 'amber' && p.idx === 0);
  return {
    ball: { x: world.ball.x, y: world.ball.y },
    carrier: carrier ? { x: carrier.x, y: carrier.y } : null,
    keeper: keeper ? { x: keeper.x, y: keeper.y } : null,
  };
}
