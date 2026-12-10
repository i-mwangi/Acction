# Acction

Evidence-backed revenue intelligence for Jira and Confluence. Acction turns dated operational records into ranked prospects, explainable buying windows, and source-cited outreach drafts.

Instead of treating a single clue as buying intent, the engine looks for recent corroboration across operational categories: **Money Moving, Building, Equipment & Supply, Contracts, and Operations**.

## Current status

The application is registered in the **Acction** Atlassian Developer Space, with development, staging, and production environments. The registered app ID is in `manifest.yml`.

The development installation is on `one-atlas-mzby.atlassian.net`; production uses Marketplace licensing. Version numbers are tracked independently in the Forge Developer Console. The fresh QA site `acction-qa.atlassian.net` was verified with the earlier unlicensed production 2.1.0 installation. Forge versions each environment independently. Staging exists but has not been deployed in this release.

Live checks verified signal promotion, buyer profiles, shared workspace storage, real Confluence indexing, Rovo source-cited timelines, and external Codex MCP calls to ranked prospects and buyer timelines. Teamwork Graph returned real contributors to the demo site's CodeCrafters account document. The connected graph accepted an explicitly labeled, owner-only verification milestone, and the SDK read it back successfully. This verifies write/read connectivity; real prospect milestone publication has not been exercised with real customer evidence.

Paid licensing is enabled, which disables public share-install distribution. The [judge installation page](https://i-mwangi.github.io/Acction/install.html), [privacy policy](https://i-mwangi.github.io/Acction/privacy.html), and [terms](https://i-mwangi.github.io/Acction/terms.html) are hosted on GitHub Pages. The public Forge installation flow succeeded for both products on the fresh QA site. Its workspace started empty; **Try a sample** loaded nine accounts across six verticals, survived reopening, and a second seed kept the count at nine. That fresh-site check used unlicensed 2.1.0; licensed 3.0.0 requires an active Marketplace license or trial. Acction 3.0.0 is pending Atlassian approval: [review ticket ECOHELP-193731](https://ecosystem.atlassian.net/browse/ECOHELP-193731). Launch pricing is saved: USD 10/month up to 10 Jira users, then USD 1/user/month; annual pricing is automatically 10 times monthly.

| Capability | Current behavior |
| --- | --- |
| Home | Conversational command bar, ICP selector, context pills, quick prompts, and saved recents. Local commands use deterministic filters; the installed app opens the Rovo sidebar. |
| Prospects | Ranked queue, contact columns, search and filters, bulk selection, lists, lead creation, CSV import/export, and live sample-signal simulation. |
| Tasks / Sequences | Draft-first sequence configuration, daily caps, pause controls, stop-event handling, enrichment requests, and manual merge review. No email delivery provider is connected. |
| Insights | Closed Won/Lost evidence snapshots, signal-category attribution, and explicitly applied ICP weight proposals. Sample and real learning are isolated. |
| Buyer profiles | Overview, contact-window progress, signals, score breakdown, rule provenance, contacts, engagement, and a source-cited email drawer. |
| Knowledge Base | Selected Confluence page indexer, explicit ICP rules, and the independent seven-input team fit calculator. |
| Rovo / MCP | Agent, actions, and four MCP tools declared; handlers share the deterministic engine and authenticated user's workspace. Live use requires installation. |
| Teamwork Graph | Related-page contributor lookup and buying-milestone publishing adapters. Live reads/writes require site access, scopes, and an admin-connected connector. |
| Slack | Downloadable `#buying-signals` webhook payload preview. No scheduled Slack delivery or webhook sending is implemented. |

## Local setup

Use **Node.js 24.22.1 or a later supported 24.x release** to satisfy Forge CLI 16. A project-local Node 24.22.1 runtime is also installed as a development dependency, so `npm run` and `npx forge` can use it without changing system Node. The app runtime is Forge `nodejs24.x`.

```sh
git clone https://github.com/i-mwangi/Acction.git
cd Acction
npm ci
npm run dev
```

Open the localhost URL printed by Vite, then click **Try a sample**. The sample pack contains nine fictional accounts across Manufacturing, Fintech, Legal/Notary, Insurance, Healthcare, and Tech Infrastructure.

The standalone preview saves state in browser localStorage. It never silently substitutes sample data for a failed Forge connection. All seeded accounts, evidence, URLs, and contacts are labeled **Sample Data**; sample contact details remain unverified.

### Demo walkthrough

1. In **Home**, enter “Give me prospects based on my ICP,” choose an ICP, and submit. The preview returns only available, qualified accounts; it does not invent extra leads.
2. Open **Prospects** and find Gorvelby Frozen Foods. Click **Simulate Incoming Signal** to add a customs arrival once, promote it from Tier C, and recalculate its 60-day contact window.
3. Open a company. Inspect **Overview**, **Signals**, and **Engagement**, then create a source-cited email draft. Drafting requires corroboration and an open window; nothing is sent.
4. Select prospects and use **Add to list**, **Enrich**, or **Add to sequence**. Enrichment requests wait for a provider; new sequences start paused in draft-only mode.
5. In **Tasks / Sequences**, approve or reject the pending Sorrelwick identity match. Held evidence joins the canonical timeline only after approval. Preview the Slack digest from this view.
6. Open **Knowledge Base** from Home. Index sample pages, inspect extracted rules, and try the seven-input calculator.
7. Mark companies **Closed Won** or **Closed Lost** from their profiles. Inspect category attribution in **Insights**. A weight proposal needs at least six distinct outcomes, including two wins and two losses, before it can be applied.

For the standalone Jira issue-panel preview, open `http://127.0.0.1:5173/?surface=profile` while Vite is running. An unbound issue shows an account picker.

### CSV import

Import accepts 1–200 leads, up to 500 KB, with these headers:

```csv
company,domain,vertical,person,title,email,phone
Example Foods,foods.example,Manufacturing,Demo Buyer,Plant Manager,buyer@foods.example,+1-202-555-0100
```

`phone` is optional. Choose one of the six supported vertical names. Imported contacts are unverified, and new accounts without corroborated signals remain on the watchlist. Invalid imports do not partially save rows. Exports quote fields and protect spreadsheet-formula prefixes.

## Verification

```sh
npm test
npm run typecheck
npm run build
npm run check:manifest
npm run test:browser
```

- `npm test` runs the engine and workflow suite through `tsx`; the latest completed run passed **63 tests**, including trusted identity handling, owner-only graph verification markers, and production license enforcement.
- `typecheck` checks TypeScript; `build` also produces the Custom UI resource in `dist/`.
- `check:manifest` runs the Forge manifest schema validator. It does not replace authenticated `forge lint`, deployment, or installed-site checks.
- Browser tests use installed Google Chrome and serve the production build on port **5178**. All **17 browser scenarios** pass, including the four-tab flows, signal promotion, merge review, CSV, sequence safeguards, deal attribution, Slack previews, and validation-error recovery inside dialogs. Screenshots and traces are written to ignored `test-results/`.

The root TypeScript configuration permits backend emission for Forge's `ts-loader`. Type checks use `tsc --noEmit`; local tests and the CLI demo use `tsx` so their extensionless imports also work outside Forge.

Recorded live evidence is in `artifacts/verification/`: raw external Codex MCP events, a readable transcript and capture, the graph write/read success log and capture, and clean-install snapshots. The MCP capture shows an extract of actual saved client output, not a simulated client UI. All returned prospects in that run are fictional sample data.

## Forge development setup

For maintainers of the registered application:

```sh
npx forge login
npm run build
npx forge lint
npx forge deploy --environment development
npx forge install --environment development
```

If you do not have a Jira development site, Forge can provision a demo site containing Jira, Confluence, Jira Service Management, and Rovo:

```sh
npx forge site provision
npx forge install --demo-site --product jira --environment development
npx forge install --demo-site --product confluence --environment development
```

Demo sites are active for 90 days by default. The CLI displays the assigned site URL and expiry; its generated hostname is separate from your Developer Space name. See [demo-site provisioning](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/).

Install into Jira, then connect Confluence on the **same development site**. Jira is the required product; Confluence is optional. The app exposes:

- `jira:projectPage` — **Buying windows**
- `jira:issuePanel` — **Buyer evidence**
- `confluence:globalPage` — **Acction ICP Studio**
- `rovo:agent` — **Acction Signal Analyst**, backed by Forge `action` modules
- `rovo:mcp` — **Acction Buying Windows**
- `graph:connector` — **Acction Buying Windows**

If you fork this repository, register **your own** Forge application before deploying. Do not deploy against another maintainer's app ID. Keep API tokens and credentials out of Git and chat.

Workspaces and issue bindings are currently **private per user**, keyed from authenticated backend context. Issue links are app records, not Jira entity properties. Shared project administration and automatic Jira issue creation are not implemented.

### Rovo and MCP

Home and buyer profiles open the agent through the Forge bridge `rovo.open` API. Rovo must be enabled on the installed site.

The MCP module exposes:

| Tool | Behavior |
| --- | --- |
| `get_ranked_prospects` | Read ranked accounts in the authenticated user's workspace. |
| `inspect_buyer_timeline` | Read dated evidence, confidence, scoring, and contact-window details. |
| `ingest_operational_signal` | Validate a confirmed signal; hold ambiguous company matches for review. |
| `draft_signal_outreach` | Produce a source-cited draft for a qualified, open window; never send it. |

The agent also has sample-signal simulation and ICP-summary actions. External MCP access is disabled by default until an administrator enables the app's tools in Atlassian Administration. After installation, the documented endpoint is `https://mcp.atlassian.com/forge/<appId>`.

### Teamwork Graph

In a buyer profile's **Engagement** tab, provide an account-related Confluence page ARI and choose **Refresh real warm paths**. The adapter uses the curated `confluencePageContributors` query as the current user. Contributors are labeled as potential internal context holders; document collaboration does not prove a direct buyer relationship.

An administrator must connect the graph connector before **Publish buying milestones** can write records. Published documents are restricted to the authenticated owner. Sample accounts are blocked from publishing. The current lookup reads at most 25 contributors and asks for a more specific document if that page has further results.

The manifest requests `storage:app`, `read:page:confluence`, graph page/user read scopes, and connector object scopes. See `manifest.yml` for the exact list. No Slack, HubSpot, Granola, or email-delivery credentials are configured by this repository.

## Confluence scoring rules

Select pages using the paginated picker or enter numeric page IDs. Use ordinary Confluence paragraphs with explicit labels and semicolon-separated values:

```text
Target industries: Manufacturing; Cold Storage & Warehousing; Food Production
Company sizes: 51-200; 201-1000
Target technologies: refrigeration; production lines
Buyer roles: Chief Operating Officer; Plant Manager
Pain keywords: unplanned downtime; line commissioning
```

The parser ignores unrecognized prose. Text matches are case/punctuation-insensitive exact terms, without inferred synonyms. Missing rules or facts contribute zero, with warnings and provenance.

Only extracted rules and page IDs/titles/versions are retained, not raw page bodies. Re-index after edits or clear the index to remove its rules. Each synchronous batch is limited to **20 pages / 1 MB processed text**, and each demo workspace snapshot to **200 KB**. The original specification's 1 GB target is not an implemented storage entitlement.

| Dimension | Deterministic input |
| --- | --- |
| Firmographic | 50 points for a target-industry match, 50 for an employee-range match. |
| Technographic | Percentage of target technologies present in company facts. |
| Role | Percentage of target role titles present among contacts. Role presence does not verify a contact. |
| Pain | Percentage of playbook pains present in company facts. |
| Timing | 30 per recent signal, plus 40 if newest is ≤30 days old or 20 if ≤90 days old; capped at 100. |
| Proof | Mean source authority: government/customs/loan 100, contract/RFP 90, trade press 75. |
| Relationship | Direct path 100, shared-project path 60, otherwise 0. |

The final ICP score is always the rounded weighted sum of the seven dimensions. Sample-rule use is labeled separately from sample evidence. The standalone Sorrelwick fixture computes 93 from its original supplied breakdown; the UI score can change as indexed context changes.

## Evidence and execution rules

- Recent evidence uses an explicit UTC evaluation date and an inclusive 180-day lookback. Future records do not count.
- Qualification requires at least two recent records across two operational categories. Otherwise the account remains Tier C regardless of numerical fit.
- High confidence requires at least three recent records across two categories, including a primary filing. Two or more otherwise receive Medium; zero or one receive Low.
- Contact windows start at the latest observed signal and last 60 days if an equipment-arrival record exists, otherwise 90 days. Expired windows block outreach drafting.
- Name similarity alone never auto-merges a company. Similarity ≥0.88 also needs a shared hard anchor; ambiguous matches enter Manual Merge Review.
- Deal outcomes capture evidence categories, signal IDs, and dimension values at close. One current outcome per company prevents repeat clicks from inflating statistics. Attribution describes associations, not causation.
- ICP weight proposals require explicit application. Sample outcomes only affect sample weights.
- Sequence controls enforce a maximum 40/day cap and mandatory stop safeguards. A sending guard checks provider connection, mailbox counts, pause/stop state, and weekday business hours. **No delivery provider, mailbox scheduler, or outbound sender is implemented.**
- Forge mutations use a short-lived per-user KVS lock and bounded snapshot storage. This is the demo repository, not a scalable ingestion store.

## Project layout

```text
src/engine/         Matching, scoring, sequencing, context rules, fit calculator
src/app/            Workspace workflows, commands, CSV, learning, and guardrails
src/data/           Labeled sample packs and workspace types
src/ui/             React workspace, profiles, Knowledge Base, and styles
src/backend/        Forge resolvers, authenticated storage, Rovo tools, graph adapter
src/integrations/   Graph query and milestone payload helpers
tests/              Engine/workflow tests and browser scenarios
scripts/            Manifest validation and browser-test runner
```

The original engineering specification is kept locally and excluded from Git; this README describes the current implementation.

## References

- [Forge app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/)
- [Rovo agent](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) and [actions](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/)
- [Forge Rovo bridge](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/)
- [Rovo MCP](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/)
- [Teamwork Graph curated queries](https://developer.atlassian.com/platform/teamwork-graph/curated-queries/) and [connector](https://developer.atlassian.com/platform/forge/manifest-reference/modules/teamwork-graph-connector/)
- [Confluence page API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/)
- [Codegeist official rules](https://codegeist2026.devpost.com/rules)

Marketplace review was submitted December 5, 2026; approval/publication and the hackathon entry are not complete. Bonus-track declarations must be backed by installed, working behavior and the required submission evidence.


### HubSpot development connector

The current working build includes a read-only HubSpot connector. Production has not been updated with this connector. Development testing requires upgrading the app installation for the new `https://api.hubapi.com` backend egress permission; external CRM access may change Runs on Atlassian eligibility.

In the installed development app, open Connections, enter your HubSpot account ID, choose the import vertical, and enter a service key with Companies/Contacts read access. The backend validates access and stores the key using Forge `kvs.setSecret`, scoped to the current authenticated user and app installation. Keys are never returned in workspace responses, logged, or stored in the localhost preview. Disconnect deletes the saved credential and retains imported records.

Sync reads at most 100 companies and 300 contacts in one bounded batch. Only returned CRM associations attach contacts to companies. It does not infer employees from email domains or claim a complete staff directory. Repeated syncs upsert stable HubSpot IDs; uncertain identities require merge review. Archived/deleted CRM records are not automatically removed in this version. Keys are scoped by the owner; the account ID is supplied by the owner and is not independently verified by the API.

Lead-finding chat requests refresh a connected CRM, then open the Leads table with matching stored records and profiles from a connected People Data Labs account. A failed refresh falls back to stored results with a visible notice. Imported records remain unverified watchlist records until corroborating operational evidence is attached. The demo workspace still has a 200 KB storage bound; larger catalog storage and resumable full-portal synchronization are future work. No CRM data is sent back to HubSpot, and no outreach is sent.

### Worldwide company discovery (People Data Labs)

Create your own [PDL account](https://dashboard.peopledatalabs.com/), check that Company Search access and your data-use rights permit the intended app use, then enter your key in the installed Forge app under Connections → Worldwide company discovery. The localhost preview never accepts keys. Forge stores credentials with `kvs.setSecret`, scoped to the authenticated account and installation. Connecting runs a no-match Company Search access check; no actual company is intentionally retrieved by that check.

Confirm real target industries and optional employee-count ranges in Knowledge Base. A command such as “Find me 12 leads in my ICP” refreshes HubSpot, counts matching stored real companies, then searches for the shortfall. PDL queries have no country restriction; actual coverage and available fields depend on the provider and plan. Matching uses the selected industry phrases and employee counts. Roles, technologies, pains, verified contacts and urgent buying intent are not inferred from company search. Unsupported taxonomy/unknown size can mean fewer matches; the app does not invent the remainder.

Each search requests at most 25 company profiles, bounded further by the shortfall and the owner's configured 1–100 daily requested-record cap. A per-user lock serializes searches. The maximum record allowance is reserved before the provider call and retained on failures, so this is a conservative local request cap, not an invoice or guaranteed number of imported records. [PDL bills Company Search by returned records](https://docs.peopledatalabs.com/docs/quickstart-company-search-api); monitor your provider account's monthly quota as well. No paid plan is purchased by Acction.

Returned profiles can supply name, website, company LinkedIn, industry, employee count, description, headquarters, country, and founding year. Missing fields stay unknown. Company pages show available links and dated provider attribution; no URLs or contact details are guessed. Provider profiles merge with HubSpot records only with a name match plus an independent anchor; uncertain matches go to Manual Merge Review. CRM contacts and existing buying evidence are retained. New profiles create no operational signals and stay on the watchlist until corroborated. Disconnecting removes the saved key and retains imported profiles. An API key with suitable access and an installed app upgrade are required before a live round-trip can be verified.

### Public-record checks and uploaded playbooks

Public-record checks use up to four phrases from the confirmed industry/pain rules, querying US contract awards, Connecticut UCC filings, and Austin permits. These sources are limited regional datasets, not worldwide coverage. A keyword match never verifies the recipient's industry: new public-record companies remain Unclassified. Name-only matches (including legacy IDs generated from company names) hold evidence in Manual Merge Review; automatic attachment requires name similarity of at least 0.88 and an independent identity anchor. Fictional sample companies are excluded from live identity matching.

Austin's feed identifies the contractor, so permits enter the Permit evidence inbox without creating a buyer or qualifying a company. Review the linked source, select the actual owner/occupier, and explicitly confirm it before linking evidence. Dismissed permits stay dismissed. Public-source failures are shown individually and remain retryable using Check public records / retry. Daily checks mark completion only on success. Results are applied to the latest workspace under its write lock; results from an obsolete ICP are discarded.

Uploaded playbooks, original files, draft notes and edited ICP fields persist across navigation and reload in IndexedDB, scoped to the current Atlassian account and site (or the separate localhost preview). The library has an 8 MB total bound. These files stay in that browser, do not sync between devices, and can be removed with the row's Remove action. Confirmed ICP rules are saved separately in the Forge workspace. Browser tests use controlled public-source responses to test failures and retries without contacting real services; live provider availability and Forge deployment require separate verification.
