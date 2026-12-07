# Design System — WoodSense v1

Direction: enterprise geospatial intelligence — calm, dense, exact, map-first, Thai-first UI with English technical terms. Built with Tailwind v4 (`@theme` CSS variables in `app/globals.css`) and shadcn/ui components restyled with project tokens.

## 1. Design Tokens

### Brand & Neutrals
| Token | Hex | Usage |
|---|---|---|
| `--forest-900` | `#0F2A1F` | Sidebar background |
| `--forest-800` | `#163A2B` | Sidebar hover |
| `--forest-700` | `#1F4D3A` | Primary button, active nav indicator, links |
| `--forest-600` | `#2A6249` | Primary hover |
| `--forest-100` | `#E3EDE7` | Selected row, primary subtle background |
| `--slate-900` | `#0F172A` | Primary text (and selected map plot outline `3 px`) |
| `--slate-700` | `#334155` | Secondary text |
| `--slate-500` | `#64748B` | Muted text, icons |
| `--slate-300` | `#CBD5E1` | Strong borders |
| `--slate-200` | `#E2E8F0` | Borders, dividers |
| `--slate-100` | `#F1F5F9` | Table header background, hover |
| `--paper` | `#F7F7F4` | App background (off-white) |
| `--surface` | `#FFFFFF` | Panels, tables |

*Additional shell/chart hex values:* Sidebar text `#D6E4DC`; active sidebar `3 px` left bar `#7FB59A`; non-status chart series `forest-700`, `slate-500`, `#8DA399`, `#C9B78F`.

### Semantic Status Colours (Reserved)
| Status | Foreground | Chip Background | Border | Map Fill (alpha `.45`) | Lucide Icon |
|---|---|---|---|---|---|
| `GREEN` / `LOW` / `ELIGIBLE` / `VERIFIED_OK` | `#1E6B3F` | `#E6F2EA` | `#A7D3B6` | `#2F8F57` | `circle-check` |
| `AMBER` / `MEDIUM` / `PENDING` | `#8A5A00` | `#FBF1DC` | `#EBCB85` | `#D69E2E` | `triangle-alert` |
| `RED` / `HIGH` / `CRITICAL` / `NOT_ELIGIBLE` | `#A31F16` | `#FBE7E5` | `#EFB1AA` | `#C2362B` | `octagon-alert` |
| `INSUFFICIENT_DATA` / `NO_RESULT` | `#475569` | `#EEF1F4` | `#CBD5E1` | `#94A3B8` + diagonal hatch pattern | `circle-dashed` |
| `Info` (neutral system msg) | `#1D4E89` | `#E7EFF8` | `#B6CCE6` | `—` | `—` |
| Map overlap polygon (reserved) | `—` | `—` | `—` | `#7C3AED` fill `.35` + `2px` dashed outline | `—` |

- `MOCK` provenance badge icon: `flask-conical`.

## 2. Typography
- **UI Font:** `IBM Plex Sans Thai` (`400`/`500`/`600`) via `next/font`, fallback `"Noto Sans Thai", system-ui`.
- **Numbers & IDs:** `IBM Plex Mono` (`400`/`500`), `font-variant-numeric: tabular-nums`.
- **Type Scale (`px` / `line-height`):**
  - `display`: `28/36` `600` (page KPIs only)
  - `h1`: `22/30` `600` (page title)
  - `h2`: `17/26` `600` (section)
  - `h3`: `15/22` `600`
  - `body`: `14/22` `400`
  - `small`: `13/20`
  - `caption`: `12/18` `500` (table headers, labels; uppercase NOT used for Thai)
  - `mono`: `13/20`
- **Thai Rules:** Thai `line-height` is never below `1.5`; no `letter-spacing` on Thai text.

## 3. Spacing, Radius, Elevation, Density & Icons
- **4-px Grid:** `4, 8, 12, 16, 20, 24, 32, 40, 48`.
- **Layout Spacing:** Page padding `24` (desktop) / `16` (tablet) / `12` (mobile). Section gap `24`. Table cell padding `8×12`.
- **Border Radius:** `6` (inputs, buttons), `999` (chips), `8` (panels, dialogs). No `16+` radii.
- **Elevation:** Borders first. `shadow-sm` only on popovers/dropdowns/drawers; dialogs use `shadow-lg`.
- **Density:** Table row height `36 px` (compact toggle `32`). Input/button height `32` (`sm 28`, `lg 40`).
- **Icons:** `lucide-react` only, `16 px` in tables/buttons, `18 px` in nav, stroke `1.75`, colour inherits text. Icon-only buttons require `aria-label` + tooltip.

## 4. Application Shell & Layout Geometry
- **Topbar:** `52px` height, `#FFFFFF` background, bottom border; houses drawer toggle `[≡]`, page title, global season selector (`?season=`), `⌘K` command palette trigger, `DEMO` indicator, and user menu.
- **Demo Banner:** `28px` height under topbar, Info bg (`#E7EFF8`), reading `"ข้อมูลสาธิต — แปลงจาก Forestix train set + ข้อมูลจำลอง ไม่ใช่ข้อมูลธุรกิจจริง"` with `[รายละเอียด]`.
- **Sidebar:** `232 px` wide (`--forest-900`, text `#D6E4DC`), active item in white text with `3 px` left bar (`#7FB59A`); collapses to `60 px` icon rail (persisted in `localStorage`); becomes an off-canvas drawer on mobile (`<768`). Footer shows version + git SHA + data mode (`OFFLINE`/`MOCK`).
- **Content Panels & Tables:** Content area has no `max-width` cap (full-width tables). `DetailDrawer` is `480 px` (desktop) / full screen (mobile). `KeyValueGrid` label column is `140 px` (`--slate-500`). `DataTable` (TanStack Table) uses sticky `--slate-100` header, server-side pagination `50`/page, and right-aligned `mono` numeric columns.
- **Map Workspace (`/map`):** Full-bleed under topbar (no page padding); collapsible left layers panel `280`, right plot side panel `400`. Plot detail map height `320px`. Traceability nodes `200×56` with `360` node detail panel.

## 5. Status Chip & Provenance Rules
- **`StatusChip({kind, value})`:** Supports `kind` values `model`, `final`, `eligibility`, `risk`, `investigation`, `job`, `txn` in sizes `sm`/`md`.
- **Accessibility Rule:** Never convey status by colour alone — always render semantic colour + Thai label + Lucide icon shape (with the English code in a tooltip).
- **`ProvenanceBadge`:** Renders `FORESTIX_TRAIN` (`"Forestix train"`), `SYNTHETIC` (`"จำลอง"`), `MOCK` (`"Mock model"`, `flask-conical` icon), or `USER` (`"นำเข้าโดยผู้ใช้"`).

## 6. Map Styling & Interaction
- **Engine:** MapLibre GL JS + `terra-draw`. Initial view fits Nan plots bounding box with `padding: 48`. Zoom range: min `6`, max `19`.
- **Basemaps:**
  - Default vector: OpenFreeMap `positron` (`https://tiles.openfreemap.org/styles/positron`).
  - Satellite toggle: EOX `s2cloudless-2020` WMTS raster (`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg`) with required attribution `"Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)"`. Tile failure triggers a toast and falls back to `positron`.
- **Layer Styling:**
  - Plots: GeoJSON source with `promoteId: 'id'` (no DOM markers; feature-state for hover/selected; hit-testing via `queryRenderedFeatures`). Fill opacity `.45`, outline `1.5 px` darker status foreground; hover outline `2 px`; selected outline `3 px` `#0F172A` with fill `.6`.
  - `INSUFFICIENT_DATA`: `#94A3B8` fill + diagonal hatch via `fill-pattern` image.
  - Overlap layer: `#7C3AED` fill `.35` + `2px` dashed outline; hover tooltip shows `"ทับ PLOT-A ↔ PLOT-B 1.2 ไร่ (14.3%)"`.
  - Small plots (`< 3 rai`) render a minimum-size centroid dot at low zoom so they remain clickable.
- **Controls & Keyboard:** Legend fixed bottom-left matching active colour mode (including overlap + selected). Shortcuts: `Esc` deselect/close, `/` focus search, `F` fit all, `+/-` zoom.

## 7. Chart Rules
- **Library:** ECharts (`echarts-for-react`) with a custom theme.
- **Styling:** Font `IBM Plex Sans Thai` `12`, axis `--slate-500`, horizontal dashed gridlines only (`--slate-200`), no 3D, no pie charts with `> 4` slices (use bars instead), max `5` series.
- **Palettes & Labels:** Status charts use the semantic status palette; non-status series use `forest-700`, `slate-500`, `#8DA399`, `#C9B78F`. Chart titles sit in `h3` above the chart (never inside the canvas). Tooltips use `mono` numbers with units (`kg`, `t`, `%`).

## 8. UI States
- **Loading:** Layout-matched `Skeleton` placeholders (no full-page spinners); map loading shows grey background + `"กำลังโหลดแผนที่…"`; buttons show inline spinner + disabled state. `JobStatus` displays state chip + elapsed timer + `attempt n/3` + cancel (never fake `%`).
- **Empty:** Centered `EmptyState({icon, title, body, action})` with `40 px` `--slate-300` icon, no illustrations, and contextual actions (e.g., `"ไม่มีเคสที่รอคุณตรวจ"`).
- **Error:** Inline `ErrorState` with red icon, Thai message, `"ลองใหม่"`, and `mono` error ID; API errors trigger a bottom-right `4 s` `Toast` with a Thai message (never raw stack traces).
- **Insufficient Data & Stale:** `INSUFFICIENT_DATA` is a first-class state (grey hatch + text), never styled as `GREEN`/pass. Stale ML results after boundary edits show an amber info line: `"ผลวิเคราะห์อาจไม่ตรง — ขอบแปลงถูกแก้หลังวิเคราะห์"`.
- **Permissions & Confirmations:** Unauthorized actions are hidden; direct restricted URLs render a 403 view (`"คุณไม่มีสิทธิ์เข้าถึงหน้านี้"`). `ConfirmDialog` uses action verb as title/primary button, states consequences in body, uses destructive red styling only for destructive actions, and requires typing `"RESET"` for demo reset.

## 9. Responsive Breakpoints
- **`≥ 1280` (Desktop primary):** Full multi-column layouts, persistent sidebar, docked map side panels.
- **`1024–1279`:** Map side panels overlay instead of pushing; plot detail stacks to a single column.
- **`768–1023` (Tablet):** Sidebar collapses to `60 px` rail; tables hide low-priority columns (`meta.priority`); drawers expand to `100%` height.
- **`< 768` (Mobile):** Off-canvas drawer nav; KPI strip becomes a `2`-column grid; tables render as stacked rows (`ID + status + 2 key values`); map panels become bottom sheets (`60%` height for side panel); case workspace uses tabs (`หลักฐาน | การตรวจสอบ`).
- **Touch Targets:** Minimum `40 px` on viewports `< 1024`.

## 10. Copy & Formatting Rules
- **Language:** Thai-first with short action verbs (`บันทึก`, `ยกเลิก`, `นำเข้า`, `วิเคราะห์`). Keep English for `Plot ID`, `Model status`, `GREEN`/`AMBER`/`RED`, `Risk`, `Mass balance`, `Traceability`, `Anomaly`, `Forestix`, `NDVI`/`NBR`/`VH`, `CSV`/`GeoJSON`.
- **Tone:** Never use `"ผิดกฎหมาย"` or `"โกง"` in UI copy; use `"ความเสี่ยง"`, `"ความผิดปกติ"`, `"ต้องตรวจสอบ"`.
- **Numbers & Dates:** Thousands separators; `kg` with `0–1` decimals; KPIs in tonnes (`t`) with `1` decimal; percentages with `1` decimal. Display timestamps in `Asia/Bangkok` using ISO-like `2026-12-06` + `14:05` (`mono`) for auditability.

## 11. Anti-Patterns (Reject in Code Review)
- Gradient backgrounds, glassmorphism, neon glows, drop shadows heavier than `shadow-sm` (other than `shadow-lg` on dialogs), or emoji icons.
- "Everything is a card": the KPI strip must be one bordered band with `1 px` `--slate-200` dividers (not 8 floating cards), and lists must be tables (not card grids).
- Using green/amber/red decoratively on buttons, headers, or non-status charts.
- Eyebrow labels, `"01/02/03"` section numbering, marketing copy, lorem ipsum, or fake progress `%`.
- Showing status by colour alone without text label and icon shape.
