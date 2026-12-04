# Design system: Load Path

Status: implemented in `apps/website` (2026-12-03) and `apps/mobile` (2026-12-04). Tokens come from
`@di/design-tokens`; wording and risk bands from `@di/shared-types` (`present.ts`).

## Idea

Dependencies are treated the way a structural engineer treats a building: what rests on what, and
how force travels through it. Three things carry the identity:

1. **The stage.** A deep petrol field holds the rail, top bar and page band, forming one L shape in
   both themes. Work happens on plain sheets below it. Orientation recedes, data stays in focus.
2. **Routes.** Orthogonal lines from a cause to everything it reaches. Used only for real
   relationships (logo, impact maps, incident reach, empty states), never as background texture.
   The sign-in artwork and home illustration are the two decorative exceptions.
3. **The load map** (Overview). Band width = risk points one kind of evidence puts on one project.
   The page leads with that finding in a sentence.

## Research and decisions

Skills: no UI UX Max (or other third-party UI skill) is installed here. Used instead: the `dataviz`
skill (chart form, palette validator, mark specs) and the Claude artifact design guide.

| Source | Finding | Decision |
|---|---|---|
| [Linear, design refresh](https://linear.app/now/behind-the-latest-design-refresh) | Keep density; navigation recedes, the task stays in focus | Muted rail labels, grouped nav, one accent |
| [Data-table guidance](https://www.setproduct.com/blog/data-table-ui-design) | Persist density per user; always show "clear all" while filtered | `useDensity`, `FilterBar` |
| [SAP service-dependency study](https://arxiv.org/pdf/2308.09637) and [UBC report](https://www.cs.ubc.ca/~tmm/courses/547-15/projects/vaden/report.pdf) | Node-link is the approachable form but clutters with size | Directed one-to-many `RouteMap` and an aggregated load map capped at 6 projects; no free-form graph |
| [incident.io status pages](https://incident.io/blog/how-we-built-status-pages) | Timestamped progression per incident | Timeline with the gap between updates; lanes on a true time scale |
| `dataviz` validator | Our severity hues **fail** as a categorical set for colour-vision deficiency | Severity and status always carry a shape and a label; charts use one hue with direct labels |

Referenced from search summaries; none was copied.

## Tokens (`packages/design-tokens`)

- **Themes:** `lightColors`, `darkColors`, `stageColors` (+ `stageDarkOverrides`). On the web, `.stage`
  re-declares every `--di-*` variable, so any component works on the stage unchanged.
- **Gotcha:** hand-written CSS inside a stage must use `--di-*`. Tailwind's `--color-*` resolve once at
  `:root`. Utilities (`bg-surface`) are fine.
- **Contrast (measured):** every text, accent and status foreground is at least 4.5:1 on all three surfaces of
  its theme (lowest: light `textSubtle` on ink 100, 4.86). Status/severity badge pairs are covered by axe.
- **Accent:** petrol 600 `#0A6470` on sheets, `#74E0DC` on the stage. Accent means interactive or
  "the thing being traced". Green, amber, orange, red and violet are reserved for state.
- **Type:** Archivo. Width axis 112% (`.display`) for headings and key figures only. JetBrains Mono for
  identifiers (packages, versions, advisories, endpoints). Body 14, dense 13, minimum 12.
- **Radius:** 3 / 5 / 8. **Spacing:** 4px grid; 24px between panels; 32px page gutter (16px under `lg`).
- **Elevation:** only things that float (dialogs, popovers) have shadow. Sheets use a 1px line.

## State encoding

| Status | Shape | | Severity | Gauge |
|---|---|---|---|---|
| Healthy | circle | | Critical | 4 of 4 |
| Degraded | diamond | | High | 3 of 4 |
| Suspected outage | triangle | | Moderate | 2 of 4 |
| Outage | square | | Low | 1 of 4 |
| Unknown | ring | | Unrated | 0 of 4 |
| Maintenance | bar | | | |

## Components (`apps/website/src/components`)

- `ui.tsx`: Button, Input, Select, SearchInput, FilterBar, Badge, StatusBadge, SeverityBadge, PageHeader,
  Panel, Stat, Table/Th/Tr/Td, Pagination, Dialog, `useConfirm`, EmptyState, ErrorState, DetailSkeleton.
- `load-map.tsx`, `route-map.tsx`, `charts.tsx` (Heartbeat, LatencyChart, RiskHistoryChart, Trends),
  `risk.tsx` (gauge split at the engine's own thresholds), `version-gap.tsx`, `glyphs.tsx`.
- `dashboard/command-palette.tsx` (Ctrl/⌘ K), `dashboard/incidents/timeline.tsx`.

Rules:

- Every query renders loading, error (with retry), empty and data. Filtered-empty differs from empty.
- Destructive actions use `useConfirm` and name the consequence and the verb. Never `window.confirm`.
- Tables with more than three columns set `stack` and give each `Td` a `label` (records on phones).
- Sortable headers are buttons with `aria-sort`. Filters, sort and page live in the URL.
- Never two units on one chart. Trends are small multiples with a table view.

## Motion

100–160 ms colour/opacity/entry transitions. Signal travel on the load map and home illustration.
All animation stops under `prefers-reduced-motion`.

## Breakpoints

`sm` 640 (tables stop stacking), `lg` 1024 (rail replaces drawer), `xl` 1280 (master–detail monitoring).

## Mobile (`apps/mobile`)

- `<Stage>` switches the colour context (`useTheme`), so components work on petrol unchanged. Weight is
  chosen by font family name; Android ignores `fontWeight` on custom fonts.
- Phones: petrol header and bottom tabs. From 760 wide: left rail and two-column detail screens.
- Tables become rows; the load map becomes one bar per project; the route map becomes a vertical tree.
- Touch targets are at least 44 px. A failed refresh keeps loaded data and says so (`StaleNotice`).
- `e2e/mobile-design.spec.ts` checks 15 screens at 360, 390, 430, 820 and 1180 wide, plus dark and data
  states, via the web target. It does not cover native behaviour.

## Validation

`apps/website/e2e/design.spec.ts` covers every screen at 1440, 820 and 390 px, in dark, and (dashboard) in empty,
error and loading states. Each fails on uncaught errors, sideways scroll, or any axe WCAG 2.1 A/AA
violation. It also tests the palette, mobile navigation, filters, density, load map, confirm dialogs,
notifications and onboarding. Data is fixtures (`e2e/mock-api.ts`, typed to the shared DTOs), so only
the website needs to run:

    pnpm --filter @di/website build && pnpm --filter @di/website start
    DESIGN_SHOTS=./shots pnpm --filter @di/website exec playwright test design --project desktop

Screenshots still need a human look; the suite cannot judge hierarchy or balance.
