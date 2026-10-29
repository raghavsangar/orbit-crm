# Orbit CRM

A responsive CRM for campaign intake, authenticated sales teams, client
onboarding, and conversion tracking. Built with React, TypeScript, Vite,
Express, and Node's built-in SQLite.

## Local preview

Requires Node.js 24 and npm. From this directory:

```powershell
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. The server binds to `127.0.0.1`, not your network
interfaces. Create your first administrator account in the browser; there is
no default password. Bootstrap is restricted to the local server address.
Passwords must contain 12-128 characters.

The initial workspace contains 24 fictional clients and sample follow-ups.
Existing records are preserved during this upgrade. Old sample owner labels
are not real accounts: those leads remain Unassigned and Unqualified until
salespeople and qualification answers are added.

Records persist in `data\orbit.sqlite`. This directory is excluded from Git.
Stop the server before making a manual database backup.

To use another port:

```powershell
$env:PORT = '3001'
npm start
```

`ORBIT_DB` can point to another SQLite file. The default database path is resolved
relative to the project, regardless of the shell's working directory.

## Included workflows

- Overview with live client metrics, revenue charts, pipeline distribution, and
  follow-ups.
- Hosted campaign enquiry forms and an authenticated third-party intake API.
- Individual administrator and salesperson accounts, secure session cookies,
  CSRF protection, password changes, account deactivation, and password resets.
- Priority lead inbox, automatic distribution, workload limits, and an
  unassigned queue. Workspace data refreshes on navigation/focus and every
  30 seconds while visible.
- Two-step client creation; editable contacts, qualification answers, deal
  values, actual sales owners, sources, and expected close dates.
- Searchable, filterable, sortable, paginated client directory.
- Drag-and-drop sales pipeline, with a keyboard-accessible stage selector in
  each client's detail panel.
- Five-step onboarding checklists, client notes, and timestamped activity.
- Follow-up tasks with due dates, priorities, completion, reopening, and deletion.
- Reports covering won revenue, campaign conversion, response speed, response
  target attainment, acquisition sources, and performance by salesperson.
- Workspace preferences, global search, and CSV export.
- Responsive layouts, keyboard shortcuts, focus-managed dialogs, and save-error
  feedback with optimistic checklist rollback.

Conversion is won clients divided by all clients. Closed-deal win rate is won
divided by won plus lost. Revenue charts use the recorded actual close date;
the expected close date remains a separate planning field.

## Team setup and distribution

1. As administrator, open **Sales team** and create each salesperson with a
   login email, temporary password, and open-lead capacity.
2. Share the temporary password securely. The salesperson must replace it at
   first login. Accounts start paused.
3. Enable **Accepting leads** when ready, either as administrator or from the
   salesperson's **Account** page.

Salespeople can read and update only their assigned clients, related tasks,
notes, activities, and exports. They cannot change ownership, delete clients,
manage accounts, or access workspace settings/integrations.

New leads go to an active, available salesperson below their capacity:
least open workload first, then least-recent assignment. Assignment and
intake writes are transactional. Open means any stage except Won/Lost.
Availability is an explicit work status, not whether a browser is online.

If nobody has capacity, the lead stays Unassigned. Queued leads are distributed
Hot first, then Warm, Cold, and Unqualified, with score as the next tie-breaker.
The queue drains when availability/capacity changes or a deal closes, is
deleted, or moves to another salesperson. **Distribute queued** also runs this
process. Pausing retains existing assignments; deactivation ends sessions and
returns open leads to the queue. Administrators may manually assign to an
active paused salesperson, but cannot exceed capacity.

Each new open lead receives a first-contact task. Response targets run from
receipt: Hot 4 hours, Warm 24 hours, Cold 72 hours, Unqualified 24 hours.
These are elapsed hours, not business hours. Reassignment does not reset them.
**Mark contacted**, or completing the first-contact task, records the first
response. Closing a deal completes that task without inventing a response.
Reopening an uncontacted deal restores its next step.

## Qualification and lead priority

All amounts use USD. **Settings > Target project budget** defaults to $25,000
and can be changed to fit your business; existing records are rescored.

| Factor | Points |
|---|---|
| Timeline | 0-1 months: Hot, 40; >1-3: Warm, 25; >3: Cold, 10 |
| Budget | At least target: 30; at least half target: 20; positive below half: 10; zero/missing: 0 |
| Location readiness | Ready: 20; secured/preparing: 12; not secured/searching: 5; unknown: 0 |
| Decision-making authority | Decision-maker: 10; joint decision: 7; researcher: 3; unknown: 0 |

Score is the sum, with a minimum of 1 and maximum of 100. Missing timeline is
Unqualified and earns no timeline points. Hot always ranks above Warm, even
when the Warm lead has a higher score. Within a temperature, higher scores
rank first, then older leads. The client directory also offers explicit
alternative sorts.

Location means **project-site readiness**, not affluence or geographic ranking.
Decision authority is the fourth qualification factor. Scores are transparent
rules-based guidance, not probabilities or a validated predictive model.
Hosted form timeline choices store representative values of 1, 3, or 6 months;
API clients can provide an exact numeric timeline from 0 to 120 months.

## Hosted campaign forms

Open **Integrations** to create, copy, or pause a form for each campaign.
Public URLs use `/form/<id>`. Forms require contact consent, name, an email or
valid phone number, budget, timeline, location readiness, and decision authority.
Company and project location text are optional. A form does not require a CRM
login and never returns client records, scores, or salesperson information.

The submission endpoint is `POST /api/forms/<id>/leads`, with the payload below
using `submissionId` instead of `externalId`. Its response is
`202 {"accepted":true,"reference":"..."}`. Form attribution is server-controlled.
Hosted forms include a honeypot, rate limiting, and retry deduplication.

Local links work only on this computer. Real campaign audiences need a
public HTTPS deployment, not a localhost URL.

## Third-party intake API

Create a key in **Integrations > Third-party intake API**. Copy it immediately;
only its hash is stored. Use it in a **server-side** form connector, never
public JavaScript or a mobile/browser bundle.

```text
POST /api/leads/intake
Content-Type: application/json
X-API-Key: YOUR_INTAKE_KEY
```

```json
{
  "externalId": "campaign-submission-001",
  "name": "Jordan Smith",
  "email": "jordan@example.com",
  "phone": "+1 555 010 1234",
  "company": "New project",
  "budget": 30000,
  "startInMonths": 1,
  "location": "Project site",
  "locationStatus": "ready",
  "decisionAuthority": "decision_maker",
  "consent": true,
  "campaign": {
    "id": "campaign-1",
    "name": "Autumn campaign",
    "adId": "ad-1",
    "formId": "form-1"
  }
}
```

`locationStatus`: `ready`, `secured`, or `searching`.
`decisionAuthority`: `decision_maker`, `joint`, or `researching`.
Budget must be a nonnegative number. Timeline must be numeric, not a string.
Name and at least one valid contact channel are required. Company defaults to
the contact name. Stage, assignment, temperature, and score are server-controlled.
The caller must confirm permission to contact the lead with `consent: true`.

Success: `201` with `duplicate`, `clientId`, `temperature`, `score`, and
`assignedTo` (a salesperson ID, or null while queued).
Retry with the same submission ID and normalized payload: `200` with
`duplicate: true` and the original `clientId`. Reusing an ID with different
details returns `409`. Idempotency is scoped per API key or hosted form.
A deleted lead leaves a tombstone; a retry returns null and does not recreate it.
An `Idempotency-Key` header can replace `externalId`.

Validation errors return `400`; invalid/revoked keys `401`; throttling `429`
with `Retry-After`. Intake is limited to 600 requests/minute/IP; hosted form
submissions to 30/minute/IP. API callers can alternatively use a Bearer token.
Keep the same submission ID during retries. Revoke unused keys in Integrations.

For a local PowerShell call, assign the JSON above to `$payload`:

```powershell
Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/api/leads/intake' `
  -Headers @{ 'X-API-Key' = $env:ORBIT_INTAKE_KEY } `
  -ContentType 'application/json' -Body $payload
```

## Meta Lead Ads

The connector is implemented and tested with mocked Meta responses. **It is
not connected to a live Meta account.** No Meta credentials are bundled.

Create the administrator locally before publishing. Copy `.env.example` to
`.env` and configure these server-only values:

| Variable | Purpose |
|---|---|
| `ORBIT_PUBLIC_ORIGIN` | Exact public HTTPS origin, without a trailing slash |
| `META_GRAPH_VERSION` | Supported `vNN.N` version selected for your app |
| `META_APP_SECRET` | Signature verification secret |
| `META_VERIFY_TOKEN` | Your randomly generated webhook verification token |
| `META_PAGE_ACCESS_TOKEN` | Page token with the required lead-retrieval access |
| `META_PAGE_ID` | Numeric Page ID permitted to deliver leads |

Restart the server after changing environment configuration. Put a TLS reverse
proxy on the same host in front of the loopback server and preserve its Host
header as the configured public host. Do not expose the unencrypted port.
Secure cookies are enabled when a public origin is configured.

Configure the Meta app callback as
`https://YOUR_PUBLIC_HOST/api/webhooks/meta`, using your verify token. Subscribe
to the Page `leadgen` field and install/subscribe the app on the relevant Page.
Ensure the app, Page token, lead access, and required permissions are approved
for your use case. Send a test lead before enabling real campaigns.
Official setup reference:
`https://github.com/facebookincubator/catalogue-of-api-solutions/blob/main/solutions/leads/leads-retrieval-set-up-checker.md`.
Meta's required permissions and supported versions should be checked against
its current documentation rather than assumed from this local example.

Supported custom question field names:

| Field | Accepted values |
|---|---|
| `budget` / `project_budget` | Numeric amount; comma separators accepted |
| `start_in_months` / `timeline` | Numeric months, `within_a_month`, `within_1_month`, `1_3_months`, `1-3_months`, `more_than_3_months`, `over_3_months` |
| `location` / `city` | Project location text |
| `location_status` | `ready`, `secured`, `searching` |
| `decision_authority` | `decision_maker`, `joint`, `researching` |

Standard name, email, phone, company, campaign, ad, and form fields are mapped.
Configure appropriate contact consent on the Meta form. Missing custom answers
do not discard the lead; incomplete qualification stays visible for follow-up.

Webhook signatures are checked against the raw body with HMAC-SHA256. Received
lead IDs enter a durable SQLite job queue before acknowledgment. A worker
retrieves details from Meta, retries with exponential backoff, and retains
failed deliveries after eight attempts. Status and manual retry are available
in Integrations. Duplicate webhook deliveries do not create duplicate leads.
Changing credentials and restarting does not erase pending jobs.

## Development

Run these commands in two terminals:

```powershell
npm run dev:api
```

```powershell
npm run dev
```

Vite proxies `/api` requests to the local API on port 3000. Create the first
administrator through port 3000 before using the Vite development address.

## Validation

```powershell
npm run lint
npm test
npx playwright install chromium
npm run build
npm run test:e2e
```

API tests cover validation, persistence, role isolation, authentication, CSRF,
scoring boundaries, capacity/queue distribution, idempotency, public forms,
first-contact automation, CSV handling, and signed Meta retries. Browser tests
cover administrator setup, login/logout, sales-password changes, campaign/API
intake, priority assignment, reports, original CRM workflows, failed saves,
and mobile layouts. Browser tests use an isolated in-memory workspace on
port 4175 and fixture-only credentials; they do not modify preview data.

## Preview boundaries

This is an authenticated, single-workspace, **single-instance** preview.
It scales the sales workflow, not an already production-hardened infrastructure.
SQLite, process-local rate limits, and full-workspace reads are appropriate
to this local preview; horizontal scaling needs a shared transactional database,
distributed queue/rate limits, and server-side paginated queries.

Before real customer data or internet deployment, arrange operational security
review, monitoring, encrypted storage/backups, recovery, retention policies,
and deployment-specific controls. Email/SMS delivery, SSO/MFA, password-reset
email, and self-service team invitations are not implemented. Administrators
can reset salespeople's passwords; protect the sole administrator's credentials
and database backups. Session lifetime is eight hours. Passwords are scrypt
hashed; session and API tokens are stored hashed. Neither credentials nor
private workspace data are persisted in browser localStorage.

Design inspiration comes from Attio's record-centered workspace and HubSpot's
pipeline workflows. Orbit's branding, illustrations, layout, and styling are
original; no third-party product screenshots or brand assets are bundled.
