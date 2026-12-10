# Development commands

| Command | Output |
|---|---|
| `pnpm build:packages` | Five packages, the catalog, generated bindings and consumer guides. |
| `pnpm new:component <PascalName>` | Scaffold a catalog component. |
| `pnpm docs:site` | Local documentation and playground in `_site/`. |
| `pnpm build:widgets` | Standalone widget documents and MCP resource descriptors. |
| `pnpm pack:packages` | Five tarballs in `artifacts/packages/`, npm's `pack-manifest.json`, and `vendor-pin.json`: the source commit, a `dirty` flag, and each tarball's sha256 and sha512 integrity, for consumers that vendor tarballs instead of installing from npm. Pin only a run that reports a clean tree. |
| `pnpm verify:packages` | Install packed consumers, typecheck them and exercise hosts in Chromium. |
| `pnpm gate` | Type checking, contract and component tests, package CLI and clean visual build. |
| `pnpm visual:linux` | Visual comparison in the pinned Linux browser environment. |

## Collect release evidence

1. Open the candidate in a clean worktree using its exact commit.
2. Run `pnpm docs:showcase` on a dedicated local port. Keep the preview running.
3. From the same worktree, run `pnpm release:readiness http://127.0.0.1:4173/ /path/to/readiness.json`.
   Replace the port with the one shown by the preview. Use a new output file for each run.

The report records the source commit, verified tarball digests, matching preview
bytes, working-example files, documentation, and private package declarations.
The packed-consumer checks exercise the starter and packed hosts in Chromium.
Open the Plan Review example to verify the new workflow in the browser.

If you have an appearance decision for this commit, append the full commit SHA
and the decision reference as two arguments. The report records the reference
for that revision or leaves appearance pending. Keep the report and package
tarballs with the private candidate.
