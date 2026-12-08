// weather.js — the monsoon: rain streaks, puddle ripples, splash particles, lightning.
// One job: atmosphere. It never touches the match rules; it only reads the clock and the ball.
// Rain density is capped (see config.js) so the pitch markings and the ball stay readable.

import { PITCH, RAIN_DROPS, RAIN_SPEED_MAX, RAIN_SPEED_MIN, VIEW_H, VIEW_W } from './config.js';

export function createWeather(rng) {
  const drops = [];
  for (let i = 0; i < RAIN_DROPS; i++) {
    drops.push({
      x: rng() * VIEW_W,
      y: rng() * VIEW_H,
      len: 14 + rng() * 16,
      speed: RAIN_SPEED_MIN + rng() * (RAIN_SPEED_MAX - RAIN_SPEED_MIN),
    });
  }
  // Puddles: fixed spots on the pitch where splashes and reflections gather.
  const puddles = [];
  for (let i = 0; i < 9; i++) {
    puddles.push({
      x: PITCH.x + 90 + rng() * (PITCH.w - 180),
      y: PITCH.y + 60 + rng() * (PITCH.h - 120),
      rx: 26 + rng() * 46,
      ry: 9 + rng() * 10,
      phase: rng() * Math.PI * 2,
    });
  }
  return { drops, puddles, splashes: [], time: 0 };
}

export function stepWeather(weather, dt, ball, ballMoving) {
  weather.time += dt;
  for (const d of weather.drops) {
    d.y += d.speed * dt;
    d.x += d.speed * dt * 0.18; // wind slant
    if (d.y > VIEW_H) {
      d.y = -20;
      d.x = Math.random() * VIEW_W;
    }
    if (d.x > VIEW_W) d.x = 0;
  }
  // A fast ball kicks up spray where it rolls; players' feet do the same in render.
  if (ballMoving && Math.random() < 0.35) {
    weather.splashes.push({
      x: ball.x + (Math.random() - 0.5) * 20,
      y: ball.y + 8,
      r: 2 + Math.random() * 4,
      life: 0.35,
      max: 0.35,
    });
  }
  for (const s of weather.splashes) {
    s.r += dt * 26;
    s.life -= dt;
  }
  weather.splashes = weather.splashes.filter((s) => s.life > 0);
}

export function addSplash(weather, x, y, n = 6) {
  for (let i = 0; i < n; i++) {
    weather.splashes.push({
      x: x + (Math.random() - 0.5) * 26,
      y: y + (Math.random() - 0.5) * 8,
      r: 2 + Math.random() * 4,
      life: 0.4,
      max: 0.4,
    });
  }
}
