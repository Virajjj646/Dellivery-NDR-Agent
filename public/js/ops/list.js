// The conversation list on the left, with its filters and pages.
import { api, el, draw, emptyState, formatTime, showSkeleton } from '../shared.js';
import { STATUS, REASON, LANGUAGE, OUTCOME, demoLabel, label } from './labels.js';

const box = document.getElementById('list');
const filters = document.getElementById('filters');
const previous = document.getElementById('previous');
const next = document.getElementById('next');

let page = 1;
let latestRequest = 0;
let goTo;

export function setupList(onError) {
  showSkeleton(box, 8, 'row');
  addOptions(filters.status, 'All statuses', STATUS);
  addOptions(filters.reason, 'All reasons', REASON);
  addOptions(filters.language, 'All languages', LANGUAGE);

  goTo = (newPage) => {
    page = newPage;
    box.classList.add('stale'); // dim the old rows until the new ones arrive
    loadList().catch(onError);
  };
  filters.addEventListener('input', () => goTo(1));
  filters.addEventListener('submit', (event) => event.preventDefault());
  previous.addEventListener('click', () => goTo(page - 1));
  next.addEventListener('click', () => goTo(page + 1));
}

export async function loadList() {
  // Replies can arrive out of order. Only the newest request may draw.
  const request = ++latestRequest;
  const query = new URLSearchParams(new FormData(filters));
  query.set('page', page);
  const data = await api(`/api/ops/conversations?${query}`);
  if (request !== latestRequest) return;

  draw(box, data.items, (items) => (items.length ? items.map(row) : [nothingFound()]));
  box.classList.remove('stale');
  markSelected();
  document.getElementById('page-label').textContent = `Page ${page} · ${data.total} total`;
  previous.disabled = page === 1;
  next.disabled = !data.next_page;
}

// Highlights the row whose link matches the address.
export function markSelected() {
  for (const link of box.querySelectorAll('a')) {
    link.setAttribute('aria-current', link.hash === location.hash);
  }
}

function row(item) {
  const link = el('a', 'row',
    el('span', 'row-top', el('strong', '', item.customer_name), el('span', 'muted', formatTime(item.updated_at))),
    el('span', 'row-message', item.last_message || 'No messages yet'),
    el('span', 'row-bottom',
      ...demoLabel(item),
      el('span', `badge ${item.status}`, label(STATUS, item.status)),
      el('span', 'muted', item.outcome ? label(OUTCOME, item.outcome) : label(REASON, item.reason_code)),
      el('span', 'muted', item.brand)),
  );
  link.href = `#${item.id}`;
  return link;
}

function nothingFound() {
  const filtered = [...new FormData(filters).values()].some(Boolean);
  if (!filtered) return emptyState('No failed deliveries yet', 'New ones appear here by themselves.');

  const clear = el('button', '', 'Clear filters');
  clear.addEventListener('click', () => { filters.reset(); goTo(1); });
  return emptyState('No matches', 'No conversation fits these filters.', clear);
}

function addOptions(select, allLabel, labels) {
  select.append(new Option(allLabel, ''));
  for (const [code, text] of Object.entries(labels)) select.append(new Option(text, code));
}
