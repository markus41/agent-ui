# Chart data and navigation proof

Scope: R1 and the framework interaction portion of R2. Application adoption and assistive-technology acceptance remain open.

## Behavior

- Axis charts retain finite positive, negative and zero observations. Signed areas close at zero; positive and negative stacks accumulate separately without inserting a numerical gap.
- Missing trailing observations display as “No observation” in the tooltip and table, with no drilldown button. Explicit null, undefined, nonfinite observations and overflowing stacks are refused. Pie retains its nonnegative, complete-data contract.
- Zero bars have transparent hit areas centered on zero, not a fabricated positive height. Bar category labels align with their groups. Reference thresholds may be signed.
- Each plot/table has one data Tab stop. Left/Right explore periods, Up/Down explore series, Home/End jump to period endpoints; Enter/Space preserve selection requests. Tab and Shift+Tab remain native exit paths. Existing roving controllers retain RTL behavior.

## Observed proof

Headless Chromium, source served through Vite with ES2022 decorator transformation:

- Mixed signed/zero/short-array fixtures passed for line, area, bar and stacked-bar. Numeric tables matched available observations; signed bar geometry extended on the correct side of zero.
- Positive/negative Number.MAX_VALUE axis observations produced finite geometry.
- Six series by 200 categories produced 1,200 line points and exactly one plot data Tab stop and one table data Tab stop.
- Period movement, series movement, End, and physical Tab exit from both chart and table passed.
- Screenshot inspected for the signed comparison fixture. This exposed and corrected preexisting category-label misalignment for bars.

After confirming behavior, the two chart-specific Vitest files passed: 85 tests. Source aliases and existing dependencies were used without a package build or dist precondition; this does not establish packed-package or broad-suite correctness.

## Remaining delivery evidence

Narrator/NVDA interaction, actual Insights/application composition, native desktop behavior, required exact-head merge gates, package publication and consumer adoption are not claimed. No event/property shapes were added; manifest descriptions and reference-line numeric constraints changed.
