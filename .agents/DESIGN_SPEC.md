# DESIGN_SPEC — WoodSense v1

Designer: Claude · Implementer: Codex B · Status: APPROVED v1 (2026-12-06)
Direction: enterprise geospatial intelligence. Calm, dense, exact. Map-first. Thai-first UI with English technical terms.
References studied for *patterns only* (no branding copy): Foundry (object side panels, dense tables), Global Forest Watch (layer panel + legend + alert chips), ArcGIS Dashboards (KPI strip + map + lists), Linear (keyboard, quiet chrome, status icons), Stripe Dashboard (tables, filters, detail drawers), Earth Engine (time-series evidence).

## 0. Anti-patterns (reject in review)
- Gradient backgrounds, glassmorphism, neon glows, drop shadows heavier than `shadow-sm`, emoji icons.
- "Everything is a card": KPI strip is one bordered band with dividers, not 8 floating cards. Lists are tables, not card grids.
- Using green/amber/red for decoration (buttons, headers, charts that are not status).
- Eyebrow labels, "01/02/03" numbering, marketing copy, lorem ipsum, fake progress %.
- Status shown by colour alone (always colour + text label + icon shape).

## 1. Design tokens (CSS variables in `app/globals.css`, Tailwind v4 `@theme`)
### Colour — brand & neutrals
| token | hex | use |
|---|---|---|
| `--forest-900` | #0F2A1F | sidebar bg |
| `--forest-800` | #163A2B | sidebar hover |
| `--forest-700` | #1F4D3A | primary button, active nav indicator, links |
| `--forest-600` | #2A6249 | primary hover |
| `--forest-100` | #E3EDE7 | selected row, primary subtle bg |
| `--slate-900` | #0F172A | primary text |
| `--slate-700` | #334155 | secondary text |
| `--slate-500` | #64748B | muted text, icons |
| `--slate-300` | #CBD5E1 | strong borders |
| `--slate-200` | #E2E8F0 | borders, dividers |
| `--slate-100` | #F1F5F9 | table header bg, hover |
| `--paper` | #F7F7F4 | app background (off-white) |
| `--surface` | #FFFFFF | panels, tables |
### Colour — semantic status (reserved)
| status | fg | bg (chip) | border | map fill (alpha .45) |
|---|---|---|---|---|
| GREEN / LOW / ELIGIBLE / VERIFIED_OK | #1E6B3F | #E6F2EA | #A7D3B6 | #2F8F57 |
| AMBER / MEDIUM / PENDING | #8A5A00 | #FBF1DC | #EBCB85 | #D69E2E |
| RED / HIGH / CRITICAL / NOT_ELIGIBLE | #A31F16 | #FBE7E5 | #EFB1AA | #C2362B |
| INSUFFICIENT_DATA / NO_RESULT | #475569 | #EEF1F4 | #CBD5E1 | #94A3B8 + diagonal hatch pattern |
| Info (neutral system msg) | #1D4E89 | #E7EFF8 | #B6CCE6 | — |
Overlap area on map: #7C3AED fill .35 + 2px dashed outline (purple is reserved for "overlap" only).
Icons per status (lucide): GREEN `circle-check`, AMBER `triangle-alert`, RED `octagon-alert`, INSUFFICIENT `circle-dashed`, MOCK badge `flask-conical`.

### Typography
- UI: **IBM Plex Sans Thai** (400/500/600) via next/font, fallback `"Noto Sans Thai", system-ui`. Numbers & IDs: **IBM Plex Mono** 400/500, `font-variant-numeric: tabular-nums`.
- Scale (px / line-height): `display` 28/36 600 (page KPIs only) · `h1` 22/30 600 (page title) · `h2` 17/26 600 (section) · `h3` 15/22 600 · `body` 14/22 400 · `small` 13/20 · `caption` 12/18 500 (table header, labels, uppercase NOT used for Thai) · `mono` 13/20.
- Thai line-height never below 1.5. No letter-spacing on Thai.

### Spacing, radius, elevation
- 4-px grid: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- Page padding 24 (desktop) / 16 (tablet) / 12 (mobile). Section gap 24. Table cell padding 8×12.
- Radius: 6 (inputs, buttons, chips 999), 8 (panels, dialogs). No 16+ radii.
- Elevation: borders first. `shadow-sm` only on popovers/dropdowns/drawers; dialogs `shadow-lg`.
- Density: table row 36 px (compact toggle 32). Input/button height 32 (sm 28, lg 40).

### Icons
lucide-react only, 16 px in tables/buttons, 18 px in nav, stroke 1.75, colour inherits text. Icon-only buttons need `aria-label` + tooltip.

## 2. Application shell
```
┌────────┬──────────────────────────────────────────────────────────────┐
│ Woods. │ [≡] Page title            ฤดูกาล ▾ 2025/26  ⌕ ค้นหา ⌘K   ⓘDEMO  ◐ user ▾│  topbar 52px, white, bottom border
│ ────── ├──────────────────────────────────────────────────────────────┤
│ ภาพรวม  │  DEMO banner (thin 28px, info bg): "ข้อมูลสาธิต — แปลงจาก Forestix train set + ข้อมูลจำลอง ไม่ใช่ข้อมูลธุรกิจจริง" [รายละเอียด] │
│ แผนที่   │                                                              │
│ ตรวจแปลง │                    content (max-width none; tables full)      │
│ ธุรกรรม  │                                                              │
│ โควตา&MB │                                                              │
│ Trace   │                                                              │
│ Anomaly │                                                              │
│ คิวตรวจ ③│                                                              │
│ ────── │                                                              │
│ ข้อมูล    │                                                              │
│ รายงาน   │                                                              │
│ ตั้งค่า   │                                                              │
│ v0.1·sha│                                                              │
└────────┴──────────────────────────────────────────────────────────────┘
```
- Sidebar 232 px, `--forest-900`, text #D6E4DC, active item: white text + 3 px left bar `--forest-600`… (use #7FB59A for bar contrast). Collapses to 60 px icon rail (persist in localStorage). Mobile (<768): off-canvas drawer from ≡.
- Nav labels (Thai, with English hint as `title`): ภาพรวม (Overview) · แผนที่ติดตาม (Monitoring) · ตรวจสอบแปลง (Plots) · ธุรกรรม (Transactions) · โควตา & Mass Balance · Traceability · ศูนย์ Anomaly · คิวตรวจสอบ (Review) [count badge of my open cases] · จัดการข้อมูล (Data) · รายงาน & Audit · ตั้งค่า (Settings, admin only).
- Season selector is global (URL param `?season=`), affects KPIs/quota/ledger.
- ⌘K command palette: jump to plot/farmer/transaction/case by ID or name, and to pages.
- Footer of sidebar: version + git sha + data mode (OFFLINE/MOCK).

## 3. Global components (shadcn/ui based, restyled with tokens)
- `StatusChip({kind, value})` kinds: model, final, eligibility, risk, investigation, job, txn. Always icon + Thai label + (English code in tooltip). Sizes sm/md.
- `ProvenanceBadge` FORESTIX_TRAIN ("Forestix train") / SYNTHETIC ("จำลอง") / MOCK ("Mock model", flask icon) / USER ("นำเข้าโดยผู้ใช้").
- `KpiStrip` one bordered row, cells divided by 1 px `--slate-200`; each cell: caption label, value (display mono), delta/sub-caption, whole cell is a link (drill-down) with hover bg `--slate-100` and `→` on hover.
- `DataTable` (TanStack Table): sticky header (`--slate-100`, caption style), sortable columns (icon), column visibility menu, row selection checkbox when bulk actions exist, server-side pagination 50/page, numeric columns right-aligned mono, empty/error/loading states built-in, row click opens detail (drawer or page). Filter bar above: search input + filter chips (`+ ตัวกรอง`) + saved views later. Export CSV button right.
- `DetailDrawer` right side 480 px (desktop) / full screen (mobile) with header (ID mono + chips), tabs, footer actions.
- `SectionHeader` h2 + optional actions right; no decorative icons.
- `KeyValueGrid` 2-col label/value (label caption slate-500 140 px).
- `ReasonList` risk/anomaly reasons: code (mono chip) + Thai explanation + points + link to evidence.
- `Timeline` audit/history vertical list: time (mono), actor, action, diff toggle.
- `ConfirmDialog` (see §8). `Toast` bottom-right, 4 s, undo where safe.
- `EmptyState({icon, title, body, action})` centered in container, 40 px icon slate-300, no illustrations.
- `ErrorState` same layout, red icon, message + "ลองใหม่" + error id (mono) for support.
- `Skeleton` rows/blocks matching final layout (no spinners for page loads; spinner only inside buttons).
- `JobStatus` state chip + elapsed timer + attempt n/3 + cancel; never %.
- `FileDropzone` dashed border slate-300, accepts list, size limit text, template download link.

## 4. Page wireframes & content
Desktop 1440 reference. All pages: h1 + one-line description (13 px slate-500) + primary action right.

### P1 ภาพรวม (Overview) `/`
```
h1 ภาพรวม · ฤดูกาล 2025/26                                    [Run detection] [Export]
┌ KPI strip ─────────────────────────────────────────────────────────────────────────────┐
│ แปลงทั้งหมด 200 │ GREEN 64 │ AMBER 71 │ RED 22 │ ข้อมูลไม่พอ 43 │ รับซื้อ 1,234.5 t │ เกินโควตา 18.2 t │ Anomaly 57 │ รอตรวจ 31 │
└────────────────────────────────────────────────────────────────────────────────────────┘
┌ Map (60%) ─────────────────────────────┐┌ Priority cases (40%) ─────────────────────┐
│ plots coloured by model_status;         ││ table: severity · case · plot · reason ·   │
│ toggle "สีตาม: Model | Risk | Final"     ││ age · assignee   (top 10 by priority)     │
│ click plot → mini popup → open           ││ [ดูทั้งหมด →]                               │
└─────────────────────────────────────────┘└───────────────────────────────────────────┘
┌ Risk distribution (stacked bar by district: LOW/MED/HIGH/INSUF) ┐┌ Recent activity (audit feed 15) ┐
```
Every KPI links to filtered list (e.g. GREEN → `/plots?model_status=GREEN`; เกินโควตา → `/quota?filter=over`).

### P2 แผนที่ติดตาม (Geospatial Monitoring) `/map` — hero page
Full-bleed map under topbar (no page padding).
```
┌ Layers panel 280 (left, collapsible) ┐                           ┌ Plot side panel 400 (right, on select) ┐
│ ⌕ ค้นหา Plot ID / เกษตรกร           │      MAP                   │ PLOT-… chips(model/final/risk)         │
│ Basemap: ◉ แผนที่ ○ ดาวเทียม (EOX)   │                            │ KeyValue: area, district, farmer       │
│ Layers ☑ แปลง (by Model▾)           │                            │ ML: class/conf/break/sensor/persist    │
│        ☑ พื้นที่ทับซ้อน               │                            │ Quota bar                              │
│        ☐ ขอบเขตอำเภอ (if data)        │                            │ Evidence thumbnail → open              │
│ Filters: status, district, provenance │                            │ [เปิดหน้าแปลง] [Zoom] [แก้ขอบ] [วิเคราะห์ใหม่] │
│ Legend (always visible bottom-left)   │                            └────────────────────────────────────────┘
│ Tools: [✎ วาดแปลง] [⤒ อัปโหลด GeoJSON] │   top-right: zoom, compass, fit-all, measure
```
- Draw: terra-draw polygon mode → on finish opens "ลงทะเบียนแปลงใหม่" dialog (farmer select, season, name) → validates (kinks, bounds, area) → saves plot + version 1 → shows overlap warnings computed server-side → offers "วิเคราะห์ด้วย Forestix" (creates job).
- Edit: select plot → "แก้ขอบแปลง" → vertex editing → Save requires reason text → new plot_version, re-run overlap, mark ML result stale ("ขอบแปลงเปลี่ยนหลังวิเคราะห์ล่าสุด").
- Upload GeoJSON: dialog with dropzone → preview features on map in blue outline + validation table (per feature ok/error) → confirm import (import_job).
- Overlap layer: intersection polygons purple hatched; hover tooltip "ทับ PLOT-A ↔ PLOT-B 1.2 ไร่ (14.3%)".
- Search: fuzzy by plot id / farmer name → flyTo + select. URL sync `?plot=ID&z=..&c=..`.
- Clustering not needed (200 plots) but render via GeoJSON source + fill/line layers (not DOM markers). Hit-testing via `queryRenderedFeatures`.
- Small plots (<3 rai) get a minimum-size centroid dot at low zoom so they remain clickable.

### P3 ตรวจสอบแปลง `/plots` (list) and `/plots/[id]` (detail)
List: DataTable columns: Plot ID (mono) · เกษตรกร · อำเภอ · พื้นที่ (ไร่) · Model · Final · สิทธิ์รับซื้อ · Risk · Quota ใช้ไป % (inline bar) · วิเคราะห์ล่าสุด · Provenance. Filters for each status. Bulk: "วิเคราะห์ใหม่", "ส่งเข้าคิวตรวจ".
Detail layout (2 columns, 8/4 grid):
```
header: PLOT-G2-MC-002  [Model AMBER][Final PENDING][สิทธิ์ PENDING_REVIEW][Risk MEDIUM]  [วิเคราะห์ใหม่][ส่งตรวจ][⋯]
status explainer line: "Model = ผลโมเดล · Final = ผลตัดสินโดยคน · สิทธิ์รับซื้อ = นโยบายโรงงาน" (info tooltip)
LEFT                                                      RIGHT
┌ Map (plot + neighbours + overlaps) 320px ┐              ┌ Identity: Plot ID, Farmer ID→link, location (district, lat/lng centroid), area (rai), cutoff date, provenance ┐
┌ Tabs: Satellite evidence | Before/After | History ┐     ┌ Model result (Forestix): class, confidence (bar), prob forest, pure pixels, small plot, break date, ΔNDVI ΔNBR ΔVH (signed, mono), trigger sensor, persistence ✓/✗, model status, adapter mode + model version + analyzed_at ┐
│ Evidence SVG (img, zoom on click, download) │           ┌ Yield & quota: cap, approved, cumulative sales, remaining, utilisation bar (threshold marks 90/100%) ┐
│ Before/After: 2018 vs latest EOX mosaics side-by-side slider, label "ภาพบริบท"; or EmptyState "ไม่มีภาพดาวเทียมก่อน–หลังที่ยืนยันได้สำหรับแปลงนี้" │
│ History: ML results (table, newest first), plot versions (diff), decisions │
└ Linked: transactions (10 latest) · anomaly cases · investigation │      ┌ Risk: level + score + ReasonList ┐
```
- If no ML result: model block shows EmptyState "ยังไม่มีผลวิเคราะห์ — สถานะเป็น ข้อมูลไม่พอ" + [วิเคราะห์].
- Running job shows JobStatus inline.

### P4 ธุรกรรม `/transactions`
Toolbar: search (txn id / external ref / supplier / plot) · filters (type, status, supplier, season, date range, duplicate flag) · [+ สร้างธุรกรรม] [นำเข้า CSV] [Export CSV].
Columns: Txn ID · วันที่ · ประเภท · ผู้ขาย/ผู้รับ · แปลงต้นทาง · ล็อต · น้ำหนัก (kg) · ความชื้น % · Ext. Ref · สถานะ (duplicate chip) .
Row → drawer: details, document hash (mono, copy), related lot path link, history (cancel/return/adjust chain), duplicate panel ("อาจซ้ำกับ TXN-… เหตุผล: hash ตรงกัน / ref ซ้ำ") with actions [ยืนยันว่าไม่ซ้ำ] [ทำเครื่องหมายซ้ำ] (reviewer+).
Create form (dialog, 2 col): type, date-time, supplier, counterparty, source plot (combobox shows plot status + remaining quota live), lot, vehicle, weight, moisture, external ref, doc number. Live warnings before submit: "เกินโควตาคงเหลือ 1,240 kg", "แปลงยังไม่ผ่านการยืนยันสิทธิ์รับซื้อ", "Ext. Ref ซ้ำ". Submit still allowed (records + flags) unless policy blocks; warning requires checkbox "รับทราบคำเตือน".
Cancel/Return/Adjust: from drawer, each needs reason; creates linked transaction, never edits original.

### P5 โควตา & Mass Balance `/quota`
Tabs: **โควตาแปลง** | **Mass balance** | **การแจ้งเตือน**
- Quota tab: KPI strip (Approved quota total, Sales, Remaining, Over-quota plots). Table: Plot · Eligibility · Area · Cap · Approved · Sales · Returns · Remaining · Utilisation bar (green<90, amber 90–100, red>100 — status semantics OK here) .
- Mass balance tab: level selector Plot | Supplier | Lot | Season. Table: Holder · Opening · Verified in · Out · Losses · Adjustments · Available (computed) · Variance · Status. Row → ledger drawer (chronological entries with running balance). Formula shown in a caption under the tab: "Available = Opening + Verified In − Out − Documented Losses + Valid Adjustments".
- Alerts tab: over-quota & mass-balance violations list linking to anomaly cases.
- Chart: per-supplier in vs out bar (ECharts), neutral slate/forest colours, red only for violation markers.

### P6 Traceability `/trace`
```
search lot / txn / plot / factory intake  [Mode: Mass balance ▾]   note chip: "Mass-balance traceability — ไม่ใช่การยืนยันแหล่งที่มาทางกายภาพรายเมล็ด"
┌ Graph canvas (xyflow, left→right swimlanes: Plot → Farmer → Collector → Silo → Truck → Factory) ┐  ┌ Node detail 360 ┐
│ nodes: compact 200×56, icon + ID mono + status chip; edges labelled kg; merge/split shown as fan-in/out │  │ attribution table: source plots with kg & % share │
└──────────────────────────────────────────────────────────────────────────────────────────────┘  └─────────────────┘
```
- Backward trace from factory intake/lot → all contributing plots with proportional kg; forward trace from plot.
- Broken links (lot with no parent or purchase w/o source plot) rendered as dashed red edge to a "ไม่ทราบที่มา" node → MISSING_TRACEABILITY.
- Fallback table view (accessibility + mobile): indented tree.

### P7 ศูนย์ Anomaly `/anomalies`
Left filter column (type with counts, severity, status, season, district) · main table: Severity · Type · Reason code (mono) · Explanation (truncated) · Entities (chips) · Detected · Status · Case/Investigation link. Row → drawer with full explanation, evidence list (links to plot map, txn, ledger, SVG), related entities, [สร้างการตรวจสอบ] [ปิดเป็น false positive (needs reason)] . Identity/GPS type shows EXPERIMENTAL badge.

### P8 คิวตรวจสอบ `/review` and `/review/[caseId]`
Queue: tabs ของฉัน | ยังไม่มอบหมาย | ทั้งหมด | ปิดแล้ว. Columns: Priority (score) · Case ID · Plot/Entity · Type · Model status · Risk · SLA age · Assignee · Status. Bulk assign (compliance+). Sort default priority desc then age.
Case workspace (3-zone):
```
header: CASE-0042 · DEFORESTATION_RISK · HIGH · status IN_INVESTIGATION · assignee ▾ · SLA 3d
LEFT 7/12: tabs  หลักฐาน | ธุรกรรม | ประวัติแปลง | Audit
   หลักฐาน: map (plot+overlaps) · Forestix evidence SVG · before/after (or empty state) · model result block (read-only, labelled "ผลโมเดล (ไม่ถูกแก้ไข)")
RIGHT 5/12: Investigation panel
   Steps (stepper, not cards): 1 คัดกรอง → 2 ขอข้อมูล/ลงพื้นที่ → 3 สรุปผล → 4 ปิดเคส
   Notes thread (markdown-lite, author, time) + attachments (pdf/jpg/png ≤5 MB)
   Actions: [ขอข้อมูลเพิ่ม] [ส่งลงพื้นที่] (form: date, officer, findings, GPS optional, photos)
   Decision form: ผลตัดสิน ◉ ผ่าน (VERIFIED_OK) ○ ไม่ผ่าน (NOT_ELIGIBLE) ○ ข้อมูลไม่พอ ; eligibility effect preview; reason (required, ≥20 chars); evidence refs (≥1 required); [บันทึกผลตัดสิน] → ConfirmDialog → (if policy two-person) status DECIDED awaiting approver; approver (COMPLIANCE_OFFICER/ADMIN, ≠ decider) [อนุมัติ]/[ส่งกลับ]
   Appeal: on decided/closed cases → [ยื่นอุทธรณ์] (reason, attachments) → APPEALED → re-review by different reviewer
   Close: requires decision approved; writes audit; "feedback to model" checkbox stores label for future training export (CSV).
```
Model result vs human decision always displayed side by side: "ผลโมเดล: RED (Forestix OFFLINE, 2026-11-28)" | "ผลตัดสินโดยคน: ผ่าน — โดย reviewer@… อนุมัติโดย …".

### P9 จัดการข้อมูล `/data`
Sub-nav tabs: เกษตรกร · แปลง · ผู้ค้า (suppliers) · รถขนส่ง · ฤดูกาล · ธุรกรรม · ล็อต · รับเข้าโรงงาน · ประวัติการนำเข้า.
Each tab: DataTable + [+ เพิ่ม] (form dialog) + [นำเข้า] + [ดาวน์โหลด template].
Import wizard (dialog, 4 steps): 1 เลือกไฟล์ (CSV/GeoJSON, template link) → 2 ตรวจ schema (column mapping auto, errors listed) → 3 Preview (first 50 rows, valid/invalid counts, row errors downloadable CSV) → 4 ยืนยันนำเข้า (creates import_job, shows result summary). Forestix offline import (predictions.json/csv + SVG zip) lives here too: "นำเข้าผล Forestix".

### P10 รายงาน & Audit `/reports`
Tabs: รายงาน | Audit trail | Validation.
- รายงาน: list of report types (Plot Verification, Anomaly, Supplier Risk, Mass Balance, Investigation) each row: description, parameters (season, supplier/plot), [ดูก่อนพิมพ์] (opens `/reports/print/...` print CSS A4, header with org, generated at, filters, data provenance footer "ข้อมูลสาธิต") [CSV].
- Audit trail: DataTable (time, actor, role, action, entity, summary) filter by actor/entity/action/date; row expands JSON diff (before/after) in mono; export CSV. No delete/edit actions anywhere.
- Validation: latest run of product validation (per anomaly type: TP/FP/FN, precision, recall, pass/fail vs target .70/.80), run time, git sha, dataset description; [รันใหม่] (admin). Separate box "ผล Forestix ML (รายงานโดยทีม Forestix, ไม่ได้รันซ้ำในระบบนี้)" with blind test numbers and link to tag.

### P11 ตั้งค่า `/settings` (ADMIN; COMPLIANCE read-only for policies)
Left sub-nav: ผู้ใช้ · บทบาท & สิทธิ์ · องค์กร · นโยบาย (cutoff date, yield cap kg/rai, block over-quota, mass-balance tolerance, two-person approval) · Risk thresholds (rules table editable: code, points, enabled; level cutoffs) · ML connection (mode MOCK/OFFLINE/LIVE, API URL, key (write-only), [ทดสอบการเชื่อมต่อ] shows real health result, warning text for LIVE "ยังไม่ได้ทดสอบกับ endpoint จริง") · การแจ้งเตือน (in-app prefs per type; email = "ยังไม่รองรับ" disabled) · Demo data ([รีเซ็ตข้อมูลสาธิต] danger zone).
Policy edit: form → diff preview → reason required → save creates new version (v n+1) with effective date; version history table; recalculation prompt ("คำนวณโควตาใหม่ตามนโยบาย v4?").

### Login `/login`
Split: left 40% forest-900 panel with product name "WoodSense" (wordmark text, Plex Sans 600), one sentence "ตรวจสอบแหล่งที่มาข้าวโพดเลี้ยงสัตว์ ด้วยหลักฐานเชิงพื้นที่" + small demo notice; right form (email, password, [เข้าสู่ระบบ]); below: "บัญชีสาธิต" table listing roles + emails (password shown only if DEMO_SHOW_PASSWORD=true env) with click-to-fill. No signup.

## 5. Map interaction spec
- Library MapLibre GL JS. Initial view: fit Nan plots bbox, padding 48. Min zoom 6, max 19.
- Basemaps: (a) OpenFreeMap positron (`https://tiles.openfreemap.org/styles/positron`) default; (b) Satellite: EOX s2cloudless-2020 WMTS raster (`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg`) attribution "Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)". If tiles fail, toast + fallback to (a).
- Plot fill by active colour mode, opacity .45, outline 1.5 px darker status fg; selected: outline 3 px #0F172A + fill .6; hover: outline 2 px. Insufficient: hatch via fill-pattern image.
- Legend bottom-left, always matches active mode, includes overlap + selected.
- Keyboard: `Esc` deselect/close panel, `/` focus search, `F` fit all, `+/-` zoom.
- Performance: GeoJSON source with `promoteId: 'id'`, feature-state for hover/selected; no React re-render per hover.
- Mobile: layers panel becomes bottom sheet; side panel becomes bottom sheet 60% height.

## 6. Charts
ECharts with custom theme: font Plex Sans Thai 12, axis slate-500, gridlines slate-200 dashed horizontal only, no 3D, no pie charts > 4 slices (use bars), max 5 series. Status charts use status palette; non-status series use forest-700, slate-500, #8DA399, #C9B78F. Titles in h3 above chart, not inside canvas. Tooltips mono numbers with units (kg, t, %).

## 7. Responsive breakpoints
- ≥1280 desktop (primary): full layouts above.
- 1024–1279: side panels overlay map instead of pushing; plot detail single column with right column below.
- 768–1023 tablet: sidebar collapsed rail; tables hide low-priority columns (column `meta.priority`), drawers full-height 100%.
- <768 mobile: drawer nav, KPI strip becomes 2-col grid, tables → stacked rows (ID + status + 2 key values), map bottom sheets, case workspace tabs (หลักฐาน | การตรวจสอบ).
Touch targets ≥ 40 px on <1024.

## 8. States
- Loading: skeletons that mirror layout; map shows grey bg + "กำลังโหลดแผนที่…" caption; buttons show inline spinner + disabled.
- Empty: e.g. Review queue "ไม่มีเคสที่รอคุณตรวจ" + link "ดูเคสยังไม่มอบหมาย"; Transactions "ยังไม่มีธุรกรรมในฤดูกาลนี้" + [นำเข้า CSV].
- Error: inline ErrorState with error id; API errors → toast with Thai message, never raw stack.
- Insufficient data is a first-class state (grey hatch + text), never rendered as GREEN/pass.
- Stale: "ผลวิเคราะห์อาจไม่ตรง — ขอบแปลงถูกแก้หลังวิเคราะห์" amber info line.
- Permission: hidden actions for roles without rights; direct URL → 403 page "คุณไม่มีสิทธิ์เข้าถึงหน้านี้".
- Confirmation dialogs (title = action, body = consequence, primary button verb = action, destructive red only for destructive): ลบ/ยกเลิกธุรกรรม, บันทึกผลตัดสิน, อนุมัติ, เปลี่ยนนโยบาย, รีเซ็ตข้อมูลสาธิต (type "RESET" to confirm), เปลี่ยนโหมด ML.

## 9. Roles & permissions (server-enforced)
| capability | ADMIN | COMPLIANCE_OFFICER | REVIEWER | FACTORY | AGGREGATOR | COLLECTOR | VIEWER |
|---|---|---|---|---|---|---|---|
| view all pages (org) | ✓ | ✓ | ✓ | ✓ (no settings) | own network | own supplier | ✓ read |
| create/edit plots, draw, upload GeoJSON | ✓ | ✓ | – | – | – | ✓ own farmers | – |
| run ML analysis / detection | ✓ | ✓ | ✓ | – | – | – | – |
| create/import transactions | ✓ | ✓ | – | ✓ intake | ✓ own | ✓ own | – |
| cancel/return/adjust txn | ✓ | ✓ | – | ✓ own | ✓ own | ✓ own | – |
| assign cases | ✓ | ✓ | – | – | – | – | – |
| investigate, notes, request info | ✓ | ✓ | ✓ | – | – | – | – |
| record decision | ✓ | ✓ | ✓ | – | – | – | – |
| approve decision | ✓ | ✓ (≠ decider) | – | – | – | – | – |
| file appeal | ✓ | ✓ | – | – | ✓ | ✓ | – |
| reports/export | ✓ | ✓ | ✓ | ✓ | own | own | ✓ |
| settings/policies/users | ✓ | read policies | – | – | – | – | – |

## 10. Key user flows (acceptance-tested in e2e)
F1 Import→verify: Data → นำเข้า GeoJSON → preview → import → plots appear on map → select → วิเคราะห์ (OFFLINE) → job COMPLETED → model status + evidence visible.
F2 Draw plot overlapping existing → overlap warning + purple area → anomaly POLYGON_OVERLAP created.
F3 Transaction over quota → warning → submit with acknowledgement → quota bar >100% red → YIELD_MISMATCH case.
F4 Duplicate CSV row (same doc hash) → SUSPECTED_DUPLICATE + DUPLICATE_TRANSACTION case.
F5 Reviewer: queue → open case → note + attachment → decision NOT_ELIGIBLE → compliance approves → plot final = NOT_ELIGIBLE, eligibility NOT_ELIGIBLE, approved quota 0, model result unchanged → audit shows all steps → appeal path works.
F6 Reports → Investigation report print view + CSV export.
F7 Trace factory intake back to plots with kg shares; missing link shown.

## 11. Copy rules
Thai-first, short verbs on buttons (บันทึก, ยกเลิก, นำเข้า, วิเคราะห์). Keep English for: Plot ID, Model status, GREEN/AMBER/RED, Risk, Mass balance, Traceability, Anomaly, Forestix, NDVI/NBR/VH, CSV/GeoJSON. Numbers: thousands separators, kg with 0–1 decimals, tonnes (t) on KPIs with 1 decimal, percentages 1 decimal. Dates: `6 ธ.ค. 2569` in UI? → **Use ISO-like `2026-12-06` + time `14:05`** for auditability (mono). Never say "ผิดกฎหมาย", "โกง" in UI; use "ความเสี่ยง", "ความผิดปกติ", "ต้องตรวจสอบ".
