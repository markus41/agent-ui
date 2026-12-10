# agent-ui

This repository owns the shared Lit catalog, `--aui-*` tokens, protocol
boundaries, generators, guards, and package releases. Product composition,
backend services, identity, consent records, and persistence belong to consumers,
which install the matching published packages. See [boundaries](docs/contributing/boundaries.md).

## Contracts

- The protocol-neutral catalog drives A2UI, MCP widgets, generated controlled TypeScript
  bindings, docs, and agent surfaces. Keep protocol SDK types at their package
  boundaries; do not introduce product-specific component forks.
- Catalog changes remain additive within a catalog ID. Public exports are
  fingerprinted in `contracts/typescript-public-api.json`; follow the
  [API contract](docs/contributing/api-contract.md) when changing them.
- Product safety controls belong in host-owned light DOM. Shadow-DOM approval
  controls are appropriate only when the widget boundary owns consent. See the
  [consent boundary](docs/components/consent-boundary.md).
- Shipped consumer skills, `AGENTS.fragment.md`, and machine docs are generated
  package interfaces, not repository instructions. Preserve their generators and
  compatibility checks. Package READMEs, licenses, and protocol guides ship too.
- Build `dist/` and `artifacts/` locally. Packages publish publicly to npm under `@ahling_dev`. Preserve LICENSE and NOTICE in every tarball.

## Development

Use the Node and pnpm versions pinned in `.node-version` and `package.json`. Work in an isolated checkout or worktree;
package and visual builds write generated files into the tree. Target `main`.

```sh
pnpm install --frozen-lockfile
pnpm build:packages       # required before invoking focused Vitest suites
pnpm gate                 # typecheck, guards, tests, package CLI, clean visual build
pnpm docs:site            # generated catalog and authored documentation
pnpm verify:packages     # packed npm consumers
pnpm visual:linux        # pinned screenshot verification/recording environment
```

Use `pnpm new:component <PascalName>` and the
[authoring guide](docs/components/authoring.md). Lit decorated fields require
`accessor` (standard decorators); sibling components use bare package imports
so per-component bundles do not duplicate custom-element registration.
See [gates](docs/contributing/gates.md) for the applicable verification lanes.
