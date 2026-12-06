# Verification

Run `pnpm gate` for type checking, public API fingerprints, guard and integration suites, package CLI and documentation checks, and a clean package build. Use `pnpm verify:packages` to install and exercise the five tarballs in a fresh consumer.

`pnpm smoke:widgets` runs the browser sandbox and capability checks. `pnpm visual:linux` compares the catalog with its visual baselines using the pinned Playwright container.
