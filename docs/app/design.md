# Design system

For anybody who builds or changes a screen. Values: `src/app/globals.css`. Components: `src/components/ui.tsx`, `toast.tsx`, `sheet.tsx`, `nav.tsx`. Where pages live: [screens](screens.md).

## Principles

- Few words: labels and icons before sentences. Secondary things in accordions, short tasks in sheets.
- Every state is designed: loading, empty, error, success, offline.
- WCAG 2.2 AA in light, dark and high contrast.
- **Bangla and English for every string:** `t("English", "বাংলা")` from `useT()` (`src/components/i18n.tsx`). Names of people and books go through `useNames()` and `By` ([names](../catalog/names.md)). What people write is not translated.

## Tokens

Use the token, never a colour value.

| Token | Use |
|---|---|
| `bg` / `surface` / `surface-2` | page / cards / wells, tracks |
| `ink` / `ink-soft` | text / secondary text (at least 4.5:1 on `bg` and `surface-2`) |
| `line` / `line-strong` | dividers / borders of controls (at least 3:1) |
| `forest` / `forest-soft` / `on-forest` | main action and active state / tint / text on it. Deep blue in light, firefly yellow in dark |
| `hero` / `on-hero` | the large coloured head of a page, and text on it |
| `gold` / `gold-soft` | stars, streaks, highlights; safe as text |
| `lime` / `on-lime` | firefly yellow as a fill with dark text. Never as text on light |
| `piece` / `piece-fill` | poems, stories and essays: as text / as a fill |
| `rose` / `marigold` / `teal` | thread colours: motifs and small tags |
| `danger` / `danger-soft` | errors, deleting |

- **Colours (Jonaki):** night blue and firefly yellow in dark, off-white and deep blue in light. No pure white.
- **Kantha motifs:** `src/components/kantha/motifs.tsx` and `.stitch`. Decoration only, faint (10 to 25%), at most one a section.
- **Type:** Hind Siliguri for the interface, Tiro Bangla for titles and books, Bricolage Grotesque (`font-display`) for section heads. Sizes `2xs` (11 px, small facts) to `lg`; `body` is 15 px. Page titles `font-serif text-3xl lg:text-4xl`.
- **Space:** steps of 8 px for layout.
- **Corners:** buttons and chips round, inputs 12 px, cards 16 px, sheets 24 px.
- **Shadows:** `xs` cards, `sm` main buttons, `md` hover, `lg` floating, `xl` and more for toasts and dialogs.
- **Motion:** 150 to 280 ms, ease-out, fading and a short move only. All off when the reader asks for less motion.

A publisher's page sets its own colours over these tokens (`--pub-…`); text is moved until it can be read.

## Components

Look in `ui.tsx` before making one.

| Component | Notes |
|---|---|
| `Button`, `buttonClass()` | primary, secondary, outline, ghost, danger; `xs` to `lg`; `loading`. `buttonClass` for links, from `@/components/button-class` on the server |
| `IconButton` | 44 px round, `label` is required |
| `Field`, `field`, `textareaField`, `searchField`, `PasswordInput`, `Counter` | label, hint, error, characters or words left |
| `Card`, `Badge`, `Chip`, `Switch`, `Progress`, `Avatar`, `Stat`, `CountUp` | |
| `DemoBadge` | the shared Demo label |
| `PageTitle`, `SectionHead`, `Hero`, `Rail` | heads; `Rail` is a row that scrolls sideways |
| `Tabs`, `Accordion` | arrow keys work |
| `Sheet` | from below on a phone, a dialog on a desktop; holds the focus |
| `useToast()` | `toast(text, kind)`: information, `success` or `error`, with an action such as Undo. Errors stay longer and are read out |
| `Skeleton…`, `EmptyState`, `ErrorState` | loading, empty, error |
| `CoverMenu` | around every book cover in a list: quick actions on hover and hold |
| `BackButton`, `Breadcrumbs` | from `src/components/routes.ts` |

## Layout

Phone: one column, a bar with five places below. From 1024 px a side bar; from 1280 px also a right rail with search.
Each part of the app has `loading.tsx` and `error.tsx`; there is a styled `not-found.tsx`.
