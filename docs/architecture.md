# Architecture decisions

## Module 03 · Data and deterministic scoring

### Read boundary

The Lambda recognizes the three [private operations](openapi.yaml) when
`TABLE_NAME` is configured. Each requires API Gateway authorizer claims
for an access token with a subject and the coordinator group. A header or
body cannot supply those claims. This is a boundary check for an upstream
verifier. The current SAM gateway exposes only health. The Vite adapter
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
read-only fixture and DynamoDB implementations. The DocumentClient uses
strongly consistent GetItem and [prefix Query](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Query.html)
requests. Reads are bounded to the three approved shelter IDs. The API
cursor is the last ID returned. The adapter reconstructs the partition and
prefix itself, reads at most one extra item to detect another page and
follows service continuation keys within a fixed page budget. No scans
or client-provided database keys are accepted.

Independent reads do not provide a transactional snapshot. The contract
checks the stock balance, nonnegative counts, timestamps, source modes,
record keys and versions. Inconsistent reads fail closed. The preview
returns the exact versions used, which a future reservation must recheck.
The Lambda has no DynamoDB write permissions. The CLI queries for any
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
  and zero allocations. Even an eligible plan cannot trigger a reservation
  in this module. No write endpoint is implemented.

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
