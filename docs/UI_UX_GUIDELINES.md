# ZieMarket: UI/UX Guidelines & Responsive Strategy

## 1. Design Direction & Brand Rationale
ZieMarket's visual language is defined in [DESIGN.md](../DESIGN.md) and synthesized using **UI/UX Pro Max**, **Taste Design**, and **AntiSlop** (active during every step):

- **Design Read**: Retail POS and store management workspace for Indonesian store owners and cashiers, in a warm-ledger emerald SaaS style, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.
- **Identity Continuity**: Preserves ZieMarket's deep forest emerald identity discovered in the original Laravel `StyledReportExport.php` (`#183B32`, `#28745A`), elevated onto a warm alabaster canvas (`#F7F6F2`) with pure white surfaces (`#FFFFFF`) and warm charcoal ink (`#1C1F1D`).
- **Typography Rationale (`R-06`)**:
  - `Plus Jakarta Sans`: Indonesian-designed geometric humanist sans-serif; natural cultural and legibility fit for Indonesian retail workflows (replaces generic `Inter`).
  - `IBM Plex Mono` (`tabular-nums`): Strictly scoped to IDR totals, invoice codes, stock integers, and WIB timestamps so numeric columns scan effortlessly.

---

## 2. One-Line Rationale Log (AntiSlop R-31)
- **Color (`#F7F6F2` + `#FFFFFF` + `#16654B`)**: Warm off-white reduces glare on store counter monitors while deep emerald gives primary actions and active states a 7.01:1 contrast anchor without flooding the UI with green.
- **Focal-First Dashboard Layout**: Shop admins open the dashboard to check today's revenue and urgent out-of-stock items first, so **Omzet Hari Ini** leads as a prominent ledger focal panel instead of four identical stat cards.
- **Asymmetric 8/4 and 7/5 Grid Splits**: The 7-day sales bar chart and 5-row recent transaction ledger need horizontal room for dates and invoice columns, while out-of-stock alerts and top-5 product rankings read faster in compact side rails.
- **Bordered Flat Surfaces (`1px solid #E2DFD7`)**: Crisp hairline borders separate dense retail data cleanly without heavy drop shadows making every widget float.
- **Indonesian Terminology**: Standardized business vocabulary (`Omzet Hari Ini`, `Total Belanja`, `Uang Diterima`, `Kembalian`, `Nomor Invoice`, `Stok Habis`, `Pelanggan`, `Pembeli umum`) eliminates mixed English/Indonesian labels found in the original AdminLTE sidebar.
- **Iconography (`Lucide React`)**: Used strictly where icons accelerate scanning (sidebar navigation, status alerts, search, drawer toggle) at consistent `1.75` stroke weight with `aria-hidden="true"` and visible text labels.

---

## 3. Navigation Architecture & Role Adaptation

| Group | Route | Indonesian Label | Admin | Kasir |
|---|---|---|---|---|
| **Ringkasan** | `/` | Dashboard | Visible | Hidden (lands on `/cashier`) |
| **Transaksi** | `/cashier` | Kasir / POS | Visible | Visible (Primary) |
| **Transaksi** | `/transactions` | Riwayat Transaksi | Visible | Hidden |
| **Master Data** | `/products` | Produk | Visible | Hidden |
| **Master Data** | `/categories` | Kategori | Visible | Hidden |
| **Master Data** | `/members` | Member | Visible | Hidden |
| **Master Data** | `/users` | Pengguna | Visible | Hidden |
| **Laporan** | `/reports/transactions` | Laporan Transaksi | Visible | Hidden |
| **Laporan** | `/reports/products` | Laporan Produk | Visible | Hidden |
| **Laporan** | `/reports/members` | Laporan Member | Visible | Hidden |

> In Phase 1, Phase 3 modules navigate to real, clearly labeled **Tahap Berikutnya (Fase 3)** roadmap pages (never dead `#` links or fake CRUD mocks).

---

## 4. Responsive Reflow Strategy (Three-State Design)

| Viewport Class | Width Range | Navigation Pattern | Dashboard Layout Reflow |
|---|---|---|---|
| **Desktop** | `>= 1024px` (tested at `1440px`, `1024px`) | Collapsible left sidebar (`256px` expanded / `72px` collapsed) + sticky `60px` topbar with breadcrumbs and profile menu | Hero Daily Pulse (left focal Omzet + right operational KPI strip) -> 8/4 Chart & Stok Habis -> 7/5 Recent Transactions table & Top Products |
| **Tablet** | `768px` to `1023px` (tested at `768px`) | Topbar with labeled `Menu` button opening accessible Radix Sheet drawer + compact quick actions | Daily Pulse stacks cleanly into 2 balanced rows; Chart takes full width; Stok Habis + Top Products sit side by side in a 2-column grid; Recent Transactions renders full width |
| **Mobile** | `< 768px` (tested at `390px`, `360px`) | Compact topbar (`56px`) with labeled `Menu` button + fixed bottom navigation bar (4 primary destinations for Admin: `Dashboard`, `Kasir`, `Produk`, `Riwayat`; plus `Menu` for full list) with `pb-24` safe-area clearance | Single-column flow with mobile type scale and tighter padding (`16px`). Recent Transactions switches from wide table to scannable stacked transaction cards so zero horizontal page overflow occurs |

---

## 5. Accessibility & UI States Standard
- **WCAG AA Contrast**: Verified programmatically via `contrast-check.py` (all normal text `>= 5.58:1`, primary text `>= 15.37:1`, control borders `>= 3.93:1`).
- **Keyboard Navigation**: Logical DOM tab order, skip-to-content link, visible `2px` `#16654B` `:focus-visible` ring on every control, Radix Dialog/Sheet Escape-key closing and focus trapping.
- **Touch Targets**: All mobile buttons, nav links, and interactive controls maintain `>= 44px` height/hit area with `>= 8px` separation.
- **Complete UI States (R-27)**: Every data section supports **Loading** (layout-matched skeletons + Indonesian status message), **Empty** (explains cause + next action), **Error** (explains failure + retry button), and **Populated** states.
- **Reduced Motion**: Respects `prefers-reduced-motion: reduce` globally in CSS.
