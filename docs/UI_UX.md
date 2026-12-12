# UI_UX.md — design rules for every screen

Read this before creating or changing any page or component. The goal is one calm, consistent, premium-looking internal tool: same fonts, same heading sizes, same spacing, same icons, same states on every page. If something you need is not defined here, reuse the closest existing pattern and say so — do not invent a new style.

Contents: 1 Principles · 2 Color (60-30-10) · 3 Typography · 4 Spacing, radius, shadow · 5 Icons · 6 Components · 7 Hover, focus, motion · 8 Layout & header · 9 Screens · 10 States · 11 Writing · 12 Accessibility · 13 Checklist

---

## 1. Principles

1. **One main action per screen.** It is the only accent-colored (amber) button. Everything else is secondary.
2. **Status is always icon + word + color.** Never color alone.
3. **Same thing, same look.** A status badge, a card, a page title, a table looks identical on every page.
4. **Show progress.** Orders change in the background; the UI must show that work is happening and finish clearly.
5. **Short words, plain English.** Labels are 1–3 words. Messages say what happened and what to do next.

## 2. Color — the 60-30-10 rule

The rule: about 60% of the screen is a dominant color (backgrounds), 30% a secondary color (structure: header, cards, text, icons), 10% an accent (main actions only). It keeps the palette calm and makes the important button obvious.

| Share | Role | Token | Hex | Used for |
|---|---|---|---|---|
| **60%** | Dominant — calm cyan canvas | `canvas` | `#ECFEFF` | page background |
|  | | `surface` | `#FFFFFF` | cards, tables, inputs, dialogs |
|  | | `surface-muted` | `#F3FBFC` | table header, zebra/hover row, empty states |
| **30%** | Secondary — deep teal structure | `brand-900` | `#083344` | header bar, sidebar (if any) |
|  | | `ink` | `#0B2530` | headings, body text |
|  | | `ink-muted` | `#4A6670` | descriptions, meta text, placeholders |
|  | | `brand-700` | `#0E7490` | links, secondary buttons, active filter chip, focus ring, icons on white |
|  | | `brand-200` | `#A5F3FC` | active nav text on header, highlights on dark |
|  | | `line` | `#CDEFF4` | card borders, dividers (decorative) |
|  | | `line-strong` | `#5E8D99` | input borders (needs 3:1) |
| **10%** | Accent — warm amber | `accent` | `#F59E0B` | **the** primary action: Sign in, Create order, Retry |
|  | | `accent-hover` | `#D97706` | primary button hover |
|  | | `accent-edge` | `#B45309` | 1px border on primary button (3:1 on canvas) |

Status colors are **semantic, not decoration**. Use them only inside status badges, alerts and toasts:

| Status | Background | Text/Icon | Icon |
|---|---|---|---|
| PENDING | `#F1F5F9` | `#334155` | `Clock` |
| PROVISIONING | `#E0F2FE` | `#075985` | `Loader2` (spinning) |
| ACTIVE | `#DCFCE7` | `#166534` | `CheckCircle2` |
| FAILED | `#FEE2E2` | `#991B1B` | `XCircle` |
| Danger button (not used in v1) | `#B91C1C` | `#FFFFFF` | — |

Contrast (all checked against WCAG 2.2 AA): ink on canvas 15.3:1 · ink-muted on white 6.1:1 · brand-700 on white 5.4:1 · white on header 13.4:1 · ink text on amber button 7.4:1 (hover 5.0:1) · input border 3.6:1 · every status pair ≥ 6.4:1.

Rules:
- Text on the amber button is `ink` (`#0B2530`), never white (white on amber fails contrast).
- Only one amber button visible per screen. A table of FAILED orders shows Retry as a **secondary** button per row; amber is reserved for the page's main action.
- All colors come from Tailwind theme tokens (`bg-canvas`, `text-ink`, `bg-accent` …). No hex values in components.

## 3. Typography

One font family everywhere: **Inter** via `next/font/google` (variable). Monospace only for IDs and mailbox addresses: **JetBrains Mono**. No other fonts.

Type scale (fixed, ratio ≈ 1.25, base 16px):

| Token | Size / line height | Weight | Element | Use |
|---|---|---|---|---|
| `text-h1` | 30 / 36 px | 600 | `<h1>` | page title — **exactly one per page** |
| `text-h2` | 20 / 28 px | 600 | `<h2>` | section titles inside a page ("Mailboxes", "Audit log") |
| `text-h3` | 16 / 24 px | 600 | `<h3>` | card titles, stat labels' values |
| `text-body` | 16 / 24 px | 400 | `<p>` | body text, inputs |
| `text-sm` | 14 / 20 px | 400–500 | | table cells, buttons, chips, labels, descriptions |
| `text-xs` | 12 / 16 px | 500 | | badges, meta (timestamps, IDs), helper text |

Rules:
- Every page has the same header block: `<h1>` + one-line description in `text-sm ink-muted` + the page's main action on the right.
- Heading levels go in order (h1 → h2 → h3). Never skip a level to get a smaller size; never style a `<div>` to look like a heading.
- Max 3 heading levels per page. Max 4 text sizes visible per page.
- Numbers in tables and stat cards use `tabular-nums`.
- Sentence case for everything ("Create order", not "Create Order"; never ALL CAPS except table header labels at `text-xs` with `tracking-wide`).

## 4. Spacing, radius, shadow

- 4 px grid. Allowed spacing: `4, 8, 12, 16, 24, 32, 48` px (Tailwind `1, 2, 3, 4, 6, 8, 12`).
- Page padding: 24 px mobile, 32 px desktop. Content max width: 1200 px, centered.
- Card padding: 24 px (20 px on mobile). Gap between cards: 24 px. Gap inside a card between label and value: 4 px; between groups: 16 px.
- Radius: cards & dialogs `16px` · buttons & inputs `10px` · chips & badges `999px` (pill) · table container `16px`.
- Shadow: one card shadow `0 1px 2px rgb(8 51 68 / 0.06), 0 1px 3px rgb(8 51 68 / 0.08)`; hover shadow `0 4px 12px rgb(8 51 68 / 0.10)`. No other shadows.
- Borders: cards `1px solid line`; inputs `1px solid line-strong`.

## 5. Icons

- One icon set: **lucide-react** (SVG). Size 20 px in buttons/nav, 16 px inside badges/chips/table cells, 40 px in empty states. `strokeWidth={1.75}`. Color = `currentColor`.
- Icon + text for actions. Icon-only buttons are allowed only for Copy ID and pagination arrows, and must have `aria-label` and a tooltip.
- Decorative icons get `aria-hidden="true"`.
- Each meaning has exactly one icon — never reuse an icon for a different action:

| Meaning | lucide icon |
|---|---|
| Sign in / Sign out | `LogIn` / `LogOut` |
| Orders (nav, list) | `ListOrdered` |
| Create order | `Plus` |
| Order detail link | `ChevronRight` |
| Domain | `Globe` |
| Provider (Google / Microsoft) | `Mail` (provider shown as text label: "Google Workspace", "Microsoft 365" — no brand logos) |
| Mailbox count / mailbox | `Inbox` |
| Retry (admin) | `RotateCcw` |
| Filter | `SlidersHorizontal` |
| Audit log | `History` |
| Admin role | `ShieldCheck` |
| Customer role | `UserRound` |
| Copy ID | `Copy` (→ `Check` for 1.5 s after copy) |
| Created / time | `CalendarClock` |
| Pagination | `ChevronLeft` / `ChevronRight` |
| Error alert | `AlertTriangle` |
| Empty state | `PackageOpen` |
| Status | see the table in §2 |

## 6. Components

All shared components live in `src/components/ui/` and are the only way to render these elements.

**Buttons** (`<Button variant=…>`), height 40 px, padding 0 16 px, `text-sm font-medium`, radius 10, icon 20 px left of label, gap 8 px.
- `primary` — amber bg, ink text, `accent-edge` border. One per screen.
- `secondary` — white bg, `brand-700` text, `line-strong` border.
- `ghost` — no bg/border, `brand-700` text (pagination, minor links).
- Loading state: spinner replaces the icon, label stays, button disabled.

**Cards** (`<Card>`) — white surface, 1 px `line` border, radius 16, padding 24, card shadow.
- Anatomy, top to bottom: header row (h3 title left, optional badge/action right) → content → optional footer row (actions right-aligned).
- Cards in the same row have **equal height** (`grid` with `items-stretch`, card `h-full`). Stat cards: fixed min-height 112 px.
- Content inside a card never touches the edge (always 24 px padding). No nested cards.

**Stat card** (order detail summary row of 4): icon (20 px, brand-700) + label `text-xs ink-muted` on top, value `text-h3` below. Grid: 4 columns desktop, 2 tablet, 1 mobile.

**Status badge** (`<StatusBadge status=…>`) — static, not clickable. Pill, height 24 px, padding 0 10 px, icon 16 px + word, `text-xs font-medium`, colors from §2. The same component is used for orders and mailboxes.

**Filter chips** (`<FilterChip>`) — interactive, toggle a filter. Pill, height 32 px, padding 0 12 px, `text-sm`.
- Off: white bg, `line-strong` border, ink text. On: `brand-700` bg, white text, `Check` icon 16 px leading.
- Admin status chips: All · Pending · Provisioning · Active · Failed (single-select). Provider chips: All · Google · Microsoft.
- Chips are for filtering only; status display uses badges. A chip group always has 2+ chips.

**Table** (`<DataTable>`) — inside a card-like container (radius 16, border, overflow hidden). Header row `surface-muted`, `text-xs uppercase tracking-wide ink-muted`, height 40. Body rows height 56, `text-sm`, divider `line`. Whole row is a link to the detail page (with `ChevronRight` at the end). Under 768 px, rows become stacked cards with the same fields.

**Inputs** — height 40, radius 10, `line-strong` border, white bg, `text-body`. Label above (`text-sm font-medium`), helper/error below (`text-xs`). Leading icon allowed (Domain → `Globe`). Error: border `#B91C1C`, message with `AlertTriangle`, `aria-describedby` set.

**Provider choice** (create form) — two selectable cards side by side (radio group): icon `Mail`, title "Google Workspace" / "Microsoft 365", one-line note. Selected: 2 px `brand-700` border + `Check` icon top-right.

**Mailbox count** — number input with − / + stepper buttons, min 1 max 50, helper "1 to 50 mailboxes".

**Audit timeline** — vertical list, newest first. Each item: status badge (to-status) · "from → to" in `text-sm` · actor ("Customer", "Worker worker-1", "Admin admin@…") · time `text-xs ink-muted` (relative, exact time in `title`).

**Toast** — bottom-right, 4 s, icon + one sentence. Success after create/retry; error when an API call fails.

**Pagination** — "Showing 21–40 of 132" (`text-sm ink-muted`) left; ghost buttons Previous / Next with chevrons right.

## 7. Hover, focus, motion

- Transition: `150ms ease-out` on `background-color, color, border-color, box-shadow, transform`. No animation longer than 300 ms (logo 220 ms).
- Primary button hover: bg `accent-hover`, `translateY(-1px)`, hover shadow. Active (pressed): `translateY(0)`.
- Secondary/ghost hover: bg `surface-muted`. Table row hover: bg `surface-muted`. Clickable card hover: border `brand-700` + hover shadow.
- Chip hover (off): border `brand-700`.
- Focus: every interactive element shows `:focus-visible` — `outline: 2px solid #0E7490; outline-offset: 2px` (5.4:1 on white). Never remove outlines without this replacement.
- Anything shown on hover (tooltips) must also show on keyboard focus.
- `@media (prefers-reduced-motion: reduce)`: no transforms, no spinning (Loader2 becomes static), color changes stay.
- PROVISIONING badge spins its `Loader2` icon only; nothing else on the page animates in a loop.

## 8. Layout & header

```
┌──────────────────────────────────────────────────────────────────────┐
│ [logo] Mailbox Orders     Orders   (Admin only: All orders)   [role badge] user@…  [Sign out] │  64px, brand-900
├──────────────────────────────────────────────────────────────────────┤
│  canvas (#ECFEFF), max-width 1200, padding 32                         │
│  <h1>Page title</h1>                              [Primary action]    │
│  one-line description                                                 │
│  ── 24px ──                                                           │
│  content (cards / table)                                              │
└──────────────────────────────────────────────────────────────────────┘
```

- Header: sticky, height 64, `brand-900`, white text. Nav links `text-sm`; active link `brand-200` with a 2 px bottom bar in `brand-200`; hover underline.
- Role badge in header: `ShieldCheck` "Admin" or `UserRound` "Customer" (pill, white/10% bg).
- Logo: `docs/brand/logo-mark.svg` as a React component `<Logo />` + wordmark "Mailbox **Orders**" (`Orders` in `brand-200`). Hover: envelope opens, amber dot grows (220 ms); reduced-motion: no movement. Logo links to the user's home (`/orders` or `/admin/orders`).
- Login page has no header: centered card (max 400 px) on canvas, logo at 48 px above the title.

## 9. Screens (all of them — nothing else)

| Route | `<h1>` | Description line | Main (amber) action | Content |
|---|---|---|---|---|
| `/login` | Sign in | Use your company account. | Sign in | email, password inputs; error alert on 401 |
| `/orders` (customer) | Your orders | Track mailbox orders and their progress. | Create order (`Plus`) | table: Domain · Provider · Mailboxes (k/n active) · Status · Created · › |
| `/orders/new` | Create order | Pre-warmed mailboxes are set up in the background. | Create order | card: Domain input, Provider choice cards, Mailbox count stepper; Cancel = ghost link back |
| `/orders/[id]` | {domain} | Order `#{first 8 of id}` · copy button | — (none; admin sees Retry as primary **only** when FAILED) | 4 stat cards (Status, Provider, Mailboxes k/n, Created) → h2 "Mailboxes" table (# · Address mono · Status · Error) → h2 "Audit log" timeline |
| `/admin/orders` | All orders | Every customer's orders. Filter, open, and retry failed ones. | — | filter chips (status, provider) → table: Customer · Domain · Provider · Mailboxes · Status · Created · Retry (secondary, FAILED rows only) → pagination |

- Customer and admin use the same order detail page; admin additionally sees the customer email and the Retry button.
- FAILED order detail shows an error alert at the top with `last_error` ("2 of 50 mailboxes failed") and, for admins, the Retry button.

## 10. States — every data view has all four

| State | What to show |
|---|---|
| Loading | skeleton blocks with the same size as the final content (no full-page spinners) |
| Empty | `PackageOpen` 40 px, h3 "No orders yet", one sentence, the main action button (customer) |
| Error | `AlertTriangle` alert inside the card: API `error.message` + "Try again" secondary button |
| Success / data | the content; after create/retry also a toast |

- Live progress: while an order is PENDING/PROVISIONING, the detail page polls every 3 s and shows "Updating…" `text-xs ink-muted` next to the status badge; polling stops on ACTIVE/FAILED.
- Disabled buttons: 50% opacity, `cursor-not-allowed`, and a reason in `title` when not obvious.

## 11. Writing

- Buttons are verbs: "Create order", "Retry", "Sign in", "Sign out", "Copy ID".
- Status words exactly: Pending, Provisioning, Active, Failed.
- Errors: what happened + what to do. "This order is already active, so it can't be retried." Not "Error 409".
- Dates: relative in lists ("3 min ago"), exact on hover; detail page shows "13 Dec 2026, 14:05".
- Numbers: "12 of 50 active".

## 12. Accessibility (WCAG 2.2 AA)

- Text contrast ≥ 4.5:1 (large text ≥ 3:1); UI component boundaries and focus indicators ≥ 3:1. The palette in §2 already passes — don't introduce new colors.
- Everything works with the keyboard; tab order follows the visual order; filter chips are buttons with `aria-pressed`; provider choice is a radio group.
- Form fields have `<label>`; errors are linked with `aria-describedby` and announced (`role="alert"`).
- Tables use `<th scope="col">`. Status badges include the word, so screen readers read it.
- Toasts use `role="status"`. Polling updates do not steal focus.
- Click targets ≥ 24 × 24 px (buttons are 40 px tall).

## 13. UI checklist (run before committing any UI change)

- [ ] Exactly one `<h1>`, using the shared page header component
- [ ] Only tokens from §2 (no raw hex), only sizes from §3, spacing from §4
- [ ] At most one amber button visible
- [ ] Every action has its icon from §5; same icon means the same thing everywhere
- [ ] Status shown with `<StatusBadge>` (icon + word + color)
- [ ] Loading, empty, error and data states all implemented
- [ ] Hover + `:focus-visible` styles present; reduced-motion respected
- [ ] Cards in a row have equal height; table becomes cards under 768 px
- [ ] Keyboard-only walk-through works
