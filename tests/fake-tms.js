import http from 'node:http';

// A small stand-in for the TMS. `faults` lists what to do to the next write requests:
// 500, 429, 422, 'lose' (do the write, then drop the connection) or 'ok'.
export async function startFakeTms(ndrs = []) {
  const tms = { faults: [], requests: [], bookings: [], seenKeys: new Map(), pincodeReply: { serviceable: true, city: 'Bengaluru' } };

  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const url = new URL(req.url, 'http://tms');
    const key = req.headers['idempotency-key'];
    tms.requests.push({ method: req.method, path: url.pathname, key, at: Date.now() });

    const reply = (status, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(body));
    };
    const fault = tms.faults.shift() ?? 'ok';
    if (fault === 429) return reply(429, { error: { code: 'RATE_LIMITED', message: '' } }, { 'Retry-After': '1' });
    if (typeof fault === 'number') return reply(fault, { error: { code: `FAKE_${fault}`, message: '' } });

    if (req.method === 'POST') {
      if (!tms.seenKeys.has(key)) {
        tms.bookings.push({ path: url.pathname, body: JSON.parse(text) });
        tms.seenKeys.set(key, { ok: true });
      }
      if (fault === 'lose') return res.destroy();
      return reply(200, tms.seenKeys.get(key));
    }
    if (url.pathname.startsWith('/v1/pincodes/')) return reply(200, tms.pincodeReply);

    const awb = url.searchParams.get('awb');
    const page = Number(url.searchParams.get('page') ?? 1);
    const matching = awb ? ndrs.filter((ndr) => ndr.awb === awb) : ndrs;
    const items = matching.slice((page - 1) * 50, page * 50);
    reply(200, { data: items, next_page: page * 50 < matching.length ? page + 1 : null });
  });

  await new Promise((resolve) => server.listen(0, resolve));
  tms.url = `http://127.0.0.1:${server.address().port}`;
  tms.stop = () => { server.closeAllConnections(); server.close(); };
  return tms;
}
