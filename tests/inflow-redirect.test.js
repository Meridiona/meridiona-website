/**
 * Unit tests for inflowRedirectLocation — meridiona.com -> stayinflowai.com.
 *
 * The failure worth pinning is the silent one: a route with live callers
 * (the /dl installer links in emails and posts, the /dev page and what it
 * embeds and POSTs to) getting swept into the redirect. Nothing errors when
 * that happens; downloads just quietly land on a different site.
 *
 * Run with: node tests/inflow-redirect.test.js
 */

import worker, { inflowRedirectLocation } from '../worker.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`  ✗ ${name}\n      ${e.message}`);
    failed++;
  }
}
function eq(actual, expected) {
  if (actual !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
const loc = (u) => inflowRedirectLocation(new URL(u));

console.log('inflow redirect');

await test('home page redirects to stayinflowai.com', () => {
  eq(loc('https://meridiona.com/'), 'https://stayinflowai.com/');
});

await test('other pages redirect to the stayinflowai.com home page, path dropped', () => {
  for (const p of ['/writing', '/writing/eval-loop', '/privacy', '/terms', '/index.html', '/latest/', '/nope']) {
    eq(loc(`https://meridiona.com${p}`), 'https://stayinflowai.com/');
  }
});

await test('query string is preserved for UTM attribution', () => {
  eq(loc('https://meridiona.com/?utm_source=x&ref=y'), 'https://stayinflowai.com/?utm_source=x&ref=y');
});

await test('kept routes are NOT redirected', () => {
  for (const p of ['/dl', '/dl?os=windows', '/download', '/dev', '/dev/', '/dev/index.html',
                   '/demo', '/demo?live=1', '/demo.html', '/subscribe', '/waitlist']) {
    eq(loc(`https://meridiona.com${p}`), null);
  }
});

await test('lookalike paths are not accidentally kept', () => {
  for (const p of ['/dlx', '/downloads', '/developer', '/devtools', '/demos']) {
    eq(loc(`https://meridiona.com${p}`), 'https://stayinflowai.com/');
  }
});

await test('fetch handler: / answers 302 to stayinflowai.com, uncached', async () => {
  const res = await worker.fetch(new Request('https://meridiona.com/'), {}, { waitUntil() {} });
  eq(res.status, 302);
  eq(res.headers.get('Location'), 'https://stayinflowai.com/');
  eq(res.headers.get('Cache-Control'), 'no-store');
});

await test('fetch handler: /dl still goes to the GitHub release, not stayinflowai', async () => {
  const res = await worker.fetch(new Request('https://meridiona.com/dl'), {}, { waitUntil() {} });
  eq(res.status, 302);
  if (!res.headers.get('Location').startsWith('https://github.com/Meridiona/meridian/releases/')) {
    throw new Error(`unexpected Location ${res.headers.get('Location')}`);
  }
});

await test('fetch handler: auth.meridiona.com non-root paths keep their JSON 404', async () => {
  const res = await worker.fetch(new Request('https://auth.meridiona.com/somewhere'), {}, { waitUntil() {} });
  eq(res.status, 404);
});

// The root used to serve the old homepage only as a side effect of "/" being
// excluded from run_worker_first; with "/*" it would otherwise hit the JSON 404.
await test('fetch handler: auth.meridiona.com/ redirects to stayinflowai.com', async () => {
  const res = await worker.fetch(new Request('https://auth.meridiona.com/'), {}, { waitUntil() {} });
  eq(res.status, 302);
  eq(res.headers.get('Location'), 'https://stayinflowai.com/');
});

await test('fetch handler: auth relay endpoints are not swallowed by the redirect', async () => {
  // GET on the webhook path is not a handled method: must 404, not redirect.
  const res = await worker.fetch(new Request('https://auth.meridiona.com/webhooks/clerk'), {}, { waitUntil() {} });
  eq(res.status, 404);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
