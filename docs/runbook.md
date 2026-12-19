# Module 01 verification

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

1. Run `npm run dev`. Open [the status page](http://127.0.0.1:5173/).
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

## Observed on 19 December 2026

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
