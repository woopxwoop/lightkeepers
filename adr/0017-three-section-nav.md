# ADR-0017: The nav is three sections: Endgame, Account, Planner

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only; `tests/nav.spec.ts` covers the sections,
  tabs and drawer

## Context

Lightkeepers is a meta reference that caters to your own account. The nav
didn't say so: "Tools" lumped five unrelated pages together, Settings mixed
preferences with the player's roster and inventory, and the nav and the
settings page listed different sections. The hamburger also showed on desktop
(a scoped `display: flex` beat `md:hidden`), and the drawer kept its own copy
of the modal shell with a second close button.

## Decision

1. **Three sections**, defined once as `navSections` in
   `src/lib/ui/nav-links.ts`:
   - **Endgame:** Abyss, Stygian.
   - **Account:** Characters (every character, with yours marked), Inventory.
   - **Planner:** Planner, Audit, Pulls (what to build, pull and farm next).
2. **A section's pages show in two places**, both read from `navSections`: a
   second nav row that opens on hover or keyboard focus, and tabs on the page
   (`SectionTabs`). The tabs are what touch screens use. All are real links, and
   each page keeps its own URL.
3. **A new page joins the section whose question it answers**: what do I play,
   what do I have, what do I do next. If it answers none, it isn't a nav item.
   Teams is the example: it documents the teams behind our calculations, so it
   is linked from the numbers it supports.
4. **Settings holds preferences, not player data.** It lives in the avatar menu
   with sign-in. `settingsLinks` feeds both that menu and the settings page.
5. **The farming sheet** is the daily view of planner goals. It stays a button
   in the nav ("Farm today") because it is useful from any page.
6. **The phone drawer uses `ModalSheet size="side"`**, docked to the right
   edge. This adds a size to ADR-0005 and removes its `NavMobileDrawer`
   exception.

## Consequences

- Inventory moves to `/inventory`; `/settings?tab=inventory` and
  `/settings/inventory` redirect there. Every other URL is unchanged.
- The first-tap touch handling (`nav-submenu-arm.ts`), the apps launcher and the
  account modal are deleted.
- Someone looking up a character they don't own has to think of "Account".
  Accepted: the homepage card and search results link to the list directly.
- The three Planner pages are still separate. Merging them into one tool is
  later work.
