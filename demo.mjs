/**
 * Demo script — run with: node demo.mjs
 *
 * Prerequisites:
 *   docker compose up -d
 *   pnpm start:dev          ← in a separate terminal
 */

import http from 'http';
import net  from 'net';

const API_BASE = 'http://localhost:3000';

// ── colours ──────────────────────────────────────────────────────────────────
const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  dim:    '\x1b[2m',
  red:    '\x1b[31m',
  green:  '\x1b[32m',
  yellow: '\x1b[33m',
  blue:   '\x1b[34m',
  cyan:   '\x1b[36m',
};

function ts() { return new Date().toISOString().slice(11, 23); }
function pad(n, w = 6) { return String(n).padStart(w); }

function banner(title) {
  const line = '═'.repeat(52);
  console.log(`\n${C.bold}${C.blue}${line}${C.reset}`);
  console.log(`${C.bold}${C.blue}  ${title}${C.reset}`);
  console.log(`${C.bold}${C.blue}${line}${C.reset}\n`);
}

function row(label, value, colour = C.reset) {
  console.log(`  ${C.dim}${label.padEnd(18)}${C.reset}${colour}${value}${C.reset}`);
}

// ── HTTP helpers ──────────────────────────────────────────────────────────────
function request(method, urlStr, body) {
  return new Promise((resolve, reject) => {
    const url  = new URL(urlStr);
    const data = body ? JSON.stringify(body) : undefined;
    const opts = {
      hostname: url.hostname,
      port:     url.port || 80,
      path:     url.pathname + url.search,
      method,
      headers: data
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
        : {},
    };
    const req = http.request(opts, res => {
      let raw = '';
      res.on('data', c => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const get  = url  => request('GET', url);
const post = (url, body) => request('POST', url, body);

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Mock HTTP server ──────────────────────────────────────────────────────────
async function startMock(responses) {
  let call = 0;
  const server = http.createServer((req, res) => {
    const r = responses[Math.min(call, responses.length - 1)];
    call++;
    res.writeHead(r.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(r.body ?? {}));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url:  `http://127.0.0.1:${port}`,
    stop: () => new Promise((res, rej) => server.close(e => e ? rej(e) : res())),
  };
}

// ── Polling helper ────────────────────────────────────────────────────────────
async function waitFor(id, targetStatus, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  let lastCount  = -1;

  while (Date.now() < deadline) {
    const { body } = await get(`${API_BASE}/requests/${id}`);

    // Print a line each time a new attempt lands
    if (body.attemptCount !== lastCount) {
      lastCount = body.attemptCount;

      if (body.attempts?.length) {
        const a    = body.attempts.at(-1);
        const prev = body.attempts.at(-2);
        const gap  = prev
          ? Math.round(new Date(a.madeAt) - new Date(prev.madeAt))
          : null;

        const sc    = a.statusCode;
        const scCol = sc >= 500 ? C.red : sc >= 400 ? C.yellow : C.green;
        const stCol =
          body.status === 'completed' ? C.green :
          body.status === 'failed'    ? C.red   : C.yellow;

        console.log(
          `${C.dim}[${ts()}]${C.reset} ` +
          `attempt ${C.bold}${a.attemptNumber}${C.reset}  ` +
          `HTTP ${scCol}${sc}${C.reset}  ` +
          `status → ${stCol}${C.bold}${body.status}${C.reset}` +
          (gap !== null ? `  ${C.dim}(gap: ${gap}ms)${C.reset}` : ''),
        );
      }
    }

    if (body.status === targetStatus) return body;
    await sleep(200);
  }
  const { body } = await get(`${API_BASE}/requests/${id}`);
  throw new Error(`Timeout: request ${id} stuck at '${body.status}', expected '${targetStatus}'`);
}

// ── Attempt table ─────────────────────────────────────────────────────────────
function printAttemptTable(attempts, backoffMs) {
  console.log(`\n  ${C.bold}Attempt history:${C.reset}`);
  console.log(`  ${'#'.padEnd(4)} ${'Status'.padEnd(8)} ${'Gap (ms)'.padEnd(12)} ${'Expected (ms)'.padEnd(16)} Jitter`);
  console.log(`  ${'─'.repeat(52)}`);

  for (let i = 0; i < attempts.length; i++) {
    const a      = attempts[i];
    const prev   = attempts[i - 1];
    const gap    = prev ? Math.round(new Date(a.madeAt) - new Date(prev.madeAt)) : '—';
    const exp    = i === 0 ? '—' : backoffMs * Math.pow(2, i);
    const jitter = (typeof gap === 'number' && typeof exp === 'number')
      ? `${((gap / exp - 1) * 100).toFixed(1)}%`
      : '—';

    const sc    = a.statusCode;
    const scCol = sc >= 500 ? C.red : sc >= 400 ? C.yellow : C.green;

    console.log(
      `  ${String(i + 1).padEnd(4)} ` +
      `${scCol}${String(sc).padEnd(8)}${C.reset} ` +
      `${String(gap).padEnd(12)} ` +
      `${String(exp).padEnd(16)} ` +
      `${C.dim}${jitter}${C.reset}`,
    );
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  SCENARIO 1 — 5xx × 3 then 2xx (shows backoff doubling + jitter)
// ═════════════════════════════════════════════════════════════════════════════
banner('Scenario 1 — 3 failures then success');
console.log(`  backoffMs = 500  →  scheduled waits ≈ 1 s → 2 s → 4 s (± jitter)\n`);
await sleep(2000);

const mock1 = await startMock([
  { status: 500 },
  { status: 500 },
  { status: 500 },
  { status: 200, body: { message: 'finally worked' } },
]);

const r1 = await post(`${API_BASE}/request`, {
  url: mock1.url, method: 'GET', maxRetries: 4, backoffMs: 500,
});
row('created id',  r1.body.id);
row('initial status', r1.body.status, C.yellow);
console.log();
await sleep(2000);

const final1 = await waitFor(r1.body.id, 'completed');
printAttemptTable(final1.attempts, 500);
console.log(`\n  ${C.green}${C.bold}✓ completed — result: ${JSON.stringify(final1.result)}${C.reset}`);
await mock1.stop();
await sleep(15000);

// ═════════════════════════════════════════════════════════════════════════════
//  SCENARIO 2 — 4xx → immediate fail, no retry
// ═════════════════════════════════════════════════════════════════════════════
banner('Scenario 2 — 4xx → failed immediately (no retry)');
await sleep(2000);

const mock2 = await startMock([{ status: 404 }]);
const r2 = await post(`${API_BASE}/request`, {
  url: mock2.url, method: 'GET', maxRetries: 5,
});
row('created id',  r2.body.id);
row('initial status', r2.body.status, C.yellow);
console.log();
await sleep(2000);

const final2 = await waitFor(r2.body.id, 'failed');
row('final status',  final2.status,       C.red);
row('attemptCount',  String(final2.attemptCount));
row('lastError',     final2.lastError,    C.red);
console.log(`\n  ${C.red}${C.bold}✗ failed after ${final2.attemptCount} attempt — 4xx is never retried${C.reset}`);
await mock2.stop();
await sleep(15000);

// ═════════════════════════════════════════════════════════════════════════════
//  SCENARIO 3 — persistent 5xx until maxRetries exhausted
// ═════════════════════════════════════════════════════════════════════════════
banner('Scenario 3 — persistent 5xx exhausts maxRetries → dead-lettered');
console.log(`  maxRetries = 3  backoffMs = 500\n`);
await sleep(2000);

const mock3 = await startMock([
  { status: 500 },
  { status: 500 },
  { status: 500 },
]);
const r3 = await post(`${API_BASE}/request`, {
  url: mock3.url, method: 'GET', maxRetries: 3, backoffMs: 500,
});
row('created id',  r3.body.id);
row('initial status', r3.body.status, C.yellow);
console.log();
await sleep(2000);

const final3 = await waitFor(r3.body.id, 'failed');
printAttemptTable(final3.attempts, 500);
row('\nfinal status', final3.status,      C.red);
row('attemptCount',  String(final3.attemptCount));
row('lastError',     final3.lastError,   C.red);
console.log(`\n  ${C.red}${C.bold}✗ dead-lettered — worker will never touch this request again${C.reset}`);
await mock3.stop();

banner('Demo complete');
