# Design System: ZieMarket

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

## 1. Visual Theme & Atmosphere
A grounded, daylight-legible retail ledger and POS workspace crafted for Indonesian store owners and cashiers. The atmosphere combines warm paper-stone neutrals with deep forest emerald accents inherited from ZieMarket's existing report identity (`#183B32` / `#28745A`), creating calm operational authority rather than cold generic admin chrome. Density sits at balanced operational precision (7/10): numbers align cleanly in columns, urgent inventory issues stand out immediately, and every control is sized for both mouse and touch use.

## 2. Color Palette & Roles
Every text/surface pairing is verified mathematically against WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3.0:1` large text and non-text UI boundaries):

- **Warm Alabaster** (`#F7F6F2`) : Primary application canvas background (subtle warmth, prevents harsh glare during full-day counter shifts)
- **Pure Surface** (`#FFFFFF`) : Primary cards, sidebar, topbar, dialogs, and data tables
- **Warm Linen** (`#F1EFEA`) : Subtle recessed surface for table headers, secondary strips, and hover backgrounds
- **Deep Charcoal Ink** (`#1C1F1D`) : Primary text and headings (15.37:1 on Warm Alabaster, 16.63:1 on Pure Surface; never pure `#000000`)
- **Slate Olive Muted** (`#555C57`) : Secondary text, timestamps, helper copy, and metadata (6.87:1 on Pure Surface, 6.36:1 on Warm Alabaster, 5.98:1 on Warm Linen)
- **Warm Hairline Border** (`#E2DFD7`) : Structural 1px borders separating surfaces and table rows
- **Control Edge Stone** (`#858075`) : Interactive input/control borders and icon strokes requiring 3:1 non-text contrast (3.93:1 on Pure Surface)
- **Deep Forest Emerald** (`#16654B`) : Single primary brand accent for primary CTAs, active navigation state, primary chart series, and focus rings (saturation ~64%, 7.01:1 with white text)
- **Emerald Hover** (`#114E3A`) : Active/hover state for primary emerald controls
- **Emerald Wash** (`#E9F4EF`) : Soft tint for active navigation row background and subtle accent highlights (6.22:1 with `#16654B` text)
- **Semantic Success** (`#156E49` text on `#E8F5EE` surface, border `#B6DFCA`) : Available stock, completed checkout, active member (5.58:1)
- **Semantic Warning** (`#8A5300` text on `#FEF5E4` surface, border `#E8C98A`) : Preview mode notice, low-attention warnings (5.85:1)
- **Semantic Danger** (`#B42318` text on `#FEF0EE` surface, border `#F3B7B0`) : Out-of-stock alerts, destructive actions, error states (5.92:1)

## 3. Typography Rules
- **Display & UI Sans:** `Plus Jakarta Sans` (Google Fonts, designed in Indonesia by Tokotype). Chosen for crisp Indonesian retail brand fit, strong weight hierarchy, and high legibility across desktop and mobile without relying on `Inter`.
- **Numeric & Code Mono:** `IBM Plex Mono` with `font-variant-numeric: tabular-nums`. Used strictly for IDR currency totals, invoice numbers (`INV-YYYYMMDD-00001`), stock counts, and timestamps so ledger columns align vertically. Never used as oversized decorative "terminal" headings.
- **Scale & Hierarchy:**
  - Page H1: `clamp(1.375rem, 1.8vw, 1.625rem)`, semibold (`600`), tight tracking (`-0.02em`)
  - Primary Focal Metric (Omzet Hari Ini): `clamp(1.625rem, 2.4vw, 2rem)`, bold (`700`), tabular figures
  - Section H2: `1rem` (`16px`), semibold (`600`)
  - Body & Table Cells: `0.875rem` (`14px`) to `1rem` (`16px`), line-height `1.5`, body copy capped at `65ch`
  - Metadata & Table Headers: `0.75rem` (`12px`), medium/semibold (`500`/`600`), restrained tracking (`0.02em`), never extreme wide tracking
- **Banned:** `Inter`, generic serif fonts, large monospace display headers, uppercase wide-tracked filler labels.

## 4. Component Stylings
- **Buttons:** Clean flat geometry (`rounded-lg`, `8px`), tactile `active:translate-y-px` press feedback, `min-h-[44px]` touch target on mobile (and compact `min-h-[36px]` desktop toolbar variants where appropriate while maintaining accessible hit targets), visible `:focus-visible` 2px emerald ring with offset. No neon glows or decorative arrows on every button.
- **Surfaces & Cards:** Crisp `1px solid #E2DFD7` borders on Pure Surface (`#FFFFFF`) with subtle `rounded-xl` (`12px`) corners. Minimal single whisper shadow (`0 1px 2px rgba(28, 31, 29, 0.04)`) only on elevated interactive panels and modals; no floating drop-shadows on every element.
- **Inputs & Search:** Visible `<label>` above input, clear `1px` border (`#C7C3B8` resting, `#16654B` focus ring), inline error text below with icon/text pairing (never color-only).
- **Status Badges:** Compact `rounded-md` (`6px`) structural tags (not glowing pill capsules) pairing semantic tint + high-contrast text + explicit state label (`Stok Habis`, `Tersedia`, `Aktif`, `Fase 3`).
- **Loaders:** Layout-matched skeleton placeholders (`animate-pulse` disabled under `prefers-reduced-motion`) paired with explicit `aria-busy` and Indonesian status text ("Memuat ringkasan toko...").
- **Empty & Error States:** Explain the exact reason and offer one concrete recovery/next action.

## 5. Layout Principles
- **Focal-First Dashboard Hierarchy:** Lead with an asymmetric Daily Operational Pulse (Omzet Hari Ini focal ledger + daily transaction metrics + store quick actions) rather than four identical stat cards. Follow with a 12-column responsive grid (8/4 analytical chart + out-of-stock alert; 7/5 recent transaction ledger + top-selling products).
- **Three-State Responsive Reflow:**
  - Desktop (`>= 1024px`): Collapsible fixed left sidebar (`256px` expanded / `72px` collapsed) + clean sticky topbar (`60px`) + max-width contained workspace (`1440px`).
  - Tablet (`768px` to `1023px`): Compact drawer-triggered sidebar + 2-column adapted analytical grids so content is never stretched or crammed.
  - Mobile (`< 768px`, tested at `390px` and `360px`): Compact topbar with labeled "Menu" drawer button + persistent bottom navigation bar (`<= 5` primary destinations) with safe-area padding (`pb-24`) so content is never obscured. Tables reflow cleanly into scannable mobile cards or contained scroll wrappers with zero page-level horizontal overflow.
- **Viewport Safety:** Always use `min-h-dvh`, never `h-screen`. Grid/flex children always include `min-w-0` to prevent overflow.

## 6. Motion & Interaction (MOTION 1)
- Purposeful micro-transitions only (`150ms` ease-out on hover/active/focus, sidebar collapse width/opacity, and Radix dialog/drawer enter-exit).
- No endless pulsing dots, no floating cards, no stacked entrance animations.
- All transitions honor `@media (prefers-reduced-motion: reduce)`.
- Every enabled control sets `cursor: pointer` in the base layer; disabled controls show `cursor: not-allowed`.

## 7. Anti-Patterns (Banned)
- No em dashes (`—`) in UI copy or documentation prose
- No emojis as interface icons
- No blue-purple/neon gradients, glassmorphism stacks, or outer glows
- No pure black (`#000000`)
- No 4-equal-copy-paste KPI rows without focal hierarchy
- No fabricated metrics, fake growth deltas (`+12%`), fake user names ("John Doe"), or disguised mock data
- No dead buttons, unimplemented dropdowns, or broken navbar links
- No `outline: none` without a high-contrast `:focus-visible` replacement
