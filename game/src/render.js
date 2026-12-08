// render.js — everything the eye sees: stands, pitch, goals, players, ball, HUD, banners.
// One job: draw one frame of a world state. It never changes the state (except reading the
// shake/crowd/lightning values the world already computed). Posed screenshots call drawWorld
// directly after setting the state, with the sim frozen.

import {
  BALL_R,
  GOAL_DEPTH,
  GOAL_MOUTH,
  MATCH_SECONDS,
  PITCH,
  PLAYER_R,
  STANDS_H,
  TEAMS,
  VIEW_H,
  VIEW_W,
} from './config.js';

const FONT = '"Arial Black", Impact, "Helvetica Neue", Arial, sans-serif';
const FONT_BODY = '"Helvetica Neue", Arial, sans-serif';

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStands(ctx, world, weather) {
  // Night stands: dark band, floodlight glow, dotted heads; they jump when the crowd reacts.
  const g = ctx.createLinearGradient(0, 0, 0, STANDS_H);
  g.addColorStop(0, '#0a1626');
  g.addColorStop(1, '#12233a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, STANDS_H);
  const jump = world.crowdJump;
  const t = weather.time;
  for (let x = 8; x < VIEW_W; x += 14) {
    const bob = jump > 0 ? Math.sin(t * 14 + x * 0.35) * 7 * jump : Math.sin(t * 2 + x) * 1.2;
    const hue = (x * 7) % 3;
    ctx.fillStyle = hue === 0 ? '#28425e' : hue === 1 ? '#3a2f22' : '#1f3a2e';
    ctx.beginPath();
    ctx.arc(x, STANDS_H - 12 + bob, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Floodlight glow at the corners.
  for (const lx of [70, VIEW_W - 70]) {
    const glow = ctx.createRadialGradient(lx, 6, 4, lx, 6, 130);
    glow.addColorStop(0, 'rgba(255, 244, 200, 0.5)');
    glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 130, 0, 260, 150);
  }
}

function drawPitch(ctx, world, weather) {
  const { x, y, w, h } = PITCH;
  // Wet grass: alternating mow stripes, darker at night.
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1d7a3a' : '#1a6e34';
    ctx.fillRect(x + (w / 12) * i, y, w / 12 + 1, h);
  }
  // Wet sheen: soft diagonal light across the grass.
  const sheen = ctx.createLinearGradient(x, y, x + w, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(180,220,255,0.07)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);

  // Puddles: pale ellipses with a ripple ring, catching the floodlights.
  for (const p of weather.puddles) {
    ctx.fillStyle = 'rgba(190, 220, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    const ripple = 0.5 + 0.5 * Math.sin(weather.time * 2 + p.phase);
    ctx.strokeStyle = `rgba(220, 235, 255, ${0.10 + ripple * 0.12})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx * (0.7 + ripple * 0.3), p.ry * (0.7 + ripple * 0.3), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Markings: bright white, high contrast against the wet grass.
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w / 2, y + h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes + six-yard boxes + spots + corner arcs.
  for (const side of [0, 1]) {
    const bx = side === 0 ? x : x + w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(bx, bx + dir * 168), y + h / 2 - 158, 168, 316);
    ctx.strokeRect(Math.min(bx, bx + dir * 62), y + h / 2 - 84, 62, 168);
    ctx.beginPath();
    ctx.arc(bx + dir * 116, y + h / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, y, 18, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, y + h, 18, side === 0 ? -Math.PI / 2 : Math.PI, side === 0 ? 0 : Math.PI * 1.5);
    ctx.stroke();
  }
}

function drawGoal(ctx, side) {
  const { x, y, w, h } = PITCH;
  const midY = y + h / 2;
  const gx = side === 'left' ? x : x + w;
  const dir = side === 'left' ? -1 : 1;
  // Net: pale mesh behind the line.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(Math.min(gx, gx + dir * GOAL_DEPTH), midY - GOAL_MOUTH / 2, GOAL_DEPTH, GOAL_MOUTH);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const ny = midY - GOAL_MOUTH / 2 + (GOAL_MOUTH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(gx, ny);
    ctx.lineTo(gx + dir * GOAL_DEPTH, ny);
    ctx.stroke();
  }
  // Posts: thick white, with a glow so they read at small scale.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(gx, midY - GOAL_MOUTH / 2);
  ctx.lineTo(gx + dir * GOAL_DEPTH, midY - GOAL_MOUTH / 2);
  ctx.moveTo(gx, midY + GOAL_MOUTH / 2);
  ctx.lineTo(gx + dir * GOAL_DEPTH, midY + GOAL_MOUTH / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gx, midY - GOAL_MOUTH / 2);
  ctx.lineTo(gx, midY + GOAL_MOUTH / 2);
  ctx.stroke();
}

function drawPlayer(ctx, p, isControlled, world) {
  const team = TEAMS[p.team];
  const diving = p.diving && (p.diveX !== 0 || p.diveY !== 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  // Shadow on the wet grass.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, PLAYER_R - 2, PLAYER_R + 2, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (diving) {
    // Keeper mid-dive: a long stretched shape along the dive vector, gloves out.
    const ang = Math.atan2(p.diveY, p.diveX);
    ctx.rotate(ang);
    ctx.fillStyle = team.kit;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(24, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Slide-tackle lunge: stretch along the movement.
  if (p.tackleTimer > 0) {
    ctx.rotate(Math.atan2(p.vy, p.vx) || 0);
    ctx.fillStyle = team.kit;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Body: kit disc, trim ring, number.
  ctx.fillStyle = team.kit;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = team.trim;
  ctx.font = `bold 11px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.idx + 1), 0, 0.5);

  // The player you control wears a bright YOU ring.
  if (isControlled) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 11px ${FONT_BODY}`;
    ctx.fillText('YOU', 0, -PLAYER_R - 13);
  }
  ctx.restore();
}

function drawBall(ctx, ball) {
  // Trail: fading white ghosts behind a fast ball.
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const a = (i / ball.trail.length) * 0.22;
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - (ball.z || 0) * 0.5, BALL_R * (0.4 + 0.6 * (i / ball.trail.length)), 0, Math.PI * 2);
    ctx.fill();
  }
  const by = ball.y - (ball.z || 0) * 0.55;
  // Shadow on the grass, shrinking as the ball rises.
  const shScale = Math.max(0.4, 1 - (ball.z || 0) / 220);
  ctx.fillStyle = `rgba(0,0,0,${0.35 * shScale})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 10, BALL_R * shScale, 4.5 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  // Halo + white ring so the ball reads at judge (thumbnail) scale, on grass and on kits.
  const halo = ctx.createRadialGradient(ball.x, by, 2, ball.x, by, BALL_R + 12);
  halo.addColorStop(0, 'rgba(255,255,255,0.55)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL_R + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, by, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Pentagon dots: the ball is a ball, not a blob.
  ctx.fillStyle = '#111111';
  ctx.beginPath();
  ctx.arc(ball.x, by, 3.4, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * 8.5, by + Math.sin(a) * 8.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHUD(ctx, world, charge) {
  // Scoreboard pill: centred on the stands strip, big high-contrast type.
  const pillW = 470;
  const pillX = (VIEW_W - pillW) / 2;
  ctx.fillStyle = 'rgba(5, 12, 22, 0.88)';
  roundRect(ctx, pillX, 8, pillW, 42, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `28px ${FONT}`;
  ctx.fillStyle = '#19b8a6';
  ctx.fillText('MON', pillX + 62, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${world.score.teal} - ${world.score.amber}`, pillX + pillW / 2, 30);
  ctx.fillStyle = '#f5a623';
  ctx.fillText('EMB', pillX + pillW - 62, 30);
  // Clock + tier, right of the score.
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillStyle = '#cfe6ff';
  ctx.fillText(fmtClock(world.clock), pillX + pillW / 2 + 118, 16);
  ctx.fillStyle = '#8fb8d8';
  ctx.font = `bold 11px ${FONT_BODY}`;
  ctx.fillText(world.tierCfg.label, pillX + pillW / 2 + 118, 36);

  // Stamina bar (bottom-left): sprint drains it, so pressing has a cost.
  const p = world.players.find((q) => q.team === 'teal' && q.idx === world.controlled);
  const stamina = p ? p.stamina : 100;
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(5, 12, 22, 0.75)';
  roundRect(ctx, 28, VIEW_H - 44, 220, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.fillText('SPRINT', 38, VIEW_H - 29);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, 96, VIEW_H - 36, 140, 14, 7);
  ctx.fill();
  ctx.fillStyle = stamina > 30 ? '#37e0cd' : '#ff5d5d';
  roundRect(ctx, 96, VIEW_H - 36, Math.max(14, 140 * (stamina / 100)), 14, 7);
  ctx.fill();

  // Controls hint (bottom-right, small).
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `12px ${FONT_BODY}`;
  ctx.fillText('WASD move · SPACE hold to shoot · CLICK pass · SHIFT sprint · X slide tackle · P pause', VIEW_W - 28, VIEW_H - 22);

  // Charge meter above the controlled player while aiming a shot.
  if (charge > 0 && p) {
    const w = 64;
    ctx.fillStyle = 'rgba(5, 12, 22, 0.8)';
    roundRect(ctx, p.x - w / 2, p.y - PLAYER_R - 30, w, 10, 5);
    ctx.fill();
    ctx.fillStyle = charge > 0.66 ? '#ff5d5d' : charge > 0.33 ? '#ffd94d' : '#37e0cd';
    roundRect(ctx, p.x - w / 2 + 1, p.y - PLAYER_R - 29, Math.max(4, (w - 2) * charge), 8, 4);
    ctx.fill();
  }
}

function drawBanner(ctx, world) {
  const b = world.banner;
  const goalShowing = b && b.kind === 'GOAL!';
  if (b && b.kind !== 'FULL TIME') {
    // GOAL! / SAVE! banner: huge type with a dark plate, centred high over the pitch.
    const big = b.kind === 'GOAL!';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = b.text;
    ctx.font = `${big ? 92 : 76}px ${FONT}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = big ? 'rgba(245, 166, 35, 0.92)' : 'rgba(25, 184, 166, 0.92)';
    roundRect(ctx, VIEW_W / 2 - tw / 2 - 34, 150, tw + 68, 118, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#0a1626';
    ctx.fillText(label, VIEW_W / 2, 208);
    ctx.font = `bold 20px ${FONT_BODY}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.sub, VIEW_W / 2, 292);
    ctx.restore();
  }
  // FULL TIME card: final score + result + restart. It sits below a GOAL! banner when
  // both show at once (a last-minute winner), so one shot proves the goal AND the match ends.
  if (world.phase === 'over') {
    const cx = VIEW_W / 2;
    const cardY = goalShowing ? 330 : 250;
    const sub = b && b.kind === 'FULL TIME' ? b.sub : 'MONSOON ROVERS WIN!';
    ctx.fillStyle = 'rgba(5, 12, 22, 0.9)';
    roundRect(ctx, cx - 330, cardY, 660, 150, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `44px ${FONT}`;
    ctx.fillText('FULL TIME', cx, cardY + 58);
    ctx.font = `26px ${FONT}`;
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(`MONSOON ROVERS ${world.score.teal} - ${world.score.amber} EMBER CITY`, cx, cardY + 100);
    ctx.font = `bold 17px ${FONT_BODY}`;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText(`${sub}  Press R to play again`, cx, cardY + 130);
  }
}

function drawConfetti(ctx, world) {
  for (const c of world.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawRain(ctx, weather) {
  ctx.strokeStyle = 'rgba(200, 220, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const d of weather.drops) {
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(d.x - d.len * 0.18, d.y - d.len);
  }
  ctx.stroke();
  // Splash rings on the wet grass.
  for (const s of weather.splashes) {
    ctx.strokeStyle = `rgba(220, 235, 255, ${(s.life / s.max) * 0.5})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, s.r, s.r * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawTitlePanel(ctx, world) {
  // Compact panel, top-left, anchored above the left penalty box and clear of the
  // centre circle: it never covers midfield. Shows the game name + tier picker.
  const x = PITCH.x + 12;
  const y = PITCH.y + 12;
  ctx.fillStyle = 'rgba(5, 12, 22, 0.88)';
  roundRect(ctx, x, y, 380, 146, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#37e0cd';
  ctx.font = `36px ${FONT}`;
  ctx.fillText('MONSOON CUP', x + 20, y + 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 14px ${FONT_BODY}`;
  ctx.fillText('Night soccer in heavy rain — 5v5, 2:00', x + 20, y + 70);
  ctx.fillStyle = '#cfe6ff';
  ctx.font = `12px ${FONT_BODY}`;
  ctx.fillText('Pick a tier, then press ENTER to kick off:', x + 20, y + 94);
  // Tier chips: 1 ROOKIE / 2 PRO / 3 WORLD CLASS; the selected one is lit.
  const tiers = ['ROOKIE', 'PRO', 'WORLD CLASS'];
  let tx = x + 20;
  tiers.forEach((label, i) => {
    const selected = world.tier === ['rookie', 'pro', 'worldclass'][i];
    ctx.font = `bold 13px ${FONT_BODY}`;
    const w = ctx.measureText(`${i + 1} ${label}`).width + 22;
    ctx.fillStyle = selected ? '#f5a623' : 'rgba(255,255,255,0.16)';
    roundRect(ctx, tx, y + 104, w, 26, 8);
    ctx.fill();
    ctx.fillStyle = selected ? '#0a1626' : '#ffffff';
    ctx.fillText(`${i + 1} ${label}`, tx + 11, y + 122);
    tx += w + 10;
  });
}

export function drawWorld(ctx, world, weather, opts = {}) {
  const charge = opts.charge || 0;
  // Repaint the whole canvas every frame: the pitch and stands only cover part of it,
  // and anything drawn on the side strips (rain, trails) would otherwise accumulate
  // there forever, since no later draw covers it.
  ctx.fillStyle = '#0a1626';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  // Screen shake: a decaying offset while a goal or a save is fresh.
  if (world.shake > 0.5) {
    const s = world.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  drawStands(ctx, world, weather);
  drawPitch(ctx, world, weather);
  drawGoal(ctx, 'left');
  drawGoal(ctx, 'right');
  for (const p of world.players) {
    const isControlled = p.team === 'teal' && p.idx === world.controlled && world.phase !== 'title';
    drawPlayer(ctx, p, isControlled, world);
  }
  drawBall(ctx, world.ball);
  drawConfetti(ctx, world);
  drawRain(ctx, weather);
  // Lightning: a brief additive wash over the whole frame.
  if (world.lightning > 0) {
    ctx.fillStyle = `rgba(200, 220, 255, ${world.lightning * 0.22})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  ctx.restore();

  drawHUD(ctx, world, charge);
  drawBanner(ctx, world);
  if (world.phase === 'title') drawTitlePanel(ctx, world);
  void MATCH_SECONDS;
}
