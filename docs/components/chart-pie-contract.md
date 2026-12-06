# Native pie chart contract

`Chart.kind = "pie"` is an additive component contract. It uses the existing
`categories` and named `series[].values` properties and the existing
`SelectionRequested` point event. It does not convert a pie to bars, drop series,
or derive data from prose. Each series is shown as a separate pie. Slice labels
and the numbers view preserve exact values independently of color.

Pie requires matching category/value lengths, finite nonnegative values and a
finite positive total for each series. Reference lines are unsupported. More than
six series or 200 categories produces the designed error state, because silently
truncating a composition changes its denominator. Zero values remain in the key
and numbers view but have no selectable, zero-area slice. A single positive value
renders a full circle. Enter/Space and pointer activation produce the same typed
selection; non-ready states cannot request selections.

Existing line, area, bar and stacked-bar behavior is unchanged. Consumers must
adopt a published immutable package containing this addition before sending
`kind = "pie"`. This change deliberately does not reserve a release version.

A file preview can map an XLSX pie chart to this native pie contract. Use
WorkbookBuilder when the workflow needs to author a workbook.

Focused proof: chart unit/type tests plus `tools/visual/chart-pie.spec.ts` cover
mobile light/dark rendering, no overflow, keyboard event identity and browser axe.
