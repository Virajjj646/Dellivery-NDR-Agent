import { config } from '../config.js';
import { limiterFor } from './limiter.js';

const TRY_TIMEOUT_MS = 8_000;          // one request
const CUSTOMER_BUDGET_MS = 25_000;     // all tries together, while a customer waits
const BACKGROUND_BUDGET_MS = 120_000;  // polling can wait longer for its turn
const FIRST_DELAY_MS = 500;

// Our action names, and what the TMS calls them.
const PATHS = {
  reattempt: 'reattempt', address_update: 'address', prepaid: 'payment-mode', rto: 'rto', opt_out: 'opt-out',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class TmsError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status; // 0 means that no usable response arrived
    this.code = code;
    // A 4xx is a real "no", so trying again cannot help. 429 only means "later".
    this.retryable = status === 0 || status === 429 || status >= 500;
  }
}

export function createTmsClient(apiKey, options) {
  return new TmsClient(apiKey, options);
}

class TmsClient {
  constructor(apiKey, { background = false, onRetry = async () => {} } = {}) {
    this.apiKey = apiKey;
    this.background = background;
    this.onRetry = onRetry; // called with the error before each new try
    this.limiter = limiterFor(apiKey);
  }

  // Keeps trying until it works, the TMS says no, or the time budget runs out.
  async request(method, path, { body, idempotencyKey } = {}) {
    const deadline = Date.now() + (this.background ? BACKGROUND_BUDGET_MS : CUSTOMER_BUDGET_MS);

    for (let tryNo = 1; ; tryNo++) {
      try {
        await this.waitForTurn(deadline);
        return await this.sendOnce(method, path, body, idempotencyKey, deadline);
      } catch (error) {
        const delay = backoffMs(tryNo);
        if (!error.retryable || Date.now() + delay >= deadline) throw error;
        await this.onRetry(error);
        await sleep(delay);
      }
    }
  }

  async waitForTurn(deadline) {
    try {
      await this.limiter.waitForTurn({ background: this.background, maxWaitMs: deadline - Date.now() });
    } catch {
      throw new TmsError(429, 'RATE_LIMITED', 'No free request in time');
    }
  }

  async sendOnce(method, path, body, idempotencyKey, deadline) {
    const headers = { Authorization: `Bearer ${this.apiKey}` };
    if (body) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const timeoutMs = Math.max(1, Math.min(TRY_TIMEOUT_MS, deadline - Date.now()));

    let response, data;
    try {
      response = await fetch(config.tmsBaseUrl + path, {
        method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
      });
      data = await response.json();
    } catch {
      // Timeout, broken connection or unreadable reply. A write may still have worked.
      throw new TmsError(0, 'NO_RESPONSE', 'No usable response from the TMS');
    }

    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After')) || 5;
      this.limiter.pause(seconds * 1000);
    }
    if (!response.ok) throw new TmsError(response.status, data.error?.code, data.error?.message);
    return data;
  }

  async listNdrs({ status = 'open', page = 1, perPage = 50 } = {}) {
    const data = await this.request('GET', `/v1/ndr?status=${status}&page=${page}&per_page=${perPage}`);
    return { items: data.data, next_page: data.next_page };
  }

  async getNdrByAwb(awb) {
    const data = await this.request('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`);
    return data.data.find((ndr) => ndr.awb === awb) ?? null;
  }

  getShipment(awb) {
    return this.request('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }

  async checkPincode(pincode) {
    try {
      const data = await this.request('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
      if (typeof data.serviceable !== 'boolean') {
        throw new TmsError(0, 'BAD_RESPONSE', 'The TMS did not say if the pincode is served');
      }
      return { serviceable: data.serviceable, city: data.city ?? null }; // the sandbox sends no city
    } catch (error) {
      if (error.status === 404) return { serviceable: false, city: null };
      throw error;
    }
  }

  // The key is what stops a repeated write from booking twice, so it is required.
  async write(awb, action, payload, idempotencyKey) {
    if (!idempotencyKey) throw new Error('A TMS write needs an idempotency key');
    const body = action === 'prepaid' ? { mode: 'prepaid' } : payload;
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/${PATHS[action]}`, { body, idempotencyKey });
  }

  registerWebhook(url) {
    // Registering the same URL again is harmless, so any unique key will do.
    return this.request('POST', '/v1/webhooks', { body: { url }, idempotencyKey: crypto.randomUUID() });
  }
}

// 0.5 s, 1 s, 2 s, 4 s..., plus a random part so that retries do not all land together.
function backoffMs(tryNo) {
  return FIRST_DELAY_MS * 2 ** (tryNo - 1) + Math.random() * FIRST_DELAY_MS;
}
