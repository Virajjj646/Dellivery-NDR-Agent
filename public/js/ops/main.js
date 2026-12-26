// Starts the console: sign in, sign out, and refresh everything every 5 seconds.
import { api, fadeIn, poll } from '../shared.js';
import { loadMetrics } from './metrics.js';
import { setupList, loadList, markSelected } from './list.js';
import { setupDetail, selectConversation, loadDetail } from './detail.js';

const loginForm = document.getElementById('login');
const consoleBox = document.getElementById('console');
const connection = document.getElementById('connection');

async function refresh() {
  try {
    await Promise.all([loadMetrics(), loadList(), loadDetail()]);
    showConsole(true);
    connection.textContent = 'Live';
  } catch (error) {
    showError(error);
  }
}

function showError(error) {
  if (error.status === 401) showConsole(false);
  else if (error.status === 404) location.hash = ''; // the link points to a missing conversation
  else connection.textContent = 'Could not refresh. Trying again.';
}

function showConsole(signedIn) {
  const next = signedIn ? consoleBox : loginForm;
  if (!next.hidden) return;
  loginForm.hidden = signedIn;
  consoleBox.hidden = !signedIn;
  fadeIn(next);
  // Remembered only to pick the first screen. The server still checks the login cookie.
  localStorage.signedIn = signedIn;
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.getElementById('login-error');
  errorBox.textContent = '';
  try {
    await api('/api/ops/login', Object.fromEntries(new FormData(loginForm)));
    loginForm.reset();
    await refresh();
  } catch (error) {
    errorBox.textContent = error.message;
  }
});

document.getElementById('logout').addEventListener('click', async () => {
  await api('/api/ops/logout', {}).catch(showError);
  location.reload();
});

// The open conversation is in the address (/ops#id), so refresh, links and the
// phone's back button all work.
function openFromAddress() {
  selectConversation(location.hash.slice(1));
  markSelected();
}

window.addEventListener('hashchange', () => {
  openFromAddress();
  loadDetail().catch(showError);
});

setupList(showError);
setupDetail(refresh);
openFromAddress();
showConsole(localStorage.signedIn === 'true');
poll(refresh, 5);
