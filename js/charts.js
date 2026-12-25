// Small SVG charts. Each returns an SVG string. No chart library.

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// points: [{x: label, y: number|null}]. Null values leave a visible gap (missing data is never joined up).
export function lineChart(points, { h = 120, color = 'var(--volt)', unit = '', lowerIsBetter = false, min = null, max = null } = {}) {
  const w = 340; const pl = 30; const pr = 10; const pt = 12; const pb = 20;
  const vals = points.map((p) => p.y).filter((v) => v !== null && v !== undefined);
  if (!vals.length) return emptyChart(h);
  let lo = min !== null ? min : Math.min(...vals); let hi = max !== null ? max : Math.max(...vals);
  if (hi - lo < 4) { hi += 2; lo -= 2; }
  const pad = (hi - lo) * 0.12; if (min === null) lo -= pad; if (max === null) hi += pad;
  const X = (i) => pl + (points.length === 1 ? (w - pl - pr) / 2 : (i * (w - pl - pr)) / (points.length - 1));
  const Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
  let d = ''; let pen = false; let dots = '';
  points.forEach((p, i) => {
    if (p.y === null || p.y === undefined) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`; pen = true;
    dots += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3" fill="${color}"/>`;
  });
  const lastI = points.map((p) => p.y !== null && p.y !== undefined).lastIndexOf(true);
  const last = points[lastI];
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${pl - 5}" y="${Y(v) + 3}" text-anchor="end" class="ax">${Math.round(v)}</text>`).join('');
  const xl = points.length > 1 ? `<text x="${pl}" y="${h - 4}" class="ax">${esc(points[0].x)}</text><text x="${w - pr}" y="${h - 4}" text-anchor="end" class="ax">${esc(points[points.length - 1].x)}</text>` : `<text x="${w / 2}" y="${h - 4}" text-anchor="middle" class="ax">${esc(points[0].x)}</text>`;
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Trend chart, latest value ${last.y}${unit}${lowerIsBetter ? ', lower is better' : ''}">${grid}<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>${dots}<text x="${Math.min(X(lastI), w - 24)}" y="${Math.max(10, Y(last.y) - 8)}" text-anchor="middle" class="val">${last.y}${unit}</text>${xl}</svg>`;
}

// bars: [{x, y, tone?}]
export function barChart(bars, { h = 110, color = 'var(--volt)', target = null } = {}) {
  const w = 340; const pl = 30; const pr = 6; const pt = 10; const pb = 20;
  if (!bars.length) return emptyChart(h);
  const hi = Math.max(1, target || 0, ...bars.map((b) => b.y || 0)) * 1.1;
  const bw = (w - pl - pr) / bars.length;
  const Y = (v) => pt + (1 - v / hi) * (h - pt - pb);
  const rects = bars.map((b, i) => `<rect x="${(pl + i * bw + bw * 0.18).toFixed(1)}" y="${Y(b.y || 0).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${Math.max(0, h - pb - Y(b.y || 0)).toFixed(1)}" rx="3" fill="${b.tone || color}"/><text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${h - 5}" text-anchor="middle" class="ax">${esc(b.x)}</text>`).join('');
  const tl = target ? `<line x1="${pl}" x2="${w - pr}" y1="${Y(target)}" y2="${Y(target)}" stroke="var(--ink2)" stroke-dasharray="4 4"/><text x="${pl - 5}" y="${Y(target) + 3}" text-anchor="end" class="ax">${target}</text>` : '';
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Bar chart"><text x="${pl - 5}" y="${Y(hi / 1.1) + 3}" text-anchor="end" class="ax">${target ? '' : Math.round(hi / 1.1)}</text>${rects}${tl}</svg>`;
}

export function emptyChart(h = 80) {
  return `<div class="chart-empty" style="height:${h}px">No data yet</div>`;
}

// Heart rate trace for one session, coloured by zone, with gaps where the reading was invalid.
export function hrTrace(series, model, zoneOf, { h = 130 } = {}) {
  const w = 340; const pl = 30; const pr = 6; const pt = 8; const pb = 16;
  const vals = series.bpm.filter((v) => v !== null);
  if (!vals.length) return emptyChart(h);
  const lo = Math.min(...vals, model.bounds[0]) - 5; const hi = Math.max(...vals, model.bounds[3]) + 5;
  const n = series.bpm.length;
  const X = (i) => pl + (i / Math.max(1, n - 1)) * (w - pl - pr);
  const Y = (v) => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
  let bands = '';
  for (let i = 0; i < n;) { // shade work blocks
    if (series.ph[i] === 'work') { let j = i; while (j < n && series.ph[j] === 'work') j++; bands += `<rect x="${X(i).toFixed(1)}" y="${pt}" width="${Math.max(1, X(j - 1) - X(i)).toFixed(1)}" height="${h - pt - pb}" fill="var(--ink)" opacity="0.06"/>`; i = j; } else i++;
  }
  let segs = '';
  const step = Math.max(1, Math.floor(n / 300));
  let prev = null;
  for (let i = 0; i < n; i += step) {
    const v = series.bpm[i];
    if (v === null) { prev = null; continue; }
    if (prev) segs += `<line x1="${X(prev.i).toFixed(1)}" y1="${Y(prev.v).toFixed(1)}" x2="${X(i).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--z${zoneOf(model, v)})" stroke-width="2" stroke-linecap="round"/>`;
    prev = { i, v };
  }
  const lines = model.bounds.slice(1).map((b, k) => (b > lo && b < hi ? `<line x1="${pl}" x2="${w - pr}" y1="${Y(b)}" y2="${Y(b)}" stroke="var(--line)"/><text x="${pl - 5}" y="${Y(b) + 3}" text-anchor="end" class="ax">${b}</text><text x="${w - pr}" y="${Y(b) - 3}" text-anchor="end" class="ax">Z${k + 2}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Heart rate during the session">${bands}${lines}${segs}<text x="${pl}" y="${h - 3}" class="ax">0:00</text><text x="${w - pr}" y="${h - 3}" text-anchor="end" class="ax">${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}</text></svg>`;
}

// Radar for the athlete attributes. Null values are drawn as an open marker and skipped in the shape.
export function radar(attrs) {
  const w = 300; const c = w / 2; const R = 100;
  const pt = (i, v) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / attrs.length; return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v]; };
  const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon points="${attrs.map((_, i) => pt(i, k).map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`).join('');
  const spokes = attrs.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/>`; }).join('');
  const shape = attrs.map((a, i) => pt(i, (a.value === null ? 0 : Math.max(4, a.value)) / 100).map((n) => n.toFixed(1)).join(',')).join(' ');
  const labels = attrs.map((a, i) => { const [x, y] = pt(i, 1.22); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" class="rl">${esc(a.name)}</text><text x="${x.toFixed(1)}" y="${(y + 18).toFixed(1)}" text-anchor="middle" class="rv">${a.value === null ? 'no data' : a.value}</text>`; }).join('');
  return `<svg viewBox="-30 -14 ${w + 60} ${w + 36}" class="radar" role="img" aria-label="Athlete profile">${rings}${spokes}<polygon points="${shape}" fill="var(--volt)" fill-opacity="0.18" stroke="var(--volt)" stroke-width="2" stroke-linejoin="round"/>${labels}</svg>`;
}
