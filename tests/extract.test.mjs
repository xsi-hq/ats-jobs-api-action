import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'extract.mjs');

function run(env, preload) {
  return new Promise((resolve) => {
    const args = preload ? ['--import', preload, script] : [script];
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('missing token fails before any network call', async () => {
  const r = await run({ APIFY_TOKEN: '', INPUT_COMPANIES: 'greenhouse:anthropic' });
  assert.equal(r.code, 1);
  assert.match(r.out, /apify-token is required/);
});

test('missing companies and presets fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_COMPANIES: '', INPUT_COMPANY_PRESETS: '' });
  assert.equal(r.code, 1);
  assert.match(r.out, /companies or company-presets/);
});

test('non-http url fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_COMPANIES: 'file:///etc/passwd' });
  assert.equal(r.code, 1);
  assert.match(r.out, /company must be|HTTP/);
});

test('unknown preset fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_COMPANY_PRESETS: 'not-a-preset' });
  assert.equal(r.code, 1);
  assert.match(r.out, /company-presets must be/);
});

test('charge cap below 0.01 fails', async () => {
  const r = await run({ APIFY_TOKEN: 'dummy', INPUT_COMPANIES: 'greenhouse:anthropic', INPUT_MAX_CHARGE_USD: '0.001' });
  assert.equal(r.code, 1);
  assert.match(r.out, /max-charge-usd/);
});

test('mocked successful run writes jobs and caps the charge', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ats-'));
  const preload = path.join(dir, 'mock.mjs');
  await writeFile(preload, [
    "const rows = [{ recordType: 'job', company: 'Anthropic', title: 'Engineer', location: 'San Francisco', markdown: '# Engineer\\n\\nAnthropic', charged: true }, { recordType: 'company_status', companyInput: 'greenhouse:anthropic', status: 'found', returnedJobs: 1, charged: false }];",
    "globalThis.fetch = async (url, options = {}) => {",
    "  const u = String(url);",
    "  if (!String(u).startsWith('https://api.apify.com/')) throw new Error('unexpected host ' + u);",
    "  if (options.headers.Authorization !== 'Bearer dummy') return new Response('{}', { status: 401 });",
    "  if (u.includes('/acts/xsi~ats-jobs-api/runs?')) {",
    "    if (!u.includes('maxTotalChargeUsd=0.5')) return new Response(JSON.stringify({ error: { message: 'missing charge cap' } }), { status: 400 });",
    "    const body = JSON.parse(options.body);",
    "    if (!Array.isArray(body.companies) || body.companies[0] !== 'greenhouse:anthropic') return new Response('{}', { status: 400 });",
    "    if (body.maxJobsPerCompany !== 10) return new Response('{}', { status: 400 });",
    "    return Response.json({ data: { id: 'run123', status: 'RUNNING', defaultDatasetId: 'ds123' } });",
    "  }",
    "  if (u.includes('/actor-runs/')) return Response.json({ data: { id: 'run123', status: 'SUCCEEDED', defaultDatasetId: 'ds123' } });",
    "  if (u.includes('/datasets/')) return Response.json(rows);",
    "  return new Response('{}', { status: 404 });",
    "};",
  ].join('\n'));
  const outFile = path.join(dir, 'gh_output');
  const r = await run({
    APIFY_TOKEN: 'dummy',
    INPUT_COMPANIES: 'greenhouse:anthropic',
    INPUT_MAX_JOBS_PER_COMPANY: '10',
    INPUT_OUTPUT_DIR: 'out',
    GITHUB_WORKSPACE: dir,
    GITHUB_OUTPUT: outFile,
    INPUT_MAX_CHARGE_USD: '0.5',
  }, preload);
  assert.equal(r.code, 0, r.out);
  const files = await readdir(path.join(dir, 'out'));
  assert.ok(files.includes('results.json'));
  assert.ok(files.includes('jobs.json'));
  assert.ok(files.includes('jobs.md'));
  const jobs = JSON.parse(await readFile(path.join(dir, 'out', 'jobs.json'), 'utf8'));
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'Engineer');
  assert.match(await readFile(path.join(dir, 'out', 'jobs.md'), 'utf8'), /# Engineer/);
  const results = JSON.parse(await readFile(path.join(dir, 'out', 'results.json'), 'utf8'));
  assert.equal(results.length, 2);
  const outputs = await readFile(outFile, 'utf8');
  assert.match(outputs, /job-count=1/);
  assert.match(outputs, /status-count=1/);
  assert.doesNotMatch(r.out, /dummy/);
});
