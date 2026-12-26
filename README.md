# Career Site Jobs API (Apify)

Product page: https://xsi-hq.github.io/paid-apify-catalog/ats-jobs-api/

GitHub Action that returns live job postings from company career sites and writes `results.json`, `jobs.json` and `jobs.md`, plus a job summary table.

It runs the public Apify Actor [xsi/ats-jobs-api](https://apify.com/xsi/ats-jobs-api), which searches at least 405,000 open jobs on 17,900+ company career sites (counted 26 Dec 2026) across 9 ATS platforms: Greenhouse, Ashby, Personio, Teamtailor, Recruitee, Lever, plus Pinpoint, JazzHR and Breezy pilots. No company list is needed for index search by keyword, location, country, workplace/employment type, department, posting date or published salary; strong European coverage (Personio/Teamtailor/Recruitee), only-new alerts, already-seen jobs free. The Actor is paid per event on Apify and is billed to the Apify account whose token you provide. No Base USDC wallet is needed.

## Usage

```yaml
name: Fetch company jobs
on:
  workflow_dispatch:

jobs:
  jobs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - id: jobs
        uses: xsi-hq/ats-jobs-api-action@v1
        with:
          apify-token: ${{ secrets.APIFY_TOKEN }}
          companies: |
            greenhouse:anthropic
          max-jobs-per-company: '10'
          output-dir: ats-jobs
          max-charge-usd: '0.50'
      - uses: actions/upload-artifact@v4
        with:
          name: ats-jobs
          path: ats-jobs
```

Store your Apify API token as a repository secret named `APIFY_TOKEN` (Settings, Secrets and variables, Actions). You can create a free Apify account and copy the token from Apify Console, Settings, API & Integrations.

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `apify-token` | yes | | Apify API token of the account that runs and pays for the Actor. |
| `companies` | no | | Career-site links, `ats:slug` values or bare slugs, one per line. Required unless `company-presets` is set. |
| `company-presets` | no | | `ai-labs-and-ai-apps`, `developer-tools-and-saas` or `europe-ai`. |
| `output-dir` | no | `ats-jobs` | Where `results.json`, `jobs.json` and `jobs.md` are written. |
| `keywords` | no | | Optional keywords, one per line. |
| `locations` | no | | Optional locations, one per line. |
| `max-jobs-per-company` | no | `1000` | Maximum job rows returned per company. |
| `max-jobs` | no | `100000` | Hard stop for job rows in the whole run. |
| `max-charge-usd` | no | `1` | Maximum USD the run may charge to your Apify account (at least 0.01). Sent as `maxTotalChargeUsd`. |
| `timeout-seconds` | no | `600` | Maximum run time on Apify. |

## Outputs

| Output | Description |
|---|---|
| `job-count` | Number of job rows written to `jobs.json`. |
| `status-count` | Number of free company status rows. |
| `results-json` | Path of `results.json`. |
| `jobs-json` | Path of `jobs.json`. |
| `jobs-md` | Path of `jobs.md`. |
| `output-dir` | Directory with the result files. |

## Price

Pricing is set by the Actor on Apify and can change: see the [pricing page](https://apify.com/xsi/ats-jobs-api/pricing). On the FREE plan, read from the public Apify API on 2026-12-26, one returned job posting costs $0.0015 ($1.50 per 1,000 jobs returned, test price until 9 Jan 2027; tiered down to $0.94/1,000 on larger plans). A 20-job try costs at most $0.03. Jobs removed by filters, already-seen jobs, unknown companies and failed requests are free. One free company status row per company is added on top of the job rows. `max-charge-usd` caps what one run can charge.

## Links

- Actor on the Apify Store: https://apify.com/xsi/ats-jobs-api
- Apify MCP tool for AI agents: `https://mcp.apify.com?tools=xsi/ats-jobs-api`
- XSI-Ai: https://xsi-ai.com


## n8n workflow

Importable n8n workflow: [n8n/ats-jobs-api-n8n.json](n8n/ats-jobs-api-n8n.json). It calls the public paid Apify Actor [xsi/ats-jobs-api](https://apify.com/xsi/ats-jobs-api) at `https://api.apify.com/v2/acts/xsi~ats-jobs-api/run-sync-get-dataset-items` with a `maxTotalChargeUsd` cap. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required. This file is not an n8n library listing.

## Make blueprint

Importable Make blueprint: [make/ats-jobs-api-make.json](make/ats-jobs-api-make.json). In the Make Scenario Builder, open the three dots menu, choose Import blueprint, and select this file. It uses the Make HTTP module to call the public paid Apify Actor [xsi/ats-jobs-api](https://apify.com/xsi/ats-jobs-api) at `https://api.apify.com/v2/acts/xsi~ats-jobs-api/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## Activepieces flow

Importable Activepieces flow: [activepieces/ats-jobs-api-activepieces.json](activepieces/ats-jobs-api-activepieces.json). In Activepieces, open Automations, choose Import Flow, and select this file. It uses the Activepieces HTTP piece to POST to the public paid Apify Actor [xsi/ats-jobs-api](https://apify.com/xsi/ats-jobs-api) at `https://api.apify.com/v2/acts/xsi~ats-jobs-api/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## License

MIT
