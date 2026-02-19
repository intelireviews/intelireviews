/**
 * Test API endpoints for DEV and PRODUCTION.
 * Usage: node server/test-api-endpoints.js
 * - DEV: uses x-username (development auth bypass)
 * - PRODUCTION: tests health (no auth); protected routes need Bearer token
 */
const BASE_DEV = 'http://localhost:5000';
const BASE_PROD = 'https://inteliplanning.azurewebsites.net';

const DEV_HEADERS = { 'Content-Type': 'application/json', 'x-username': 'test@dev.local' };

// Endpoints used on initial load / main pages (GET only for safety)
const GET_ENDPOINTS = [
  '/api/health',
  '/api/projects',
  '/api/document-types',
  '/api/groups?projectId=1',
  '/api/submittal-workflow-status',
  '/api/submittal-statuses?projectId=1',
  '/api/document-status',
  '/api/tasks?documentLinkable=1',
  '/api/documents',
  '/api/submittals',
  '/api/statuses',
  '/api/project-types',
  '/api/companies',
  '/api/contract-sections',
  '/api/rfi-statuses',
  '/api/task-types',
  '/api/auth/me',
];

async function test(base, headers, label) {
  const results = { ok: [], fail: [] };
  for (const path of GET_ENDPOINTS) {
    const url = base + path;
    try {
      const res = await fetch(url, { method: 'GET', headers });
      if (res.ok) results.ok.push({ path, status: res.status });
      else results.fail.push({ path, status: res.status, body: await res.text().catch(() => '') });
    } catch (err) {
      results.fail.push({ path, error: err.message });
    }
  }
  console.log(`\n--- ${label} (${base}) ---`);
  console.log('OK:', results.ok.length, results.ok.map((r) => r.path + ' ' + r.status));
  if (results.fail.length) {
    console.log('FAIL:', results.fail.length);
    results.fail.forEach((f) => console.log('  ', f.path, f.status || f.error, (f.body || '').slice(0, 80)));
  }
  return results;
}

async function main() {
  console.log('Testing DEV (localhost:5000 with x-username)...');
  const devResults = await test(BASE_DEV, DEV_HEADERS, 'DEV');
  console.log('\nTesting PRODUCTION (no token for protected routes)...');
  const prodResults = await test(BASE_PROD, { 'Content-Type': 'application/json' }, 'PRODUCTION');
  const devOk = devResults.fail.length === 0;
  const prodHealthOk = devResults.ok.some((r) => r.path === '/api/health') || prodResults.ok.some((r) => r.path === '/api/health');
  const prodProtected401 = prodResults.fail.filter((f) => f.status === 401).length;
  console.log('\n--- Summary ---');
  console.log('DEV: all GET endpoints OK?', devOk ? 'YES' : 'NO');
  console.log('PROD: /api/health OK?', prodResults.ok.some((r) => r.path === '/api/health') ? 'YES' : 'NO');
  console.log('PROD: protected routes return 401 without token?', prodProtected401 >= GET_ENDPOINTS.length - 1 ? 'YES (expected)' : 'CHECK');
  process.exit(devOk ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
