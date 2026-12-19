# Architecture decisions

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
