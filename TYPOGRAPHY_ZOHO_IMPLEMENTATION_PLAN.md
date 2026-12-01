# Zoho UI Typography & Type Scale Implementation Plan

## 1. Goal & Scope
Standardize all **42** React components in `frontend/src/` onto a compact, high-density SaaS type scale modeled on Zoho People / CRM / Desk, while:
1. **Preserving `.font-maiandra` (`public/fonts/MAIAN.TTF`) strictly on the brand wordmark** (`frontend/src/components/Logo.jsx`).
2. **Self-hosting SIL Open Font License (`OFL-1.1`) Zoho-replica fonts locally in `public/fonts/`** (`Plus Jakarta Sans` or `Inter` for geometric-humanist sans UI + `JetBrains Mono` for IDs, timestamps, payroll KES figures, and code) instead of relying on Google Fonts CDN or bundling proprietary Zoho Puvi binaries.
3. **Establishing a strict `14px` root body base** with a 7-tier token system and `400` / `500` / `600` weight discipline across every module.

---

## 2. Current Codebase Audit Baseline

### Configuration & Font Loading Gaps
- **`tailwind.config.js`**: Defines `fontFamily.sans` (`Inter`) and `fontFamily.maiandra`, but lacks `fontFamily.mono` (causing all **171** `font-mono` usages to fall back to OS default monospace) and defines no semantic typography scale tokens.
- **`frontend/src/styles/index.css`**:
  - Line 1 duplicates the Google Fonts `@import` already present in `public/index.html` line 10.
  - `body` (lines 26–34) does not set `font-size: 14px` or `line-height: 1.45`.
  - No base rules enforce `tabular-nums` on financial figures, dates, hours, or IDs (**0** occurrences of `tabular-nums` in `frontend/src/`).
- **`public/index.html`**: Loads `Inter` (`300..800`) and `JetBrains Mono` (`400..600`) externally from `fonts.googleapis.com`.

### Measured Distribution Across 42 JSX Files
- **21 ad-hoc font sizes**: `text-xs` (`667`), `text-[11px]` (`517`), `text-[10px]` (`203`), `text-sm` (`130`), `text-lg` (`18`), `text-base` (`14`), `text-[10.5px]` (`14`), `text-2xl` (`11`), `text-xl` (`11`), `text-[14px]` (`7`), `text-[12.5px]` (`6`), `text-[13px]` (`5`), `text-[9px]` (`4`), `text-[12px]` (`4`), `text-[23px]` (`3`), `text-[15px]` (`2`), plus `11.5px`, `13.5px`, `15.5px`, `16px`, and `18px` (`1` each).
- **221 sub-11px occurrences (`9px`–`10.5px`)**: Concentrated in `WorkforceDirectoryView.jsx` (`27`), `Header.jsx` (`16`), `MyWorkspaceView.jsx` (`15`), `PerformanceParityPanels.jsx` (`12`), `TravelExpenseView.jsx` (`11`), `TasksChecklistsView.jsx` (`10`), `EmployeeEngagementView.jsx` (`10`), and `GovernanceView.jsx` (`10`).
- **279 overly heavy font weights** (`font-bold`: `272`, `font-black`: `6`, `font-extrabold`: `1`): Concentrated in `AttendanceView.jsx` (`31`), `MyWorkspaceView.jsx` (`26`), `OperationsApprovalsView.jsx` (`20`), `ReportsView.jsx` (`19`), `TimeTrackerView.jsx` (`16`), `WorkforceDirectoryView.jsx` (`14`), and `PayslipModal.jsx` (`12`).
- **Root `text-xs` (`12px`) container wrappers**: Views such as `FilesView.jsx` wrap the entire module in `text-xs`, forcing body copy, inputs, and table rows down to `12px`.

---

## 3. Target Typography Specification & Tokens

| UI Role | Tailwind Token | Size (`px / rem`) | Weight | Line Height | Target Usage |
|---|---|---|---|---|---|
| **Page / Module Title** | `text-ui-title` | `22px` (`1.375rem`) | `600` (`font-semibold`) | `1.3` | Main module `h1` (e.g., *Leave Tracker*, *Employee Directory*, *Files*) |
| **Section / Card Header** | `text-ui-card` | `16px` (`1rem`) | `600` (`font-semibold`) | `1.35` | Dashboard widgets, modal `h2`/`h3`, right-side drawer titles |
| **Subheading / Group Title** | `text-ui-sub` | `14px`–`15px` (`0.875rem`–`0.9375rem`) | `600` (`font-semibold`) | `1.4` | Card subtitles, active tab labels, form section dividers |
| **Primary Body / Table Data** | `text-ui-body` / `text-ui-data` | `14px` body (`0.875rem`), `13px` table/control (`0.8125rem`) | `400` (`font-normal`) | `1.45`–`1.5` | Standard text, `<td>` cells, inputs, `<select>`, `<textarea>` |
| **Table Column Headers** | `text-ui-th` | `12px` (`0.75rem`) | `600` (`font-semibold`) | `1.3` | `<thead> th` (+ `tracking-[0.02em]`) |
| **Form Labels & Secondary UI** | `text-ui-label` | `12.5px`–`13px` (`0.78125rem`–`0.8125rem`) | `500` (`font-medium`) | `1.4` | Input `<label>`s, sidebar nav links, breadcrumbs, secondary buttons |
| **Metadata / Helper / Badges** | `text-ui-meta` | `11px`–`12px` (`0.6875rem`–`0.75rem`) | `400`–`500` | `1.3` | Timestamps, status pills (`APPROVED`, `PENDING`), helper text, footnotes |

**Brand Wordmark Exception**: Keep `.font-maiandra` (`Maiandra GD`) exclusively on `frontend/src/components/Logo.jsx`.

---

## 4. Step-by-Step Implementation Instructions

### Phase 1: Self-Host Open-Source Zoho Replica Fonts & Configure Tokens

#### Step 1.1 — Download & Self-Host Font Files into `public/fonts/`
Download SIL Open Font License (`OFL-1.1`) `.woff2` files into `public/fonts/` (alongside `public/fonts/MAIAN.TTF`):
- **Sans (`Plus Jakarta Sans` or `Inter`, weights `400`, `500`, `600`)** via `@fontsource/plus-jakarta-sans` (or `@fontsource/inter`):
  - `public/fonts/plus-jakarta-sans-latin-400-normal.woff2` (or `inter-latin-400-normal.woff2`)
  - `public/fonts/plus-jakarta-sans-latin-500-normal.woff2`
  - `public/fonts/plus-jakarta-sans-latin-600-normal.woff2`
- **Monospace (`JetBrains Mono`, weights `400`, `500`, `600`)** via `@fontsource/jetbrains-mono`:
  - `public/fonts/jetbrains-mono-latin-400-normal.woff2`
  - `public/fonts/jetbrains-mono-latin-500-normal.woff2`
  - `public/fonts/jetbrains-mono-latin-600-normal.woff2`

> Verification: Ensure `Dockerfile` copies `./public` cleanly (already configured on line 18 & 38 of `Dockerfile`, so files in `public/fonts/` are served at `/fonts/<file>.woff2`).

#### Step 1.2 — Update `public/index.html`
- Remove external `<link rel="preconnect" href="https://fonts.googleapis.com">`, `fonts.gstatic.com`, and the `fonts.googleapis.com/css2?...` stylesheet once `.woff2` files are self-hosted in `public/fonts/` (add `<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/...">` for the 400/500/600 weights to eliminate FOIT/FOUT).
- Keep `src/app.ts` `helmet` `fontSrc: ["'self'", 'data:']` aligned with self-hosted assets.

#### Step 1.3 — Update `frontend/src/styles/index.css`
1. Remove the duplicate line 1 `@import url('https://fonts.googleapis.com/...')`.
2. Keep `@font-face` for `'Maiandra GD'` (`/fonts/MAIAN.TTF`) and `.font-maiandra`.
3. Add `@font-face` declarations for weights `400`, `500`, and `600` of the chosen sans font (`'Plus Jakarta Sans'` or `'Inter'`) and `'JetBrains Mono'` pointing to `/fonts/*.woff2` with `font-display: swap;`.
4. Set `@layer base` defaults:
   - `html { font-size: 16px; }`
   - `body { font-family: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.45; font-weight: 400; }`
   - `table thead th { font-size: 0.75rem; line-height: 1.3; font-weight: 600; letter-spacing: 0.02em; }`
   - `table tbody td { font-size: 0.8125rem; line-height: 1.45; font-weight: 400; font-variant-numeric: tabular-nums; }`
   - `input, select, textarea { font-size: 0.875rem; line-height: 1.45; font-weight: 400; }`
   - `.font-mono { font-variant-numeric: tabular-nums; }`

#### Step 1.4 — Update `tailwind.config.js`
Extend `theme.extend` with:
- `fontFamily`:
  - `sans: ['"Plus Jakarta Sans"', '"Inter"', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif']` (order matching your chosen sans)
  - `mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']`
  - `maiandra: ['"Maiandra GD"', 'sans-serif']`
- `fontSize`:
  - `'ui-title': ['1.375rem', { lineHeight: '1.3', fontWeight: '600' }]` (`22px`)
  - `'ui-card': ['1rem', { lineHeight: '1.35', fontWeight: '600' }]` (`16px`)
  - `'ui-sub': ['0.9375rem', { lineHeight: '1.4', fontWeight: '600' }]` (`15px`)
  - `'ui-body': ['0.875rem', { lineHeight: '1.45', fontWeight: '400' }]` (`14px`)
  - `'ui-data': ['0.8125rem', { lineHeight: '1.45', fontWeight: '400' }]` (`13px`)
  - `'ui-th': ['0.75rem', { lineHeight: '1.3', fontWeight: '600', letterSpacing: '0.02em' }]` (`12px`)
  - `'ui-label': ['0.8125rem', { lineHeight: '1.4', fontWeight: '500' }]` (`13px`)
  - `'ui-meta': ['0.75rem', { lineHeight: '1.3', fontWeight: '400' }]` (`12px`)

---

### Phase 2: Migrate Global Shell & Shared Modals

1. **`frontend/src/components/Logo.jsx`**: Keep `.font-maiandra` untouched on the firm wordmark; ensure no unintended weight override conflicts.
2. **`frontend/src/components/Sidebar.jsx`**:
   - Convert icon captions from `text-[10px]` to `text-[11px] leading-[1.3] font-medium`.
   - Convert drawer/flyout labels to `text-ui-label` (`13px`, weight `500`).
3. **`frontend/src/components/Header.jsx`**:
   - Top module context tabs: `text-[14px] font-semibold` (active) / `text-[13px] font-medium` (inactive).
   - Search / Quick Add group headings: `text-[11px] font-semibold tracking-wider` (eliminate all `text-[10px]` + `font-bold`).
   - Notifications drawer header: `text-ui-card` (`16px font-semibold`); items: `13px` body + `11px` timestamps.
4. **`frontend/src/components/BottomUtilityDock.jsx` & `Toast.jsx`**:
   - Upgrade dock drawer headings (`HR Help & Support Center`, `My Pins & Quick Notes`, `Firm Directory & Contacts`, `Team Wall & Direct Pings`) from `text-xs font-bold` to `text-ui-card` (`16px font-semibold`).
   - Replace all `text-[10px]` metadata with `11px–12px` (`text-ui-meta`).
5. **Shared Modals (`frontend/src/views/modals/*.jsx` & `PromptModal.jsx`)**:
   - Files: `LeaveRequestModal.jsx`, `LogTimeModal.jsx`, `PayslipModal.jsx`, `InlineDocumentViewerModal.jsx`, `AddEmployeeWizardModal.jsx`, `UnexpectedAbsenceModal.jsx`, `WhistleblowerModal.jsx`, `PromptModal.jsx`.
   - Standardize modal `h2`/`h3` headers to `16px–18px font-semibold` (`text-ui-card`).
   - Standardize `<label>` to `12px–13px font-medium`, inputs to `13px–14px font-normal`, hints/badges to `11px–12px`.
   - Cap `PayslipModal.jsx` weights at `600` (`font-semibold`) and apply `font-mono tabular-nums` to all KES amounts and slip IDs.

---

### Phase 3: Migrate All Feature Views in 3 Batches

For every view below, apply these four rules uniformly:
- **Rule A**: Remove outer `text-xs` wrapper classes from top-level page containers so pages inherit root `14px` body size.
- **Rule B**: Set page/module titles (`h1`) to `20px–24px` (`text-ui-title`), widget/card headers (`h2`/`h3`) to `16px–18px` (`text-ui-card`), and section dividers (`h4`/tabs) to `14px–15px` (`text-ui-sub`).
- **Rule C**: Eliminate all `text-[8px]`, `text-[9px]`, `text-[10px]`, `text-[10.5px]`, `text-[11.5px]`, `text-[12.5px]`, `text-[13.5px]`, `text-[15.5px]`, and `text-[23px]` arbitrary overrides — map badges/timestamps/hints strictly to `11px–12px` and body/table rows to `13px–14px`.
- **Rule D**: Replace all `font-bold`, `font-extrabold`, and `font-black` across UI elements with `font-semibold` (`600`), `font-medium` (`500`), or `font-normal` (`400`). Keep monospace + `tabular-nums` on IDs, dates, hours, and KES amounts.

#### Batch 3A — Core People, Workspace, Time & Leave
- `frontend/src/views/MyWorkspaceView.jsx` (52 headings, 161 `text-xs`, 26 `font-bold`)
- `frontend/src/views/WorkforceDirectoryView.jsx` (33 headings, 27 `<11px`, 14 `font-bold`)
- `frontend/src/components/InteractiveOrgChart.jsx` (`font-black` avatars, `text-[10px]` cards)
- `frontend/src/views/TaskInboxView.jsx`
- `frontend/src/views/AttendanceView.jsx` (31 `font-bold` instances)
- `frontend/src/views/TimeTrackerView.jsx`
- `frontend/src/views/JobScheduleGridView.jsx`

#### Batch 3B — Files, Letters, Travel, Tasks & Operations
- `frontend/src/views/FilesView.jsx` (remove line 356 `text-xs` wrapper)
- `frontend/src/views/GovernanceView.jsx`
- `frontend/src/views/HrLettersPortalView.jsx`
- `frontend/src/views/TravelExpenseView.jsx`
- `frontend/src/views/TasksChecklistsView.jsx`
- `frontend/src/views/OperationsHubView.jsx`
- `frontend/src/views/OperationsApprovalsView.jsx`

#### Batch 3C — Payroll, Performance, Reports, Engagement, Auth & Admin Settings
- `frontend/src/views/PayrollView.jsx`
- `frontend/src/views/PerformanceView.jsx`
- `frontend/src/views/PerformanceParityPanels.jsx`
- `frontend/src/views/OkrConfigurationView.jsx`
- `frontend/src/views/EmployeeEngagementView.jsx`
- `frontend/src/views/ReportsView.jsx`
- `frontend/src/views/ReportsCataloguePanel.jsx`
- `frontend/src/views/IntegrationsSecurityView.jsx`
- `frontend/src/views/SettingsServicesHub.jsx`
- `frontend/src/components/OrgSettingsPanel.jsx`
- `frontend/src/components/OrgAdminEnterprisePanels.jsx`
- `frontend/src/views/LoginView.jsx`
- `frontend/src/App.jsx` (2FA/MFA setup modal)

*(Leave backend A4 PDF/print HTML templates in `src/modules/` unchanged unless print typography harmonization is also desired later.)*

---

## 5. Verification Checklist

### Automated Static Audit (Target = 0 Violations)
Run a recursive scan across `frontend/src/**/*.jsx` after Phase 3 and confirm:
1. **Sub-11px classes**: `0` matches for `text-[8px]`, `text-[9px]`, `text-[10px]`, `text-[10.5px]`.
2. **Ad-hoc fractional sizes**: `0` matches for `text-[11.5px]`, `text-[12.5px]`, `text-[13.5px]`, `text-[15.5px]`, `text-[23px]`.
3. **Heavy weights**: `0` matches for `font-extrabold`, `font-black`, and `font-bold` (all capped at `font-semibold` `600`).
4. **Wordmark preservation**: `.font-maiandra` remains applied on `frontend/src/components/Logo.jsx`.

### Build & Live Browser Verification (`1440×900` and `1280×800`)
1. Run `npm run build:frontend` (Tailwind CSS + esbuild bundle) and verify exit code `0`.
2. Inspect network requests in headless/live browser:
   - Confirm `/fonts/*.woff2` and `/fonts/MAIAN.TTF` return `200 OK` with **0** failed font requests or external Google Fonts errors.
3. Verify `getComputedStyle()` across **Home**, **Leave Tracker**, **Workforce Directory**, **Files**, **Time Tracker**, **Payroll**, and **Settings**:
   - Brand wordmark (`Logo`) `fontFamily` resolves `"Maiandra GD"`.
   - `body` `fontSize === "14px"`, `fontWeight === "400"`, `lineHeight` ~ `20.3px` (`1.45`).
   - `.font-mono` resolves `"JetBrains Mono"` with `fontVariantNumeric: "tabular-nums"`.
   - Module `h1` (`20px–24px`, `600`), card `h2`/`h3` (`16px–18px`, `600`), table `th` (`12px–13px`, `600`), table `td` / inputs (`13px–14px`, `400`), badges (`11px–12px`, `400–500`), with no layout wrapping or horizontal clipping.
