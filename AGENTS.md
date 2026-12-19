# WinterShield AI

Use the WinterShield AI project blueprint dated 19 December 2026 and
[architecture decisions](docs/architecture.md). This is an independent
repository. Run commands at its root.

## Workflow

- Work only on the requested module. Inspect Git, existing code, lockfile
  and [status](docs/IMPLEMENTATION_STATUS.md) before changing files.
- Start each module on its specified branch from the latest reviewed and
  merged `main`. Preserve user changes. Keep the real history and timestamps.
  Use Conventional Commits. Publish or merge only when authorized.
- Run clean installation, format check, lint, strict type checking, Vitest,
  builds and the relevant smoke checks in [the runbook](docs/runbook.md).
  Check narrow screens, focus, keyboard interaction and error recovery on
  affected pages. Document actual commands, outcomes and limitations.
- Stop at the current review gate. Module 02 requires review and merge of
  `feat/01-foundation` and an explicit request to proceed.

## Guardrails

- Keep React and Vite in `apps/web`, a single Node.js 22 Lambda in
  `apps/api`, shared TypeScript and Zod contracts in `packages/contracts`,
  and infrastructure in `infra/template.yaml`.
- Only `GET /health` is public. Keep private routes unmounted until protected.
  Use least-privilege roles, exact origins and safe structured logging.
  Keep credentials, tokens, personal data and local settings out of Git.
- Label synthetic data explicitly. Keep decisions deterministic and subject
  to human confirmation. Never present scenario data as an official alert,
  a local invocation as a deployment, or rules as generative AI.
- Preserve the ivory, navy and glacier palette, functional interactions,
  visible keyboard focus and readable layouts down to 360 px.
