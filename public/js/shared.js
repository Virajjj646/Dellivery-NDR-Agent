// Helpers used by both pages: calling the server, building HTML, loading and empty states.

// Calls the server. With a body it is a POST, without one it is a GET.
export async function api(path, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

// Creates one element. Text is added as text, never as HTML,
// so a customer cannot inject a script by typing one.
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

// The server sends UTC. Staff and customers are in India, so show IST.
export function formatTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
}

// Draws data into a box, but only when it changed. Without this check, each refresh
// would rebuild the page and lose the reader's text selection and keyboard focus.
export function draw(box, data, build) {
  const key = JSON.stringify(data);
  if (box.drawn === key) return;
  const wasLoading = !box.drawn;
  box.drawn = key;
  box.replaceChildren(...build(data));
  if (wasLoading) fadeIn(box);
}

// Same as draw, and follows the newest message unless the reader has scrolled up.
export function drawMessages(box, messages, build) {
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  draw(box, messages, build);
  if (atBottom) box.scrollTop = box.scrollHeight;
}

// Grey shapes the same size as the real content, so nothing moves when it arrives.
export function showSkeleton(box, count, className) {
  box.drawn = null;
  box.replaceChildren(...Array.from({ length: count }, () => el('div', `skeleton ${className}`)));
}

// Says why an area is empty and what to do next.
export function emptyState(title, text, ...actions) {
  return el('div', 'empty-state', el('strong', '', title), el('p', '', text), ...actions);
}

// A short fade for new content. Skipped for people who turned animations off.
export function fadeIn(node) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  node.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 180);
}

// Runs a task now and then again a few seconds after each run ends.
// Hidden tabs are skipped so they do not keep the free database awake.
export async function poll(task, seconds) {
  if (!document.hidden) await task();
  setTimeout(() => poll(task, seconds), seconds * 1000);
}
