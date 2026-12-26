// The row of numbers at the top of the console. The server does the counting.
import { api, el, draw, showSkeleton } from '../shared.js';

const box = document.getElementById('metrics');
showSkeleton(box, 6, 'tile');

export async function loadMetrics() {
  draw(box, await api('/api/ops/metrics'), (m) => [
    tile('Failed deliveries', m.total, m.demo_count ? `excludes ${m.demo_count} demo` : 'in the pilot'),
    tile('Contacted', m.contacted, 'customers'),
    tile('Resolved', m.resolved, 'outcome saved'),
    tile('Rescued', m.contacted ? `${m.rescued_pct}%` : '–', `${m.rescued} of ${m.contacted} contacted`),
    tile('Time to resolve', formatMinutes(m.median_resolve_minutes), 'median'),
    tile('Cost per rescue', formatCost(m.cost_per_rescue_inr), 'AI usage only'),
  ]);
}

function tile(name, value, note) {
  return el('div', 'tile', el('dt', '', name), el('dd', 'value', value), el('dd', 'muted', note));
}

function formatCost(rupees) {
  return rupees === null ? '–' : `₹${rupees.toFixed(2)}`;
}

function formatMinutes(minutes) {
  if (minutes === null) return '–';
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${total % 60} min`;
}
