# WinterShield AI

Turning winter intelligence into timely humanitarian action.

**The Winter Dispatch Room** is a read-only prototype for AWS Winter Hacks 2026. A coordinator can compare shelter requests and see how far a limited
supply of blankets might go before authorizing a delivery.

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

## Builds and checks

| Command                | Purpose                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`        | Strict type checking, bundled Lambda and standard web output in `apps/web/dist`. This excludes the scenario. Private workspace access is unavailable. |
| `npm run build:demo`   | Create the explicitly simulated web build in `apps/web/dist-demo` with the validated demo-v1 fixture.                                                 |
| `npm run preview:demo` | Preview that build on loopback. Vite serves the local health handler.                                                                                 |
| `npm run smoke`        | Invoke the built Lambda locally and check the standard bundles for development markers.                                                               |
| `npm run test:browser` | After both builds, run Playwright and axe with installed Chrome. Captures go to `test-results/dispatch-room`.                                         |

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run build:demo
npm run smoke
npm run test:browser
```

Optional public configuration belongs in `apps/web/.env.local`. See
[.env.example](.env.example). The Module 01 API flag
`VITE_SCENARIO_MODE=true` still validates the seed on development server
startup and marks local health responses. It is independent of the UI
demo mode. A static host needs a real API at the same origin or an
explicit `VITE_API_URL`. Never place secrets in frontend settings.

For SAM checks and observed results, see the [runbook](docs/runbook.md).
The [architecture notes](docs/architecture.md) and
[OpenAPI contract](docs/openapi.yaml) describe the design and public API.

## Limits and credits

Scores and proposals come from the blueprint examples. There is no
authoritative scoring service, private data API, authentication, database,
dispatch mutation, AI inference or live AWS deployment in this module.
ChatGPT assisted with the blueprint and OpenAI Codex assisted with
implementation and verification. See [attributions](ATTRIBUTIONS.md).
