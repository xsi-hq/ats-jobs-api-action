import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ACTOR = 'xsi~ats-jobs-api';
const token = process.env.APIFY_TOKEN ?? '';
const PRESETS = ['ai-labs-and-ai-apps', 'developer-tools-and-saas', 'europe-ai'];

function safe(value) {
  return String(value ?? '').replaceAll(token || '\0', '[REDACTED]').replace(/[\r\n]+/g, ' ');
}

function fail(message) {
  console.log('::error::' + safe(message));
  process.exit(1);
}

function parseNumber(value, name, min, max, integer = false) {
  const number = Number(value);
  if (!String(value).trim() || !Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    fail(name + ' must be ' + (integer ? 'an integer' : 'a number') + ' from ' + min + ' to ' + max);
  }
  return number;
}

function lines(value) {
  return String(value || '').split(/\r?\n|,/).map((l) => l.trim()).filter(Boolean);
}

function parseCompanies() {
  const items = String(process.env.INPUT_COMPANIES || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Set();
  for (const line of items) {
    if (line.includes('://')) {
      let url;
      try { url = new URL(line); } catch { fail('not a valid URL: ' + line); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        fail('links must be public HTTP(S) URLs without credentials: ' + line);
      }
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(line) && !/^(greenhouse|lever|lever-eu|ashby|workable):/i.test(line)) {
      fail('company must be a career-site link, ats:slug or bare slug: ' + line);
    }
    if (seen.has(line)) fail('duplicate company: ' + line);
    seen.add(line);
  }
  return items;
}

function parsePresets() {
  const items = lines(process.env.INPUT_COMPANY_PRESETS);
  for (const item of items) {
    if (!PRESETS.includes(item)) fail('company-presets must be one of ' + PRESETS.join(', '));
  }
  return items;
}

function buildInput(companies, presets) {
  if (!companies.length && !presets.length) fail('companies or company-presets must contain at least one company');
  const input = {};
  if (companies.length) input.companies = companies;
  if (presets.length) input.companyPresets = presets;
  const keywords = String(process.env.INPUT_KEYWORDS || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (keywords.length) input.keywords = keywords;
  const locations = String(process.env.INPUT_LOCATIONS || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (locations.length) input.locations = locations;
  input.maxJobsPerCompany = parseNumber(process.env.INPUT_MAX_JOBS_PER_COMPANY || '1000', 'max-jobs-per-company', 1, 100000, true);
  input.maxJobs = parseNumber(process.env.INPUT_MAX_JOBS || '100000', 'max-jobs', 1, 1000000, true);
  return input;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(60000),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = '';
    try { detail = JSON.parse(text)?.error?.message || ''; } catch {}
    fail('Apify API returned HTTP ' + response.status + (detail ? ': ' + detail : ''));
  }
  try { return JSON.parse(text); } catch { fail('Apify API returned invalid JSON'); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TERMINAL = ['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'];

async function datasetItems(datasetId) {
  const rows = [];
  const limit = 1000;
  let offset = 0;
  for (;;) {
    const page = await api('https://api.apify.com/v2/datasets/' + datasetId + '/items?format=json&clean=true&limit=' + limit + '&offset=' + offset);
    if (!Array.isArray(page)) fail('Apify dataset response was not an array');
    rows.push(...page);
    if (page.length < limit) break;
    offset += page.length;
    if (offset > 2000000) fail('dataset is larger than the Action will download');
  }
  return rows;
}

async function runActor(input, maxCharge, timeoutSecs) {
  const base = 'https://api.apify.com/v2';
  const started = await api(base + '/acts/' + ACTOR + '/runs?maxTotalChargeUsd=' + encodeURIComponent(maxCharge) + '&timeout=' + timeoutSecs, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  let run = started?.data;
  if (!run?.id) fail('Apify did not return a run ID');
  console.log('Actor run started: https://console.apify.com/actors/runs/' + run.id);
  const deadline = Date.now() + (timeoutSecs + 120) * 1000;
  while (!TERMINAL.includes(run.status)) {
    if (Date.now() > deadline) fail('Actor run did not finish within ' + (timeoutSecs + 120) + ' seconds');
    await sleep(5000);
    run = (await api(base + '/actor-runs/' + run.id))?.data;
    if (!run || typeof run.status !== 'string') fail('Apify returned an invalid run status');
  }
  if (run.status !== 'SUCCEEDED') fail('Actor run ended with status ' + run.status);
  if (!run.defaultDatasetId) fail('Apify run did not return a dataset ID');
  const rows = await datasetItems(run.defaultDatasetId);
  return { run, rows };
}

function cell(value) {
  return safe(value ?? '').replaceAll('|', '&#124;') || '-';
}

async function main() {
  if (!token.trim()) fail('apify-token is required');
  const companies = parseCompanies();
  const presets = parsePresets();
  const input = buildInput(companies, presets);
  const maxCharge = parseNumber(process.env.INPUT_MAX_CHARGE_USD || '1', 'max-charge-usd', 0.01, 1000);
  const timeoutSecs = parseNumber(process.env.INPUT_TIMEOUT_SECONDS || '600', 'timeout-seconds', 30, 3600, true);
  const outDir = path.resolve(process.env.GITHUB_WORKSPACE || process.cwd(), (process.env.INPUT_OUTPUT_DIR || 'ats-jobs').trim() || 'ats-jobs');

  const { rows } = await runActor(input, maxCharge, timeoutSecs);
  await mkdir(outDir, { recursive: true });

  const jobs = rows.filter((row) => row && row.recordType === 'job');
  const statuses = rows.filter((row) => row && row.recordType === 'company_status');

  const resultsPath = path.join(outDir, 'results.json');
  const jobsPath = path.join(outDir, 'jobs.json');
  const mdPath = path.join(outDir, 'jobs.md');
  await writeFile(resultsPath, JSON.stringify(rows, null, 2) + '\n');
  await writeFile(jobsPath, JSON.stringify(jobs, null, 2) + '\n');
  const cards = jobs.map((job) => (typeof job.markdown === 'string' && job.markdown.trim() ? job.markdown.trim() : '')).filter(Boolean);
  await writeFile(mdPath, cards.length ? cards.join('\n\n') + '\n' : '');

  const summary = [
    '## Career Site Jobs API',
    '',
    'Wrote ' + jobs.length + ' job(s) and ' + statuses.length + ' company status row(s) with [xsi/ats-jobs-api](https://apify.com/xsi/ats-jobs-api) on Apify.',
    '',
    '| # | Company | Title | Location | Note |',
    '|---|---|---|---|---|',
    ...rows.slice(0, 50).map((row, i) => {
      const item = row || {};
      return '| ' + (i + 1) + ' | ' + cell(item.company || item.companyInput) + ' | ' + cell(item.title) + ' | ' + cell(item.location) + ' | ' + cell(item.recordType === 'company_status' ? (item.reason || item.status || 'company_status') : '') + ' |';
    }),
    '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary);

  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, [
      'job-count=' + jobs.length,
      'status-count=' + statuses.length,
      'results-json=' + resultsPath,
      'jobs-json=' + jobsPath,
      'jobs-md=' + mdPath,
      'output-dir=' + outDir,
      '',
    ].join('\n'));
  }
}

main().catch((error) => fail(error?.message || String(error)));
