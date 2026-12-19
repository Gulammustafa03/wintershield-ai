# WinterShield AI

Turning winter intelligence into timely humanitarian action.

WinterShield is a new project for AWS Winter Hacks 2026. Its goal is to help
relief coordinators prioritize blanket requests, review a proposed allocation
and track deliveries. The demonstration will use fictional shelters and
synthetic weather. It will issue no emergency alerts or medical advice.

## Module 01 · Project foundation

The status page calls a real `GET /health` handler. It shows the response
time, status, check time and request ID. **Check again** makes a fresh
request. Locally, Vite serves the page and invokes the same TypeScript
handler that is bundled for Lambda.

The repository also includes a validated, synthetic Delhi scenario. No
database, private endpoints, coordinator console, AI inference or deployment
is part of this milestone.

## Run locally

Use Node.js 22.18 or newer in the 22.x series and npm 10 or newer. From
the directory containing this README, run

```sh
npm ci
npm run dev
```

Open [the health page](http://127.0.0.1:5173/) or
[the JSON endpoint](http://127.0.0.1:5173/health). No AWS credentials,
environment file or Docker daemon is required.

To validate the fictional scenario at startup, copy `.env.example` to
`apps/web/.env.local`, set `VITE_SCENARIO_MODE=true` and restart Vite.
The local page then shows **SCENARIO · demo-v1 · Synthetic data**. The
health result still comes from the running handler. All `VITE_*` settings
are public. Never put secrets in them.

## Verify

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run smoke
```

See the [runbook](docs/runbook.md) for SAM packaging and verification
results, the [architecture notes](docs/architecture.md) for decisions,
the [API contract](docs/openapi.yaml) for the public endpoint and the
[module tracker](docs/IMPLEMENTATION_STATUS.md) for review status.

## Credits

ChatGPT assisted with the supplied blueprint. OpenAI Codex assisted with
implementation and local checks. See [attributions](ATTRIBUTIONS.md) for
tools, dependencies and assets.
