# WinterShield AI

Turning winter intelligence into timely humanitarian action.

**The Winter Dispatch Room** is a winter relief coordination prototype
for AWS Winter Hacks 2026. The standalone demo is read-only. The configured
coordinator workspace can reserve blankets, record dispatches and track
deliveries against shared scenario inventory.

[![Simulated Delhi scenario showing the shelter queue and coverage preview](docs/screenshots/overview-1440.png)](docs/screenshots/overview-1440.png)

[Mobile overview](docs/screenshots/overview-360.png) · [Review dialog](docs/screenshots/review-360.png) · [Module status](docs/IMPLEMENTATION_STATUS.md)

## Run the demo

Use Node.js 22.18 or newer in the 22.x series and npm 10+. From this
repository's root, run

```sh
npm ci
npm run dev
```

Open [the dispatch room](http://127.0.0.1:5173/). No AWS account, login,
environment file or Docker service is needed. The scenario date and all
shelters, quantities, weather, priorities and activity are fictional.
WinterShield provides no official warnings or medical advice.

### Try the workflow

1. Read the summary. The scenario has 150 blankets requested, 100 available,
   none reserved and none delivered.
2. Expand **Yamuna Community Hall** for the gap, illustrative priority
   and temperature evidence. Select **Overnight lows** for the source and
   forecast period. Times use India Standard Time.
3. **Review allocation** shows two proposals. Switch from Yamuna to North
   to compare the stock and shelter gap after a single hypothetical
   reservation. The full 60/40/0 preview could cover 66.7% of demand,
   leaving 50 blankets unmet. Confirmation is disabled. Nothing is saved.
4. Search by name or locality under **Relief Queue**. Inspect the empty
   **Dispatches** view and the synthetic snapshot in **Activity**.
5. Visit [System status](http://127.0.0.1:5173/#/system-status) and choose
   **Check again** for a fresh request to [GET /health](http://127.0.0.1:5173/health).
   This checks the running API independently of the simulated workspace.

## Module 03 · Data and deterministic scoring

The [priority engine](apps/api/src/domain/planning.ts) computes the queue
and proposals from the validated records. It weights cold, open demand and
the site indicator at 45%, 40% and 15%. It is an illustrative logistics
policy. It makes no health or safety predictions. Missing or stale weather
triggers human review and removes the cold term from the calculation.

The Lambda implements three private planning operations for a coordinator.
Only health is mounted on the public gateway. The dispatch room continues
to run locally against the synthetic fixture, using the same pure calculation.

| Operation                  | Result                                                                    |
| -------------------------- | ------------------------------------------------------------------------- |
| `GET /v1/dashboard`        | Inventory, totals, per-site evidence and version snapshots                |
| `GET /v1/shelters?limit=2` | Bounded shelter list with a continuation cursor                           |
| `POST /v1/plans/preview`   | Ranked proposals, remaining gaps and before/after demand, without a write |

The optional `whatIf` object overrides stock or selected overnight lows
only for a preview. A simulation is never reservable. For example, this
body models a 25-blanket supply and a colder forecast for site C.

```json
{ "scenarioId": "demo-v1", "whatIf": { "available": 25, "minCByShelter": { "C": -5 } } }
```

See [database setup and tests](docs/runbook.md) for DynamoDB Local and
the separate, insert-only seed command.

## Module 04 · Atomic dispatch

The Lambda accepts dispatch commands at its private handler boundary.
The browser demo remains read-only. Use `npm run test:dynamodb` with the
[local setup](docs/runbook.md) to exercise the full workflow with synthetic
data, a disposable database and test coordinator claims.

| Operation                             | Behavior                                                                |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `POST /v1/dispatches`                 | Reserve a quantity against current stock, demand and evidence versions. |
| `POST /v1/dispatches/{id}/transition` | Start transit, confirm delivery or cancel a reservation before transit. |
| `GET /v1/dispatches`                  | List dispatches, optionally filtered by status.                         |
| `GET /v1/activity`                    | Read audit events, newest timestamp first.                              |

Each write requires JSON, a UUID `Idempotency-Key` and the relevant
versions. A retry with the same key and input returns the original result.
On a conflict, refresh the data and review the decision before submitting
a new action. See the [request schemas](docs/openapi.yaml) and
[transaction design](docs/architecture.md).

## Module 05 · Coordinator workspace

The [SAM template](infra/template.yaml) defines an invitation-only Cognito
user pool, a public SPA client and a JWT authorizer. Only health is public.
To use an approved stack, map its public outputs to the values in
[.env.example](.env.example) as described in the [runbook](docs/runbook.md).
Without identity settings, local development opens the read-only demo
and the standard build shows an unavailable workspace.

1. Sign in with a coordinator account. Check the source, overnight lows
   and outstanding requests. The scenario uses fictional shelters.
2. In **Relief Queue**, experiment with supply or temperature. Reset
   the preview before a reservation. No what-if input changes the database.
3. Review a proposed quantity, select one shelter and confirm. The
   workspace reloads inventory, proposals, dispatches and audit history.
4. In **Dispatches**, cancel before departure or start transit and
   confirm delivery. Inspect **Activity** for the recorded changes.

If a response is lost, use **Retry same request**. Keep the original tab
open. A reload requires sign-in again. When data conflicts, refresh the
workspace and review the new proposal. The app never retries a conflict
automatically.

For a local browser exercise without an AWS account, use
`npm run test:workflow` after setting up DynamoDB Local. It uses a
test identity provider and the real application handler. Test claims
exist only in the browser harness.

## Module 06 · Allocation briefings

Choose **View allocation briefing** in the allocation panel. The first
scenario has 150 blankets still needed, 100 proposed and 50 unmet. Expand
**Sources and timestamps** for the synthetic evidence. This action does
not reserve inventory. Reset a what-if preview to see the current plan.

**Bedrock is inactive in the verified local setup.** The standalone demo
uses the same deterministic explanation as the API fallback and labels it
**Rule-based explanation**. Use `npm run dev` to try it without AWS.

In the connected workspace, `POST /v1/briefings` requires a coordinator
and reads current records. With an approved model configured, Bedrock can
select and order verified explanations. Only a validated response gets
the **Bedrock** label. A denied, slow or unusable reply falls back to the
rules. If the data cannot be read, the dialog reports the error and the
coordinator can close it and continue. See the [preflight and verification
notes](docs/runbook.md).

## Module 07 · Local deployment packages

**No AWS resources were created.** The local release includes a SAM
backend bundle and two static sites. From a clean checkout, follow
[the release runbook](docs/deployment.md) to validate and build SAM,
then run `npm run package:local` and `npm run test:packages`.

| File under `release/local/` | Purpose                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `wintershield-demo.zip`     | Read-only simulation with fictional data and rule-based explanations. No API or login.                    |
| `wintershield-setup.zip`    | Standard static shell for establishing a hosting origin. Private workspace and health remain unavailable. |
| `wintershield-sam.zip`      | Built template and bundled Node 22 handler for a future approved SAM deployment.                          |
| `SHA256SUMS`                | Checksums for all three ZIPs.                                                                             |

The [verification workflow](.github/workflows/verify.yml) has read-only
repository permissions and no deployment step. To package a connected
site later, supply verified stack outputs as described in the runbook.
The local simulation and bootstrap site cannot create dispatches.

## Builds and checks

| Command                | Purpose                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`        | Strict type checking, bundled Lambda and standard web output in `apps/web/dist`. Excludes the fixture. Requires public configuration for sign-in. |
| `npm run build:demo`   | Create the explicitly simulated web build in `apps/web/dist-demo` with the validated demo-v1 fixture.                                             |
| `npm run preview:demo` | Preview that build on loopback. Vite serves the local health handler.                                                                             |
| `npm run smoke`        | Invoke the built Lambda locally and check the standard bundles for development markers.                                                           |
| `npm run test:browser` | After both builds, run Playwright and axe with installed Chrome. Captures go to `test-results/dispatch-room`.                                     |

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run build:demo
npm run smoke
npm run test:browser
# With Java and DynamoDB Local configured
npm run test:dynamodb
npm run test:workflow
```

Optional public configuration belongs in `apps/web/.env.local`. See
[.env.example](.env.example). The Module 01 API flag
`VITE_SCENARIO_MODE=true` still validates the seed on development server
startup and marks local health responses. It is independent of the UI
demo mode. A static host needs a real API at the same origin or an
explicit `VITE_API_URL`. Never place secrets in frontend settings.

For SAM checks and observed results, see the [runbook](docs/runbook.md).
The [architecture notes](docs/architecture.md) and
[OpenAPI contract](docs/openapi.yaml) describe the public and private operations.

## Limits and credits

Verified locally with the AWS SDK and DynamoDB Local. The SAM template
defines the on-demand table and limits Lambda writes to transactions.
The browser workflow passed with test identity responses and a disposable
local database. No live Cognito login, hosted gateway, IAM enforcement,
AI inference or AWS deployment has been verified.
ChatGPT assisted with the blueprint and OpenAI Codex assisted with
implementation and verification. See [attributions](ATTRIBUTIONS.md).
