# Decisions

## 2026-12-20: Main layout

**Decision:** title switcher. The app shows one mailbox at a time: its emails on the left, the open email on the right. The mailbox name at the top left opens a menu to switch mailbox, see unread counts or add a mailbox.

**Why:** the primary focus is one mailbox, and this layout keeps the others out of sight until they are needed.

**Accepted downsides:** switching takes two clicks, and new mail in other mailboxes only shows when the menu is open.

**Other options considered**

- Side rail: always shows every mailbox, and single letters get confusing with many of them.
- Title bar tabs: cramped past about 5 mailboxes, and takes window dragging space.
- Stacked list: each added mailbox shortens the email list.
- Overview screen: not rejected, planned for later (below).

**Planned next: overview screen.** A grid of all mailboxes to compare, pick or add, opened from an "All mailboxes" item in the menu. To keep it easy to add:

- `src/renderer/store.ts` owns all mailbox state. `select` and `showAdd` are the only ways to switch or start adding, so the overview can call the same ones as the menu.
- `view` says what is below the title bar. The overview is one more value, `'overview'`.
- Each mailbox carries its own name, address, color and emails, which is all an overview card needs.

## 2026-12-20: Keybinds

**Decision:** assume most things you can click will also get a keybind, and build the UI around named actions so that stays easy. A settings pane to change keybinds comes later.

**How to build for it**

- Each user action, such as "switch mailbox" or "next email", is defined once with an id, a label, a default keybind (optional) and the function it runs.
- Clicks and keybinds both run the same action. Components don't put logic in `onClick` or listen for keys themselves.
- One key listener for the whole app looks up the pressed keys and runs the matching action. It ignores plain-letter keybinds while the user is typing in a field.
- Keybinds are data, separate from the actions: defaults plus the user's changes. The settings pane only has to list the actions and edit that data.

**Show the keybind on hover:** hovering a control shows its action's label and current keybind. Both are read from the action, never typed into the component, so the hint stays right after a rebind.

**Status:** not built yet. Clicks already call the functions in `src/renderer/store.ts`, which the actions can run.


## 2026-12-20: Themes

**Decision:** a theme is one CSS file in `src/renderer/themes/` that sets a fixed list of named colors, each written as `light-dark(light, dark)`. One theme file therefore covers both modes. Light or dark follows the OS.

**How to build for it**

- Components only use the named colors, such as `bg-surface` or `text-muted`. Tailwind's own palette is turned off, so `bg-neutral-100` does nothing, and `dark:` should not be needed.
- The `@theme` block in `src/renderer/app.css` is the full list of colors. A new color goes there and in every theme file.
- Mailbox colors belong to the mailbox, not the theme, and stay the same in both modes.

**To add a theme:** copy `src/renderer/themes/default.css` to `src/renderer/themes/<name>.css`, change the name in its `[data-theme="…"]` selector and edit the colors. Theme files are picked up automatically.

**To switch theme:** change `data-theme` on `<html>` in `index.html`. It can also be set at runtime, for a theme picker later.

**To let the user force light or dark later:** set Electron's `nativeTheme.themeSource` in `src/main/main.ts`. No CSS changes.

**Email content:** follows the same mode. Emails with their own dark styles use them. In dark mode the rest are inverted, except their images, in `src/renderer/components/email-view.tsx`. The inversion turns white into the default theme's dark surface, `#171717`.

## 2026-12-20: Adding a mailbox

**Decision:** type an address and Hush picks the provider, or click a provider below the field. Both open the provider's sign-in in the browser. Gmail and Outlook only for now.

**Why:** typing is enough for most people, and the buttons double as the fallback when Hush can't tell.

**How it works**

- The provider comes from the domain's public mail (MX) records, so custom domains work without a list to maintain. Some companies put a mail filter in front, which hides the provider.
- The mailbox is the account that signed in, which can differ from the typed address. It is named after its address. Renaming comes later.
- Adding the same mailbox again replaces its saved sign-in instead of making a duplicate.
- A new provider needs a file in `src/main/mail/` and entries in `ProviderId` (`src/shared/contract.ts`), `src/main/mail/providers.ts` and `src/renderer/components/add-mailbox.tsx`.

**Other options considered:** providers inside the menu (a stray click hides the sign-in), straight to the last provider's sign-in (wrong page when you want another one), and a search box (only pays off with many providers).

## 2026-12-20: Logo

**Decision:** a letter asleep in its envelope, peach on violet ("Real envelope" in "Dusk").

**Why:** it says mail and quiet at once, and violet stands apart from the blue mail apps around it.

**Files**

- `src/main/icon/icon.svg` is the logo. `src/main/icon/icon-16.svg` is redrawn on whole pixels for 16 px, where the logo blurs.
- `src/main/icon/icon.ico` is the Windows icon, made from both: 16 px from the small one, 20 to 256 px from the logo. Changing an SVG does not update it.

**Colors:** envelope `#6a5acd`, fold `#978ce6`, letter `#ffd9c2`, eyes `#33266f`. They belong to the logo, not the theme.

**Other options considered:** "Peach sky", the same logo in blue, which blends in with Outlook. All the explorations are in the [logo canvas](https://claude.ai/artifact/B8fmhE2QB6STKgiq3t5Xqr).

## 2026-12-20: Building blocks

**Decision:** picked from how [T3 Code](https://github.com/pingdotgg/t3code) is built, one by one.

| For | Use | How far |
|---|---|---|
| Errors | Effect | Failures are tagged errors, such as an expired sign-in, not plain messages. Effect also covers retries, timeouts and cancelling |
| Structure | Effect services and layers | Only parts that talk to the outside: accounts, mail providers, database. Pure helpers stay plain functions. Service classes end in `Service`, such as `MailService` in `mail-service.ts` |
| Data checking | Effect Schema | Data from outside: provider replies, saved data |
| Window-to-app calls | One shared contract | Each call lists the schema of its input, result and errors, so error kinds reach the window |
| Logging | Effect's logger | Console and a size-limited local file. Never tokens or email content |
| Storage | SQLite, built into Node | Emails show at launch, offline and in search |
| State | Zustand | Replaces the state in `App`. Clicks and keybinds run the same store actions |
| UI controls | Base UI | Menus, dialogs, tooltips, styled with the theme colors |
| Redraws | React Compiler | No `useMemo` or `useCallback` by hand |
| Tests | Vitest | Only where a bug could lose or garble mail: drafts, reading emails, renewing sign-ins |
| Code checks | Type check and Oxlint | One command |
| Releases | electron-builder and electron-updater | An installer that updates itself |

**Accepted downsides:** more dependencies and code than the smallest possible app, Effect's own coding style, and email content stored on disk.

**Open questions for releases:** where to publish, whether to pay for a signing certificate, and how the installed app gets its client IDs, which come from `.env` today.

**Where things are**

- `src/shared/contract.ts` lists every call from the window, with its schemas and the error kinds. `src/main/handlers.ts` answers them and `src/renderer/hush.ts` makes them.
- Requests that only read are tried 3 times when the provider is busy or unreachable. Writes never are, so nothing is sent twice.
- The log is `hush.log` in Electron's user data folder. At 1 MB it becomes `hush.log.<timestamp>.old`. Old logs are never deleted.
- `npm run check` runs the type check, Oxlint and the tests.
- `getChanges` in each provider file says what changed since last time, without fetching the emails. Made for polling, since the providers' push needs a server. Nothing calls it yet.

**To add SQLite**

- Accounts: write another layer for `AccountService` (`src/main/account-service.ts`) and use it in `src/main/main.ts` instead of `src/main/accounts-file.ts`. Nothing else knows how accounts are stored. Existing `accounts.json` files need importing.
- Emails: the window reads all mail through `MailService` (`src/main/mail/mail-service.ts`), so saved emails go there.
- The open email is tracked by id, so refreshing a list doesn't change what is open. Showing saved emails first and fresh ones after needs one more step: the window gets one answer per call today.

**Status:** built, except SQLite and releases.
