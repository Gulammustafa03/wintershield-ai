# Attributions

- The supplied WinterShield AI project blueprint defines the problem,
  scenario names and inputs, architecture and design direction. ChatGPT
  assisted with planning. OpenAI Codex assisted with implementation,
  documentation, original SVG artwork and verification.
- Seed shelter records, quantities, locations, temperatures and dates
  are synthetic. Connected dispatches use server timestamps and the
  authenticated coordinator's subject identifier.
- The browser sign-in flow uses oidc-client-ts (Apache-2.0) and its
  jwt-decode dependency (MIT).
- Runtime dependencies include React, React DOM and Zod (MIT) and the
  AWS SDK for JavaScript v3 DynamoDB, DynamoDB Document and Bedrock Runtime libraries (Apache-2.0).
  Integration checks use the separately downloaded DynamoDB Local emulator.
  Build and test tools include TypeScript (Apache-2.0), Vite, its React
  plugin, Vitest, ESLint, typescript-eslint, Prettier and esbuild (MIT).
  The npm lockfile lists exact versions and package license metadata.
- AWS SAM CLI was used for local infrastructure validation and packaging.
  The release checks use its Python environment with PyYAML and the SAM
  translator. The development dependency fflate (MIT) builds and checks ZIPs.
  Playwright Core (Apache-2.0) and axe-core (MPL-2.0) are development
  dependencies for local browser checks. They stay outside the web bundles.
  The sidebar landscape, interface icons and shield are original SVG artwork.

The project owner has yet to choose a license for the original work.
