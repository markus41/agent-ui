# Data-grid continuation

With no `continuation`, supplied rows are sorted locally and shown in pages of at most 200 rows. Previous/Next reaches every supplied row without increasing the render cap.

For host-owned data, provide `continuation: { offset, hasNext, total?, pending? }`, a `rowKey` naming unique nonempty row identities, and at most 200 accepted rows. Omit `total` when it is unknown. Known totals must agree with the accepted range and `hasNext`; invalid metadata renders the error state.

`aui-data-grid-page-requested` reports `{ direction, offset }`, where offset identifies the CURRENT accepted page. The host maps direction to its cursor/page history, sets pending, fetches, and replaces rows and metadata together. No fetcher or cursor is stored by the component. Requests never optimistically advance the accepted range. On failure, clear pending and retain the accepted page; host error messaging remains host-owned. Offline, loading and pending navigation cannot dispatch requests. Sorting emits `aui-sort` and leaves host page ordering unchanged; the host must apply sorting to the full result set and reset its continuation.

Selection uses row identities whenever `rowKey` is supplied. `aui-selection-change` retains legacy `indexes` for the CURRENT rows prop and adds `keys` for keyed grids, including selections on other pages. Optional `selectedKeys` makes selection host-controlled and allows restoration after remount. Without it, keyed selection survives page replacement within the mounted element. Clear controlled selection when changing the underlying dataset; do not reuse keys for different records. Index-only selection makes no identity guarantee across host replacement.

Application fit: long business-data tables can preserve selection while traversing results. Application fetching, authorization, cursor history, retry messaging and package adoption remain consumer responsibilities. This source change updates catalog contracts; generated .NET adapters and published packages must be regenerated/verified through the normal release pipeline before application adoption.

While a host page request is pending, selection and activation remain available for the accepted visible page; navigation and sorting are disabled. Events from a preceding render are ignored if the host replaces rows or rowKey before rendering. Keyed grids reject blank or duplicate identities in both local and host paging modes. Host sort requests do not set aria-sort because accepted global ordering is host-owned.
