// Small shared UI helpers.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function clock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function mins(sec) {
  if (sec < 60) return `${Math.round(sec)} s`;
  const m = sec / 60;
  return `${m >= 10 || Number.isInteger(m) ? Math.round(m) : m.toFixed(1)} min`;
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY_NAMES = DAYS;
export function niceDate(s, long = false) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return long ? `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()]} ${d} ${MONTHS[m - 1]}` : `${d} ${MONTHS[m - 1]}`;
}

// Every number in the app carries one of these labels, so its origin is never ambiguous.
const KINDS = {
  measured: ['Sensor', 'Measured by the heart rate sensor'],
  timed: ['Timer', 'Logged by the workout timer'],
  self: ['Self report', 'Entered by you'],
  estimate: ['Estimate', 'Calculated from a formula or an assumption, not measured'],
  planned: ['Planned', 'Scheduled, not done yet'],
  missing: ['Missing', 'No data was recorded'],
  simulated: ['Simulated', 'From the demo sensor. Not real data.'],
  earned: ['Earned', 'Follows from your completed sessions'],
};
export const kind = (k) => `<span class="k k-${k}" title="${KINDS[k][1]}">${KINDS[k][0]}</span>`;
export const KIND_LIST = Object.entries(KINDS).filter(([k]) => k !== 'earned');

let toastTimer = 0;
export function toast(msg, ms = 3200) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// 1 to 5 or 0 to 10 choice rows.
export function scale(name, from, to, value, labels = {}) {
  let out = `<div class="scale${to - from > 5 ? ' wide' : ''}" role="radiogroup" data-scale="${name}">`;
  for (let i = from; i <= to; i++) out += `<button type="button" role="radio" aria-checked="${value === i}" class="${value === i ? 'on' : ''}" data-v="${i}">${i}</button>`;
  out += '</div>';
  if (labels.lo || labels.hi) out += `<div class="scale-ends"><span>${esc(labels.lo || '')}</span><span>${esc(labels.hi || '')}</span></div>`;
  return out;
}

export const ZONE_NAMES = ['Below zone 1', 'Zone 1, very easy', 'Zone 2, easy', 'Zone 3, steady', 'Zone 4, hard', 'Zone 5, very hard'];
