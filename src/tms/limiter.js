// The TMS allows 30 requests a minute for each key, retries included.
// Customers go first: background polling may use only 20 of the 30.
const LIMIT = 30;
const BACKGROUND_LIMIT = 20;
const WINDOW_MS = 61_000; // one extra second, because requests take time to arrive

export class Limiter {
  constructor(windowMs = WINDOW_MS) {
    this.windowMs = windowMs;
    this.sentAt = [];         // times of the requests in the current window
    this.customers = [];      // waiting requests, served first
    this.background = [];     // waiting polling requests
    this.pausedUntil = 0;     // set when the TMS answers 429
    this.timer = null;
  }

  // Resolves when the caller may send one request. Rejects if that takes too long.
  waitForTurn({ background = false, maxWaitMs }) {
    return new Promise((resolve, reject) => {
      const queue = background ? this.background : this.customers;
      const waiter = {};
      const giveUp = setTimeout(() => {
        queue.splice(queue.indexOf(waiter), 1);
        reject(new Error('Rate limit wait was too long'));
      }, maxWaitMs);
      waiter.go = () => { clearTimeout(giveUp); resolve(); };
      queue.push(waiter);
      this.release();
    });
  }

  // Stops everything for this key for a while. Used after a 429.
  pause(ms) {
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms);
  }

  // Lets waiting requests go while there is room, then checks again later.
  release() {
    clearTimeout(this.timer);
    const now = Date.now();
    this.sentAt = this.sentAt.filter((time) => now - time < this.windowMs);

    if (now >= this.pausedUntil) {
      this.releaseQueue(this.customers, LIMIT, now);
      this.releaseQueue(this.background, BACKGROUND_LIMIT, now);
    }
    if (this.customers.length || this.background.length) {
      // Check when the pause ends, or when the oldest request leaves the window.
      const nextCheck = now < this.pausedUntil ? this.pausedUntil : this.sentAt[0] + this.windowMs;
      this.timer = setTimeout(() => this.release(), nextCheck - now);
    }
  }

  releaseQueue(queue, limit, now) {
    while (queue.length && this.sentAt.length < limit) {
      this.sentAt.push(now);
      queue.shift().go();
    }
  }
}

// One limiter per key, shared by every client that uses that key.
const limiters = new Map();

export function limiterFor(apiKey) {
  if (!limiters.has(apiKey)) limiters.set(apiKey, new Limiter());
  return limiters.get(apiKey);
}
