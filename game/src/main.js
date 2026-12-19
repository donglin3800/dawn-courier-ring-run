// Dawn Courier: Ring Run — an original little flight game.
// You carry the morning post up a river valley: lift off the home strip,
// thread twelve glowing rings between the hills, then put her down gently
// on the Dawnfield strip before the light (and the fuel) runs out.

import { RINGS, RUNWAY, FINAL_STRIP, TOWNS, groundHeight, fieldColour, onStrip, riverX, hash2, compass } from './world.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
if (!ctx) document.getElementById('fallback').style.display = 'block';

const params = new URLSearchParams(location.search);
const audio = new FlightAudio();
let W = 1280, H = 800, DPR = 1;

function resize() {
  DPR = Math.min(1.6, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize);
resize();

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const S = {
  mode: 'title',          // title | flying | paused | landed | crashed | complete
  camera: 'chase',        // chase | cockpit
  pos: { x: 0, y: 10, z: -420 },
  heading: 0, pitch: 0, roll: 0,
  speed: 0, throttle: 0, vy: 0,
  flaps: false, grounded: true,
  ring: 0, score: 0, combo: 0, time: 0, fuel: 100,
  message: '', messageT: 0, shake: 0, prop: 0,
  wind: 0, best: Number(localStorage.getItem('dawn-courier-best') || 0),
  startedAt: 0, centreHits: 0,
};

function reset(airborne = false) {
  S.mode = 'flying'; S.camera = 'chase';
  S.pos = { x: 0, y: 10, z: -420 };
  S.heading = 0; S.pitch = 0; S.roll = 0;
  S.speed = 0; S.throttle = 0; S.vy = 0;
  S.flaps = false; S.grounded = true;
  S.ring = 0; S.ringMin = Infinity; S.score = 0; S.combo = 0; S.time = 0; S.fuel = 100;
  S.message = 'Full throttle with W — rotate at 55 kt'; S.messageT = 5;
  S.centreHits = 0;
  if (airborne) {
    S.pos = { x: 0, y: 165, z: 620 };
    S.speed = 58; S.throttle = 0.72; S.grounded = false; S.pitch = 0.05;
    S.message = 'Thread the glowing ring ahead'; S.messageT = 5;
  }
}

const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  audio.start();
  if (e.code === 'Enter' || e.code === 'Space') {
    if (S.mode === 'title' || S.mode === 'crashed' || S.mode === 'complete' || S.mode === 'landed') reset(false);
  }
  if (e.code === 'KeyC' && S.mode === 'flying') S.camera = S.camera === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyF' && S.mode === 'flying') { S.flaps = !S.flaps; flash(S.flaps ? 'Flaps down' : 'Flaps up'); }
  if (e.code === 'KeyP' && (S.mode === 'flying' || S.mode === 'paused')) S.mode = S.mode === 'flying' ? 'paused' : 'flying';
  if (e.code === 'KeyR') reset(false);
  if (e.code === 'KeyM') flash(audio.toggleMute() ? 'Sound off' : 'Sound on');
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX / W; mouse.y = e.clientY / H; mouse.active = true;
});
canvas.addEventListener('mousedown', () => {
  audio.start();
  if (S.mode !== 'flying' && S.mode !== 'paused') reset(false);
});
canvas.addEventListener('touchstart', (e) => { audio.start(); if (S.mode === 'title') reset(true); }, { passive: true });

function flash(text, seconds = 2.6) { S.message = text; S.messageT = seconds; }

function targetPoint() {
  if (S.ring < RINGS.length) return RINGS[S.ring];
  return { x: FINAL_STRIP.x, y: 60, z: FINAL_STRIP.z, r: 90 };
}

function step(dt) {
  if (S.mode !== 'flying') { audio.update(0, 0, false); return; }
  S.time += dt;
  S.prop += dt * (6 + S.throttle * 55);
  if (S.messageT > 0) S.messageT -= dt;
  S.wind = Math.sin(S.time * 0.23) * 2.4 + Math.sin(S.time * 0.071 + 2) * 1.8;

  // --- controls -----------------------------------------------------------
  const demo = params.has('demo');
  let pitchIn = 0, rollIn = 0;
  if (keys.has('ArrowDown')) pitchIn += 1;       // stick back: nose up
  if (keys.has('ArrowUp')) pitchIn -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) rollIn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) rollIn += 1;
  if (mouse.active && !demo && !S.grounded) {
    rollIn += clamp((mouse.x - 0.5) * 2.6, -1, 1);
    pitchIn += clamp((mouse.y - 0.52) * 2.2, -1, 1);
  }
  if (demo) { // gentle autopilot, used to play-test hands-free
    const t = targetPoint();
    const want = Math.atan2(t.x - S.pos.x, t.z - S.pos.z);
    rollIn = clamp(wrapAngle(want - S.heading) * 1.6, -1, 1);
    pitchIn = clamp((clamp((t.y - S.pos.y) * 0.0035, -0.2, 0.24) - S.pitch) * 2.2, -0.8, 0.8);
    S.throttle = clamp(S.throttle + dt * 0.25, 0, 0.82);
  }
  if (keys.has('KeyW') || keys.has('ShiftLeft')) S.throttle = clamp(S.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS') || keys.has('ControlLeft')) S.throttle = clamp(S.throttle - dt * 0.7, 0, 1);

  const authority = clamp(S.speed / 42, 0.15, 1);
  if (!S.grounded) {
    S.roll = lerp(S.roll, clamp(rollIn, -1, 1) * 0.95, 1 - Math.exp(-dt * 3.2));
    S.pitch = clamp(S.pitch + pitchIn * dt * 0.55 * authority, -0.62, 0.58);
    if (Math.abs(pitchIn) < 0.05) S.pitch = lerp(S.pitch, 0.02, dt * 0.35);
    S.heading += Math.sin(S.roll) * dt * 0.62 * authority;
  } else {
    S.roll = lerp(S.roll, 0, dt * 6);
    if (S.speed > 26) S.pitch = clamp(S.pitch + pitchIn * dt * 0.5, -0.05, 0.34);
    S.heading += rollIn * dt * clamp(S.speed / 30, 0, 0.35);
  }

  // --- flight model (forgiving, but stall and terrain are real) ----------
  const stallSpeed = S.flaps ? 24 : 30;
  const thrust = S.throttle * 15.5;
  const drag = 0.0038 * S.speed * S.speed + (S.flaps ? 1.6 : 0) + Math.abs(S.roll) * 1.1;
  const gravityAlong = Math.sin(S.pitch) * 9.4;
  S.speed = clamp(S.speed + (thrust - drag - gravityAlong) * dt, 0, 96);
  const lift = clamp(S.speed / stallSpeed, 0, 1.25);
  const targetVy = Math.sin(S.pitch) * S.speed * lift - (lift < 1 ? (1 - lift) * 16 : 0);
  S.vy = lerp(S.vy, S.grounded ? 0 : targetVy, 1 - Math.exp(-dt * 2.4));

  const fx = Math.sin(S.heading), fz = Math.cos(S.heading);
  S.pos.x += (fx * S.speed * Math.cos(S.pitch) + S.wind * 0.35) * dt;
  S.pos.z += fz * S.speed * Math.cos(S.pitch) * dt;
  S.pos.y += S.vy * dt;
  S.fuel = clamp(S.fuel - dt * (0.07 + S.throttle * 0.26), 0, 100);
  if (S.fuel <= 0) { S.throttle = 0; if (S.messageT <= 0) flash('Out of fuel — glide her in!'); }

  const ground = groundHeight(S.pos.x, S.pos.z);
  const onHome = onStrip(S.pos.x, S.pos.z, RUNWAY);
  const onFinal = onStrip(S.pos.x, S.pos.z, FINAL_STRIP);
  if (S.grounded) {
    S.pos.y = ground + 2.2;
    if (S.pitch > 0.1 && S.speed > stallSpeed * 1.05) {
      S.grounded = false; S.vy = 3.5;
      flash(S.ring === 0 && S.time < 40 ? 'Airborne! Follow the beacon to ring 1' : 'Airborne');
    }
    if (S.speed < 1.2 && S.throttle < 0.05 && S.time > 8) {
      if (onFinal && S.ring >= RINGS.length) finish(true);
      else if (onHome && S.ring > 0) finish(false);
    }
  } else if (S.pos.y <= ground + 2.2) {
    const gentle = S.vy > -6.5 && Math.abs(S.roll) < 0.38 && S.pitch < 0.3;
    if ((onHome || onFinal) && gentle) {
      S.grounded = true; S.pos.y = ground + 2.2; S.vy = 0; S.pitch = Math.min(S.pitch, 0.04);
      S.score += 250;
      flash(onFinal ? 'Touchdown at Dawnfield — roll to a stop' : 'Touchdown — roll to a stop');
      audio.thud();
    } else {
      S.mode = 'crashed'; S.shake = 14; audio.thud();
      flash(gentle ? 'That field was not a runway' : 'Too hard — she nosed over');
    }
  }
  S.pos.y = Math.min(S.pos.y, 1250);

  // --- rings ---------------------------------------------------------------
  if (S.ring < RINGS.length && !S.grounded) {
    const r = RINGS[S.ring];
    const d = Math.hypot(S.pos.x - r.x, S.pos.y - r.y, S.pos.z - r.z);
    // Collect at closest approach so a dead-centre pass can be recognised.
    S.ringMin = Math.min(S.ringMin ?? Infinity, d);
    const closest = S.ringMin;
    if ((d > closest + 6 && closest < r.r * 0.92) || d < 10) {
      S.ringMin = Infinity;
      const centre = closest < r.r * 0.34;
      S.combo = centre ? S.combo + 1 : 0;
      if (centre) S.centreHits++;
      const gained = 400 + Math.min(S.combo, 5) * 100 + Math.round(S.speed);
      S.score += gained;
      S.fuel = clamp(S.fuel + 1.5, 0, 100);
      audio.chime(centre);
      S.ring++;
      flash(centre ? `Dead centre! +${gained}` : `Ring ${S.ring} of ${RINGS.length}  +${gained}`);
      if (S.ring >= RINGS.length) flash('All rings! Land on the Dawnfield strip ahead', 6);
    }
  }
  audio.update(S.throttle, S.speed, true);
}

function finish(atFinal) {
  const timeBonus = Math.max(0, Math.round(2400 - S.time * 6));
  const fuelBonus = Math.round(S.fuel * 8);
  S.score += timeBonus + fuelBonus + (atFinal ? 1000 : 0);
  S.mode = atFinal && S.ring >= RINGS.length ? 'complete' : 'landed';
  if (S.score > S.best) { S.best = S.score; localStorage.setItem('dawn-courier-best', String(S.best)); }
  audio.fanfare();
}

// ---------------------------------------------------------------------------
// Rendering: a small perspective projector over the valley. The camera rides
// behind (or inside) the aircraft; terrain, river, strips, rings, trees and
// towns are all projected from world coordinates each frame.

function cameraBasis() {
  const cp = Math.cos(S.pitch), sp = Math.sin(S.pitch);
  const fwd = { x: Math.sin(S.heading) * cp, y: sp, z: Math.cos(S.heading) * cp };
  let right = { x: Math.cos(S.heading), y: 0, z: -Math.sin(S.heading) };
  let up = {
    x: fwd.y * right.z - fwd.z * right.y,
    y: fwd.z * right.x - fwd.x * right.z,
    z: fwd.x * right.y - fwd.y * right.x,
  };
  const cr = Math.cos(S.roll), sr = Math.sin(S.roll);
  const r2 = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
  const u2 = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
  right = r2; up = u2;
  const back = S.camera === 'cockpit' ? -1.5 : 30;
  const lift = S.camera === 'cockpit' ? 2.6 : 8.5;
  const cam = {
    x: S.pos.x - fwd.x * back + up.x * lift,
    y: S.pos.y - fwd.y * back + up.y * lift,
    z: S.pos.z - fwd.z * back + up.z * lift,
  };
  return { fwd, right, up, cam, focal: H * 1.05 };
}

let B = null;
function project(x, y, z) {
  const dx = x - B.cam.x, dy = y - B.cam.y, dz = z - B.cam.z;
  const cz = dx * B.fwd.x + dy * B.fwd.y + dz * B.fwd.z;
  if (cz < 3) return null;
  const cx = dx * B.right.x + dy * B.right.y + dz * B.right.z;
  const cy = dx * B.up.x + dy * B.up.y + dz * B.up.z;
  return { x: W / 2 + cx / cz * B.focal, y: H / 2 - cy / cz * B.focal, z: cz, s: B.focal / cz };
}

function poly(points, fill, stroke) {
  if (points.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255) | 0;
  const g = clamp(((n >> 8) & 255) * f, 0, 255) | 0;
  const b = clamp((n & 255) * f, 0, 255) | 0;
  return `rgb(${r},${g},${b})`;
}

function drawSky(sunT) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#274b7a');
  grad.addColorStop(0.42, '#7fa8c9');
  grad.addColorStop(0.62, '#f2c98a');
  grad.addColorStop(0.78, '#f7ddae');
  grad.addColorStop(1, '#e8c795');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Sun low over the valley, with a soft halo.
  const sunDir = { x: 0.55, y: 0.34, z: 1 };
  const p = project(B.cam.x + sunDir.x * 9000, B.cam.y + sunDir.y * 9000, B.cam.z + sunDir.z * 9000);
  if (p) {
    const halo = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, H * 0.42);
    halo.addColorStop(0, 'rgba(255,244,200,0.95)');
    halo.addColorStop(0.12, 'rgba(255,220,150,0.55)');
    halo.addColorStop(1, 'rgba(255,210,130,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(p.x, p.y, H * 0.038, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3cf'; ctx.fill();
  }

  // Distant ridge silhouettes for depth.
  for (let layer = 0; layer < 2; layer++) {
    ctx.beginPath();
    const base = H * (0.56 + layer * 0.045);
    const amp = H * (0.1 - layer * 0.03);
    ctx.moveTo(-20, H);
    for (let x = -20; x <= W + 20; x += 26) {
      const n = Math.sin((x / W) * 9 + layer * 2.4 + S.heading * 2.2) * 0.5
        + Math.sin((x / W) * 23 + layer * 5 + S.heading * 4.1) * 0.28;
      ctx.lineTo(x, base - Math.abs(n) * amp - S.pitch * H * 0.5 + S.roll * (x - W / 2) * 0.32);
    }
    ctx.lineTo(W + 20, H);
    ctx.closePath();
    ctx.fillStyle = layer === 0 ? 'rgba(86,110,140,0.55)' : 'rgba(70,98,92,0.65)';
    ctx.fill();
  }
  void sunT;
}

function drawGround() {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(S.roll * 0.9);
  const baseGrad = ctx.createLinearGradient(0, -H * 0.08 - S.pitch * H, 0, H * 0.7);
  baseGrad.addColorStop(0, '#7d9a68');
  baseGrad.addColorStop(1, '#55703f');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(-W, H * 0.16, W * 2, H * 1.1);
  ctx.restore();
  const cell = 115, radius = 19;
  const cx0 = Math.round(S.pos.x / cell), cz0 = Math.round(S.pos.z / cell);
  const quads = [];
  for (let iz = cz0 - radius; iz < cz0 + radius; iz++) {
    for (let ix = cx0 - radius; ix < cx0 + radius; ix++) {
      const x = ix * cell, z = iz * cell;
      const corners = [
        [x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell],
      ].map(([px, pz]) => project(px, groundHeight(px, pz), pz));
      if (corners.some((p) => !p)) continue;
      const midH = groundHeight(x + cell / 2, z + cell / 2);
      const depth = corners.reduce((a, p) => a + p.z, 0) / 4;
      if (depth > 5200) continue;
      quads.push({ corners, depth, colour: fieldColour(x + cell / 2, z + cell / 2, midH), h: midH });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    const fog = clamp(1 - q.depth / 6200, 0.42, 1);
    const light = clamp(0.82 + q.h / 900, 0.82, 1.14);
    poly(q.corners, shade(q.colour, fog * light));
  }
}

function stripQuad(strip, along0, along1, across0, across1, lift = 0.7) {
  const s = Math.sin(strip.heading), c = Math.cos(strip.heading);
  const pt = (along, across) => project(
    strip.x + along * s + across * c,
    groundHeight(strip.x, strip.z) + lift,
    strip.z + along * c - across * s,
  );
  return [pt(along0, across0), pt(along1, across0), pt(along1, across1), pt(along0, across1)];
}

function drawStrip(strip, label) {
  const L = strip.length / 2, Wd = strip.width / 2;
  poly(stripQuad(strip, -L, L, -Wd, Wd), '#4a4d52');
  poly(stripQuad(strip, -L, L, -Wd, -Wd + 2.4, 0.9), '#e8e4d8');
  poly(stripQuad(strip, -L, L, Wd - 2.4, Wd, 0.9), '#e8e4d8');
  for (let a = -L + 60; a < L - 40; a += 110) {
    poly(stripQuad(strip, a, a + 52, -1.6, 1.6, 0.95), '#f4ecd2');
  }
  for (const end of [-L + 26, L - 26]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      poly(stripQuad(strip, end - 20, end + 20, i * 7 - 2.2, i * 7 + 2.2, 0.95), '#f4ecd2');
    }
  }
  // Threshold lights, lit amber.
  for (let a = -L; a <= L; a += 130) {
    for (const side of [-Wd - 4, Wd + 4]) {
      const s = Math.sin(strip.heading), c = Math.cos(strip.heading);
      const p = project(strip.x + a * s + side * c, groundHeight(strip.x, strip.z) + 2.2, strip.z + a * c - side * s);
      if (p && p.z < 3200) {
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 1.7, 1.2, 5), 0, Math.PI * 2);
        ctx.fillStyle = '#ffd98a'; ctx.fill();
      }
    }
  }
  const p = project(strip.x, groundHeight(strip.x, strip.z) + 4, strip.z - L - 60);
  if (p && p.z > 650 && p.z < 2600 && p.y < H * 0.72) {
    ctx.font = `600 ${clamp(p.s * 15, 10, 26)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,246,220,0.92)';
    ctx.fillText(label, p.x, p.y);
  }
}

function drawRings(now) {
  RINGS.forEach((r, i) => {
    const done = i < S.ring, next = i === S.ring;
    const pts = [];
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2;
      // Ring faces the incoming pilot: its plane is across the course.
      const prev = RINGS[Math.max(0, i - 1)], nxt = RINGS[Math.min(RINGS.length - 1, i + 1)];
      const dir = Math.atan2(nxt.x - prev.x, nxt.z - prev.z);
      const rx = Math.cos(dir), rz = -Math.sin(dir);
      pts.push(project(r.x + Math.cos(a) * r.r * rx, r.y + Math.sin(a) * r.r, r.z + Math.cos(a) * r.r * rz));
    }
    if (pts.some((p) => !p)) return;
    const depth = pts[0].z;
    if (depth > 6500 || (done && depth < 900)) return;
    const pulse = next ? 1 + Math.sin(now * 0.005) * 0.14 : 1;
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.lineWidth = clamp(pts[0].s * 4.4 * pulse, 1.4, 15);
    ctx.strokeStyle = done ? 'rgba(140,220,170,0.35)' : next ? '#ffb84d' : 'rgba(255,214,140,0.62)';
    ctx.shadowColor = next ? 'rgba(255,170,60,0.9)' : 'transparent';
    ctx.shadowBlur = next ? 18 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (next) {
      // Light beacon so the objective reads from far away.
      const top = project(r.x, r.y + 420, r.z), bot = project(r.x, groundHeight(r.x, r.z), r.z);
      if (top && bot) {
        const g = ctx.createLinearGradient(top.x, top.y, bot.x, bot.y);
        g.addColorStop(0, 'rgba(255,190,90,0)');
        g.addColorStop(1, 'rgba(255,190,90,0.30)');
        ctx.strokeStyle = g; ctx.lineWidth = clamp(pts[0].s * 9, 2, 26);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bot.x, bot.y); ctx.stroke();
      }
      const c = project(r.x, r.y, r.z);
      if (c) {
        ctx.font = `700 ${clamp(c.s * 17, 12, 30)}px Georgia, serif`;
        ctx.textAlign = 'center'; ctx.fillStyle = '#fff1cf';
        ctx.fillText(String(i + 1), c.x, c.y - r.r * c.s - 12);
      }
    }
  });
}

function drawScenery() {
  const items = [];
  const cell = 110, radius = 2600;
  const ix0 = Math.round((S.pos.x - radius) / cell), ix1 = Math.round((S.pos.x + radius) / cell);
  const iz0 = Math.round((S.pos.z - radius) / cell), iz1 = Math.round((S.pos.z + radius) / cell);
  for (let iz = iz0; iz <= iz1; iz++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const hsh = hash2(ix * 3 + 11, iz * 5 - 7);
      if (hsh > 0.2) continue;
      const x = ix * cell + hsh * 70, z = iz * cell + hash2(iz, ix) * 70;
      if (Math.abs(x - riverX(z)) < 110) continue;
      if (onStrip(x, z, RUNWAY) || onStrip(x, z, FINAL_STRIP)) continue;
      const p = project(x, groundHeight(x, z), z);
      if (p && p.z < 3400) items.push({ kind: 'tree', p, h: 15 + hsh * 55, tone: hsh });
    }
  }
  for (const town of TOWNS) {
    for (let i = 0; i < 26; i++) {
      const a = hash2(i * 17, town.x) * Math.PI * 2;
      const d = 40 + hash2(i * 31, town.z) * 300;
      const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
      const p = project(x, groundHeight(x, z), z);
      if (p && p.z < 3800) items.push({ kind: 'house', p, h: 13 + hash2(i, 99) * 14, tone: hash2(i * 7, 3) });
    }
    const label = project(town.x, groundHeight(town.x, town.z) + 46, town.z);
    if (label && label.z > 500 && label.z < 4200) items.push({ kind: 'label', p: label, text: town.name });
  }
  items.sort((a, b) => b.p.z - a.p.z);
  for (const it of items) {
    const s = it.p.s;
    if (it.kind === 'tree') {
      const hgt = it.h * s, wid = hgt * 0.42;
      if (hgt < 2) continue;
      ctx.fillStyle = '#5a4630';
      ctx.fillRect(it.p.x - wid * 0.07, it.p.y - hgt * 0.24, wid * 0.14, hgt * 0.24);
      ctx.beginPath();
      ctx.moveTo(it.p.x, it.p.y - hgt);
      ctx.lineTo(it.p.x - wid / 2, it.p.y - hgt * 0.18);
      ctx.lineTo(it.p.x + wid / 2, it.p.y - hgt * 0.18);
      ctx.closePath();
      ctx.fillStyle = it.tone > 0.1 ? '#2f5c36' : '#47703c';
      ctx.fill();
    } else if (it.kind === 'house') {
      const wdt = it.h * 1.7 * s, hgt = it.h * s;
      if (wdt < 2) continue;
      ctx.fillStyle = it.tone > 0.5 ? '#e6d7bd' : '#d8c3a5';
      ctx.fillRect(it.p.x - wdt / 2, it.p.y - hgt * 0.62, wdt, hgt * 0.62);
      ctx.beginPath();
      ctx.moveTo(it.p.x - wdt * 0.58, it.p.y - hgt * 0.62);
      ctx.lineTo(it.p.x, it.p.y - hgt);
      ctx.lineTo(it.p.x + wdt * 0.58, it.p.y - hgt * 0.62);
      ctx.closePath();
      ctx.fillStyle = it.tone > 0.5 ? '#9a4a38' : '#7c5a43';
      ctx.fill();
      ctx.fillStyle = 'rgba(255,214,130,0.95)';
      ctx.fillRect(it.p.x - wdt * 0.2, it.p.y - hgt * 0.42, Math.max(1.4, wdt * 0.13), Math.max(1.4, hgt * 0.16));
    } else {
      ctx.font = `italic 600 ${clamp(s * 15, 10, 20)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,248,228,0.85)';
      ctx.fillText(it.text, it.p.x, it.p.y);
    }
  }
}

const CLOUDS = Array.from({ length: 46 }, (_, i) => ({
  x: (hash2(i, 41) - 0.5) * 9000,
  y: 620 + hash2(i, 43) * 420,
  z: hash2(i, 47) * 13000 - 1200,
  r: 130 + hash2(i, 53) * 210,
}));

function drawClouds() {
  const sorted = CLOUDS
    .map((c) => ({ c, p: project(c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p.z > 1100 && o.p.z < 9000)
    .sort((a, b) => b.p.z - a.p.z);
  for (const { c, p } of sorted) {
    const r = Math.min(c.r * p.s, H * 0.16);
    if (r < 6) continue;
    ctx.fillStyle = 'rgba(255,246,232,0.62)';
    for (const [ox, oy, orr] of [[-0.55, 0.08, 0.62], [0, -0.12, 0.85], [0.55, 0.06, 0.66], [0.18, 0.16, 0.7]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.42, orr * r, orr * r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(244,205,170,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.16, r * 0.92, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The courier plane, drawn as a lit little taildragger in chase view.
function drawPlane(now) {
  const scale = Math.min(W, 1500) / 1280;
  const cx = W / 2 + Math.sin(S.roll) * 26 * scale;
  const cy = H * 0.56 - S.pitch * 90 * scale + Math.sin(now * 0.0021) * 3;
  const u = 118 * scale; // half wingspan unit
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-S.roll * 0.82);

  // Soft shadow far below is skipped in the air; a glow grounds the sprite.
  ctx.fillStyle = 'rgba(20,30,40,0.16)';
  ctx.beginPath(); ctx.ellipse(0, u * 0.34, u * 1.02, u * 0.16, 0, 0, Math.PI * 2); ctx.fill();

  // Tailplane and fin.
  ctx.fillStyle = '#b8433a';
  ctx.beginPath();
  ctx.moveTo(-u * 0.52, u * 0.3); ctx.lineTo(u * 0.52, u * 0.3);
  ctx.lineTo(u * 0.4, u * 0.44); ctx.lineTo(-u * 0.4, u * 0.44);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-u * 0.07, u * 0.34); ctx.lineTo(0, -u * 0.28); ctx.lineTo(u * 0.1, u * 0.34);
  ctx.closePath(); ctx.fillStyle = '#cf5147'; ctx.fill();
  ctx.fillStyle = '#f6e7c8';
  ctx.font = `700 ${u * 0.17}px Georgia, serif`; ctx.textAlign = 'center';
  ctx.fillText('7', 0, u * 0.1);

  // Main wing with cream tips and navigation lights.
  const wing = ctx.createLinearGradient(-u * 1.55, 0, u * 1.55, 0);
  wing.addColorStop(0, '#a83a33'); wing.addColorStop(0.5, '#d65a4c'); wing.addColorStop(1, '#a83a33');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-u * 1.58, -u * 0.02); ctx.lineTo(-u * 0.16, -u * 0.2);
  ctx.lineTo(u * 0.16, -u * 0.2); ctx.lineTo(u * 1.58, -u * 0.02);
  ctx.lineTo(u * 1.5, u * 0.14); ctx.lineTo(-u * 1.5, u * 0.14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6e7c8';
  ctx.fillRect(-u * 1.58, -u * 0.02, u * 0.22, u * 0.16);
  ctx.fillRect(u * 1.36, -u * 0.02, u * 0.22, u * 0.16);
  for (const [lx, colour] of [[-u * 1.56, '#ff5a4d'], [u * 1.56, '#63e08a']]) {
    ctx.beginPath(); ctx.arc(lx, u * 0.05, u * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = colour; ctx.shadowColor = colour; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
  }
  // Struts.
  ctx.strokeStyle = 'rgba(70,40,34,0.75)'; ctx.lineWidth = u * 0.035;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * u * 0.13, u * 0.3); ctx.lineTo(sx * u * 0.82, u * 0.05); ctx.stroke();
  }

  // Fuselage, spine stripe and canopy glass catching the dawn.
  const body = ctx.createLinearGradient(0, -u * 0.42, 0, u * 0.46);
  body.addColorStop(0, '#e8dcc0'); body.addColorStop(0.55, '#cdbb96'); body.addColorStop(1, '#9a825e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -u * 0.46);
  ctx.bezierCurveTo(u * 0.24, -u * 0.3, u * 0.2, u * 0.18, u * 0.09, u * 0.42);
  ctx.lineTo(-u * 0.09, u * 0.42);
  ctx.bezierCurveTo(-u * 0.2, u * 0.18, -u * 0.24, -u * 0.3, 0, -u * 0.46);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b8433a';
  ctx.beginPath();
  ctx.moveTo(-u * 0.05, -u * 0.44); ctx.lineTo(u * 0.05, -u * 0.44);
  ctx.lineTo(u * 0.035, u * 0.4); ctx.lineTo(-u * 0.035, u * 0.4);
  ctx.closePath(); ctx.fill();
  const glass = ctx.createLinearGradient(-u * 0.14, -u * 0.3, u * 0.14, u * 0.05);
  glass.addColorStop(0, '#bfe3f2'); glass.addColorStop(0.5, '#4d7d99'); glass.addColorStop(1, '#274b63');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -u * 0.12, u * 0.135, u * 0.21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,244,210,0.8)'; ctx.lineWidth = u * 0.02; ctx.stroke();
  // Pilot silhouette.
  ctx.fillStyle = '#3a2c22';
  ctx.beginPath(); ctx.arc(0, -u * 0.16, u * 0.065, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(-u * 0.075, -u * 0.1, u * 0.15, u * 0.12);

  // Propeller blur disc at the nose.
  ctx.save();
  ctx.translate(0, -u * 0.47);
  ctx.fillStyle = 'rgba(240,240,235,0.16)';
  ctx.beginPath(); ctx.ellipse(0, 0, u * 0.52, u * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(Math.sin(S.prop) * 0.12);
  ctx.fillStyle = 'rgba(52,40,32,0.8)';
  ctx.beginPath(); ctx.ellipse(0, 0, u * 0.5, u * 0.035, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, -u * 0.47, u * 0.055, 0, Math.PI * 2);
  ctx.fillStyle = '#7c2f29'; ctx.fill();

  // Fixed gear.
  ctx.strokeStyle = '#4a3a30'; ctx.lineWidth = u * 0.04;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * u * 0.1, u * 0.24); ctx.lineTo(sx * u * 0.3, u * 0.46); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx * u * 0.32, u * 0.5, u * 0.085, 0, Math.PI * 2);
    ctx.fillStyle = '#26262a'; ctx.fill();
    ctx.beginPath(); ctx.arc(sx * u * 0.32, u * 0.5, u * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = '#c9c2b2'; ctx.fill();
  }
  ctx.restore();
}

function gauge(cx, cy, r, frac, label, value, colour) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#17222e'; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = '#c9a86a'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = '#0e1722'; ctx.fill();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
    ctx.lineTo(cx + Math.cos(a) * r * 0.84, cy + Math.sin(a) * r * 0.84);
    ctx.strokeStyle = 'rgba(255,238,200,0.85)'; ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2; ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76);
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#e8d9b0'; ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = `700 ${r * 0.3}px Georgia, serif`; ctx.fillStyle = '#ffeec4';
  ctx.fillText(value, cx, cy + r * 0.5);
  ctx.font = `600 ${r * 0.2}px Georgia, serif`; ctx.fillStyle = '#b8c7d4';
  ctx.fillText(label, cx, cy - r * 0.48);
}

function drawCockpit() {
  // Nose and cowling.
  ctx.fillStyle = '#a83a33';
  ctx.beginPath();
  ctx.moveTo(W * 0.36, H); ctx.lineTo(W * 0.455, H * 0.66);
  ctx.lineTo(W * 0.545, H * 0.66); ctx.lineTo(W * 0.64, H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,230,190,0.28)';
  ctx.beginPath();
  ctx.moveTo(W * 0.47, H); ctx.lineTo(W * 0.49, H * 0.67);
  ctx.lineTo(W * 0.515, H * 0.67); ctx.lineTo(W * 0.53, H);
  ctx.closePath(); ctx.fill();
  // Prop arc.
  ctx.strokeStyle = 'rgba(245,245,240,0.35)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.655, W * 0.085, H * 0.018, Math.sin(S.prop) * 0.05, 0, Math.PI * 2); ctx.stroke();
  // Windscreen frame.
  ctx.strokeStyle = 'rgba(38,34,30,0.92)'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(W * 0.06, H); ctx.lineTo(W * 0.24, H * 0.08); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W * 0.94, H); ctx.lineTo(W * 0.76, H * 0.08); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W * 0.24, H * 0.08); ctx.lineTo(W * 0.76, H * 0.08); ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(W / 2, H * 0.08); ctx.lineTo(W / 2, H * 0.3); ctx.stroke();
}

function drawPanel() {
  const panelH = S.camera === 'cockpit' ? H * 0.27 : H * 0.185;
  const y = H - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, H);
  grad.addColorStop(0, 'rgba(26,34,44,0.94)');
  grad.addColorStop(1, 'rgba(12,18,26,0.97)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, y + panelH * 0.22);
  ctx.quadraticCurveTo(W / 2, y - panelH * 0.16, W, y + panelH * 0.22);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(220,184,120,0.65)'; ctx.lineWidth = 2; ctx.stroke();

  const knots = S.speed * 1.944;
  const feet = Math.max(0, (S.pos.y - groundHeight(S.pos.x, S.pos.z)) * 3.281);
  const r = panelH * 0.36, cy = y + panelH * 0.56;
  gauge(W * 0.5 - r * 2.45, cy, r, knots / 190, 'AIRSPEED KT', String(Math.round(knots)), '#ffb84d');
  gauge(W * 0.5, cy, r * 1.08, (feet % 1000) / 1000, 'ALTITUDE FT', String(Math.round(feet)), '#8fd6ff');
  gauge(W * 0.5 + r * 2.45, cy, r, S.throttle, 'THROTTLE', `${Math.round(S.throttle * 100)}%`, '#9fe08a');

  // Fuel and flap lamps.
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.max(12, panelH * 0.13)}px Georgia, serif`;
  ctx.fillStyle = '#cfe0ec';
  ctx.fillText('FUEL', W * 0.045, y + panelH * 0.42);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(W * 0.045, y + panelH * 0.5, W * 0.13, panelH * 0.13);
  ctx.fillStyle = S.fuel < 22 ? '#ff7a5c' : '#e8c46a';
  ctx.fillRect(W * 0.045, y + panelH * 0.5, W * 0.13 * S.fuel / 100, panelH * 0.13);
  ctx.fillStyle = S.flaps ? '#ffd98a' : 'rgba(200,214,226,0.5)';
  ctx.fillText(S.flaps ? '● FLAPS' : '○ FLAPS', W * 0.045, y + panelH * 0.86);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cfe0ec';
  ctx.fillText(`WIND ${S.wind >= 0 ? '→' : '←'} ${Math.abs(S.wind * 1.94).toFixed(0)} KT`, W * 0.955, y + panelH * 0.42);
  ctx.fillStyle = S.speed < 31 && !S.grounded ? '#ff8a70' : 'rgba(200,214,226,0.55)';
  ctx.fillText(S.speed < 31 && !S.grounded ? '● STALL' : '○ STALL', W * 0.955, y + panelH * 0.86);
}

function hudBox(x, y, w, h) {
  ctx.fillStyle = 'rgba(10,22,36,0.62)';
  ctx.strokeStyle = 'rgba(255,222,160,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
}

function drawHUD(now) {
  const knots = Math.round(S.speed * 1.944);
  const agl = Math.max(0, Math.round((S.pos.y - groundHeight(S.pos.x, S.pos.z)) * 3.281));
  const { deg, name } = compass(S.heading);

  // Heading tape across the top.
  hudBox(W / 2 - 190, 16, 380, 54);
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - 182, 20, 364, 46); ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 10) {
    const headingAt = ((Math.round(deg / 10) * 10 + d) % 360 + 360) % 360;
    const x = W / 2 + (headingAt - deg + (headingAt - deg > 180 ? -360 : headingAt - deg < -180 ? 360 : 0)) * 3.1;
    const label = headingAt % 90 === 0 ? compass(headingAt * Math.PI / 180).name : headingAt % 30 === 0 ? String(headingAt / 10).padStart(2, '0') : '';
    ctx.font = headingAt % 90 === 0 ? '700 21px Georgia, serif' : '600 15px Georgia, serif';
    ctx.fillStyle = headingAt % 90 === 0 ? '#ffe6ae' : 'rgba(220,235,245,0.8)';
    ctx.fillText(label, x, 48);
    ctx.fillRect(x - 1, 54, 2, 8);
  }
  ctx.restore();
  ctx.fillStyle = '#ffb84d';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 16); ctx.lineTo(W / 2 + 8, 16); ctx.lineTo(W / 2, 28); ctx.closePath(); ctx.fill();
  ctx.font = '700 17px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d4';
  ctx.fillText(`${String(Math.round(deg)).padStart(3, '0')}° ${name}`, W / 2, 66);

  // Speed and altitude readouts flanking the tape.
  hudBox(18, 16, 168, 74);
  ctx.textAlign = 'left'; ctx.fillStyle = '#a9c6da';
  ctx.font = '600 13px Georgia, serif'; ctx.fillText('SPEED', 34, 40);
  ctx.font = '700 34px Georgia, serif'; ctx.fillStyle = '#fff3d4';
  ctx.fillText(`${knots}`, 34, 76);
  ctx.font = '600 14px Georgia, serif'; ctx.fillStyle = '#a9c6da';
  ctx.fillText('kt', 34 + ctx.measureText(`${knots}`).width + 44, 76);

  hudBox(W - 186, 16, 168, 74);
  ctx.fillStyle = '#a9c6da'; ctx.font = '600 13px Georgia, serif';
  ctx.fillText('ALTITUDE AGL', W - 170, 40);
  ctx.font = '700 34px Georgia, serif'; ctx.fillStyle = '#fff3d4';
  ctx.fillText(`${agl}`, W - 170, 76);
  ctx.font = '600 14px Georgia, serif'; ctx.fillStyle = '#a9c6da';
  ctx.fillText('ft', W - 66, 76);

  // Objective, score and clock.
  const t = targetPoint();
  const dist = Math.round(Math.hypot(t.x - S.pos.x, t.z - S.pos.z));
  hudBox(18, 104, 250, 64);
  ctx.fillStyle = '#ffd98a'; ctx.font = '700 16px Georgia, serif';
  ctx.fillText(S.ring < RINGS.length ? `◆ RING ${S.ring + 1} / ${RINGS.length}` : '◆ LAND AT DAWNFIELD', 34, 130);
  ctx.fillStyle = '#dcebf5'; ctx.font = '600 15px Georgia, serif';
  ctx.fillText(`${dist} m   ·   score ${S.score}`, 34, 154);
  hudBox(W - 218, 104, 200, 64);
  const mm = String(Math.floor(S.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(S.time % 60)).padStart(2, '0');
  ctx.fillStyle = '#dcebf5'; ctx.font = '700 19px Georgia, serif'; ctx.textAlign = 'right';
  ctx.fillText(`${mm}:${ss}`, W - 34, 132);
  ctx.font = '600 13px Georgia, serif'; ctx.fillStyle = '#a9c6da';
  ctx.fillText(`best ${S.best}`, W - 34, 154);
  ctx.textAlign = 'left';

  // Bearing arrow to the objective.
  const want = Math.atan2(t.x - S.pos.x, t.z - S.pos.z);
  const rel = wrapAngle(want - S.heading);
  ctx.save();
  ctx.translate(W / 2, 112);
  ctx.rotate(rel);
  ctx.fillStyle = '#ffb84d';
  ctx.shadowColor = 'rgba(255,170,60,0.8)'; ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(10, 8); ctx.lineTo(0, 2); ctx.lineTo(-10, 8);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  drawMinimap();

  if (S.messageT > 0 && S.message) {
    ctx.font = '700 24px Georgia, serif'; ctx.textAlign = 'center';
    const wdt = ctx.measureText(S.message).width + 44;
    hudBox(W / 2 - wdt / 2, H * 0.17, wdt, 46);
    ctx.fillStyle = '#fff3d4';
    ctx.fillText(S.message, W / 2, H * 0.17 + 31);
  }
  if (!S.grounded && S.speed < 31 && S.mode === 'flying' && Math.sin(now * 0.012) > 0) {
    ctx.font = '700 30px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8a70';
    ctx.fillText('STALL — nose down, add power', W / 2, H * 0.3);
  }
  const aglM = S.pos.y - groundHeight(S.pos.x, S.pos.z);
  if (!S.grounded && aglM < 42 && S.vy < -7) {
    ctx.font = '700 24px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd98a';
    ctx.fillText('SINK RATE', W / 2, H * 0.36);
  }
}

function drawMinimap() {
  const size = Math.min(168, W * 0.16);
  const x = W - size - 18, y = H - size - H * 0.21;
  hudBox(x, y, size, size);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.clip();
  ctx.fillStyle = 'rgba(52,84,58,0.85)'; ctx.fillRect(x, y, size, size);
  const sx = (wx) => x + (wx + 1400) / 5600 * size;
  const sz = (wz) => y + size - (wz + 900) / 12400 * size;
  ctx.strokeStyle = 'rgba(110,180,220,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -800; z <= 11500; z += 500) {
    const px = sx(riverX(z)), py = sz(z);
    if (z === -800) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  RINGS.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(sx(r.x), sz(r.z), i === S.ring ? 5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = i < S.ring ? '#8fe0aa' : i === S.ring ? '#ffb84d' : 'rgba(255,230,180,0.75)';
    ctx.fill();
  });
  for (const strip of [RUNWAY, FINAL_STRIP]) {
    ctx.fillStyle = '#f4ecd2';
    ctx.fillRect(sx(strip.x) - 2, sz(strip.z) - 8, 4, 16);
  }
  ctx.save();
  ctx.translate(sx(S.pos.x), sz(S.pos.z));
  ctx.rotate(S.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.font = '600 11px Georgia, serif'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(230,242,250,0.85)';
  ctx.fillText('VALLEY', x + 9, y + 16);
}

function overlayPanel(title, lines, footer) {
  ctx.fillStyle = 'rgba(8,18,32,0.44)';
  ctx.fillRect(0, 0, W, H);
  const wdt = Math.min(680, W * 0.88), hgt = 150 + lines.length * 30;
  const x = W / 2 - wdt / 2, y = H * 0.2;
  ctx.fillStyle = 'rgba(13,26,42,0.92)';
  ctx.strokeStyle = 'rgba(255,214,140,0.75)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, wdt, hgt, 18); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = '700 44px Georgia, serif'; ctx.fillStyle = '#ffe6ae';
  ctx.fillText(title, W / 2, y + 62);
  ctx.font = '400 19px Georgia, serif'; ctx.fillStyle = '#e4eef6';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 106 + i * 30));
  if (footer) {
    ctx.font = '700 20px Georgia, serif'; ctx.fillStyle = '#ffb84d';
    ctx.fillText(footer, W / 2, y + hgt - 24);
  }
}

function drawOverlay() {
  if (S.mode === 'title') {
    overlayPanel('Dawn Courier: Ring Run', [
      'Carry the morning post up the river valley.',
      'Lift off, thread 12 glowing rings, land at Dawnfield.',
      '',
      'W / S throttle · Arrows or mouse to fly',
      'F flaps · C cockpit · P pause · M sound',
      'Centre hits build combos. Watch fuel and stall speed.',
    ], 'Press Enter or click to start on the runway');
  } else if (S.mode === 'paused') {
    overlayPanel('Paused', ['The valley waits.'], 'P to resume · R to restart');
  } else if (S.mode === 'crashed') {
    overlayPanel('Down in the valley', [
      S.message || 'The little courier is bent, but the pilot walks away.',
      `Rings ${S.ring} / ${RINGS.length}   ·   Score ${S.score}`,
    ], 'Enter or click to fly again');
  } else if (S.mode === 'landed' || S.mode === 'complete') {
    const mins = Math.floor(S.time / 60), secs = Math.round(S.time % 60);
    overlayPanel(S.mode === 'complete' ? 'Post delivered!' : 'Safely down', [
      S.mode === 'complete' ? 'Every ring threaded and a Dawnfield landing.' : 'Home again — the far strip still waits.',
      `Time ${mins}:${String(secs).padStart(2, '0')}   ·   Centre hits ${S.centreHits}`,
      `Fuel left ${Math.round(S.fuel)}%   ·   Score ${S.score}   ·   Best ${S.best}`,
    ], 'Enter or click to fly again');
  }
}

function render(now) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (S.shake > 0) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    S.shake *= 0.86;
    if (S.shake < 0.4) S.shake = 0;
  }
  B = cameraBasis();
  drawSky(now);
  drawGround();
  drawStrip(RUNWAY, 'HOME FIELD');
  drawStrip(FINAL_STRIP, 'DAWNFIELD');
  drawScenery();
  drawRings(now);
  drawClouds();
  if (S.camera === 'cockpit') drawCockpit(); else drawPlane(now);
  drawPanel();
  drawHUD(now);
  drawOverlay();
}

// Deterministic poses for screenshots and hands-free play-testing.
function applyPreset(name) {
  if (name === 'cover') {
    reset(true);
    S.pos = { x: -130, y: 158, z: 880 }; S.heading = 0.29; S.pitch = 0.03; S.roll = -0.16;
    S.speed = 61; S.throttle = 0.74; S.score = 0;
  } else if (name === 'cockpit') {
    reset(true);
    S.camera = 'cockpit';
    S.pos = { x: 820, y: 300, z: 2700 }; S.heading = 0.62; S.pitch = 0.06; S.roll = 0.34;
    S.speed = 66; S.throttle = 0.8; S.ring = 2; S.score = 1250; S.time = 96;
    flash('Ring 3 ahead — Heronford below', 99);
  } else if (name === 'landing') {
    reset(true);
    S.pos = { x: 2030, y: 175, z: 8920 }; S.heading = 0.56; S.pitch = -0.07; S.roll = 0.05;
    S.speed = 39; S.throttle = 0.34; S.ring = 12; S.score = 6840; S.time = 402; S.flaps = true;
    flash('Final approach — Dawnfield strip ahead', 99);
  } else if (name === 'title') {
    reset(true);
    S.mode = 'title';
    S.pos = { x: -60, y: 190, z: 300 }; S.heading = 0.1; S.roll = -0.1; S.speed = 58; S.message = ''; S.messageT = 0;
  }
}

const shot = params.get('shot');
if (shot) applyPreset(shot);
else if (params.has('demo')) { reset(true); }
window.__dawnCourier = S;
window.__dawnCourierStep = step;

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!params.has('freeze')) step(dt);
  else S.prop += dt * 30;
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
