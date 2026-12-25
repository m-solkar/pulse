// Animated skill demonstrations: a schematic front view figure drawn on a canvas.
// Driven by the "fig" parameters of each skill in content.js.

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);

export function drawFigure(ctx, w, h, fig, tSec, colors) {
  const { ink, rope, dim, floor } = colors;
  const beat = (tSec * fig.bpm) / 60;
  const k = Math.floor(beat);
  const p = beat - k; // 0..1 inside one jump cycle, the rope passes the feet at p = 0.5
  const cx = w / 2; const ground = h * 0.86; const u = h / 200; // scale unit
  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // Rope cycle. mode decides what the hands and rope do on this beat.
  let mode = fig.rope; let jumpBeat = fig.feet !== 'none'; let side = k % 2 ? 1 : -1; let crossAmt = 0; let turns = 1; let dir = 1;
  if (fig.rope === 'back') { mode = 'fwd'; dir = -1; }
  if (fig.rope === 'double') { mode = 'fwd'; turns = 2; }
  if (fig.rope === 'sidejump') { const c = k % 4; if (c === 0) { mode = 'side'; side = -1; jumpBeat = false; } else if (c === 1) { mode = 'side'; side = 1; jumpBeat = false; } else mode = 'fwd'; }
  if (fig.rope === 'cross') { mode = 'fwd'; const c = k % 2; crossAmt = c === 1 ? ease(Math.min(1, p * 3)) * (p > 0.75 ? ease((1 - p) * 4) : 1) : 0; }
  if (fig.rope === 'sscross') { const c = k % 3; if (c === 0) { mode = 'side'; side = k % 6 < 3 ? -1 : 1; jumpBeat = false; } else { mode = 'fwd'; crossAmt = c === 1 ? ease(Math.min(1, p * 3)) * (p > 0.75 ? ease((1 - p) * 4) : 1) : 0; } }
  if (fig.rope === 'catch') jumpBeat = false;

  // Jump height: airborne around p = 0.5.
  const air = jumpBeat ? Math.max(0, Math.cos((p - 0.5) * TAU * 1.1)) : 0;
  const jy = air * fig.h * u * 1.4;
  const bob = jumpBeat ? 0 : Math.sin(p * TAU) * 1.5 * u;

  // Feet.
  let lx = -13 * u; let rx = 13 * u; let ll = jy; let rl = jy; let sway = 0;
  const odd = k % 2 === 1;
  switch (fig.feet) {
    case 'alt': if (odd) rl = jy + 16 * u; else ll = jy + 16 * u; break;
    case 'knees': if (odd) rl = jy + 46 * u; else ll = jy + 46 * u; break;
    case 'boxer': { const two = Math.floor(k / 2) % 2 === 1; if (two) rl = jy + 5 * u; else ll = jy + 5 * u; sway = (two ? -1 : 1) * 4 * u; break; }
    case 'straddle': { const wide = odd ? lerp(13, 30, ease(p)) : lerp(30, 13, ease(p)); lx = -wide * u; rx = wide * u; break; }
    case 'scissor': if (odd) { ll = jy - 0; rl = jy + 5 * u; lx -= 3 * u; } else { rl = jy; ll = jy + 5 * u; rx += 3 * u; } break;
    case 'skier': sway = (odd ? lerp(-12, 12, ease(p)) : lerp(12, -12, ease(p))) * u; lx = -6 * u; rx = 6 * u; break;
    case 'heel': if (odd) { rx = 24 * u; rl = jy * 0.3; } else { lx = -24 * u; ll = jy * 0.3; } break;
    case 'none': ll = 0; rl = 0; break;
    default: break;
  }
  if (fig.rope === 'catch') { const toe = p > 0.45 && p < 0.7 ? 3 * u : 0; ll = toe; rl = toe; }

  const bodyY = ground - jy - bob;
  const hipY = bodyY - 62 * u; const shY = hipY - 52 * u; const headY = shY - 17 * u;
  const bx = cx + sway;

  // Hands.
  let hlx = bx - 34 * u; let hrx = bx + 34 * u; let hy = hipY + 2 * u;
  if (mode === 'side') { hlx = bx + side * 20 * u - 4 * u; hrx = bx + side * 20 * u + 4 * u; hy = hipY - 6 * u; }
  if (crossAmt > 0) { const a = hlx; hlx = lerp(hlx, hrx + 2 * u, crossAmt); hrx = lerp(hrx, a - 2 * u, crossAmt); }

  // Rope geometry. phi = 0 is overhead, pi is under the feet.
  let phi = p * TAU * dir;
  if (turns === 2) { // two fast passes under the feet while airborne
    const rev = p < 0.4 ? p * 1.25 : p < 0.6 ? 0.5 + (p - 0.4) * 5 : 1.5 + (p - 0.6) * 1.25;
    phi = rev * TAU;
  }
  if (fig.rope === 'catch') phi = Math.min(p / 0.5, 1) * Math.PI * 0.97;
  const R = ground - hy + 7 * u;
  const front = Math.sin(phi) > 0;
  const drawRope = () => {
    ctx.strokeStyle = rope; ctx.lineWidth = 2.2 * u;
    ctx.globalAlpha = front ? 1 : 0.38;
    ctx.beginPath();
    if (mode === 'side') {
      const sx = bx + side * 46 * u; const a = p * TAU;
      ctx.ellipse(sx, hy + 6 * u, 9 * u, R * 0.78, side * 0.12, 0, TAU);
      ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = rope;
      ctx.beginPath(); ctx.arc(sx + Math.sin(a) * 9 * u, hy + 6 * u - Math.cos(a) * R * 0.78, 3 * u, 0, TAU); ctx.fill();
    } else if (fig.rope !== 'none') {
      const midY = hy - R * Math.cos(phi) * (Math.cos(phi) > 0 ? 1.15 : 1);
      const ctrlY = hy + 2 * (midY - hy);
      const spread = 1 + 0.25 * Math.abs(Math.sin(phi));
      ctx.moveTo(hlx, hy);
      ctx.bezierCurveTo(cx + (hlx - cx) * spread * 1.5, ctrlY * 0.72 + hy * 0.28, cx + (hrx - cx) * spread * 1.5, ctrlY * 0.72 + hy * 0.28, hrx, hy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  // Floor.
  ctx.strokeStyle = floor; ctx.lineWidth = 1.5 * u;
  ctx.beginPath(); ctx.moveTo(w * 0.12, ground + 3 * u); ctx.lineTo(w * 0.88, ground + 3 * u); ctx.stroke();
  // Landing shadow shrinks while airborne.
  ctx.fillStyle = floor; ctx.beginPath(); ctx.ellipse(bx, ground + 3 * u, (26 - air * 8) * u, 3 * u, 0, 0, TAU); ctx.fill();

  if (!front && fig.rope !== 'none') drawRope();

  // Body.
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = 6 * u;
  const leg = (fx, lift) => {
    const fy = ground - lift - (jumpBeat ? 0 : 0);
    const hx = bx + Math.sign(fx) * 7 * u;
    const kx = (hx + cx + sway + fx) / 2 + Math.sign(fx) * (4 + lift * 0.12) * u;
    const ky = (hipY + fy) / 2 - lift * 0.25;
    ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.quadraticCurveTo(kx, ky, cx + sway + fx, fy - 2 * u); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + sway + fx + Math.sign(fx) * 2 * u, fy - 1 * u, 7 * u, 3 * u, 0, 0, TAU); ctx.fill();
  };
  leg(lx, ll); leg(rx, rl);
  ctx.beginPath(); ctx.moveTo(bx, hipY); ctx.lineTo(bx, shY); ctx.stroke();
  ctx.beginPath(); ctx.arc(bx, headY, 11 * u, 0, TAU); ctx.fill();
  ctx.lineWidth = 5 * u;
  const arm = (hx, s) => {
    const sx = bx + s * 13 * u;
    ctx.beginPath(); ctx.moveTo(sx, shY + 3 * u); ctx.quadraticCurveTo(bx + s * 20 * u, (shY + hy) / 2 + 8 * u, hx, hy); ctx.stroke();
  };
  ctx.strokeStyle = dim; arm(hlx, -1); arm(hrx, 1);
  ctx.fillStyle = rope; ctx.beginPath(); ctx.arc(hlx, hy, 3.4 * u, 0, TAU); ctx.arc(hrx, hy, 3.4 * u, 0, TAU); ctx.fill();

  if (front && fig.rope !== 'none') drawRope();
}

// Start an animation loop on a canvas. Returns a stop function.
export function animateFigure(canvas, fig) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const cs = getComputedStyle(canvas);
  const w = canvas.clientWidth; const h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr);
  const colors = { ink: cs.getPropertyValue('--ink').trim() || '#fff', rope: cs.getPropertyValue('--volt').trim() || '#cf3', dim: cs.getPropertyValue('--ink2').trim() || '#aaa', floor: cs.getPropertyValue('--line').trim() || '#333' };
  let raf = 0; let alive = true; const t0 = performance.now();
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const loop = (t) => { if (!alive) return; drawFigure(ctx, w, h, fig, ((t - t0) / 1000) * (reduce ? 0.5 : 1), colors); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  return () => { alive = false; cancelAnimationFrame(raf); };
}
