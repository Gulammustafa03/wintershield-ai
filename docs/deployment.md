# WinterShield release and operations

**Verified locally only.** The owner requested no AWS charges. No stack,
account session, hosted URL, live log stream, budget or AI invocation
was created or accessed. The ZIPs are local build products. The first
section is sufficient to reproduce them.

## Build without AWS

Use a clean checkout, Node 22.18+ on the 22.x line, npm 10+, Chrome
and the [DynamoDB Local setup](runbook.md#module-03--read-operations-and-previews).
Use a Python virtual environment with AWS SAM CLI 1.175.0 for these
commands. The same interpreter must provide `samtranslator` and PyYAML
for the offline infrastructure check. The example uses Bash. Use
`.local\sam\Scripts\Activate.ps1` for PowerShell activation on Windows.

```bash
set -eu
python3 -m venv .local/sam
source .local/sam/bin/activate
python -m pip install aws-sam-cli==1.175.0
export AWS_EC2_METADATA_DISABLED=true SAM_CLI_TELEMETRY=0
export AWS_DEFAULT_REGION=ap-south-1
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:dynamodb
npm run build
npm run build:demo
npm run smoke
sam validate --lint --template-file infra/template.yaml --region "$AWS_DEFAULT_REGION"
sam build --template-file infra/template.yaml --region "$AWS_DEFAULT_REGION"
python scripts/check_infra.py
TABLE_NAME=verification-only npm run smoke -- .aws-sam/build/ApiFunction/handler.mjs
npm run test:browser
npm run test:workflow
npm run package:local
npm run test:packages
```

The region is used to translate the template locally. No AWS account
is needed. The package command requires the completed Lambda and SAM
builds. It verifies that the packaged handler matches the current bundle.
The [offline check](../scripts/check_infra.py) substitutes a placeholder
URI in memory so the SAM translator can inspect resource definitions
without uploading the handler. It checks all nine route permissions,
JWT configuration, the public health exception, exact CORS, stage limits,
retention, concurrency and role grants. This cannot prove IAM enforcement.

### Choosing a ZIP

- `release/local/wintershield-demo.zip` runs the read-only synthetic
  simulation with rule-based explanations. It requires a static HTTP
  server. Opening the HTML directly from disk is unsupported.
- `release/local/wintershield-setup.zip` excludes the scenario. It is
  a bootstrap site for obtaining a stable hosting origin. Both static
  ZIPs say **API not connected** on System status.
- `release/local/wintershield-sam.zip` contains the built template and
  `ApiFunction/handler.mjs` relative to it. Keep them together when
  unpacking. This ZIP is for the backend release, never for Amplify.
- `release/local/SHA256SUMS` covers those exact ZIPs. Recheck it with
  `(cd release/local && sha256sum -c SHA256SUMS)` or use
  `Get-FileHash -Algorithm SHA256 -LiteralPath` for each archive.
- A separate connected ZIP can only be produced from matching stack
  outputs. No test identity, example endpoint or AWS password is supplied.

The [CI workflow](../.github/workflows/verify.yml) verifies pull requests,
main pushes and explicit runs. It has read-only repository access, pinned
actions and no AWS authentication or deployment step. The full Java and
identity-boundary browser suites are local release checks. GitHub-hosted
execution has not been verified.

## Future cloud procedure requiring separate owner approval

**Stop here for local verification.** The remaining steps are a runbook
for a future authorized test. Resource creation, hosting, storage and
requests may incur charges. Establish the AWS account, region, budget,
retention plan and allowed services with the owner first. Set a budget
alert with permission. [AWS Budgets notifications can be delayed](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html).
Keep Bedrock off unless its separate [preflight](runbook.md#optional-bedrock-configuration-for-an-approved-environment)
has been completed.

### 1. Preflight and origin

Use AWS CLI v2 with an approved temporary role or SSO profile. Verify
the identity privately with `aws sts get-caller-identity` and the region
with `aws configure get region`. Never paste credentials into Git, terminal
arguments, logs or the SPA. Review the generated policies and quotas.

| Setting                      | Default and intent                                                                                                                                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ApiRateLimit / ApiBurstLimit | 8 requests per second and burst 16 per route. Briefings override these with 1 and 2. [Throttles are best-effort targets](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-throttling.html). |
| FunctionTimeout              | 8 seconds, below the 10-second browser deadline. Memory is 256 MB.                                                                                                                                               |
| ReservedConcurrency          | 0 means omit the property. Before choosing a positive integer, review [regional quota and unreserved capacity](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html).                     |
| SeedOperatorRole             | Empty disables the seed role. For a fresh test stack supply the existing same-account operator role path and name without a leading slash.                                                                       |
| BedrockEnabled               | false. The conditional grant is absent unless explicitly enabled.                                                                                                                                                |

For a hosted test, use [Amplify manual hosting](https://docs.aws.amazon.com/amplify/latest/userguide/manual-deploys.html)
and upload **only** `wintershield-setup.zip` to a new branch without a
Git connection. Record the stable HTTPS origin shown by Amplify. ZIP
contents start at `index.html`. Hash navigation and the root login
callback need no path rewrite. Do not rewrite missing JS or CSS to HTML.

### 2. SAM release

Use the verified `.aws-sam/build/template.yaml` from the build above
or supply the path to the unpacked SAM ZIP's `template.yaml`. Use a
unique stack name, a valid unique Cognito domain prefix and the exact
Amplify origin without a trailing slash. Example variables below are
required inputs. The assumed deployment role must be authorized to
manage precisely the resources under review. The SAM artifact bucket
also needs owner approval.

```bash
set -eu
: "${AWS_PROFILE:?}" "${AWS_REGION:?}" "${STACK:?}" "${LOGIN_PREFIX:?}"
: "${WEB_ORIGIN:?}" "${SEED_OPERATOR_ROLE:?}"
sam deploy --template-file .aws-sam/build/template.yaml \
  --stack-name "$STACK" --region "$AWS_REGION" --profile "$AWS_PROFILE" \
  --capabilities CAPABILITY_IAM --resolve-s3 --confirm-changeset \
  --parameter-overrides "LoginDomainPrefix=$LOGIN_PREFIX" \
  "WebOrigin=$WEB_ORIGIN" "CallbackUrl=$WEB_ORIGIN/" "LogoutUrl=$WEB_ORIGIN/" \
  "SeedOperatorRole=$SEED_OPERATOR_ROLE" BedrockEnabled=false ReservedConcurrency=0

mkdir -p .local
aws cloudformation describe-stacks --stack-name "$STACK" --region "$AWS_REGION" \
  --query 'Stacks[0].Outputs' --output json > .local/stack-outputs.json
```

Inspect the [SAM change set](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html)
before accepting. If starting with local development instead, use exactly
`http://127.0.0.1:5173` and the same URL with a trailing slash for callback
and logout. Replace all three with the Amplify origin and refresh the
outputs before building the connected ZIP. Do not retain parallel localhost
or wildcard origins on a hosted stack.

### 3. Seed and sign in

1. Check the stack outputs privately. Use an approved temporary profile
   that assumes `SeedRoleArn` from the named operator. Set `TABLE_NAME` to
   the stack's `TableName`. Confirm the disposable table is empty. Run
   the following command only in this test environment.
2. Verify the seed reports eight synthetic records. An occupied partition
   must fail. Never reset a populated table. Remove access to the temporary
   role afterward by clearing the stack's `SeedOperatorRole` parameter in a
   separately reviewed update. Preserve the other supplied parameters.
3. Use Cognito administrator invitations to add a test coordinator to the
   `coordinator` group in `PoolId`. Keep account details and temporary
   passwords out of the repository. No public signup is enabled.

```bash
: "${SEED_PROFILE:?}" "${TABLE_NAME:?}" "${AWS_REGION:?}"
unset DYNAMODB_LOCAL_ENDPOINT
AWS_PROFILE="$SEED_PROFILE" TABLE_NAME="$TABLE_NAME" AWS_REGION="$AWS_REGION" npm run seed
```

### 4. Connect the existing Amplify branch

Run `npm run package:connected -- .local/stack-outputs.json`. The builder
validates the HTTPS origin, exact callback and logout URLs, pool, regional
issuer, login domain and API host. It embeds only public client settings.
Check `release/connected/SHA256SUMS` before uploading the new
`wintershield-connected.zip` to the **same branch**. If the origin changes,
update the stack and build a fresh ZIP. Keep previous approved artifacts
available for rollback.

### 5. Hosted smoke checks and evidence

These checks remain unexecuted. Use only the isolated synthetic stack.
Set `API_URL` and `LOG_GROUP` to the returned `ApiUrl` and
`ApiLogGroupName`. Inspect response status and safe request IDs only.

```bash
: "${API_URL:?}" "${LOG_GROUP:?}" "${AWS_REGION:?}"
curl -fsS "$API_URL/health"
curl -sS -o /dev/null -w '%{http_code}\n' "$API_URL/v1/dashboard"
aws logs tail "$LOG_GROUP" --region "$AWS_REGION" --since 10m --format short
```

- Expect 200 for health and 401 on the unauthenticated dashboard. A
  valid access token outside the coordinator group should receive 403.
  A gateway rejection may occur before Lambda and produce no function log.
- Sign in to two independent browser sessions. On a fresh seed verify
  100 available and 150 open. Review the same 60-blanket proposal in
  both sessions. Confirm in the first, then submit the stale second
  review. Expect one 201 and a 409. Refresh and check 40 available
  and one reservation. Do not confirm the refreshed proposal.
- Start transit and confirm delivery in the first session. Verify 60
  delivered, zero reserved, 40 available and three audit events. Check
  that System status uses the configured API. Sign out.
- Correlate handler request IDs in [CloudWatch logs](https://docs.aws.amazon.com/cli/latest/reference/logs/tail.html).
  Application records contain request ID, fixed route, status and duration
  only. Check for leaks before preserving redacted evidence. Do not export
  browser storage, bearer headers, screenshots of tokens or full HAR files.
- If checks fail, stop test writes, review the change set and restore a
  known compatible release with approval. Do not reset or delete data.
  The table and log group have [retention policies](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html)
  and can continue to incur charges after stack removal. Log events expire
  after seven days. Plan evidence retention and cleanup separately with
  the owner, including Amplify, artifact buckets and retained resources.
