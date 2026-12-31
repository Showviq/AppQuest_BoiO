# Design System

One kit for every screen. Tokens live in `src/app/globals.css`; components in `src/components/ui.tsx` (+ `toast.tsx`, `sheet.tsx`, `nav.tsx`). Decisions: D-017, D-018 (Mela Kantha), D-047 (Jonaki colours).

## Principles
- Minimal copy: labels and icons over sentences (D-006).
- Secondary detail in accordions; short tasks in sheets.
- Every state is designed: loading, empty, error, success, offline.
- WCAG 2.2 AA in both themes and in high-contrast mode.

## Tokens

| Token | Use |
|---|---|
| `bg` / `surface` / `surface-2` | Page / cards / wells, tracks |
| `ink` / `ink-soft` | Text / secondary text (≥4.5:1 on bg and surface-2) |
| `line` / `line-strong` | Dividers / control borders (≥3:1) |
| `forest` / `forest-soft` / `on-forest` | Primary action, active state / tint / text on primary. Dark: firefly yellow on night blue. Light: deep blue on off-white |
| `gold` / `gold-soft` | Ratings, streaks, highlights (AA-safe as text) |
| `lime` / `on-lime` | Firefly yellow fill with dark text, both themes (FAB, LIVE tags). Never as text on light; the token keeps its first name |
| `rose` / `marigold` / `teal` | Kantha thread accents: motifs and small tags only |
| `danger` / `danger-soft` | Errors, destructive actions |

- **Palette (Jonaki, D-047):** night blue `#0E161D` with firefly yellow `#DCCB68` (dark); off-white `#F4F2EA` with deep blue `#1F3B4D` (light). The values are in `globals.css`.
- **Kantha motifs:** `src/components/kantha/motifs.tsx` (Lotus, Kalka, Tara, DiamondBorder, StitchLine) and the `.stitch` class (dashed inner border). Decorative only, 10–25% opacity, one per section.
- **Language:** `useT()` from `src/components/i18n.tsx`, `t("English", "বাংলা")` for all navigation, titles and headings; `LangToggle` in the side nav, Home header and Settings. Book titles and user content are never translated.
- **Type:** Hind Siliguri (UI), Tiro Bangla (titles, book names), Bricolage Grotesque (`font-display`, section heads). Sizes: `2xs` 11px meta · `xs` · `sm` · `body` 15px · `base` · `lg` … Page titles `font-serif text-3xl lg:text-4xl`.
- **Spacing:** Tailwind 4px scale used in 8px steps for layout (gap-2/4/6/8, mb-6/8 between sections).
- **Radius:** buttons, chips, badges `full` · inputs `xl` (12px) · cards `2xl` (16px) · sheets `3xl` (24px).
- **Elevation:** `shadow-xs` cards · `sm` primary buttons · `md` hover · `lg` floating · `xl`/`2xl` toasts, dialogs. Warm-tinted in light, black in dark.
- **Motion:** 150–280ms, ease-out, opacity + short translate only. All off under reduced motion (OS or in-app setting).

## Components

| Component | Notes |
|---|---|
| `Button` | `variant` primary · secondary · outline · ghost · danger; `size` sm · md · lg; `loading` |
| `buttonClass()` | Same styles for `<Link>` (server-safe import: `@/components/button-class`) |
| `IconButton` | 44px round, `label` required |
| `Field` + `field` / `textareaField` / `PasswordInput` | Label, hint, inline error, aria wiring |
| `Card` (`interactive`) · `Badge` · `Chip` · `Switch` · `Progress` | |
| `Tabs` | Sliding underline, arrow-key navigation |
| `Sheet` | Bottom sheet (mobile) / dialog (desktop), focus trap, exit animation |
| `useToast()` | `toast(text, "success" \| "error")`; errors stay 5s, announced assertively |
| `Skeleton*` · `EmptyState` · `ErrorState` | Loading, empty and error states |
| `CoverMenu` (`layout` tile · row) | Around the link of any book cover in a list: quick actions on hover and hold (D-123) |
| `BackButton` | Back arrow + breadcrumbs from `src/components/routes.ts` |

## Layout
- Mobile: single column, bottom tab bar (5 tabs; sub-sections highlight their parent tab).
- Desktop (≥1024px): side nav with New post and Settings; ≥1280px adds a right rail (search + shortcuts).
- Route-level `loading.tsx`, `error.tsx` (retry + home) and a styled `not-found.tsx`.
