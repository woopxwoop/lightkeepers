# UI conventions

Read this before changing anything a player sees. Colors live in
`src/lib/ui/tokens.css`, other tokens and shared classes in `src/app.css`. The decisions behind these rules are in [`adr/`](../adr/README.md).

- **Mock up first:** before a nontrivial visible change, follow the `mockup` skill and get the owner's pick before writing UI code.
- **Show, don't tell** (ADR-0021): default to no explanatory text. Use an icon, number or clearer label first; add a line only if a player would get something wrong without it. One short sentence, under 10 words if possible; a test caps static UI text at 20. Never repeat the heading, describe what's on screen or explain our method. A tooltip adds one fact the screen can't show.
- Colors: `src/lib/ui/tokens.css`, shared with the desktop app's pages (`app-pages/`), so a change there shows in both. Cream/neutral hairlines divide content on `--background-mid`; gold (`--accent-1`) on page base or intentional accents.
- **Text color goes by size** (ADR-0012, Proposed): under 18px, `--foreground-color` / `--foreground-mid` (white). 18px and up, solid fills and lines, `--display-color` / `--display-mid` (warm). No gold on text under 18px, except the home page. Colors with a meaning (element, gain, problem) and icons are exempt.
- **Never yellow/gold text on black** (`--accent-1` on `--background-color`) — reads murky; use the foreground color. Patch-notes popup uses black page base (`--background-color`), not `--background-mid`.
- **Controls** (ADR-0012, Proposed): filled, no outline, one height. Use `Button`, or the shared `.control` class on links and special triggers (`.control-primary` for the one main action, gold). The desktop app's main button is white: give it the class `primary` (`app-pages/src/primary.css`). `.search-input` matches them. Selected = cream fill with dark text (an element filter: its own color), or `--control-fill-hover` for the current nav page. Disabled = dimmed. Never low-opacity `--accent-3` or washed gold borders.
- **Panels** are filled (`--background-mid`) with no outline and `--radius-lg` corners. Use `Surface` for a new one. In the desktop app they use `--surface-inset`, because its window is lighter than the site's background.
- **Headings** are normal case: `.page-title` (28px) and `.section-title` (18px). No spaced capitals on headings or labels, including `.eyebrow`.
- **Not owned** on Characters: gray, faded art with a readable name, plus "not owned" for screen readers. Owned characters get no label.
- Shared text utilities in `app.css`: `.section-title`, `.section-lede`, `.meta-name`, `.meta-build`, `.meta-sub` — do not redeclare these in component `<style>` blocks.
- Page chrome also global: `.page-title`, `.page-meta`, `.page-meta-sep`, `.page-head-text`, `.back-link`. Only `.page-head` layout is per-page (column vs. space-between row, `pulls` adds a rule). Pages needing a meta _row_ add just `display: flex` + gap on top of `.page-meta`. The mixed-case character hero uses `.hero-title`, not `.page-title`.
- Text links on dark surfaces use the shared `.text-link` class (resting underline) instead of gold. `.board-section` (padded panel section, with `.board-section .section-title` spacing) is shared chrome in `app.css` — don't redeclare it.
- Abyss: both halves in the DOM (stack mobile, side-by-side desktop).
- Stygian: all three fields in the DOM; CSS grid stacks on small viewports. Primary actions on `pointerdown`; keyboard `click` only when `event.detail === 0`.
- Counts that a switch changes: `Count.svelte` with a `CountMotion` (`ui/count-motion.svelte.ts`) counts to the new number, and `moving()` keeps bars and colors on the same clock. Call `start()` only in the switch, so loading, another goal or a pickup shows at once. The desktop planner (`app-pages/src/Need.svelte`) and the Planner page (`MissingAmount.svelte`) use it.
- Preload: `app.html` defaults to `tap`; Abyss/Stygian links use `hover` via `navSections`.
- **Nav** (ADR-0017): sections (currently Endgame, Account, Planner) are defined once in `navSections` (`ui/nav-links.ts`); the nav bar (with its hover row), phone drawer and on-page `SectionTabs` all read it. Add a page to the section whose question it answers; a new section needs a question the others don't cover. Settings holds preferences only: one page of sections (`routes/settings/sections/`), and `settingsLinks` feeds its index and the avatar menu.
- **Codes** (ADR-0046): `CodesSheet.svelte`, opened by `codesOpen` from the nav bar and the phone menu. It shows only `sortedCodes()`, asks again on every open, and swaps an icon that won't load for the item's name. Tests must block the official redeem page and never open it.
- **Character view** (ADR-0026, Proposed): `routes/characters/CharacterPane.svelte` is the only one; the drawer and `/characters/[slug]` both render it. Link to a character with `characterHref()` (`characters/character-href.ts`), which opens the drawer.
- Build Audit (ADR-0016, Proposed): slim ranked list + detail. Selection is `?c=`, filter is `?show=` (shallow `goto`); wide screens show a sticky pane, narrow ones a `ModalSheet size="bottom"`. View logic in `roster/audit-view.ts`, set / main stat / ER goals in `roster/gear-goals.ts`; parts the roster has no data for (levels, weapon, artifacts) are left out, never graded as level 1 (`levelsKnownIn`); detail and filter tiles in `routes/tools/audit/audit-detail/`. An ignored character is graded as if not owned (`splitIgnored`) and listed only under the Ignored tile, which shows once someone is ignored. The panel stays on whoever was just ignored, so it can be undone.
- Inventory follows the same grid + pane / bottom sheet pattern: `?tab=`, `?show=` (slot or weapon type), `?spare=1`, `?item=` (index in the bag). Open and close a pick in the URL with `openPick` / `closePick` (`ui/url-pick.ts`), so no dead Back press is left behind. View logic in `roster/inventory-view.ts`; tile, detail and filters in `routes/inventory/inventory-view/`.

## Shared chrome

New UI fills existing chrome (global text utilities + page chrome; only `.page-head` layout is per-page). Don't redeclare or locally restyle shared classes to make one page work.

## Modals and sheets

Modals and sheets use `ModalSheet.svelte` (backdrop, focus trap, Escape, scroll lock, close-on-navigate); one fixed look on the page base; pick `size="dialog"` (32rem), `size="sheet"` (72rem × 88vh) or `size="bottom"` (phone sheet docked to the bottom edge), `size="side"` (the nav drawer) and `nested` for stacking — no per-modal chrome, never a copied shell. Back closes the top modal (ADR-0020, Proposed); pass `openInUrl` when opening it already pushes a URL (`?item=`), or Back takes two presses.
