# Acction

Manufacturing-first revenue intelligence with Forge Custom UI for Jira and Confluence. The original specification is preserved unchanged in `what am suppoed to build .txt`.

## Build order

1. Data models, deterministic rules and clearly labeled Manufacturing fixtures (implemented).
2. Company resolution, evidence sequencing, weighted scoring and prospect evaluation (implemented).
3. Custom UI sample loader, ranked queue, evidence profile, simulated signal, review queue and sample badges (implemented; installed-site testing remains).
4. Confluence read adapter, explicit-rule indexer, derived scores and independent seven-input calculator (implemented; live page access needs installation).
5. Integrations: verify official Forge/Rovo, MCP and Teamwork Graph support/scopes before implementation; then add integrations incrementally.

## Run

Requires Node 24 or later. Install with `npm ci`. No paid AI APIs are used.

```sh
npm run dev
```

Open the localhost URL printed by Vite and click **Load Sample Workspace**. This explicit preview stores fictional records in browser localStorage; a failed Forge connection never silently falls back to sample data.

1. Simulate an incoming customs arrival for Gorvelby. It moves out of Tier C, receives a 60-day window, and persists across reloads. Simulation is idempotent.
2. Open a buyer profile for score bars, provenance, a dated timeline, verification labels and a source-cited email drawer. Drafting is blocked without a qualified open window. Nothing is sent.
3. Approve or reject the pending Sorrelwick name match. Its held record enters the canonical timeline only on approval; the decision stays visible.
4. In ICP Studio, clear/index sample rules and return to the queue to see recalculated context dimensions.
5. Try the independent seven-input team fit calculator. No email, gate, network submission or stored answers.
6. **Issue panel preview** demonstrates linking an account to the current sample issue.

## Verification

```sh
npm test
npm run build
npm run check:manifest
npm run test:browser
```

Browser tests use installed Google Chrome (`channel: chrome` in `playwright.config.ts`). Screenshots and failure traces go under ignored `test-results/`. Manifest schema validation is not authenticated `forge lint` or installed-site validation.

## Forge setup

The manifest declares `jira:projectPage`, `jira:issuePanel`, and `confluence:globalPage`, sharing one React resource and resolver. Jira is required and Confluence is optional, on the same site. The registered app ID must replace the all-zero placeholder. This implementation has not registered, deployed or installed an app.

With the Forge CLI installed and authenticated to your developer account:

```sh
forge register
npm run build
forge lint
forge deploy
forge install
```

Install into Jira, then connect/install Confluence on the same development site using `forge install`. Open **Buying windows** in a Jira project, **Acction ICP Studio** from Confluence apps, or **Buyer evidence** in a Jira issue. Select an account once in the issue panel to retain its association.

Workspaces and issue bindings are currently **private per user**, keyed by the server's authenticated account ID. This keeps extracted restricted-page rules from being exposed to other users. Bindings are app records, not Jira entity properties. Shared project access, automatic issue creation and contact verification are future work.

The only scopes requested are `storage:app` and `read:page:confluence`. Current issue binding uses resolver context and needs no Jira API call. Page reads use `@forge/api`, `asUser()` and safe `route` templates. Connection/permission failures are visible and preserve the previous index.

## Confluence context rules

Select pages in the paginated picker or supply numeric IDs. Put explicit labels in ordinary Confluence paragraphs, with semicolon-separated alternatives:

```text
Target industries: Manufacturing; Cold Storage & Warehousing; Food Production
Company sizes: 51-200; 201-1000
Target technologies: refrigeration; production lines
Buyer roles: Chief Operating Officer; Plant Manager
Pain keywords: unplanned downtime; line commissioning
```

ICP Definition typically supplies industries, sizes and roles; Sales Playbook supplies pains; Product Overview supplies technologies. Competitive Landscape can supply any supported label. Unrecognized prose is ignored; this parser does not infer unstated rules from arbitrary prose.

Only extracted rules and page IDs/titles/versions are retained, not raw bodies. Re-index explicitly after page edits, or clear the index to remove all context rules. Batches are limited to 20 pages and 1 MB processed text; the demo workspace snapshot is capped at 200 KB. The original 1 GB aspiration is not an implemented quota or claimed Forge entitlement.

| Dimension | Automatic input rule |
| --- | --- |
| Firmographic | 50 points for any target industry match, 50 for an employee-count range match |
| Technographic | Percentage of unique target technologies found in company facts |
| Role | Percentage of unique target role titles present among company contacts |
| Pain | Percentage of unique playbook pains present in company facts |
| Timing | 30 per recent signal plus 40 if newest is ≤30 days old, 20 if ≤90 days old; cap 100 |
| Proof | Mean authority: government/customs/loan 100, contract/RFP 90, trade press 75 |
| Relationship | Direct warm path 100, shared-project path 60, otherwise 0 |

Text matches are case/punctuation-insensitive exact terms, without unstated synonyms. Missing rules or facts contribute zero, with visible warnings and provenance. Sample role presence demonstrates the calculation without claiming verified contacts. Real fact enrichment and Teamwork Graph relationships remain future integrations. Sample-rule usage is labeled separately from sample accounts and evidence.

The original standalone Sorrelwick fixture still computes 93 from its supplied seven values. The UI now derives those values from indexed rules and company facts, so its total can change. No final ICP score is stored or hardcoded.

## Engine contracts

- Seven dimension values are validated in [0,100], then weighted with fractional weights summing to one. No stored final score overrides calculation.
- Evaluation requires an explicit UTC calendar date. Recent evidence is the inclusive 180-day period ending on that date; future records do not count. Duplicate signal IDs and mixed-company batches are rejected.
- Two recent records across two categories qualify a progression. Single-category evidence stays Tier C regardless of numeric score. High confidence requires three recent records, two categories and a government, customs or loan filing; two or more records otherwise receive Medium. Zero or one recent record receives Low.
- Contact windows start at the latest observed signal. Any observed explicit equipment arrival shortens the window to 60 days; otherwise it is 90 days. Expired windows block outreach eligibility. Eligibility is only an engine flag, never permission to send.
- Exact domain or registry ID is preferred for identity matching. Otherwise similarity is the equal-weight mean of Jaro-Winkler and token Jaccard, with a minimum of .88 plus a shared hard anchor. Multiple candidates require manual review. Registry IDs and addresses should include jurisdiction/location; executive names must be full names. Production normalization and authoritative-source validation remain integration concerns.
- All fixtures, source records and contacts are sample data, with visible badges in the queue, profile, timeline and contact cards. Sample emails and phones are unverified. Drafts include a fictional-data warning.
- Reasons and annotations are factual templates over dated records. Email drafts cite the exact dated source records without inferred purchases or automated sending.
- The seeded review is produced by the entity resolver. Approval is an explicit human override of a missing-anchor guard; rejection leaves held evidence unattached. A public ingestion endpoint is not implemented.
- Forge mutations use a short-lived per-user KVS lock to reject overlapping writes, then atomically save a bounded snapshot. This is the demo repository, not the eventual per-entity ingestion store.

No live feed, contact verifier, Rovo agent, MCP endpoint or Teamwork Graph connector is included yet. Step 5 will verify current module/scopes, competition requirements and multi-app Marketplace restrictions before implementing integrations. No bonus eligibility or submission deadline is asserted by this code.

Official references for Steps 3–4:

- [Jira project page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/)
- [Jira issue panel](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/)
- [Confluence global page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/confluence-global-page/)
- [Confluence page REST API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/)
- [Forge Confluence authentication](https://developer.atlassian.com/platform/forge/apis-reference/fetch-api-product.requestconfluence/)
- [Multi-app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/)
- [Forge KVS](https://developer.atlassian.com/platform/forge/storage-reference/kvs/)
