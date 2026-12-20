# Verification runbook

## Module 07 · Local release and operational checks

Use [the deployment runbook](deployment.md) for artifact creation,
checksums, role separation, origin settings and the gated cloud procedure.
The owner selected local verification only. The following sections record
earlier module checks and explain how to set up the local dependencies.

On 20 December 2026 local verification covered 246 Vitest cases, 13
DynamoDB Local scenarios, 48 read-only and 31 connected Chrome checks
plus ten checks on the static ZIPs at five widths. The connected harness
used a test identity and checked the log field allowlist on success,
unauthorized, forbidden and conflict responses. These are local log
records. CloudWatch ingestion and AWS authorization were not exercised.

## Module 06 · Allocation briefings

### Local verification and preflight

On 20 December 2026 the checkout had no configured Bedrock region or model,
AWS CLI, standard AWS credentials file, shared config file or AWS credential
environment settings. No credential contents were read. No AWS model was
invoked. **The verified local mode is rules.** The SDK is present only in
the backend. A mock success is a contract test, not evidence of model access.

1. Without Cognito configuration, run `npm run dev` and open **View
   allocation briefing**. Confirm the rule-based label, 150 open, 100
   proposed, 50 unmet and the synthetic source timestamps. Escape closes
   the dialog and restores focus. A what-if plan has no briefing action.
2. Use the clean verification sequence in Modules 04 and 05, including
   `npm run test:dynamodb`, `npm run test:browser` and `npm run test:workflow`.
   The workflow harness uses a test identity and the real handler with
   DynamoDB Local. Its screenshots are in `test-results/workflow/briefing-*.png`.
3. The browser sends only the scenario ID and an optional plan revision
   precondition. After a 60-blanket reservation it should explain 40
   proposed out of 90 still needed. If a concurrent update advances the
   revision, close the dialog and refresh before requesting the new plan.

### Optional Bedrock configuration for an approved environment

Keep the feature disabled until the account owner has confirmed the AWS
identity, inference region, model access, cost and data routing. Verify
that the selected target supports text, system instructions and
[Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html).
For a profile, check every destination region and exact foundation model
ARN. Listing a model is insufficient evidence of permission to invoke it.
Use the existing role or temporary credentials outside this repository.
No AWS keys, model settings or model SDK belong in Vite settings.

| SAM parameter        | Meaning                                                                               |
| -------------------- | ------------------------------------------------------------------------------------- |
| BedrockEnabled       | Defaults to false. Set true only after preflight. Maps to BEDROCK_ENABLED.            |
| BedrockRegion        | Approved Runtime endpoint region. Maps to BEDROCK_REGION.                             |
| BedrockModelId       | Exact model or profile ID without an ARN prefix. Maps to BEDROCK_MODEL_ID.            |
| BedrockTargetType    | foundation-model (default), inference-profile or application-inference-profile        |
| BedrockProfileModels | For profiles, comma-separated exact underlying model ARNs without spaces or wildcards |

The client uses the configured region, even when different from the stack
region. The IAM profile option targets the stack account in the selected
region. The profile model list accepts commercial AWS ARNs. The Lambda
does not need model listing or IAM administration privileges.

For a future authorized smoke check, request one briefing in a synthetic
scenario. Inspect the mode and request ID and verify invocation in the
approved account. A 200 response in rules mode is valid fallback behavior
and does not verify Bedrock. Do not save tokens, credentials or full
provider messages. Set the feature flag to false to remove the optional
invocation grant through the stack configuration.

### Observed checks

- 226 Vitest cases passed, including SDK command construction, bounded
  payloads, denied access, timeout and abort, incomplete output, bad JSON,
  invented facts, evidence freshness, authorization, stale versions and
  both display modes. Provider responses in these tests were injected.
- 13 DynamoDB Local scenarios passed. The briefing left the entire
  scenario partition unchanged. The runner counts the enclosing test too.
- 49 handler responses matched the documented schemas. The SAM transform
  check verified the eight JWT-protected operations, public health, exact
  origins, optional model policy, profile conditions and database grants.
- Chrome completed 48 standalone and 31 connected layout and accessibility
  checks. The connected harness also exercised a malformed briefing reply,
  manual retry, stale-plan conflict and reservation after dismissal.
  Local tests cannot prove Bedrock availability, cloud IAM or hosted login.

## Module 05 · Secure API and browser integration

### Local checks

Run the clean install, TypeScript, formatting, lint, test, build, SAM
and browser checks below. With Chrome and DynamoDB Local available, run
`npm run test:workflow` from the repository root. It builds a configured
SPA in memory with test URLs and intercepts browser traffic in Playwright.
The harness simulates the identity provider and supplies gateway claims
only to the handler under test. The handler reads and writes a disposable
local table. Screenshots go to `test-results/workflow/`. No network login,
AWS credentials or cloud writes are required.

The unconfigured browser suite expects no local Cognito settings. Use
a clean checkout for that suite if your working copy is already configured.

### Connecting an approved stack

Choose a unique `LoginDomainPrefix` for the Cognito managed login domain.
Set `WebOrigin` to one HTTPS origin without a trailing slash. Set
`CallbackUrl` and `LogoutUrl` to the same origin with a trailing slash.
The template defaults to the local development origin on port 5173.
Replace all three values for hosting. The public app client has no secret.
Use administrator invitations and add the intended account to the
`coordinator` group. Do not put passwords or tokens in configuration.

Map the stack outputs to the ignored `apps/web/.env.local` before running
Vite or rebuilding the standard client.

| Stack output    | Public setting         |
| --------------- | ---------------------- |
| ApiUrl          | VITE_API_URL           |
| CognitoIssuer   | VITE_COGNITO_ISSUER    |
| CognitoClientId | VITE_COGNITO_CLIENT_ID |
| CognitoDomain   | VITE_COGNITO_DOMAIN    |
| RedirectUri     | VITE_REDIRECT_URI      |
| LogoutUri       | VITE_LOGOUT_URI        |

Use the exact origin registered for that stack. The client expects the
standard Cognito domain and issuer in commercial AWS regions. The
explicit demo build cannot sign in. Vite's local HTTP adapter exposes
health only. An approved environment also needs the seeded table.

### Local verification · 20 December 2026

- 179 Vitest cases passed. The shared checks cover access-token type,
  group and scope, invalid settings, malformed responses, snapshot
  versions, weather review and actor-specific retry storage.
- The browser harness checked S256 code challenge and verifier binding,
  rejection of a callback without known state, removal of callback
  parameters and absence of tokens from browser storage. It exercised
  preview and reset, a committed reservation with an unreadable response,
  reauthentication and same-key retry, transit, delivery, audit history,
  a competing reservation, conflict refresh and cancellation.
- Delivery left 40 blankets available and 60 delivered. A competing
  reservation used one blanket. Reconfirming and then cancelling the
  remaining 39 restored those 39. Six audit events were present.
- Local expiry, 401, 403, sign-out and a refresh-token revocation request
  were exercised. The browser completed 24 login and workflow checks with
  axe and overflow assertions. The separate read-only suite passed 43.
  The deliberate HTTP 401, 403 and 409 cases are expected browser errors.
- The offline SAM transform matched all eight OpenAPI operations, with
  seven scoped JWT routes. The default CORS origin and an explicit HTTPS
  override were checked separately. 47 handler response bodies matched the
  OpenAPI schemas. Live Cognito, authorizer enforcement, IAM, CORS and
  token revocation still require verification in a deployed test stack.

## Module 04 · Atomic dispatch

Use the Node, Java and DynamoDB Local setup in Module 03 below. From this
repository, run the following checks with no AWS credentials required.

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:dynamodb
npm run build
npm run smoke
sam validate --lint --template-file infra/template.yaml --region ap-south-1
sam build --template-file infra/template.yaml --region ap-south-1
npm run smoke -- .aws-sam/build/ApiFunction/handler.mjs
npm run build:demo
npm run test:browser
```

Repeat the packaged smoke test with `TABLE_NAME` set to a placeholder in
the test process. All private operations should reject missing
authorization with 401 before a client is created. With no table configured
those routes return 404. The health handler returns 200 in both cases.

### Local verification · 20 December 2026

- 154 Vitest cases passed in eight files. They cover request validation,
  the transition matrix, evidence checks, stale snapshots, actor identity,
  transaction structure, error classification and earlier modules.
- The DynamoDB Local suite passed 12 scenarios, including the five earlier
  checks. The Node test runner also counts the enclosing test. The suite
  uses the real SDK, isolated tables and synthetic data. Trusted claims
  are supplied directly to the handler in the tests.
- Two requests read version one with 100 blankets available. Requests for
  60 and 50 produced one 201 and one 409, one dispatch, one audit event
  and one receipt. Concurrent retries with a shared key returned the
  same dispatch. Changing the body or route on that key produced a 409.
- A 60-blanket reservation left 40 available. Delivery moved all 60
  from reserved to delivered with 40 still available. In a separate test,
  cancellation restored the stock to 100 exactly once. Competing transit
  and cancellation requests committed one transition.
- A weather version change between read and write prevented all reservation
  effects. A lost response after a successful commit was recovered from the
  stored receipt. History, pagination and filtered continuation passed.
- A local check validated 47 handler responses against the OpenAPI schema
  components. The SAM transform check verified the health-only gateway,
  key schema, TTL, partition restrictions and transaction-only writes.
  DynamoDB Local cannot verify cloud IAM or hosted gateway authentication.
  Java 25 warned about native library access for SQLite.

## Module 03 · Read operations and previews

From the repository root use Node 22.18+ in the 22.x series and npm 10+.
Run the foundation commands and both Module 02 builds before the browser
suite. The commands below exercise real SDK calls against DynamoDB Local.

1. Install Java 17 or newer. Set `JAVA_HOME` if the default launcher differs.
2. Download [DynamoDB Local from AWS](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.DownloadingAndRunning.html)
   and check the published SHA-256. Extract it under `.local/dynamodb-local`
   or point `DYNAMODB_LOCAL_HOME` to the directory containing
   `DynamoDBLocal.jar` and `DynamoDBLocal_lib`.
3. Run `npm run test:dynamodb`. This starts a disposable in-memory JVM on a
   free port, disables telemetry and uses generated local-only client values.
   It creates unique test tables, calls the seed CLI, checks reads and compares
   the partition before and after previews. It stops the JVM on completion.
   No AWS profile or Docker daemon is needed.

### Seed a separate empty demonstration table

Only use `npm run seed` with a table you intend to initialize. Set
`TABLE_NAME` to its physical name. The CLI accepts either of the following
targets and never creates or deletes tables.

- For a running DynamoDB Local instance, start it with `-sharedDb` and set
  `DYNAMODB_LOCAL_ENDPOINT` to a numeric loopback origin such as
  `http://127.0.0.1:8000`. A table with string keys PK and SK must exist.
- For a separately approved cloud stack, unset the local endpoint and set
  `AWS_REGION`. Use the stack's `TableName` output and a short-lived
  operator role scoped to Query and conditional PutItem on that table and
  partition. Do not supply keys in the repository, frontend or CLI arguments.
  The application Lambda does not run the seed command.

The CLI validates the complete synthetic fixture and refuses an occupied
partition, even if some records are missing. A successful initial run
reports eight items. A second run exits nonzero. Do not use it to reset
or repair a scenario. Do not deploy or seed a cloud table as part of tests.

### Local verification · 20 December 2026

- A separate copy of the staged WinterShield files passed clean offline
  installation, format check, lint, strict type checking, all 97 Vitest
  cases in seven files, the production and demo builds, SAM validation,
  packaging and both artifact checks. The npm audit reported no known
  vulnerabilities. The 43 Chrome layout and axe checks passed with no
  console errors, uncaught page errors, horizontal overflow or write requests.
- The transformed SAM template was checked locally for the key schema,
  on-demand billing, TTL, scoped read policy and health-only gateway.
  The packaged Lambda returned 200 for health and rejected a dashboard
  read without a verified identity (401 with the table configured).
- The fixture produced scores 69, 53 and 40, with 60, 40 and 0 proposed.
  The engine returned 50 unmet of 150 requested, zero remaining stock
  and a potential coverage fraction of 100/150. Neither preview nor review
  changed stock. The UI uses the same pure engine for the explicit demo.
- The Vitest suite covers ordering, clamping, covered needs, zero and
  surplus supply, evidence freshness, missing weather, strict validation,
  authorization, bounded pagination and the earlier modules.
- Five DynamoDB Local scenarios passed with Java 25. These cover the
  actual seed CLI and repeat refusal, cursor and prefix isolation,
  unchanged data after both preview modes, missing weather and occupied
  partial partitions, and competing seed initializers. Java printed a
  native-access warning for the emulator's SQLite library.
- Six actual handler responses were checked against OpenAPI components,
  including an invalid preview. No hosted gateway, real JWT provider,
  cloud permission enforcement or live weather service was tested.
  The UI's synthetic dataset is independent of any DynamoDB table.

## Module 02 · Browser and build checks

Follow the clean build sequence below first, including the standard
production build. Use an installed Chrome browser for local testing.
The suite starts and closes Vite servers on loopback. An alternative
installed Chromium channel can be selected with `CHROME_CHANNEL`.

```sh
npm run build:demo
npm run test:browser
```

Open `test-results/dispatch-room/` for fresh screenshots. The committed
examples in [screenshots](screenshots/) are actual local captures.
Development and demo builds use only the fictional snapshot. Standard
production excludes the fixture. Both Vite preview servers run the health
handler locally. Deploying static files alone does not deploy the API.

### Observed on 19 December 2026

Windows, Node 22.24.0, npm 11.16.0, Vitest 5.1.2, Playwright Core 1.66.1
with headless Chrome, axe-core 4.14.1 and SAM CLI 1.175.0.

- 54 Vitest tests passed in four files, including all 34 foundation tests.
  The new tests cover scenario validation, local dates, totals, safe
  proposals, navigation, component markup, and empty and failure states.
- The browser suite passed 43 layout and accessibility checks across
  320, 360, 768, 1024 and 1440 px. No horizontal overflow, axe violations,
  console errors, uncaught errors or write requests were detected.
- Tested sidebar collapse, the keyboard-operated drawer, native details,
  sorting, locality search, empty search recovery, activity, dispatches,
  weather source, reservation preview, focus return and browser history.
  A delayed, invalid snapshot exercised loading, error and recovery. An
  invalid health payload exercised failed verification and successful retry.
- The real local health endpoint returned 200 and the private dashboard
  remained unmounted (404). Both web outputs were opened in the browser.
  The standard build excluded the fixture and the demo showed 66.7%
  potential coverage. No live deployment, real dispatch, screen-reader
  session, physical phone or cross-browser coverage is claimed.

## Foundation commands

Run commands from the WinterShield repository root. Use Node.js 22.x
(at least 22.18), npm 10+ and AWS SAM CLI for the infrastructure checks.
No AWS account or deployment is required for these steps.

## Clean build

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run smoke
npm audit
sam validate --lint --template-file infra/template.yaml --region ap-south-1
sam build --template-file infra/template.yaml --region ap-south-1
npm run smoke -- .aws-sam/build/ApiFunction/handler.mjs
```

Build with npm first. SAM copies the self-contained handler from
`apps/api/dist/` and may report that this directory has no package.json.
The smoke command invokes the actual bundled function in Node and checks
the web and Lambda artifacts for development-only markers. It does not
run a Lambda container. The region above is a local validation setting.

## Local HTTP and browser checks

1. Run `npm run dev`. Open [the status page](http://127.0.0.1:5173/#/system-status).
2. In a second terminal, run `curl -i http://127.0.0.1:5173/health`
   (use `curl.exe` in Windows PowerShell). Expect a 200 JSON response
   with `data.status` equal to `ok`, `data.service` equal to `wintershield`,
   a fresh request ID and `Cache-Control: no-store`.
3. Request `/v1/dashboard` on the same server. The local handler should
   return 404 with an error code, message and request ID.
4. Tab to **Check again**. Block the health request in browser development
   tools, activate the button and check that the old request ID disappears.
   Unblock and retry. Confirm recovery and a fresh ID. Check narrow layouts
   for horizontal scrolling and long IDs for wrapping.
5. For the explicit scenario check, copy `.env.example` to
   `apps/web/.env.local`, set `VITE_SCENARIO_MODE=true` and restart Vite.
   Confirm the synthetic label. Leave `VITE_API_URL` empty for this check.
   When set, it must be a public API base URL without credentials or
   query parameters. A static web build requires its own API endpoint.

## Module 01 · Observed on 19 December 2026

Windows, Node 22.24.0, npm 11.16.0, SAM CLI 1.175.0. The machine default
was Node 26. Verification used a project-local Node 22 binary. All times
in the fixture are synthetic UTC values.

| Check                                             | Observed outcome                                                                                                                                                                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean npm install from lockfile                   | 145 packages installed. npm warned about the esbuild postinstall approval setting. The binary worked.                                                                                                                                                                            |
| Format, lint, type checking                       | Passed.                                                                                                                                                                                                                                                                          |
| Vitest                                            | 34 passed across three files. Includes real loopback HTTP requests, fixture validation, strict health parsing, logging and route rejection.                                                                                                                                      |
| npm build and smoke                               | React production build and Node bundle passed. Repeating the build with the scenario flag enabled still excluded the fixture markers.                                                                                                                                            |
| npm audit                                         | Zero reported vulnerabilities after updating esbuild from 0.27.7 to 0.28.2.                                                                                                                                                                                                      |
| SAM validation, build and artifact smoke          | Passed locally. The packaged handler returned 200 under Node.                                                                                                                                                                                                                    |
| Local SAM transform                               | Checked the generated GET integration, exact test origin and function role. An in-memory S3 URI allowed translation without uploading anything.                                                                                                                                  |
| OpenAPI                                           | Example health and error bodies passed JSON Schema validation against the YAML components.                                                                                                                                                                                       |
| Vite HTTP                                         | 200 with fresh ID and no-store on health. 404 with NOT_FOUND for the unimplemented dashboard.                                                                                                                                                                                    |
| Chrome with Playwright 1.65.2 and axe-core 4.14.1 | No horizontal overflow or automated accessibility violations at 320, 360, 768 and 1440 px in the normal state. Keyboard focus, an intentionally blocked request, retry, new ID and explicit scenario label passed. Screenshots inspected at 360, 768 and 1440 px and on failure. |

The browser checks used local verification tools outside the app's npm
dependencies. Automated scans do not cover every accessibility need.
No screen-reader evaluation was performed. Docker was unavailable, so
SAM container execution was not tested. No AWS credentials, account,
service quota, live log delivery, IAM enforcement or hosted URL were
tested. No cloud resources were provisioned.
