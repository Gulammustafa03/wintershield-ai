# Architecture decisions

## Module 07 · Release boundaries

The API remains one Lambda. Its role is separate from the optional
short-lived seeding role. The latter trusts one named role in the stack
account and grants only a partition query and transactional puts on the
scenario partition. The CLI checks emptiness and uses conditional puts.
These application conditions do not make the IAM grant insert-only.
Remove the temporary role after initialization. Neither role deploys
infrastructure.

The [SAM template](../infra/template.yaml) uses configurable API route
limits and a separate lower target on briefings. The Lambda timeout is
below the browser deadline. A zero value for the template's concurrency
parameter omits the property entirely. An explicit zero on the Lambda
resource itself would stop processing. The table and log group are retained
on removal and replacement. Existing retention of log events remains
seven days.

The [release builder](../scripts/artifacts.ts) compiles the frontend in
memory with explicit settings. It accepts only known build outputs, three
public SVGs and the demo fixture in demo mode. Connected builds select six
public values from stack outputs and check the return URLs, API region,
pool and login domain before building. Deployment configuration never
comes from the browser query string. Static offline packages show an
unavailable service status without probing the hosting domain for an API.

The connected browser suite tests the same archive builder with intercepted
identity traffic. Local verification checks generated IAM and route
bindings before packaging. ZIP entries have normalized timestamps for
repeatable hashes. The Git history and application timestamps are unchanged.
See [release procedures and limitations](deployment.md).

## Module 06 · Allocation briefings

### Current plan and private inputs

The [briefing route](../apps/api/src/routes/briefing.ts) accepts only
`{"scenarioId":"demo-v1"}`. It receives the same verified coordinator
boundary as the other scenario operations. It only needs the read
interface. It validates the records again and calls the deterministic
planner without overrides. No dispatch service is available to a model.

The browser adds an optional `X-Plan-Revision` header. The shared helper
encodes the scenario, stock and ordered open shelter versions, weather
versions and evidence statuses. It detects changes including a forecast
aging out. A mismatch returns 409 before model invocation. The server
never uses the header as a source of quantities or evidence. The
response describes a snapshot, with no guarantee against later changes.
Reservations still enforce their own transactional checks.

### Bounded explanation

The [source builder](../apps/api/src/domain/briefing.ts) takes the computed
preview and prepares aggregate counts, normalized leading score factors,
and complete statements derived from those inputs. The payload excludes
free-form provider strings, shelter names, localities, user information,
request IDs, tokens, database keys and client instructions.

The [adapter](../apps/api/src/services/bedrock.ts) sends a single
[Converse request](https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_Converse.html)
on explicit demand. It uses a 350-token output limit, one SDK attempt,
no tools and a 2.2-second application deadline with cancellation. The
application never asks the model to calculate priorities or quantities.

The model's role is extractive editing. It picks a summary and orders
two or three relevant reasons from the verified statements. It must
include the priority explanation and both limitations. The response
must contain one complete assistant text block and strict JSON.
Exact statement matching prevents invented numbers, altered meanings,
unsupported alerts and clinical advice. This limits phrasing diversity.
Only accepted output sets `mode=bedrock`. The server supplies the timestamp.

Disabled or invalid settings, rejected access, timeout, truncation,
invalid JSON and failed grounding all select the deterministic text.
Missing or invalid scenario records return 404 or 503. A UI request
failure does not disable the allocation controls. Neither prompt nor
response text is recorded in application logs.

The conditional IAM policy permits only `bedrock:InvokeModel` on the
configured inference target and the region's default project for this
account. For profiles, the [underlying model permissions](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-prereq.html)
require exact foundation model ARNs and the configured profile ARN as a
condition. The default stack grants no model access. The role is shared
by the existing Lambda. The inference request contains no tools or role
credentials. Treat direct access to the Lambda code and role as privileged.

## Module 05 · Secure API and browser integration

### Identity and authority

The SAM template defines an Essentials user pool with administrator-only
creation and a coordinator group. A public browser client uses only the
authorization code flow. It has no secret. The Cognito domain and
[managed login style](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-cognito-managedloginbranding.html)
are stack resources. Configuration uses one origin, one callback and one
sign-out address. CORS allows GET and POST with the authorization, JSON,
idempotency and plan revision headers.

[API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html)
is the verification boundary. Its default JWT authorizer binds the user pool
issuer and client audience and requires the custom `wintershield/dispatch`
scope. Only health opts out. Lambda independently requires an access token,
a valid subject, the same scope and the coordinator group from the gateway
context. It ignores client identity headers. Keep direct Lambda invocation
restricted to trusted principals. No test identity or development sign-in
route is included in the deployment.

The [login client](../apps/web/src/auth/session.ts) uses oidc-client-ts
for the [Cognito code flow with PKCE](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html).
Redirect state and the verifier use tab storage. The callback query is
removed from browser history before exchange. The user and tokens stay
in memory. The app sends the access token only to the configured HTTPS
API with redirects disabled. There is no background renewal. The client
clears private data on expiry, 401 or 403. Explicit sign-out attempts
refresh-token revocation, clears the local session, then opens the
[Cognito logout endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/logout-endpoint.html).
Revocation may fail offline. Access tokens are configured for 15 minutes.

### Decisions, retries and evidence

The [workspace](../apps/web/src/features/workflow/Workspace.tsx) validates
API envelopes using shared Zod schemas. Dashboard and preview are separate
requests. The adapter checks matching scenario, stock, shelter and weather
versions before enabling confirmation. Server calculations remain
authoritative. The standalone demo uses the existing pure calculation and
has no coordinator client. What-if projections cannot issue reservations.
Missing or stale weather calls for review. Coverage uses outstanding demand.

Each confirmed action generates one UUID. Before sending, the browser saves
only the validated action and UUID under the API and subject in session
storage. An ambiguous outcome offers an explicit same-key retry, including
after reauthentication in that tab. Closing the tab or dismissing the retry
can lose that key. Check history before making another decision. Success
reloads all four views. A conflict clears the rejected command and requires
fresh review. The register filters only loaded records and offers cursor
pagination. Activity shows events from the API. The standalone demo
timeline remains a description of the fixture.

## Module 04 · Atomic dispatch

### Consistency and inventory

The [dispatch service](../apps/api/src/services/dispatch.ts) accepts
strictly parsed commands. The gateway subject identifies the coordinator.
The dispatch retains its creator while each audit record identifies the
operator who performed that particular action. The Vite adapter has no
dispatch store. Module 05 adds the gateway authorization boundary.

The [DynamoDB adapter](../apps/api/src/db/dispatch.ts) reads META, stock,
the selected shelter and its weather in one transactional read. The
[domain rules](../apps/api/src/domain/dispatch.ts) compare all four versions
with the confirmed snapshot. They reuse the planner's weather checks and
recompute the gap. A coordinator can choose a positive integer up to the
smaller of current supply and open demand. Proposed quantities are advisory.
Missing or stale evidence blocks a new reservation. A what-if override,
caller-supplied actor or score fails validation.

The [transaction builder](../apps/api/src/db/transaction.ts) combines each
update with its condition so a key appears only once in
[TransactWriteItems](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactWriteItems.html).
Reservation checks stock, shelter counts and versions, weather version
and scenario version. A transition checks dispatch version, prior status,
site and quantity. Affected counters are compared with their pre-read
values and versions. Every operation inserts a unique audit event and
a receipt in the same transaction.

| Action        | Dispatch               | Stock             | Shelter                    |
| ------------- | ---------------------- | ----------------- | -------------------------- |
| Reserve       | Create RESERVED        | Subtract quantity | Increase reserved          |
| Start transit | RESERVED → IN_TRANSIT  | Unchanged         | Unchanged                  |
| Deliver       | IN_TRANSIT → DELIVERED | Unchanged         | Move reserved to delivered |
| Cancel        | RESERVED → CANCELLED   | Restore quantity  | Decrease reserved          |

Delivery and cancellation are terminal. The tests reconcile initial stock
with available plus active and delivered quantities. Each shelter's reserved
and delivered totals must match its dispatches and stay within the request.

### Retries, queries and permissions

The key pair `IDEMP#<subject>` and `KEY#<uuid>` identifies a receipt.
The SHA-256 digest covers the subject, method, concrete path and normalized
request body. A strongly consistent read runs before work and again after
any preparation or commit failure. Each receipt stores the original dispatch
snapshot and HTTP status so even a later delivery cannot change a replay.
A new invocation gets its own request ID. Only receipts have a 24-hour TTL.
An expired receipt still binds its key until DynamoDB removes it.

Changed input on a retained key returns 409 with `IDEMPOTENCY_CONFLICT`.
Stale decisions and conflicting writes return 409 with `CONFLICT`.
The handler returns a sanitized 503 on unexpected storage errors. A client
retrying an uncertain outcome must retain the original key and input.

List reads use consistent prefix queries on the scenario partition.
Dispatches sort by UUID and audit events by descending UTC timestamp
with a UUID tie-breaker. The cursor represents the last evaluated row.
The default budget is 20 rows, with a maximum of 50. Status filtering
happens after evaluation, so even an empty page can have a next cursor.

The Lambda role scopes reads to scenario data and receipt lookups. Its
write permissions use [DynamoDB transaction conditions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html)
and partition prefixes. There are no scan or delete grants. The application
only appends audit rows via conditional puts. This shared partition design
does not isolate audit items from a compromised role with scenario update
permissions. A production audit store would need separate controls.

## Module 03 · Data and deterministic scoring

### Read boundary

The Lambda recognizes the three [planning operations](openapi.yaml) when
`TABLE_NAME` is configured. Each requires API Gateway authorizer claims
for an access token with a subject and the coordinator group. A header or
body cannot supply those claims. This is a boundary check for an upstream
verifier. The Module 03 gateway exposed only health. The Vite adapter
never attaches a private repository, even with the local scenario flag.
The tests supply trusted context at the invocation boundary. No Cognito
pool, token verifier, client login, deployment or auth bypass was added.

### Storage

`WinterShieldData` is a SAM-managed on-demand table. Its physical name is
the stack output `TableName`. String keys `PK` and `SK` hold the single
`SCENARIO#demo-v1` partition. The eight seed items are META, STOCK#BLANKET,
three SHELTER items and three WEATHER items. TTL uses `expiresAt`. The
seed items deliberately have no expiry.

The [repository interface](../apps/api/src/db/repository.ts) provides
a read-only fixture and a DynamoDB implementation. The DocumentClient uses
strongly consistent GetItem and [prefix Query](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Query.html)
requests. Reads are bounded to the three approved shelter IDs. The API
cursor is the last ID returned. The adapter reconstructs the partition and
prefix itself, reads at most one extra item to detect another page and
follows service continuation keys within a fixed page budget. No scans
or client-provided database keys are accepted.

Independent reads do not provide a transactional snapshot. The contract
checks the stock balance, nonnegative counts, timestamps, source modes,
record keys and versions. Inconsistent reads fail closed. The preview
returns the exact versions used, which reservations recheck.
The separate seed CLI queries for any
pre-existing item before issuing one [conditional transaction](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactWriteItems.html).
Every put requires an absent key. No public seed or reset route exists.

### Scores and coverage

- The pure engine takes records, an explicit evaluation time and optional
  what-if inputs. The demo imports this calculation alone. No SDK or
  credentials enter the browser. This replaces Module 02's example scores.
- Gap is requested minus reserved and delivered, floored at zero. Cold
  signal is (15 − minimum °C) / 15 and need signal is gap / 100, both
  clamped to 0–1. The rounded score uses 45% cold, 40% need and 15%
  site vulnerability. Capacity is descriptive only.
- Synthetic timestamps stay anchored to the scenario. For live evidence,
  age is measured from fetch time, with a configurable inclusive six-hour
  default. Future fetches are unusable. Missing or stale evidence gives a
  null cold signal and divides the remaining weighted sum by 0.55. Source,
  observation and forecast metadata remain distinct. No live provider
  was connected. Hypothetical temperatures have no fabricated timestamps.
- Open requests sort by descending score, descending gap and ascending
  shelter ID. Each receives at most the smaller of its gap and remaining
  stock. Zero quantities appear in ranked rows only. Potential coverage
  is proposed quantity divided by pre-plan open demand, or zero with no
  open demand. It measures no completed deliveries.
- The UI uses illustrative score bands starting at 60 and 45. A computed
  eligibility flag is false for what-if plans, unmet review requirements
  and zero allocations. Previewing a plan never triggers a reservation.

## Module 02 · The Winter Dispatch Room

The overview keeps inventory, open requests and the proposed allocation
visible together. One summary row compares quantities in the same unit.
The progress ring shows **potential** coverage and the bars compare each
proposal with its shelter's current gap. The amber total is the projected
shortage after the entire plan. The review dialog separately shows the
effect of just one proposal. The disabled confirmation has no write handler.

### Data boundary

The development UI and the explicit demo build lazy-load a single
fictional JSON asset and validate it with the existing Zod contract.
The standard build removes the loader, and the Lambda and the public
API surface are unchanged. The developer health opt-in remains separate.
An invalid or missing asset produces an error and a manual retry. A
non-demo build explains that the private workspace is unavailable and
keeps access to System status.

The [snapshot adapter](../apps/web/src/features/scenario/snapshot.ts)
matches weather by key, sums counts, checks the sample proposals against
stock and open gaps, and derives presentation totals once. It pairs the
blueprint's fixed scores (69/53/40) and quantities (60/40/0) with this
specific example. Priority words and explanations are illustrative.
They do not predict risk. Change the fixture and these examples together.
The timeline summarizes timestamps in that snapshot. No audit events,
actors, official alerts or real transactions are invented.

### Interaction and visual system

Hash navigation supports direct links, browser history and static hosting.
Native disclosure elements expose a shelter's evidence. Modal dialogs
handle focus containment, Escape and focus restoration. The queue link
includes its count in its accessible name. The mobile reading order runs
from the queue to allocation and then activity. The status route uses
the existing health client and clears stale results on failure.

Shared CSS tokens define typography, spacing, focus, borders, shadows,
priority colors and the requested navy, ivory and teal palette. Vite's
Lightning CSS transformer expands named media queries. Container queries
switch the shelter rows to lists when the available panel width shrinks.
The sidebar retains the shield mark and adds an original winter landscape
that carries no data. Text, icons and numerical values convey status even
without color. Motion is limited to short, optional feedback transitions.

## Module 01 · Project foundation

## Two entry points to one handler

In development, Vite binds to loopback and mounts a small Node HTTP
adapter. It maps a request to the fields of an HTTP API v2 event used by
the handler. The adapter generates a new UUID for each request. On Lambda
the handler uses the invocation ID from the runtime context. It never
trusts a caller-supplied ID for logging.

The public API returns `{ data, requestId }`. The health payload is
`{ status: "ok", service: "wintershield" }`. A strict Zod check on the
client rejects malformed bodies, extra fields and unexpected services.
Network failures and a five-second timeout clear the previous successful
result. Retry stays manual. Health describes the API process alone.

The [route registry](../packages/contracts/src/routes.ts) records the
blueprint's planned method and path pairs. The local adapter sends
unimplemented `/v1` requests through the handler's 404 path. SAM exposes
only `GET /health`. API Gateway can generate its own default error before
the function is invoked. No private route may be deployed without the
coordinator authorization boundary.

## Scenario boundary

The dev adapter reads [demo-v1](../fixtures/demo-v1.json) only on explicit
opt-in. Zod checks the partition, key pairs, safe integer quantities,
versions, UTC timestamps, source labels, demand bounds and stock balance.
Capacity, locality labels and timestamps fill in fields omitted in the
blueprint's example and are fictional. No coordinates or contacts are stored.

On System status, the developer sees the API scenario label only when the local adapter has
validated the file and sent the development-only header. No API route
returns the fixture. The file is a seed input for a later module. It has
no persistence, priority scores or simulated dispatch outcomes.

## Packaging and security

The three npm workspaces share one lockfile and strict TypeScript config.
Node 22.18+ supports the explicit TypeScript imports used while loading the
development configuration. The client and Lambda both use the shared route
definition. esbuild emits a self-contained ES module in `apps/api/dist`.
SAM packages that directory after the npm build, avoiding workspace
symlinks and accidental inclusion of local files.

The [SAM template](../infra/template.yaml) defines an HTTP API, a Node.js
22 function, a seven-day CloudWatch log group and a function role limited
to creating streams and writing events in that group. CORS allows one
configured frontend origin and GET. Application logs include only request
ID, a fixed route label, status and duration in milliseconds. Request text,
tokens, exceptions and client input stay out of application logs.

These resources have only been validated and built locally. Before cloud
use, verify allowed origins, IAM, costs and logging with the account owner.

Implementation references include the AWS guides to [HTTP API CORS](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-httpapi-httpapicorsconfiguration.html),
[Lambda log groups](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs-loggroups.html)
and [TypeScript bundling](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-build-typescript.html).
