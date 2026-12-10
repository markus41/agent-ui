# Effect hosts

Start with the [review queue in A2UI and Effect](review-queue-hosts.md). It runs the same team picker in two hosts and shows where each host owns state and scope.

## Mount a controlled component

Import the token stylesheet once. Each controlled mount loads its registered component and owns its DOM node and listeners until its enclosing scope closes. Pass the actual host element as `parent`. Scope lifetime should follow the application view.

```ts
import { mountControlled } from "@ahling_dev/agent-ui-core/controlled";

export const mountButton = (parent: HTMLElement) => mountControlled("aui-button", {
  parent, fallback: "Loading action…", props: { label: "Continue", state: "ready" },
  on: { "aui-button-activated": () => parent.dispatchEvent(new Event("continue")) },
});
```

The returned handle exposes the upgraded element, `update(props)`, and `focus(preventScroll?)`. Updates reset omitted properties to their original defaults. Keep consent controls in host-owned light DOM.

## Choose the integration

- **Render an A2UI surface.** With [`effect-surface`](../a2ui/effect.md), supply an action allowlist and surface limits. Closing the scope releases the render target and cancels action callbacks.
- **Read an AG-UI stream.** Pass the response and run store to [`consumeEffectStream`](../ag-ui/quick-start.md). Interrupting the fiber cancels the response reader. Truncation appears in the run snapshot.
- **Host an MCP App.** Supply the transport and the expected peer for [the sandbox relay](../mcp-apps/sandbox-proxy.md). `connectMcpApp` and `mountSandboxRelay` detach listeners and close pending bridge requests.
