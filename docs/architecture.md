# Foundation decisions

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

The developer sees the scenario label only when the local adapter has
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
