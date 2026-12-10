// Reached through the package barrel, not through a subpath of its own.
//
// `components/*` earns per-component subpaths for one reason: this package has
// no `"sideEffects": false`, so a consumer who wants one element must be able
// to import only that element or they pay every registered component's bundle.
// The resolver has no such cost — it registers nothing, defines no element, and
// its module graph is itself plus `manifest.ts`, which the barrel already
// exports. A `./resolver` subpath would buy a consumer nothing and cost
// something real: its declaration entry is this file, `export *` carries
// `RESOLUTION_KINDS`, `WILDCARD_KEY`, `UNRESOLVED_MODES` and
// `TEXT_FALLBACK_ENTRY_NAME` with it, and four constants nobody asked for
// become public API under `aui://agent-ui/v1`'s additive promise — which
// makes them a thing that cannot be removed without minting a new catalog id.
//
// So `packages/core/package.json` deliberately has no `./resolver` entry, and
// the barrel re-exports named symbols only. Those four constants stay inside a
// file the API contract hashes — being in the hash is not being reachable —
// and `import { WILDCARD_KEY } from '@ahling_dev/agent-ui-core'` does not resolve.
export * from './resolver.js';
