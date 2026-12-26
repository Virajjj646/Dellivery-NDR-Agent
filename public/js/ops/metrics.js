// The row of numbers at the top of the console. The server does the counting.
import { api, el, draw, showSkeleton } from '../shared.js';

const box = document.getElementById('metrics');
showSkeleton(box, 6, 'tile');

export async function loadMetrics() {
  draw(box, await api('/api/ops/metrics'), (m) => [
    tile('Failed deliveries', m, (group) => group.total, 'in the pilot'),
    tile('Contacted', m, (group) => group.contacted, 'customers'),
    tile('Resolved', m, (group) => group.resolved, 'outcome saved'),
    tile('Rescued', m, formatRescued, `${m.rescued} of ${m.contacted} contacted`),
    tile('Time to resolve', m, (group) => formatMinutes(group.median_resolve_minutes), 'median'),
    tile('AI cost / rescue', m, (group) => formatCost(group.cost_per_rescue_inr), 'AI usage only'),
  ]);
}

// The big number covers every chat. With demo chats present, the small line
// splits it into demo and real, so simulated results never pass as real ones.
function tile(name, m, format, usualNote) {
  const note = m.demo.total === 0 ? [usualNote] : [
    el('span', 'part', `demo ${format(m.demo)} · `),
    el('span', 'part', `real ${format(m.real)}`),
  ];
  return el('div', 'tile',
    el('dt', '', name), el('dd', 'value', format(m)), el('dd', 'muted', ...note));
}

function formatRescued(group) {
  return group.contacted ? `${group.rescued_pct}%` : '–';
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
