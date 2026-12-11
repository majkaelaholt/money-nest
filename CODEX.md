## v2-356 — Klarna debt editor freeze fix and direct Archive

- Finished BNPL/Klarna debts now read their finite, linked installment transfers directly. Previously, Edit Debt expanded all recurring transactions through the year 2999, which could freeze the browser. Legacy recurring installment series are limited to a bounded forecast when an unbounded history is requested. No saved installment records are changed.
- Each active debt card now includes a **direct Archive** action (with confirmation) that does not open Edit Debt; Debt detail > More also includes **Archive debt**. Archived debts disappear from active debt totals and reminders while retaining linked payment history and an immediately accessible Restore action. Archiving does not cancel underlying scheduled transactions, which should be reviewed separately if any remain.
- Regression adds an explicit paid-off Klarna stress case, checking no unrelated recurring expansion occurs. No storage schema, cloud, payment, budget, or account-balance changes.
- GitHub deploy: `app.js` and `index.html`; documentation updates `README.md` and `CODEX.md` optional. `styles.css`, wallpaper, icons and other assets unchanged.

## v2-355 — Consistent calendar sizing and simpler header

- Calendar now starts at the same position in every account view, including Combined Cash: removed the extra Combined Cash explanatory callout and its per-view spacing. The account selector and mobile Combined Cash card still identify the view; combined calculations and HSA exclusion are unchanged.
- On desktop/tablet widths over 700px, all account views use the same six-week calendar footprint with fixed-height rows, instead of having the whole calendar expand or shrink based on transaction density. The mobile stacked-day layout stays content-responsive. The existing +more/day-detail behavior is retained.
- UI-only; no changes to financial records, forecasts, balances, planning, Supabase, JSON data, or schema 230. Deploy `app.js`, `index.html`, `styles.css`; documentation optional.

## v2-354 — Stable navigation and readable Combined Cash note

- Desktop sidebar navigation no longer enlarges text or changes navigation row heights on hover, so the Quick Actions card stays still. Active and hover states remain clear through weight, contrast and a subtle underline, without a filled selection pill.
- Calendar → Combined cash now displays its explanation in a compact, high-contrast, frosted information strip over wallpaper backgrounds. The text is shorter, while retaining the HSA exclusion, pooled-vs-Joint distinction, cancellation of internal transfers, and not-net-worth qualification.
- UI-only: no account balances, transactions, budgets, forecasts, planning rules, storage schema, cloud behavior or wallpaper/category settings changed. GitHub deployment requires `styles.css`, `index.html`, and `app.js`; documentation optional.

## v2-353 — Opaque Template Manager bulk menu and auto-close

- In Settings → Transaction Templates → Manage templates, **More bulk actions** now has a fully opaque theme-colored background even with no templates selected. Removed the parent bulk bar's 58% opacity (which made the menu transparent after actions); disabled action controls remain disabled and the empty-state label stays muted.
- A successful bulk apply, simplify, merge, archive, restore, delete or duplicate-merge now automatically closes the bulk-actions disclosure. Cancelling an action or failing validation leaves the menu and current selection available; opening Manage templates afresh also starts with the menu closed.
- No saved financial transactions, template behavior, data schema, or Supabase configuration change. Deployment: `app.js`, `styles.css`, `index.html`; documentation (`README.md`, `CODEX.md`) optional.

## v2-352 — Automatic future Smart Contribution Split + fixed checkbox panels

- Budgets → Smart Contribution Split now includes **Approve rule & auto-update future months**. This enables an opt-in saved owner rule that recalculates projected Joint contribution amounts independently for each future month using that month's paychecks and personal bills. It does not copy January's amounts into February or write repeating base amounts. Unaffordable/unmatched months are not force-applied; the user can inspect month warnings and fix assumptions. The user can turn off auto mode; original recurring amounts return for unapproved forecast months.
- **Approve just [month]** still locks a month explicitly using original-date occurrence overrides. Cleared past transactions, manually adjusted occurrences, and previously manually approved months are preserved. Automatic projections are computed when recurrence expansion is refreshed; no bank/payment actions occur.
- The Smart Split modal now remembers expanded/collapsed sections and scroll position after a checkbox or filter change instead of collapsing the whole section.
- Existing data schema 230 and Supabase setup unchanged. New optional `autoApply` and `autoFromMonth` settings are stored in the existing `smartContributionSplits[owner]` record.
- GitHub deployment: `app.js`, `index.html`, `styles.css`; optional `README.md`, `CODEX.md`. Other assets unchanged.

## v2-351 — Smart Contribution Split (monthly review + approval)

Budgets now has Smart Contribution Split: choose Mak/Ty, a month, monthly Joint target, the recurring cash-to-Joint transfer series to manage, and personal-bill inclusion/exclusion settings. Forecasts each paycheck (including weekday-based Mak income), assigns bills from payday until the next payday even across calendar months, and suggests nonnegative contributions to equalize remaining personal cash after bills. Excludes Joint contributions from expenses, uses cash-paid debt payments rather than duplicating card purchases, offers $5/$10 rounding with a balancing remainder, and warns/blocks approval when missing transfers, uncovered periods or insufficient available paychecks prevent a valid allocation. The preview includes personal bills and projected leftovers. Save smart rule without applying; approve each month explicitly. Approval updates only that month's original recurring occurrence overrides; later months are NOT assigned a previous month's amounts and require independent approval. Cleared contributions are locked. Saved month fingerprints show recalculation availability when input assumptions change. Metadata stored in existing settings blob (`smartContributionSplits`) with no schema or cloud table changes.

## v2-350 — Compact floating page titles

- Replaced the wide, largely empty page header with a small, left-aligned floating title label: “Welcome back, Mak” above the active page name. Rounded asymmetrical corners, subtle theme-matched translucent surface, and a soft shadow keep it readable over wallpapers without covering the entire header width.
- The separate Search action remains outside the label. The Calendar's existing integrated title/toolbar is unchanged. Applies across desktop and mobile with tighter phone spacing.
- Styling and cache/version update only: financial data, recurrence, budgeting, planning, category palettes, saved wallpaper settings, storage schema and Supabase syncing are unchanged.

## v2-349 — Consistent app-theme shading across all built-in presets

- Built-in Pink & purple, Red/orange/gold, Blue/teal/indigo, Green/teal/yellow, Purple/blue/berry, and Warm earth app color defaults now use the **same nine app-role lightness/saturation levels as Mak's saved Custom theme** (November 11 reference), while keeping each theme's original hues. App backgrounds, main and secondary panels, softer panels, borders, text, and accents retain the Custom theme's contrast hierarchy. The Custom theme itself is unchanged.
- Each theme's eight transaction-category role colors, per-category overrides, independent-category palette, personal saved app overrides, and personal saved reset baselines are preserved; background images/blur/overlay/panel/calendar opacity are also unchanged.
- In Settings → Appearance → App theme, **Use Custom-matched defaults** applies the new built-in app colors to the selected non-Custom theme on demand. If the theme has a personal reset baseline, the app asks before replacing it. Other themes and category colors remain intact. Standard Reset app preset still respects a saved personal reset baseline.
- No financial record, balance, account, recurring, Planning, JSON/CSV schema (230), or Supabase table changes. Regression suite adds one test of app-role shading, hue, saved overrides and category independence (49 total).
- GitHub: deploy `app.js` and `index.html`; docs `README.md` / `CODEX.md` optional. `styles.css`, wallpaper, icons and all other assets unchanged.

## v2-348 — Theme-aware calendar translucency and cleaner navigation
- Calendar toolbar now follows the selected theme instead of always showing cream.
- Independent Calendar opacity (55–100%) per photo theme softens headers/days while keeping low/high balance highlights.
- Wallpaper page titles have a readable glass backing; sidebar selected/hovered items use bold text instead of filled blocks.
- Existing personal category palettes, app colors, financial records and cloud schema remain unchanged.

## v2-347 — Per-theme photo wallpapers and adjustable panel opacity

- App theme settings now allow a **solid background**, the included Mak collage image, or an uploaded picture for **each individual theme**. The image can be blurred, faded toward the selected app background color, and combined with a panel opacity of 60–100%; adjustments are previewed live and saved using **Save background settings**.
- A bundled, optimized collage asset (`backgrounds/mak-collage.webp`) avoids increasing financial backups. Uploaded user images are compressed to a small WebP/JPEG data URL and persist in local JSON and cloud backups. Removing a selected image returns the existing solid-color styling. An image choice does not change app color preset reset semantics, transaction category role colors, or custom category overrides.
- No schema change or new Supabase tables. Full and changed-only archives include the new collage asset; GitHub deployment requires `app.js`, `index.html`, `styles.css`, and `backgrounds/mak-collage.webp`; optional updated `README.md` and `CODEX.md`.
- Verified **48/48 synthetic regression tests**, mobile 390px and desktop 1280px image/upload controls (no overflow), actual-backup startup, and ZIP integrity.

## v2-346 — Save an independent category palette to an app theme

- **Settings → Appearance → Transaction category palette**: while **Independent** is selected, use **Save palette to [selected theme] theme** to copy the eight currently previewed category-role colors and role labels into the selected app preset. This works even when hue-slider previews have not been saved separately; it also saves that preview into the Independent working palette.
- Switching to **Follow app theme** then displays the selected theme's saved category colors; switching app themes automatically uses each one's own previously saved role colors and labels. Existing **Save category colors** in Follow mode continues to save directly to that theme.
- Existing per-theme app/background/text colors, Independent working colors, manually overridden category colors, and personalized reset defaults are preserved. Confirmation appears before replacing a theme's previously customized role colors. Saves are included in normal JSON/cloud backups; data schema remains **230**, with no new Supabase tables or transaction changes.
- GitHub deployment: `app.js` and `index.html` required; `README.md` and `CODEX.md` optional. `styles.css` and icons unchanged.
- Verified 47/47 existing-and-new synthetic regression checks, an independent category-to-theme browser interaction test at desktop and phone widths, and a saved-backup startup test loading 1,017 real transactions plus a Moving scenario. JavaScript and ZIP checks passed.

## v2-345 — Live rainbow hue controls for app and category colors

- Replaced the category global +/- degrees shift with a rainbow color-family slider. Dragging immediately rotates and previews all eight category-role colors, maintaining each original role's saturation/lightness; the anchor is Light 1. Changes persist only after **Save category colors**.
- Added the same live rainbow family slider to **App theme**, anchored to App accent, plus individual hue-only sliders for all nine app colors. Their swatches update while dragging; the app's backgrounds, panels, text, and accents retain their individual saturation/lightness values. **Save app colors** persists the preview.
- The rainbow tracks and plain-language color names replace degree-only UI, on desktop and mobile. Existing presets, reset defaults, independent category mode, and individual custom category overrides remain intact. No schema, financial, or Supabase changes.

## v2-344 — Reset app preset clears stale “Adjusted” badge

- Fixed **Settings → Appearance → App theme** showing **Adjusted** on Pink & purple (and other built-in presets) even after choosing **Reset app preset**. Earlier builds showed that badge whenever any palette-override object remained, including overrides intentionally retained for transaction-category role colors.
- The badge now compares the nine actual **app-theme colors** with that preset's effective reset baseline (built-in or a saved **Set current as reset default**). Category role colors and independent palettes are ignored when deciding whether the *app theme* is adjusted; genuine app changes still show the badge.
- Reset continues preserving customized transaction/category colors, and existing saved preset overrides are compatible without a data migration. No changes to financial records, recurring bills, Planning Mode, Supabase, or schema **230**.
- Validated **45/45** synthetic regression checks plus reset-button browser tests on desktop (1280px) and iPhone (390px), booting from the November 11 saved backup (1,017 transactions and one Moving scenario). No script errors or horizontal overflow.
- GitHub deployment required: `app.js`, `index.html`; optional documentation: `README.md`, `CODEX.md`. `styles.css`, icons and all other assets unchanged.

## v2-343 — Independent transaction category colors and hue-preserving adjustments

- Settings → Appearance now separates the **App theme** colors (panels, background, accents and text) from the **Transaction category palette** colors. By default, categories still **Follow app theme**, preserving old backups and behavior. Selecting **Independent** copies current category role colors once into `settings.appearance.categoryPalette`, keeping them stable when app themes change. Switch back to Follow to restore original theme-linking without discarding the separate palette.
- Eight existing category role assignments and editable role names remain. Each role has an exact color swatch and a **Hue only** slider, plus a global **Shift all category hues** control; hue changes preserve saturation and lightness of each role, keeping dark and light categories visually distinct. Changes take effect on **Save category colors**; custom per-category overrides are left untouched. Independent palette has a snapshot-reset button.
- Existing app preset color selection, saved app reset baselines (app reset now leaves category role colors intact), category overrides, JSON/local storage/cloud backups and Planning behavior remain compatible; only optional appearance metadata is added. Schema stays **230**; transaction, budget, balance, recurrence and Supabase logic is untouched. One new synthetic regression check verifies decoupling, HSL preservation, custom overrides, and JSON normalization (44 checks total).
- Deploy required `app.js`, `styles.css`, `index.html`; optional docs `README.md`, `CODEX.md`. Icons and other assets unchanged.

## v2-342 — Card spending drill-down and Search account labels

- In **Search Money Nest**, transactions with `debtAccountId` (card purchases) now show the actual debt/card name instead of **Unknown account** when the checking `accountId` is blank. Search text also matches the card name/owner. Genuine missing account references remain labeled as unknown; no data rows are rewritten.
- Under **Budgets → 💳 Card spending**, a separate read-only modal reports cleared credit-card **purchases** by date range, card owner, category, individual card and optional spending bucket. Default dates match the selected Budget month; buttons select **Budget month** or **All dates**. Dynamic category options include new user-defined categories such as Moving; the card-owner filter is based on the card account owner, not whoever later pays that bill. Show total purchase dollars and count, by-category/card summaries, dated transaction rows and progressive 60-row **Show more**.
- Count only `type=expense` and `status=cleared` rows whose `debtAccountId` resolves to a Credit Card, excluding Banking, Reconcile, loan/card payments, savings, and planned rows. This report is **not** the existing cash-account Budget Performance/Spending metric; it cannot double-count card repayments in those budgets and does not change balances or financial data. BNPL/loans are deliberately out of scope for a credit-card report.
- Reuse established Budget detail/modal visual styling with compact two-column iPhone filters and scrollable results. Opening a reported transaction uses the existing edit dialog; no new persistence or Supabase tables.
- Regression suite adds 1 synthetic check for card labeling/search, owner/category/date scope, and exclusions: **43 checks**, all passed on desktop and iPhone using the November 11 backup preloaded before app startup. Tested report filters, transaction editing, no browser JS errors, no horizontal scrolling. Schema remains 230.
- Deploy-required files: `app.js`, `index.html`, `styles.css`. Optional documentation: `README.md`, `CODEX.md`. Icons and other assets unchanged.

## v2-341 — Global Search sorting, dates, and progressive results

- `renderGlobalSearch` previously called `expandedTransactions(...).filter(...).slice(0,80)` on the oldest-first expanded dataset; that hid every matching transaction after the 80th, even if more recent. Keep all matches before sorting/pagination. `globalSearchMatchingRows` prioritizes dates <= today descending, followed by upcoming dates ascending, so a far-future generated recurring occurrence cannot bury recent activity. Preserve user ability to search future scheduled occurrences; when Through date extends past normal +24-month horizon, expand to that explicit date.
- Add inclusive From/Through date filters in Search (either works independently), optional text term, date-only results, reversed-range feedback, Clear dates, total match count, and batches of 80 via Show more. New input/filters reset page count; reopening Search clears inputs. A transaction editor closing over Search still re-renders the **same filters and loaded count**, without dismissing the search sheet.
- Do not change financial data, account routing, bill/Planning behavior, storage schema 230, Supabase sync, or other modal interactions. Regression suite now **42** checks, including 108 synthetic matching rows where recent results would previously have been hidden by first-80 cutoff, and inclusive date/no-term filtering. Desktop + iPhone browser tests with seeded Nov 11 backup verify 302 gas matches, date range, paging, return from transaction editor, no errors/overflow.

## v2-340 — Calendar monthly minimum + upcoming Safe to Spend low

- Keep `.lowest-balance-day` as the **entire displayed month's minimum**; do not replace it with today's-forward minimum. Add `.upcoming-lowest-day` with a red highlight and short "Safe low" marker for the selected Joint/Paycheck cash account, matching `safeToSpend(account).date` and `.amount`. For All Checking / Combined Cash / Savings, compute a future one-month minimum separately and label "Next low"; don't change the Safe to Spend formula. Mark only the matching *current displayed month* cell, and let a date that is both monthly/upcoming low keep one visible red box.
- Return the date from existing Joint/Paycheck `safeToSpend` calculations without altering amounts/labels/horizons. Upcoming low must not get the old green highest-balance style in a tie. Keep the monthly-low, today's highlight, and phone calendar layout intact. Zero data change, schema 230, no new Supabase keys. Regression suite 41 checks with date-alignment/pooled transfer assertions; test past-month-low and future Safe date highlights on desktop/iPhone.

## v2-339 — Relative monthly autopay schedules

- Preserve the difference between the **original due date** (`tx.date`, `originalDate` for occurrences) and the **effective cash posting date** (`occurrence.date`) for `recurrence.type: "monthly-due-offset"`. `daysBeforeDue` is a positive integer 1..31. The UI displays "First due date" when this repeat type is selected and previews the actual withdrawal. Each monthly due date is generated like normal monthly cadence (short-month clamp), then shifted backward by `daysBeforeDue` and optionally adjusted by weekend handling. Never change how older `monthly` rules expand.
- `recurrenceGenerationUntil` needs a look-ahead of `daysBeforeDue` plus previous-Friday safety to include a later due date whose actual withdrawal is in the requested calendar/balance range. Leave `originalDate` keys anchored to the due day for dateOverrides, occurrenceOverrides, Planning mirroring, and `recurrenceUntil`. In the editor, show due dates for the relative rule, but save a one-off occurrence override with the computed *effective* date; series editor date-change comparisons must compare due dates to due dates.
- Bills grouping/sorting, recurrence signatures (include due-day and offset), optional transactions CSV daysBeforeDue field and import, and monthly-only loan fee timing should recognize the new rule. JSON and Supabase continue to store the existing blob/schema 230, no new keys/tables. Explicit 1..31 form validation. Regression suite now 40 checks; verify actual startup on seeded backup, and mobile Add Transaction with early payment preview and no overflow.

## v2-338 — Startup hydration and cloud overwrite safety

- `loadData()` runs before the plan helper declarations. Keep *all const/let identifiers referenced by `normalizeData` or `normalizePlanningScenarios`* initialized before startup loading. Specifically, `PLANNING_COST_ANCHORS` must live beside other startup-safe constants above `data = loadData()`, not by the later Planning UI functions. v2-337 failed to load saved plans with nonempty moving rules/default timing. Preserve saved local browser data and do not ask the user to reset their plan.
- `saveDataToCloud` must refuse to overwrite Supabase when `startupLocalLoadIssue` or `lastLocalSaveError` is set; the split-series repair must not persist an emergency starter dataset after a failed initial load. Only a successful startup or an explicit data import/load clears the failed-start state.
- Browser regressions must seed realistic saved data **before** evaluating `app.js` to catch initialization-order failures. A unit test of `normalizeData` after script startup is not enough. Keep schema 230 and stored planning defaults unchanged.

## v2-337 — Save and revert a Planning scenario default

- Added **Set as default** and **Revert to default** under Calendar → Planning → Plan settings. Set as default first applies and validates the currently edited form (no separate Save required), then captures a stable per-scenario baseline. Replacing an existing default asks for confirmation; subsequent normal Saves do not overwrite it. Revert asks for confirmation and returns to the calendar showing the restored projection.
- The default preserves the scenario name, application date, calculated/manual move-in date, list of real recurring bills to stop on moving, plan-only moving-cost date links/anchors/day offsets and edited amounts, and Mak/Ty paycheck assumptions. Linked costs restore their exact saved effective dates, while unlinked cost rows return to the saved unlinked dates.
- Revert stays **planning-only**: it does not roll back live-linked real transactions, edit real balances/recurring rules, resurrect deleted transactions, remove unrelated new plan-only items, or rewrite cleared transactions. Costs added after saving a baseline are unlinked (without deletion) on revert. Different planning scenarios have independent defaults.
- Stored in optional `planningDefault` metadata inside the existing scenario JSON/optional Supabase blob; schema stays **230**, no new storage keys or tables. Old backups with no default continue to work. Validated **37/37** synthetic regressions and the November 11 Moving backup in desktop/iPhone browser tests (Set, normal Save with changed values, Revert, JSON persistence, mobile width), with no page errors.

## v2-336 — Moving date usability + planning-only amount editor

- v2-335 only shifted already-linked moving expenses, leading to a silent no-op for dates. On first setup (`movingCostSetupDone` absent/false and no saved rules), show recognized plan-only moving costs as checked by default. A Save persists those suggested rules and flips `movingCostSetupDone=true`, so deliberate later unlinks remain unlinked. If saved rules exist, preserve checked state as-is.
- `updatePlanningMovingCostPreview` reflects the tentative application/move date, amount, and timing per row without mutating records. The separate `movingCostSetupDone` boolean survives `normalizePlanningScenarios`, no schema bump.
- In Planning settings, add Amount inputs for ALL listed plan-only expenses, even if date-unlinked. Validate amounts to 0..999999999 with max 2 decimal places before any mutation; update the plan-only series base `amount` once, not individual generated occurrences. Do not edit cleared amounts, notes, or real transactions. Unlink restores the original date only.
- Saving nonempty linked dates focuses the calendar on a month containing a linked scheduled cost if current month would otherwise show no changes. Existing live mirror/tombstones, reversible recurring stop, combined cash, JSON/cloud payload and real financial records remain unchanged. Regression suite target 36 tests.

## v2-335 — Scenario-linked moving-cost timing rules

- Plan settings now have `hypotheticalApplicationDate` and `moveDateMode` (`next-month` or `manual`) alongside `hypotheticalMoveDate`. The existing recurring stop-on-move setting uses the computed move date.
- `movingCostRules` is an optional scenario-level map keyed by **plan-only transaction IDs**, with `{anchor,offsetDays,originalDate}`. Valid anchors are `application`, `move`, `month-after-application`, `month-after-move`. Only explicitly linked scenario transactions have their `date` changed; amounts, notes, source routing, recurrence and real data remain intact. Unlinking restores `originalDate` for still-planned entries, and missing date inputs also fall back to original dates; never shift an already-cleared transaction.
- The suggestion picker auto-selects existing moving-related costs, never adds transaction duplicates. The original November 11 Moving plan contains 10 one-time expenses plus 3 plan-only recurring rent/utilities/insurance rules. Do not confuse these with real-sourced recurring Leesa/Storage; the latter use `endOnMoveSeriesIds` and stay live-linked to Real.
- Transactions with individual `dateOverrides` / `occurrenceOverrides` are blocked from linking, because changing a series anchor with those overrides could misapply occurrence-specific history. Schema remains 230 and JSON/cloud payload/storage keys are unchanged. Run `node --check app.js`, 35 synthetic regression checks and desktop/iPhone real-backup test after updates.

## v2-334 — Reversible plan-only recurring stop on hypothetical move date

- Add optional per-scenario `hypotheticalMoveDate` (valid ISO date or empty) and `endOnMoveSeriesIds` (recurring source transaction IDs). Show a date input plus searchable compact checkbox list in Planning scenario settings. Provide calendar transaction context-menu toggle; when no date is set, open settings to configure. A scenario with the date unset must show all selected recurring transactions normally.
- Implement via `planMoveSuppressesRecurringOccurrence(sourceTx, concreteOccurrence)` at the end of canonical `materializeRecurrenceOccurrence`, using effective/post-weekend `occurrence.date`; suppress only **planned** occurrences whose effective date is on/after the move date. Never mutate underlying `recurrenceUntil`, `occurrenceOverrides`, real records, or mirror baseline fingerprints. The data context guard restricts the feature to Planning; real mode is unaffected. Cleared history is protected.
- `normalizePlanningScenarios` preserves the two optional scenario fields through JSON/cloud round-trips. Changing/unsetting the date or selecting/unselecting series invalidates expanded-transaction caches through `saveData()`. Newly edited real recurring series still mirror into live plans because hypothetical move controls do not create plan-specific transaction overrides.
- Real November 11 Moving scenario has one recurring Storage rule and two Leesa rules; the picker distinguishes identical titles by source account, amount and start date. Avoid accidentally limiting the stop to one Leesa rule. No financial schema bump, backup conversion, new Supabase tables, or cash-account changes. Regression suite 34 checks, tested desktop and iPhone.

## v2-333 — Combined cash calendar view
- Added Calendar → View → **Combined cash (checking + savings)** in Real and Planning modes. Running projected and cleared day balances sum selected checking/cash and savings account balances; HSA is excluded. Internal transfers cancel (and are hidden in this group), while a deposit/expense to or from outside the group affects the pooled total. It is neither true net worth (which subtracts liabilities) nor an assertion that the paying account has enough funds.
- The selected group survives normal UI preferences and Real/Planning changes; no synthetic group ID may be used as a transaction account. Day detail and iPhone balance shortcut use the same group. No saved financial data, JSON/CSV, Supabase, or schema changes (230). Synthetic regression suite now includes combined-cash transfer accounting (33 checks).

## v2-332 live planning reconciliation

- **Live by default for new scenarios:** `scenario.syncMode === "live"`. Prior snapshots without this value normalize to `"snapshot"` and remain unchanged. Do not silently migrate existing scenarios or discard saved scenario-only work.
- `mirrorBaseline` is a compact fingerprint map keyed by original root transaction ID. `overriddenSourceIds` pins transaction/series edits in Planning Mode; `excludedSourceIds` provides durable tombstones for plan-side deletes. Plan-only new transaction IDs are not part of the mirror baseline and remain independent. Use `captureLivePlanningChanges()` before persisting planning edits and `refreshLivePlanningScenario()` whenever entering Planning Mode. New root transactions are cloned; untouched mirrors are updated or removed when real records change; overridden and excluded source IDs take priority.
- Preserve the original recurring series when copying it into a future-start scenario so projected occurrences after the Plan starts date still generate. `deleteRecurringFuture()` must remain plan-local; when it sets `recurrenceUntil` on a copied series, the difference must be captured as an override so real recurring edits cannot resurrect it. A plan-level full delete generates an exclusion/tombstone. The real root must never be modified by plan-side actions.
- Mirrored transactions must pass through `normalizePlanningTransaction` before fingerprinting or replacement so JSON serialization / normalization doesn't cause false positives on reload. Scenario accounts, categories and debt info refresh from real; scenario paycheck assumptions remain local. Do not overwrite the real/root Money Nest data pointer or root cloud payload with scenario data.
- The existing verified save/restore, JSON and cloud sync shape (one per-user row), CSV, and schema 230 are unchanged. Regression coverage: 32 checks; live plan mirrors new and edited real transactions, respects sticky future deletions/whole-item exclusions and plan-only additions, survives JSON round-trip, and leaves legacy snapshots alone.

## v2-331 account types: Savings and HSA

- Add/Edit Account offers Checking/cash (`type:"cash"`), Savings (`type:"savings"`) and Health Savings Account (`type:"hsa"`). Savings and HSA are reserved balances; show saved goal details/progress, not safe-to-spend. The goal field is per account and is optional. Do not automatically alter existing account types in persisted data or create/delete financial records.
- Legacy accounts saved as `type:"cash"` whose names include "Savings" or a standalone "HSA" continue to be treated as reserved savings/HSA respectively. This makes the user's existing Fidelity HSA goal visible with no data migration. If explicitly edited, persist the selected type in `account.type`.
- For a new HSA contribution, user should change the transaction from Expense to Transfer (Checking → HSA), preserving cadence/status and using Banking category if the contribution should not count toward the unrelated general Savings Contribution budget.
- Account CSV now exports optional `type` and imports when present, preserving old CSV format support. Existing JSON/Supabase payload, schema 230, account balances, budgets and recurring logic are untouched. Synthetic regression suite: 31 checks including legacy HSA recognition and two-sided $100 transfer.

## v2-330 actionable review guidance and recurring health summary

- Needs Review must give a clear, item-specific **next step** and an optional **why** explanation on both desktop and iPhone. Never imply that dismissing an issue fixes financial data; reviewing is read-only until the user edits/saves a record.
- Stale rule detection must consider only *active*, nonarchived recurring series; check the most recent **cleared** occurrence, not just generated planned occurrences. Flag only after >120 days without a cleared match and not before the first due date has aged >120 days. Open the Bills detail screen for actionable repair/archive/end decisions. Ended legacy series like the previous ESPN+ rule are not current cleanup tasks.
- Historical amount-drift acknowledgments in `settings.recurringHealthReviews` are retained for suppression and backup compatibility. Do not show persistent "N reviewed" or "Restore reviewed" in the green health banner. Keep global restore in collapsed Bills Filters & recurring tools and per-series restoration in Bill details. Acknowledged != unresolved; the state may persist indefinitely by design.
- Bills health detail findings must include what to do next; do not automatically alter recurring series, clear payments or delete duplicates. No schema migration, no Supabase changes. Data schema remains 230; synthetic regression suite increases to 30 checks.

## v2-329 template suggestions + auto-learning rules

- Never use a fixed-position/floating secondary variants menu in transaction suggestions. The options toggle expands a family inline within the autocomplete scroll surface so iPhone Save/Cancel stays clear. Always clear transient autocomplete/menu DOM on transaction modal close and before a new modal opens.
- Auto-learned transaction templates persist **title + category only**. Spending bucket is selected on the transaction, never part of an auto-learning signature or an automatically applied field. Existing auto variants that differed only by bucket must not multiply suggestions or create more variants, but their stored records must not be silently deleted, merged or archived.
- Respect manually saved templates and explicit bucket autofill; keep their distinct variants visible. Template CSV/JSON backward compatibility preserved. Schema remains 230; regression suite increases to 28 checks.

## v2-328 Cloud Sync disclosure default

- Cloud Sync **Connection details & sign-in** must start CLOSED on desktop, iPad and iPhone when Settings is rendered, even after leaving/returning or saving/loading cloud data. Keep Save/Load buttons visible above it; do not change Supabase auth, payload, sync mode or backup safety logic.
- Desktop Save/Load buttons must have visual space above the connection disclosure. Do not compress phone-specific styling or alter app data/schema for this UI-only update.
- Schema remains 230; regression suite remains 27 checks.

## v2-327 iPhone review, calendar navigation, and compact Settings

- Empty Needs Review badge and mobile strip must be truly hidden even when their default CSS has `display:grid`. Keep the review modal and indicator counts synchronized, including at zero. Do not auto-dismiss or alter findings.
- On iPhone, the Calendar has an unobtrusive floating ↑ Top shortcut after scrolling ~380px; do not show it on desktop/iPad or over the top-of-calendar controls.
- iPhone Cloud Sync keeps Save/Load visible, but URL, key, mode, login and related setup are in a collapsed disclosure. Desktop Cloud Sync connection fields remain expanded. Manual-first sync and actual cloud behavior stay unchanged.
- Data schema stays 230. Preserve 27 synthetic regression checks and run before delivery.

## v2-326 unbudgeted + Net Saved rules

- Budget Review **Unbudgeted** means cleared activity in the current spending/account view that matches no ordinary budget.
- If an otherwise-unmatched transaction changes a savings account selected by any active `measurement="net-saved"` budget, exclude it from Unbudgeted. That movement is already explained by the Net Saved tracking goal; do not double-report it as mystery activity.
- Preserve the actual Spending total semantics (savings transfers may still net by direction there); this rule only changes Unbudgeted classification/drill-down.
- The Unbudgeted summary must remain drillable to the exact unmatched transactions. Schema remains 230; regression baseline is 27 checks.

## v2-325 budget bucket-label clarity

- In the Budget editor, an empty Spending bucket means **Not bucket-specific**, not “Any.” Keep the UI wording explicit.
- A not-bucket-specific budget must continue to reject transactions with an effective Mak/Ty Spending bucket. Bucketed transactions are owned only by budgets targeting that same bucket; ordinary category-only budgets match only unbucketed/shared activity.
- Schema remains 230 and the regression suite remains 26 checks.

## v2-324 net-savings + compact budget editor rules

- Budget `measurement` defaults to `activity`. `net-saved` is an explicit alternative and requires `savingsAccountId`.
- Net-saved performance uses the canonical cash-account effect for the selected savings account and only cleared activity: money in is positive, money out is negative. Category, spending-bucket, and source-account filters do not alter a net-saved goal.
- Net-saved budgets are always reach-at-least (`targetDirection=min`) so withdrawals can create/expand a shortfall while excess net growth remains good.
- Existing Mak/Ty savings contribution budgets remain contribution goals unless the user explicitly creates/changes a budget to Net saved. Do not infer ownership of pooled-savings withdrawals.
- Include/Exclude category selectors are compact dropdown multi-selects; the same category cannot remain selected in both.
- Budget Manager list rows use self-contained card borders; do not reintroduce full-width row dividers that cross the amount/status area.

## v2-323 budget target-direction rules

- `budget.targetDirection` is optional/backward-compatible. Normalize to `"max"` unless explicitly `"min"`.
- `"max"` means a normal spending limit: at/below target is good; above target is bad.
- `"min"` means a contribution/savings goal: below target is bad; at/above target is good.
- Never infer target direction from category/name; the user controls it per budget.
- Preserve target direction through JSON and budget CSV flows, month overrides, per-occurrence targets, and per-paycheck targets.
- Dashboard budget-attention counts must use direction-aware status, not raw `spent > target`.
- Data schema is 229.

## v2-322 mobile navigation and Needs Review rules

- On iPhone-width layouts, expose all six primary views directly in the bottom dock: Calendar, Home/Dashboard, Accounts, Budgets, Bills, and Settings. Do not hide Budgets/Bills/Settings behind the legacy More sheet.
- The Home review badge count is sourced from `collectNeedsReview()` and must have an obvious mobile destination. The Home callout and red nav badge open the dedicated Needs Review sheet, which uses the same findings/actions/dismissals as the desktop Needs Review panel.
- Keep `dashboardNeedsAttention()` conceptually separate from `collectNeedsReview()`: cash/due-date alerts may still surface as Dashboard alerts, but they must not masquerade as the red Needs Review badge count.
- Mobile review actions may open the underlying transaction/debt but must not mutate anything merely by opening the sheet. Desktop/iPad layout and saved finance data stay unchanged. Schema remains 228; regression baseline remains 24 checks.

## v2-321 dashboard debt-status rules

- Dashboard **Debt payments due soon** must distinguish debt-level payment state from occurrence clearing state. For non-credit-card debts, meaningful explicit states (`autopay`, `scheduled`, `paid`, `skip`) take display precedence over the linked occurrence's `planned` state.
- The linked payment transaction remains the source for date/route/forecasting and remains `planned` until cleared; do not mutate transaction status merely to make the badge match.
- Credit cards keep their automatic status derivation from statement/minimum due plus linked recurring/planned/cleared payments.
- If a non-card debt has no meaningful handled state, an actual linked planned/cleared payment may still drive the Dashboard badge (including Planned early/Paid early).
- No data-shape change; schema remains 228. Regression suite baseline is 24 checks.

## v2-320 budget set-aside rules

- A cleared `banking` transaction with an explicit `spendingBucketId` is budget-envelope bookkeeping, not ordinary spending analysis. Preserve this distinction.
- Bucketed Banking **expense** rows reserve allowance in that month and add to the matching bucket budget's usage. Bucketed Banking **income/paycheck** rows release prior set-aside money and subtract from the matching bucket budget's usage.
- These reserve adjustments must not inflate the general Spending or Income summary/trend totals. Budget Performance and budget detail may show them because they change allowance usage, while category spending remains gross real spending.
- Budget ownership still follows the existing spending-bucket/category/account selector rules; no bucket means no reserve adjustment. Do not make all Banking transactions affect budgets.
- No data-shape change; schema remains 228. Regression suite baseline is 23 checks.

## v2-319 ledger recurrence visibility rules

- Account/debt transaction ledgers may materialize recurring projections only to a bounded horizon. “All available dates” means all saved history plus a one-year future recurrence projection; never imply an infinite series was fully materialized.
- Preserve Custom range and Next 12 months transaction-filter behavior. A custom end date may extend the recurrence expansion horizon beyond the normal one-year ledger horizon.
- The farthest currently shown row for each recurring series should identify whether the source series **Repeats forever** or **Repeats until [date]**. This is informational and must not alter recurrence math.
- **End repeat…** is a series-wide quick action. It must update the canonical transaction's `recurrenceUntil` directly no matter which generated occurrence was clicked; do not split the series merely to change its end date.
- Schema remains 228. Regression suite baseline is 22 checks.

## v2-318 budget exclusion rules

- Budgets may store optional `excludedCategoryIds`. These are negative selectors layered on top of the existing account/category/spending-bucket selectors; exclusion wins if a malformed/imported budget contains the same category in both include and exclude sets.
- Exclusions are not positive selectors by themselves. A budget still needs at least one included category or a Spending bucket.
- Preserve `excludedCategoryIds` through JSON normalization, Budget CSV import/export, category merge/delete maintenance, Budget Manager/detail summaries, and any future budget duplication/edit paths. Older backups normalize missing exclusions to `[]`. Schema 228.
- Personal-spending ownership rules remain unchanged: bucketed transactions require the matching budget Spending bucket. A bucket-specific budget may additionally include and/or exclude purchase categories.
- Regression suite baseline is 21 checks, including Ty Spending excluding Food while Ty Food requires both Food and the Ty Spending bucket.

## v2-317 maintenance rules

- Recent Changes/undo storage is browser-local convenience data and must stay byte-capped (`CHANGE_HISTORY_MAX_BYTES`) so it cannot crowd out the primary finance blob. Preserve the newest full undo snapshot when it fits; older entries may degrade to storage-limited breadcrumbs.
- Pre-archive missing debt references are resolved only by explicit user action. Move each dead `linkedDebtId`/`debtAccountId` into normalized `legacyDebtRefs` metadata, then clear the active pointer. Never invent debt metadata or alter transaction amount/date/category/notes/cash effect.
- Transaction JSON and CSV must preserve `legacyDebtRefs`. Schema 227 remains backward-compatible with older backups, which normalize missing legacy metadata to an empty array.

# CODEX

## v2-316 final stabilization baseline

- Treat v2-316 as the preferred baseline for future edits unless Mak supplies a newer deployed version. Schema remains 226 and `moneyNest.v2.113` remains the storage key.
- Primary local persistence must go through the verified write path (`persistPrimaryDataRaw` / `writeStorageVerified`). Do not reintroduce direct `localStorage.setItem(STORAGE_KEY, ...)` writes. The finance blob must be readable back exactly before Money Nest updates local-save metadata, renders a successful save state, or queues auto cloud save.
- When quota pressure blocks a primary write, Recent Changes/undo history is disposable before the primary finance blob. Undo history is convenience data; the finance blob is authoritative.
- Backup-health UI must never show **Backed up** while `startupLocalLoadIssue` or `lastLocalSaveError` is active.
- Maintenance storage pressure uses Money Nest's full localStorage footprint, not only the root JSON blob. Keep the estimate conservative and report Recent Changes history separately.
- Planning Mode remains a sandbox nested inside the real/root blob. `cloudPayload()` must always clone the root dataset even while the active `data` pointer is a Planning scenario.
- Regression suite baseline is 18 checks. Preserve the storage quota-recovery, advanced JSON round-trip, Bills/canonical recurrence parity, and Planning/cloud-root checks added in this release.
- The v2-312 through v2-316 CSS work intentionally preserves the current cascade. Do not revive retired selectors simply because older comments mention them. Future CSS cleanup should be tied to a specific current surface and verified for desktop/tablet/phone parity.


## v2-269

- Dashboard palette hierarchy: major Dashboard panels map to Main panels, nested sections map to Secondary panels, and inner rows/metrics map to Soft panels. Keep this role separation when adding future Dashboard UI.
- Dashboard palette work is presentation-only; do not change financial calculations merely to achieve visual hierarchy.

- Transaction palette hierarchy is literal and must not use a blended derived input color: `#transactionModal .transaction-modal-card` = `var(--panel)` (Main panels); `.form-details`, `.auto-paycheck-box`, and `.amount-calculator-panel` = `var(--panel-secondary)` (Secondary panels); transaction inputs/selects/textareas = `var(--soft-panel)` (Soft panels).
- Keep the iPhone `.mobile-quick-add .form-details` override aligned to `var(--panel-secondary)` so older higher-specificity mobile rules cannot reintroduce color mixing.
- Presentation-only; no transaction/palette data-shape changes. Schema remains 225.

## v2-267
- Add/Edit Transaction Amount and Date must render at the same visual field height. Because the historical `#transactionModal #txDate` rule has higher specificity than newer shared input rules, keep an explicit late date-field override: 38px on compact desktop, 44px on iPhone quick entry, while iPad retains its existing 46px touch sizing.
- This is presentation-only; do not change transaction date storage or schema behavior. Schema remains 225.

## v2-266
- Calendar day headers show the smaller muted cleared-only balance (`✓`) only on the cell for `todayISO()`. Today must show it even if cleared and projected totals are equal; do not repeat cleared balances on other days.

## v2-265
- Calendar day headers may show two balances: the existing primary projected end-of-day balance and a smaller muted cleared-only balance (`✓`) when the values differ. The cleared balance must be calculated with the same calendar account perspective/filter and only `status === "cleared"` activity.
- Do not replace or reinterpret the primary Calendar balance; lowest/highest day highlighting continues to use the projected balance. Suppress the secondary cleared amount when it equals the projected amount to avoid duplicate visual noise.
- No schema/data-shape changes; schema remains 225.

## v2-264
- New transaction-template title families are opt-in. Before `rememberTransactionTemplate()` creates the first active family for a title, transaction save asks whether the user wants that shortcut saved. Declining must never block or undo the financial transaction save. Existing active title families may continue lightweight auto-learning/variant behavior. Recurring series/occurrences remain excluded.
- Add/Edit Transaction keeps Amount and Date as equal-width paired fields and suppresses native number spinners on Amount.
- Edit-only actions (Delete, Duplicate, Create card payment when eligible) are direct footer buttons; do not reintroduce a redundant More actions disclosure while the footer has room.
- No schema/data-shape changes; schema remains 225.

## v2-263
- Add/Edit Transaction uses a compact UI order: Title, Category, Amount/Date, Type/Account. Keep the stored transaction `status` field exactly as before; `#txCleared` is UI-only and synchronizes to the hidden `#txStatus` select (`checked = cleared`, unchecked = planned) so backups, CSVs, templates, recurring logic, and older data stay compatible.
- The Amount calculator is a compact helper opened from the `−/+` button inside the Amount field. It must not alter transaction data until Use/Enter is applied; applying sets Amount and closes the helper.
- Preserve the progressive-disclosure sections and viewport-bounded scrolling. Desktop uses the slimmer transaction dialog; iPhone quick entry and iPad behavior remain responsive.
- No schema/data-shape changes; schema remains 225.

## v2-262
- Appearance app surfaces now have three distinct roles: `app.panel` = Main panels, `app.panelSecondary` = Secondary/nested panels, and the existing `app.panel2` = Soft/innermost panels. Preserve `panel2` semantics for backward compatibility; do not rename or repurpose it.
- Older palette data may omit `panelSecondary`. `paletteSecondaryPanelColor()` / palette snapshot merging derives a safe midpoint from Main + Soft until the user saves an explicit Secondary value. Palette/reset-default JSON remains backward compatible and schema stays 225.
- Use Main panels for outer cards/modals, Secondary panels for nested section containers, and Soft panels for rows/items/controls inside those containers. Exceptions may be intentional when a screen has only two nesting levels (for example Add/Edit Transaction uses Main outer + Soft options).
- Quick Actions specifically uses Secondary for the container and Soft for recent-place/search items.
- No financial, transaction, template, recurring, JSON/CSV, or Supabase behavior changed.

## v2-261
- Manage Templates includes a `Uses field` view filter driven by normalized template application flags. Preserve this filter in `templateManagerState` across edit/save/cancel return flows.
- `templateUsesFilteredField()` treats dormant values as not in use. Notes require an active notes flag plus nonblank note; Cash account requires an active account flag plus an account ID; routing fields may count with an empty saved value because an active routing field can intentionally clear that destination/debt.
- No schema/data-shape changes; schema remains 225.


## v2-260
- Template notes must support an intentional blank. In `simpleTemplate()`, never use the previous saved note as a fallback when the Saved note textarea exists but has been cleared. A blank saved note should also leave `fields.notes` disabled because template application does not use a blank note to clear transaction notes.
- Transaction templates and recurring Bills series are separate records. `templateRecurringInfo()` / `templateRecurringMatches()` are reference-only presentation helpers. Editing, deleting, archiving, bulk-editing, or simplifying a transaction template must never mutate `data.transactions` or any recurring series/occurrence. Recurring bill note/amount/schedule/account/routing changes belong only to Bills → Edit Series.
- No schema/JSON/CSV/Supabase changes; schema remains 225.

## v2-259
- Bills now includes computed Recurring Health. Keep these checks conservative and review-only: >7-day past-planned occurrences, two consecutive stable cleared amounts that materially differ from the saved series estimate, and possible exact-route/schedule duplicate recurring series. Never auto-edit/archive/merge a series because of a health finding.
- Active Bills are organized into Needs review, Coming up, and Later. The health-only toggle is UI state only; no schema field is saved. Bill Details shows the same computed findings.
- Preserve the existing 7-day grace principle for uncleared planned activity. Preserve same-title/different-schedule recurring series as valid independent series; duplicate health requires the same core route/schedule plus amount.
- No JSON/CSV/Supabase/schema changes; schema remains 225.

## v2-258
- Appearance now supports optional per-palette reset baselines in `settings.appearance.paletteResetDefaults`. Missing baselines must always fall back to the existing built-in palette defaults; do not require a migration or schema bump.
- `Set current as reset default` saves the on-screen palette state and makes it the future Reset target for only the active palette. `Use built-in reset default` deletes only that saved baseline and must not alter the currently active colors.
- `Reset this palette` resets colors/app palette values only; preserve editable palette-role labels as before. Reset baselines are preference data and remain covered by normal JSON/cloud backup behavior.
- Appearance color inputs use full-bleed native swatches without the browser's white inset. Schema remains 225.

## v2-257
- Template Manager is the return destination when `simpleTemplate()` is opened from a manager row. Preserve manager query/filter/family/hide-recurring state and scroll position across Save, Cancel, Delete, and close; do not route back to Settings.
- `templateRecurringInfo()` / `templateRecurringMatches()` are presentation helpers only. They identify recurring-linked shortcuts by exact normalized title plus any template-applied category/account/routing fields. Do not persist a new recurring flag on templates.
- Template Manager includes a runtime-only `Hide recurring-linked` filter and Recurring badges/details. Recurrence configuration continues to live exclusively in Bills.
- Schema remains 225; no JSON/CSV/Supabase/template payload migration is introduced.

## v2-256
- Transaction modal visual correction only: keep the progressive-disclosure structure from v2-250+, but use compact desktop proportions closer to the earlier Money Nest form.
- Desktop `#transactionModal` must remain viewport-bounded and vertically scrollable through `.transaction-modal-card`; long recurring/paycheck/loan edits must never become unreachable below the viewport.
- Calculator remains inline with the Amount label but must stay visually quiet and must not increase the Amount/Date row height.
- Preserve iPhone full-screen quick entry and iPad modal overrides. No transaction payload, template data, JSON/CSV, cloud, or schema changes; schema remains 225.

## v2-255
- Template suggestion metadata must not redundantly say “Applies category.” Category is a core shortcut field and is already conveyed by the option/category label; `templateFieldSummary()` should surface only additional autofill fields beyond title/category.
- Preserve template data/ranking/application behavior and all CSV/JSON/Supabase compatibility. Schema remains 225.

## v2-254
- Transaction-template autocomplete must remain open when focus moves from `txTitle` into `#txTemplateSuggestions`, including the `<summary>` used to open a family’s option list. Do not hide suggestions solely because the title input blurred when the new active element is inside the suggestion popover.
- Selecting a concrete template option still applies that template and closes the popover normally. No template ranking, application, persistence, CSV/JSON, or schema changes. Schema remains 225.

## v2-253
- Do not show the older-schema upgrade notice as a startup banner. Keep the existing schema-upgrade information available in Settings/Data & Backup instead of interrupting app launch.
- Keep `templateManagerFamilyFilter` truly hidden when no family filter is active; author CSS must not override its `hidden` attribute.
- Keep `template-bulk-more > summary` visually consistent with rounded Money Nest buttons.
- Amount and Date must remain vertically aligned: Calculator belongs in the Amount label row, not underneath the amount input.
- Schema remains 225; do not change transaction/template payloads or JSON/CSV/Supabase formats for these UI fixes.

## v2-252
- Fixed the Template Manager launch path so DOM click/pointer events cannot become a bogus family filter (`[object PointerEvent]`). The manager now opens to the normal Active view with all active templates visible.
- Standardized visual sizing/rhythm for transaction and template editor fields and bulk-manager controls; no template schema or transaction-save behavior changed.

## v2-251
- Transaction modal fit: `#transactionModal` and `.transaction-modal-card` must remain width-compatible. Do not reintroduce a fixed/wider inner card that can force horizontal scrolling; transaction grid children/selects must be allowed to shrink with `min-width:0`.
- Template Settings is intentionally scan-first: one compact row per active normalized title family. Clicking a family opens `openTemplateCleanup(familyKey)`, which is now the bulk Template Manager.
- Template Manager supports multi-select across visible templates, search/filtering, bulk changes to status/category/type/account/routing fields, simplify-to-title+category, archive/restore/delete, exact duplicate merge, and deliberate same-title merge. Bulk edits must never alter saved transactions.
- A bulk value of “Don't autofill this field” disables only the matching `fields.*` application flag and preserves the dormant saved field value for backward compatibility. Applying a value enables that field.
- Any template intentionally edited through `simpleTemplate()` or the bulk manager becomes `source:"manual"`; this prevents later automatic learning from overwriting custom rules. Automatic learning still creates title+category-only shortcuts and recurring series/occurrences still create no template clutter.
- Never merge templates merely because titles match. Only exact-signature cleanup or an explicit selected same-title merge may remove variants.
- Preserve existing template family/variant/default/archive fields and CSV columns. No JSON/CSV/Supabase/schema changes; schema remains 225.

## v2-250
- Transaction entry is now progressive-disclosure UI only. Preserve all existing transaction IDs/fields and save semantics: primary fields are title, amount/date, account/category, type/status; routing, recurrence, links, notes, loan breakdown, and edit actions remain available behind contextual disclosures.
- `txAccount` moved into the primary form; `txRoutingDetails` now contains only optional card/debt and transfer/payment destinations. Do not move routing data or change transaction payload semantics.
- Template autocomplete should show one best/context-aware variant per title family first; extra variants stay selectable through the compact options control. Never collapse/merge saved variants merely because titles match.
- Template Settings families start collapsed. Archived variants and destructive/default/archive controls remain available after opening a family or Cleanup, but should not dominate the scan view.
- `simpleTemplate()` uses explicit “Don't change” values for optional fields. When a field is not applied, preserve its dormant saved value for backward compatibility; only its `fields.*` application flag is disabled.
- Automatic lightweight templates still store title + category only, recurring series still do not generate template clutter, and template CSV family/variant metadata remains compatible. Schema remains 225.

## v2-249
- Dashboard/Needs Review past-planned findings use `pastPlannedNeedsAttention(tx, 7)` and must not flag a transaction until it is more than 7 days past its planned date.
- Credit Card `paymentStatus` is now presentation-derived through `automaticCreditCardPaymentInfo()` / `debtDisplayPaymentStatus()`. Preserve the legacy saved `paymentStatus` field for imports/exports and non-credit debt types; do not migrate or delete it.
- Automatic Credit Card status precedence: statement balance ≈ $0 AND minimum due ≈ $0 => Paid; active non-archived recurring linked payment series => Autopay; linked planned payment in the relevant statement due cycle => Scheduled; linked cleared payment in that cycle => Paid; otherwise Unpaid.
- `creditCardRelevantDueDate()` anchors the payment due cycle to the saved statement date when available so missed payments remain detectable after the calendar due day passes.
- Dashboard Needs Attention flags automatic Unpaid cards when their relevant due date is within 7 days or past due. $0 statement/$0 minimum cards do not count as needing payment planning even if newer charges increased current balance.
- Credit-card edit/update UIs show payment status as automatic; the manual status selector remains for loans, medical debts, and BNPL as before.
- Schema remains 225. No JSON/CSV/Supabase shape changes.

## v2-248
- Calendar drag/drop must work for cleared recurring occurrences, not only planned occurrences.
- `moveTransactionOccurrence()` updates both `dateOverrides[originalDate]` and an existing non-deleted `occurrenceOverrides[originalDate].date`; otherwise the cleared occurrence override wins during `applyOccurrenceOverride()` and makes the transaction appear not to move.
- This is a date-editing fix only. Preserve cleared status, recurrence lineage, linked transaction/payment metadata, storage/export formats, and schema 225.

## v2-247
- iPhone now has a task-first presentation layer: Home, Future, Accounts, and More. Desktop/iPad navigation and management workflows remain intact.
- `renderMobileHome()` is presentation-only and uses existing `safeToSpend()`, transaction expansion, and attention calculations. Full Dashboard review/action tools are still present and can be revealed on phone.
- `renderMobileFuture()` uses existing account balance/forecast helpers and a runtime-only account/horizon selection. The What-if preview subtracts a temporary hypothetical spend from projected daily balances and never saves a transaction or changes data.
- Mobile Add Transaction uses CSS/runtime dialog classes only; the existing transaction form, field IDs, validation, templates, save logic, recurrence, links, loan breakdowns, and exports remain unchanged.
- No schema migration or saved field is introduced; schema remains 225.

## v2-246
- Bills rendering bug fix: recurring dedupe must retain prepared render fields such as `nextDate` and `billInfo`; do not replace prepared rows with raw canonical transactions.
- `billCardHTML()` has a defensive display-date fallback, but recurring schedule/date calculation logic itself is unchanged.
- Schema remains 225 and no saved-data format changes are introduced.

## v2-245
- Visual/UX overhaul pass 3 simplifies Accounts without changing account/debt math, storage, or schema.
- Cash-account reorder controls are runtime-only Arrange mode UI; account ordering still uses the existing `order` field and reorder helpers.
- Debt tools are collapsed by default; per-row due/min Update was removed only from list presentation and remains available in debt detail.
- Detail action menus are presentation-only and keep existing edit/payment/adjustment functions intact.

## v2-244
- Visual/UX overhaul pass 2 keeps Dashboard Action Center groups closed by default and reduces Bills/Budgets visual clutter without changing finance calculations or saved data.
- Bills use compact category-accented list rows; Archive/Restore/Reactivate moved into the bill detail modal, while filters/repair tools are collapsed until needed.
- Budget Review and Monthly Budget Targets use flatter rows/section separators with less redundant UI.

## v2-243
- Visual/UX overhaul pass 1 reduces shared card/panel visual weight and restructures Dashboard hierarchy without changing saved data or finance calculations.
- Dashboard uses a compact alert metric strip, a lowest-cushion Safe to Spend focus, shorter Upcoming preview, and collapsible Action Center groups.
- Action Center still surfaces the same attention/debt/statement data; preview limits are presentation-only and link back to Calendar/Accounts for the remainder.

Money Nest Developer Rules

This file is the working guide for Codex or any AI coding agent editing **Money Nest**.

Money Nest is a custom static GitHub Pages app for personal budgeting, debts, bills, calendar cashflow, budgets, and paycheck-to-paycheck planning.

## Current expected version

Latest known version: `money-nest-v2-356`

### v2-315 Settings + shared controls/forms CSS consolidation guardrails

- Current Settings structure is the scan-first disclosure layout (`settings-collapsible`, `settings-summary-main`, `settings-collapse-body`) plus the v2-251/v2-311 scan-first transaction-template library and Template Manager. Do not restore the retired template-family/variant library CSS or old recurring scope-box form styling.
- Shared `button` / `.file-label` transition behavior and `.ghost` / `.file-label` shadow behavior now live with the canonical shared-control/palette rules rather than a later duplicate polish block. Preserve the resulting visual state across desktop/tablet/mobile.
- The old `.template-manager-category` column and pre-manager flexible-template field-toggle UI are removed because current render code no longer emits them. Keep current Template Manager rows three-column (checkbox/content/edit) unless a deliberate redesign is requested.
- CSS cleanup remains presentation-only and parity-first. Schema remains 226; storage key remains `moneyNest.v2.113`; regression suite remains 14 checks.

### v2-314 Dashboard + Bills/Budgets CSS consolidation guardrails

- Current Dashboard markup is the v2-243+ hierarchy (`dashboard-metric-strip`, `dashboard-primary-grid`, `dashboard-review-panel`, `dashboard-action-*`). Do not restore the retired pre-v2-243 `.dashboard-stack` / `.action-center-grid` / `.action-item` layout layer.
- Bills list/filter/card/archive structure is now self-contained in the canonical v2-244 section. Preserve the current responsive card geometry and archive summary behavior; do not reintroduce the older v2.0/v2.24/v2.207-v2.210 Bills layout overrides.
- Budget Review retired helpers such as the old review grid/bar/target/wide-grid wrappers were removed because current render code no longer emits them. Keep active Budget Review, Budget Manager, spending pie/trend, and detail-modal selectors separate from retired markup.
- CSS cleanup remains presentation-only and parity-first. Schema remains 226; storage key remains `moneyNest.v2.113`; regression suite remains 14 checks.

### v2-313 Accounts CSS consolidation guardrails

- Accounts/debt iPhone compaction now has one scoped late layer under the v2-245/v2-313 Accounts section. Do not reintroduce the old unscoped v2-168/v2-173 account-card/debt-card mobile overrides.
- Preserve current cash-account row, credit-utilization, debt-group/card, and account/debt detail layouts across desktop, tablet, iPhone, and iPad unless a visual change is explicitly requested.
- Continue CSS cleanup by proving cascade parity first, then deleting superseded declarations; avoid broad selector rewrites.
- No schema/data changes. Schema remains 226; storage key remains `moneyNest.v2.113`; regression suite remains 14 checks.

### v2-312 CSS consolidation guardrails

- First CSS cleanup pass intentionally preserves the existing visual result; do not use this work as permission for a broad visual redesign.
- Calendar transaction-chip final state now lives in the `v2-312 calendar chip consolidation` block rather than the old v2.100-v2.106 rollback stack. Preserve planned/cleared opacity, borders, category colors, compact sizing, and desktop/iPhone/iPad overrides.
- When cleaning CSS, prefer proving cascade parity and deleting superseded layers over changing selectors/styles wholesale. Keep platform-specific iPhone/iPad rules intact unless a visual change is explicitly requested.
- Transaction-modal cleanup in this release is structural only (merged duplicate base/media declarations); resulting desktop/mobile/iPad styles must remain equivalent.
- No schema/data changes. Schema remains 226; storage key remains `moneyNest.v2.113`; regression suite remains 14 checks.

### v2-311 template intelligence / cleanup guardrails

- Manual/custom transaction templates remain fully visible and must never be quieted by learned-template confidence rules.
- Active auto-learned templates are runtime-classified from real transaction history: **useful** = 2+ matching uses, **dormant** = 0–1 matching uses with a normal title, **junk candidate** = suspicious very-short/numeric title. Do not persist a new confidence field solely for this classification.
- Dormant learned templates stay out of broad/partial autocomplete but remain available when the user types the exact saved title again. Useful learned templates remain eligible for ordinary partial autocomplete. Junk candidates stay out of normal autocomplete until deliberately edited/reviewed.
- Settings quick template library shows custom + useful learned shortcuts; dormant/junk learned templates remain accessible in Manage Templates.
- Archiving a learned template is deliberate: `rememberTransactionTemplate()` must not silently unarchive it later.
- Template cleanup/intelligence must never modify existing transactions, recurring series, budgets, or financial calculations. Schema remains 226.


### v2-310 recurring quick-action delete metadata
- Desktop right-click and touch long-press Delete must snapshot `contextTxMeta` before `hideTxContextMenu()` clears the global context state. Pass that snapshot into `deleteTransactionById(id, meta)`.
- `transactionDeleteMeta()` is the shared fallback for delete target dates. Generated recurring occurrence deletes must use the clicked `originalDate` / `occurrenceDate`, not silently fall back to the recurring template's anchor date.
- **Delete this occurrence only** must add a deleted occurrence override for only the clicked date and preserve both earlier and future occurrences.
- Regression coverage is now 13 checks. Schema remains 226; no JSON/CSV migration.

### v2-309 archived-debt restore visibility
- `setDebtArchivedState(..., true)` intentionally opens the in-memory Archived debts section so the just-archived record and Restore action are immediately visible. Do not regress archive into a visually disappearing action.
- `archivedDebtSectionHTML()` is the canonical archived-debt Accounts markup. Keep the Restore action in that helper and keep archived cards linked to `openDebtDetail()`.
- When the archived section is collapsed, its summary must clearly communicate that it can be opened to view/restore records.
- Regression coverage is now 12 checks, including an archived BNPL visibility/restore check. Schema remains 226; storage key remains `moneyNest.v2.113`.

### v2-308 debt archival / historical-link integrity
- Debts now support optional `archived` + `archivedAt` metadata. `debtById()` must continue to resolve archived records so historical transaction labels/links remain intact.
- Use `activeDebts()` for live debt totals, Dashboard reminders/attention, utilization, active Accounts groups, financial-picture active debt totals, and new card/debt payment choices. Do not globally change `debtById()` or erase archived records from saved data.
- Archived debts render only in the Archived debts area and their detail/history remains readable. v2-309 auto-opens that area immediately after archive so Restore is visible; it can still be collapsed manually. New spend/payment actions are disabled until Restore.
- Permanent delete is intentionally separate and destructive. It may leave historical transaction references, which Maintenance reports as removed-debt links; do not silently rewrite those transaction IDs.
- Debt CSV export/import preserves `archived` and `archivedAt`; older CSV/JSON data defaults to active. Schema is now 226; storage key remains `moneyNest.v2.113`.
- Regression coverage is now 11 checks, including archive/history preservation + restore.

### v2-307 expanded-occurrence cache
- `expandedTransactions()` now caches canonical recurrence expansion by active dataset object + requested horizon. Do not add a second projection cache around individual screens.
- Always return caller-safe arrays from the cache; downstream code may sort/filter/annotate its local rows without mutating the cached array.
- Any in-place financial-data edit that is about to render must pass through `saveData()`, which invalidates the cache. Full dataset replacement paths (cloud load, JSON import, Undo, Clear All) also invalidate explicitly.
- Real data and each Planning scenario are separate dataset objects/cache buckets. Switching contexts must never mix expanded rows between them.
- Regression coverage is now 10 checks, including cache reuse and stale-data invalidation. Schema remains 225; no JSON/CSV migration.

### v2-306 canonical recurrence engine
- `recurrenceRuleFor()` + `recurrenceOccursOn()` are the canonical cadence matcher for weekly, biweekly, monthly, last-day-month, yearly, every-X-days, and nth-weekday rules. Do not add a second cadence switch inside projection/reporting code.
- `materializeRecurrenceOccurrence()` is the canonical conversion from an original schedule date to its concrete occurrence. It owns weekend handling, date overrides, occurrence overrides/deletions, recurrence end-date enforcement, and Planning route repair.
- `expandedTransactions()`, Bills next/due evaluation, and latest bill occurrence should use that shared materializer rather than independently applying weekend/override rules.
- Keep the base-row compatibility exception in `expandedTransactions()`: legacy malformed rows remain visible even if their stored recurrence end date predates the base row. Generated dates still obey the end date.
- Preserve moved-earlier look-ahead, DST-safe `daysBetween()`, cleared occurrence overrides, archived-bill semantics, and post-expansion cash-account filtering.
- Regression coverage is now 9 checks. Schema remains 225; no JSON/CSV migration.

### v2-305 canonical cash-account projection path
- `cashAccountPerspective(tx, accountId)` is now the canonical source of per-account cash effect: income/paycheck positive, expenses negative, transfers source-negative/destination-positive. Calendar cards and balance math must not re-implement these signs independently.
- `cashAccountOccurrences()` and `cashAccountOccurrencesForAccounts()` are the canonical post-expansion account relevance helpers. Always expand recurring rules first, then filter concrete occurrences by `accountId` OR `transferToAccountId`.
- `expandedCashTransactionsForAccount()` remains only as a backward-compatible alias while older callers/tests are migrated incrementally.
- Calendar `calendarCashEffect` comes from the canonical account perspective and daily running balances sum that value. Keep this in sync with `txEffectOnCash()`.
- Regression coverage is now 7 checks, including explicit Calendar-vs-account cash-effect parity.
- This is intentionally an incremental refactor: do not broadly rewrite recurrence generation or saved transaction shapes. Schema remains 225.

### v2-304 stabilization diagnostics
- Settings now includes a read-only Maintenance & diagnostics section. It may surface cleanup opportunities, but must not delete/rewrite records automatically.
- `runMoneyNestRegressionTests()` is the lightweight in-app regression harness. Keep it synthetic and restore the live `data` / `rootData` context in `finally`.
- Current regression coverage protects DST-safe recurrence, Planning transfer source/destination math, recurrence end dates, Planning paycheck regeneration + cleared overrides, BNPL no-schedule fallback, and JSON/planning-scenario normalization.
- `?selftest=1` writes the regression pass/fail result to `document.documentElement.dataset.moneyNestRegression` for headless smoke checks.
- Maintenance storage sizing uses a conservative 5 MB localStorage budget as an early warning only; it must not claim the browser's exact quota.
- Historical transaction links to removed debts are informational, not automatically destructive cleanup targets.

### v2-303 BNPL installment creation + recurrence end dates
- New/orphan BNPL debts must be able to create a finite installment schedule directly from Add/Edit Debt. Schedule rows are individual linked planned transactions so dates/amounts can be edited before save and there is no accidental infinite recurrence.
- Never duplicate an existing linked BNPL installment schedule when editing a debt; when a schedule exists, edit/move the linked transactions instead.
- If a BNPL debt has no linked installments, Remaining Balance falls back to the saved debt balance and unscheduled BNPL status/due text must not imply it is already paid. Once any linked schedule exists, the linked schedule is authoritative; all-cleared installments must show $0 remaining.
- Preserve the saved starting/original purchase amount when rebuilding only the remaining installments of an older orphan BNPL account.
- Transaction recurrence may optionally save `recurrenceUntil`; blank still means indefinite. Preserve existing recurrence overrides and CSV/JSON compatibility. Schema remains 225.

### v2-302 DST-safe recurring schedule math
- `daysBetween()` must count calendar dates via UTC-normalized date parts, not raw local-time milliseconds. DST transitions otherwise turn nominal 7-day spans into 6.958/7.042 days and break recurrence modulo checks.
- Weekly, biweekly, and every-X-days recurrence expansion must remain stable across spring-forward/fall-back boundaries in both Real and Planning modes.
- Preserve v2-301 source/destination transfer projection semantics and recurrence overrides. No schema change; schema remains 225.

### v2-301 Planning recurring-transfer projection order fix
- Expand recurring scenario transactions before applying any cash-account filter. Account relevance is `tx.accountId === accountId || tx.transferToAccountId === accountId`.
- `expandedCashTransactionsForAccount()` is the shared source for account-balance projections; Calendar filtering must use the same post-expansion source-or-destination rule.
- `cashTransferEffectOnAccount()` defines transfer math: source side is negative, destination side is positive, and a same-account route nets to zero. Do not reintroduce source-only filtering before recurrence expansion.
- Keep recurrence overrides authoritative and preserve one-time/planned transfer behavior. No schema change; schema remains 225.

### v2-300 Planning transfer + paycheck projection fixes
- In Planning Mode, recurring cash transfers must retain both source and destination route fields through recurrence expansion. Generated transfer occurrences affect `accountId` negatively and `transferToAccountId` positively; explicit per-occurrence route overrides remain authoritative.
- Keep Calendar filtering/display, account projected balances, and running-balance ordering aligned with those same two-sided transfer semantics. Route-first fallback is Planning-only so stale scenario metadata cannot hide a transfer destination; do not alter Real-mode behavior.
- Future planned auto-paychecks in a scenario are derived from that scenario's live `settings.paycheckProfiles` on expansion/render. Ignore stale saved paycheck amount/rate metadata for Planning projections; preserve cleared paycheck amounts/history.
- Plan settings owns scenario-only Mak/Ty paycheck assumptions. Editing these values must update future Planning projections after save without mutating root/Real paycheck settings or transactions.
- Preserve occurrence overrides, cleared history, JSON/CSV/cloud compatibility, schema 225, and storage key `moneyNest.v2.113`.

### v2-299 Compact Planning Calendar header
- Keep the desktop Calendar toolbar height consistent between Real and Planning modes. Do not put the planning scenario selector or Plan settings action back into the toolbar; they belong in `#planningModeBanner`.
- `#planningModeBanner` contains the scenario selector, the planning safety/start-date copy, Plan settings, and Back to real. Keep it compact on desktop and stacked/touch-friendly on small screens.
- This is presentation-only; Planning scenario data isolation, schema 225, and storage key `moneyNest.v2.113` are unchanged.


### v2-298 Planning palette consistency
- Planning scenario datasets must not own an independent visual theme. `settings.appearance` is mirrored from the authoritative root dataset during scenario normalization and whenever Calendar switches into a planning context.
- This repairs older scenarios that may have persisted a temporary/default palette and prevents Planning Mode from changing category/app colors.
- Mode/scenario switches explicitly reapply the palette so the Calendar updates immediately without requiring navigation away and back.
- Financial scenario isolation is unchanged; only app-wide appearance state is shared. Preserve schema 225 and storage key `moneyNest.v2.113`.


### v2-297 Calendar savings account view
- The Calendar `View` account dropdown now includes savings accounts in addition to checking accounts.
- This works in both the real-finances Calendar and Planning Mode, using whatever accounts exist in the active data context.
- `All checking accounts` remains checking-only; savings is shown when explicitly selected.
- Transfers into/out of savings use the existing account-perspective calendar logic, so savings inflows/outflows and running balances display correctly.

### v2-296 Planning scenario start date
- New planning scenarios accept a user-selected `snapshotDate` / **Plan starts** date instead of always using today. Default remains today.
- Non-recurring scenario transactions are copied only when dated on/after the chosen start date; active recurring source schedules are still copied so later occurrences can generate normally.
- For a start date after today, seed each selected scenario account with its real **projected** balance through the day before the start date. This intentionally includes real planned and recurring activity before the scenario begins.
- For start dates today or earlier, preserve the existing cleared-balance snapshot behavior through the day before the chosen date.
- The chosen date is fixed at creation; changing real finances later must not auto-sync the scenario. Preserve schema 225 and storage key `moneyNest.v2.113`.


### v2-295 Calendar Planning Mode
- Calendar can switch between the real dataset and a named **Planning scenario**. Planning mode must remain a sandbox: edits may persist inside `settings.planningScenarios`, but must not mutate the root real accounts/transactions, Bills, Budgets, debts, templates, or reporting.
- `rootData` / `moneyNestRootData()` is the authoritative real Money Nest blob. `data` may temporarily point at a scenario dataset only while Calendar is in Planning mode. Any non-Calendar view must restore the real data context.
- Scenario creation is a **one-time snapshot**. Copy the selected cash accounts, their cleared balance entering the snapshot date, active recurring schedules that touch those accounts, and non-recurring transactions dated on/after the snapshot date. Never auto-sync a scenario after creation.
- Keep account ids/names stable inside the scenario so the Calendar/account selector looks familiar. Do not expose cloned accounts as extra real Accounts entries.
- Planning transfers between selected scenario accounts affect both planning copies. If only one side of a transfer belongs to the selected scenario, blank the external side in the scenario copy so it remains one-sided hypothetical cash movement and cannot touch a real account.
- Scenario balances/Calendar must ignore copied pre-snapshot recurring history; use `planningScenarioMeta.snapshotDate` as the lower bound while retaining the original recurring rule so future occurrences still generate.
- `saveData()`, JSON backup, and cloud payloads must serialize the **root** blob so scenarios persist while real data remains authoritative. Scenario edits should not create real-finance undo snapshots. Successful cloud/JSON restore resets to Real mode and replaces `rootData`.
- Planning transaction edits must not create/update real transaction templates. Bills/Budgets and other management pages remain real-only.
- Preserve schema 225, storage key `moneyNest.v2.113`, old backups, and all existing recurrence/budget/bucket behavior.



### v2-294 Bucket-aware category filters + recurring-spend classification
- In transaction-facing category filters/highlights, selecting protected category id `mak-spending` or `ty-spending` means **effective Spending bucket membership**, not literal `tx.categoryId` equality. Normal category ids continue to match the real category.
- Use `transactionMatchesCategorySelection()` for Calendar Highlight, account/timeline category filters, Bills category filters, and category-only spending drill-downs. Do not apply this alias rule to category editing/cleanup, template category fields, or Budget category definitions; those still refer to real categories.
- `transactionBelongsToRecurringBill()` legacy fallback must be conservative for ordinary unlinked expenses. Same cash account + same category alone is insufficient; a plain expense also needs matching title/notes identity before it can inherit recurring-Bill status. Strong routed card/debt/transfer matching remains unchanged.
- Do not migrate existing Mak/Ty Spending category history or rewrite user data. Effective bucket fallback preserves old history.

### v2-293 Spending bucket transaction markers
- Transaction-facing displays should show a compact **emoji-only** marker for an effective Mak/Ty Spending bucket. Do not print the full bucket name beside ordinary transaction rows/chips.
- The marker emoji must come from the live `mak-spending` / `ty-spending` category record so Settings category edits update all markers automatically. Keep a tooltip/aria label with the bucket name for discoverability/accessibility.
- Full bucket label text remains appropriate in selectors, Budget configuration, Template configuration, and search matching; this rule is about concise transaction display.
- Mak Spending / Ty Spending remain protected category ids and their emoji is editable through the normal Category editor. Do not create a duplicate bucket-emoji preference field.

### v2-292 Recurring occurrence action status
- Generated recurring occurrences after the source/template date must default to `planned` unless `occurrenceOverrides[originalDate]` explicitly supplies another status.
- `transactionForOccurrenceForm()` must mirror the generated-occurrence default used by `expandedTransactions()`. Context-menu actions, long-press actions, and the transaction editor all depend on this helper.
- Do not infer a generated occurrence's status from the recurring source transaction itself; the source may be cleared while later occurrences are still planned.
- Marking one occurrence cleared/planned remains occurrence-only and must not change the recurring template's default or sibling occurrences.

### v2-291 Effective-date recurrence cutoff
- `expandedTransactions(untilISO)` must include a recurring occurrence when its **effective/display date** is on or before `untilISO`, even if its original recurrence date is later.
- This matters for `previous-friday` weekend handling and explicit `dateOverrides` / `occurrenceOverrides` that move an occurrence earlier.
- Expansion may look ahead to the later original date only to discover a moved-earlier occurrence; ordinary future occurrences must not leak past the requested cutoff.
- Account Actual, Calendar cleared balances, budget/report month ranges, and other through-date calculations should therefore agree on moved occurrences.

### v2-290 Accounts live-balance refresh
- Transaction save, modal delete, context delete, and cleared/planned toggles now re-render the active view after `saveData()`.
- This fixes stale Accounts `Actual`/Safe cards when transaction state changed while Accounts or Account Detail was already open.
- The underlying `accountBalance(..., false, todayISO())` math is unchanged; Calendar and Accounts continue to use the same cleared cash effects.

### v2-289 Startup local-data hydration safety
- `SPENDING_BUCKET_IDS` must be initialized before the first `loadData()` / `normalizeData()` call. Startup normalization currently validates transaction and budget bucket ids, so moving bucket constants below `data = loadData()` reintroduces a TDZ startup failure.
- `loadData()` must never overwrite an existing `moneyNest.v2.113` value with starter data merely because parsing/normalization threw. Preserve the stored browser copy and set the startup-load failure guard instead.
- While the startup-load failure guard is active, `saveData()` must refuse to overwrite the preserved browser copy. A successful explicit cloud load or JSON backup import clears the guard.
- Backup Health must show **Local data not loaded** while the guard is active; do not claim **Backed up** based only on backup timestamps when the current session did not hydrate local data.
- Schema remains 225; storage key remains `moneyNest.v2.113`.

### v2-288 Dynamic budget amount rules
- Budget target ownership/matching is unchanged; this version changes only how the monthly target amount is calculated.
- Budget `amount` remains the backward-compatible base/unit amount. `amountMethod` defaults to `fixed` and may be `fixed`, `occurrence`, or `paycheck`.
- `occurrence` uses `occurrenceWeekday` (0–6) and multiplies the base amount by that weekday's count in the selected Budget month.
- `paycheck` uses `paycheckOwner` (`Mak` or `Ty`) and multiplies the base amount by that person's scheduled paycheck occurrences returned from the existing transaction recurrence engine for the selected month. Do not create a separate paycheck recurrence model in Budgets.
- `monthlyAmountOverrides` is an optional `{ "YYYY-MM": number }` map. A valid month override supersedes the calculated target only for that month.
- Use `budgetTargetForMonth(budget, month)` anywhere the UI needs the effective monthly target. Do not read `budget.amount` directly for Budget Performance/remaining/%/Monthly targets totals or budget details.
- Budget Manager may display the base rule, but Budget Performance should always show the effective month target plus a readable formula for non-fixed rules.
- Editable Budget CSV fields: `amountMethod`, `occurrenceWeekday`, `paycheckOwner`, `monthlyAmountOverridesJSON`. Missing/old fields default to Fixed monthly.
- Personal Spending bucket exclusivity and v2-287's view-filter boundaries remain exactly as before.

### v2-287 Budget Review filter boundaries

- **How you did vs budget** is the stable monthly plan and must not be filtered by Budget Review's Bills/Extra or Mak/Ty/Joint spending-view controls. Calculate each budget against the full selected month using only the budget's own category, Spending bucket, and account scope. Budget detail opened from a performance row must use the same membership rules.
- Spending-view controls are analysis filters. They may continue to affect Spending by Category, spending/income summary activity, month comparison, and spending trend, but not configured budget performance.
- Spending by Category must remain descriptive category analysis even after personal Spending buckets. Bucketed transactions stay visible under their real category, but the category view must not imply that all spending in that category consumes a category-only budget. Avoid “spent of budget” labels in the category pie/legend when bucket ownership can exclude some of those transactions from that budget.
- Keep v2-286 bucket exclusivity unchanged: personal bucket controls budget ownership; category remains available for reporting. Keep Bills/Extra classification independent from bucket ownership.

### v2-286 personal spending budget ownership rules

- A transaction with an effective personal `spendingBucketId` (`mak-spending` or `ty-spending`, including the legacy-category fallback) must **not** match ordinary budgets that do not explicitly target that same bucket. This prevents one personal purchase from consuming both a personal bucket budget and an unrelated category-only budget.
- A bucketed transaction may match a budget only when `budget.spendingBucketId` equals the transaction's effective bucket. Existing selected category(s) and account scope on that same bucket budget may still narrow the match.
- Transactions with no effective personal bucket continue to use existing category + account budget matching. Category remains available for reporting/pie/category breakdowns even when bucket ownership controls budget membership.
- Keep Bills/Extra spending classification separate from budget ownership. Preserve category spending-view overrides, recurring detection, overall transaction totals, schema 225, storage key, and JSON/CSV/cloud compatibility.

### v2-285 personal spending bucket rules

- Transactions may store optional `spendingBucketId`, currently `mak-spending`, `ty-spending`, or blank. Category remains the purchase purpose; bucket represents whose personal/discretionary allowance it counts against. Do not replace real categories such as Beauty/Food/Shopping with the bucket.
- For backward compatibility, a transaction with no explicit bucket but category `mak-spending` or `ty-spending` has that category id as its effective bucket. Do not mass-rewrite historical transactions.
- Budgets may store optional `spendingBucketId`. Budget selectors are ANDed: selected categories (if any) + selected bucket (if any) + account scope. A bucket-only budget may have zero category ids and therefore matches all categories in that bucket. At least category(s) or a bucket is required.
- Bucket-targeted budget detail must preserve a Category breakdown so personal allowance totals remain explainable by what the purchases were for.
- Template lightweight defaults are title + category + spending bucket. Legacy templates without the field must not unexpectedly clear/apply a bucket.
- Preserve `spendingBucketId` in transaction, budget, and template JSON/CSV paths while accepting older data without it. Card-spend/payment conversion paths should copy the effective bucket. Keep `mak-spending` and `ty-spending` category ids protected because they anchor bucket labels, even if few transactions use them directly as categories. Schema remains 225.

### v2-284 recurring-health reviewed amount rules

- Recurring Health **Amount changed** findings are dismissible via **Mark reviewed**. Store the acknowledgement in `data.settings.recurringHealthReviews`, keyed by canonical recurring-series ID. Keep this state in normal app data so JSON backups and cloud sync preserve it.
- For `amount-drift`, store the acknowledged observed/recent amount as `acceptedAmount`; do not mutate the recurring series amount, recurrence rule, or cleared history when the user merely marks a warning reviewed.
- Suppress the same amount-drift warning while repeated cleared payments remain within the same small tolerance of the acknowledged amount. If a materially different amount later repeats strongly enough to satisfy the existing conservative drift detector, surface a new warning.
- Bills rows and bill detail health should offer the review action for amount-drift. Provide a way to restore reviewed warnings globally and per series.
- Preserve the existing conservative detector requirements (two newest cleared payments must agree and materially differ from the saved series estimate). Preserve schema 225 and all existing JSON/CSV/cloud compatibility.

### v2-283 possible recurring-charge detection rules

- Bills may surface **Possible recurring charges** from cleared one-off expenses that are not already represented by a recurring series. Keep this detector conservative: a two-month candidate requires the same normalized title, route/account/category, exact amount, consecutive-month timing, and roughly the same day/month-end position.
- A candidate must be recent (latest charge within roughly 45 days). 3+ observations may allow only a very small amount drift. Do not broaden this into aggressive merchant-frequency guessing that would flag ordinary food/gas/shopping habits.
- Suppress a candidate if an active recurring series already represents the same title/route/amount. Archived/ended series may be detected again if charges resume.
- **Schedule** must create/open a new future planned recurring transaction from the detected pattern; never rewrite cleared historical transactions into a recurring root. Month-end patterns should prefill `last-day-month`, otherwise monthly.
- **Dismiss** is local UI state keyed to the latest matched charge, so another new matching charge can re-surface the finding. Restore dismissed clears that UI state.
- Possible recurring candidates belong to Recurring Health review and should remain visible in Show review only. Existing Bills filters should apply using the inferred recurrence type.
- Preserve schema 225 and existing JSON/CSV/cloud data shapes.

### v2-282 Bills grouping / date-sort rules

- Active Bills page sections are **Monthly bills** then **Non-monthly bills**. Monthly-like recurrence types are `monthly`, `last-day-month`, and `nth-weekday`; all other recurring cadences are non-monthly. Do not restore Coming up/Later bucketing unless explicitly requested.
- Bills sort has separate **Schedule date** (`billFilters.sort === "date"`) and **Next date** (`"next-date"`) choices. Schedule date is cadence-based and should not jump a monthly bill to next month just because the current occurrence cleared.
- A recurring series with a past `recurrenceUntil` and no unresolved occurrence must be treated as `ended` even if its latest handled occurrence was cleared. Unresolved past occurrences may still surface as `due`. This prevents stale cleared historical dates from appearing as active “Next” bills.
- Recurring health remains a row-level warning/summary and review-only filter, not its own active grouping.

### v2-281 category spending-view override rules
- Categories may store optional `spendingType`: `auto`, `bills`, or `extra`. Missing/invalid values normalize to `auto` for backward compatibility.
- Budget Quick View classification priority is: explicit matching budget override first, then category override, then recurring-series Auto detection. Do not let a category override defeat an explicit budget override. Preserve v2-276 equal-specificity budget conflicts by falling directly to Auto recurring detection rather than letting a category override resolve the conflict.
- Category overrides are classification-only. They must not create budget targets, mutate transaction recurrence, or affect the Bills page.
- Preserve category `spendingType` in editable category CSV export/import while accepting older CSVs with no such column. JSON/cloud backups include the optional field naturally. Schema remains 225.

### v2-280 iPhone Calendar-first layout
- Phone-only dock is Calendar, Home, Accounts, More; Future is intentionally no longer a phone tab. Desktop/iPad navigation must remain unchanged.
- Phone startup/default landing is Calendar. Desktop/iPad startup remains Dashboard.
- Phone Calendar includes a horizontally scrollable account snapshot strip. Checking cards may switch the Calendar account filter; Savings opens account detail because Savings is not part of the checking-only Calendar projection.
- Phone Home shows all cash accounts with current balance and Safe to Spend/goal context. Do not regress it to a single-account hero.
- Phone quick-add should inherit a specific selected Calendar checking account when appropriate.
- Do not change Safe to Spend calculations or Calendar balance math when adjusting this UI.

### v2-279 Cloud Sync immediate render
- Render the Cloud Sync settings form from local configuration before awaiting Supabase auth/network state.
- Treat the summary **Off** text in static HTML as a placeholder only; runtime must replace it immediately from saved cloud mode.
- Auth refresh may update status/email after render, but must not blank the panel or overwrite in-progress user input.
- Preserve existing Supabase URL/key defaults, manual/auto/off modes, save/load safety checks, and cloud data shape.

### v2-278 transaction template option popover
- Keep the normal title autocomplete compact, but do not clip an opened **N options** variant menu inside the outer suggestion list's scroll viewport.
- Desktop/iPad variant menus may escape the outer suggestion scroller and should only gain their own scrolling when the variant count genuinely exceeds the viewport-based max height.
- Phone keeps the existing fixed/mobile-friendly variant menu behavior.
- This is presentation-only; template matching/apply behavior and stored template data remain unchanged.

### v2-277 budget review/editor rules
- Budgets page has one primary review surface. Do not restore a second full **Monthly Budget Targets** list unless explicitly requested.
- **How you did vs budget** is the on-page performance list; configuration belongs behind **Edit budgets** in `budgetManagerModal`.
- Budget Manager may add/edit/delete targets through the existing `simpleBudget()` editor. Closing that editor should return to the still-open/refreshed manager when launched from the manager.
- Do not add transaction-level budget assignment. Budget membership continues to use categories + included cash accounts, with v2-276 `spendingType` only changing Bills/Extra Budget Quick View classification.
- Preserve budget JSON/CSV fields, calculations, and schema 225.

### v2-276 budget spending-view override rules
- Budgets may store optional `spendingType`: `auto`, `bills`, or `extra`. Missing/invalid values normalize to `auto` for backward compatibility.
- `auto` preserves recurring-series detection. `bills` and `extra` only override classification inside Budget Quick Views; they must not mutate transactions, recurring rules, or the Bills page.
- Transaction classification may use matching budget overrides. When multiple explicit overrides match, prefer the most specific budget (fewer categories, then narrower account scope/fewer accounts). If equally specific matches conflict, fall back to automatic recurring detection.
- Preserve `spendingType` in budget CSV export/import while accepting old CSVs with no such column. JSON backups remain naturally backward compatible.
- Schema remains 225.

### v2-275 maintenance/privacy cleanup rules
- Do not re-embed personal financial/sample records in `app.js` or ship historical import-balance notes. Fresh installs use an empty starter dataset with generic categories.
- **Reset sample data** is retired. Preserve **Clear everything**, JSON backup/import, CSV compatibility, and manual-first Supabase sync.
- Transaction-to-transaction linking UI is retired because current user data had no such links. Preserve legacy `linkedTransactionIds` values in normalized data, transaction edits, JSON, and CSV so older backups remain safe; do not silently strip the field.
- Calendar Density is retired. Keep the single comfortable calendar layout and the adaptive desktop viewport behavior; do not restore Compact/Detailed controls or preferences unless explicitly requested.
- Remove helper functions only when static/reference checks confirm they are uncalled.
- Loan forecast settings and calculations were explicitly excluded from this cleanup and must remain unchanged. Schema remains 225.

### v2-274 card-payment IOU, Search return, and dialog surface rules
- In Create Card Payment, `cardPayIouDate` must recalculate with `nextPaycheckDate(cardPayIouFrom.value)` whenever the **From / paying later** account changes. The IOU date belongs to the account that will reimburse the paying account; do not assume Mak's paycheck.
- Global Search must remain open when a search result opens the transaction editor. Closing/saving the editor should reveal the same query/results and refresh them in place.
- Keep desktop/read-only dialog chrome visually rounded by removing UA dialog padding/box-shadow. Preserve `.modal-card` shadows and the dedicated `.global-search-modal` shadow.
- No schema/data-shape changes; schema remains 225.

### v2-273 adaptive desktop Calendar rule
- Do not hard-lock the desktop Calendar page with `overflow:hidden`. Keep the page scroll-free when the calendar naturally fits, but allow normal document scrolling on shorter desktop/laptop viewports.
- When entering Calendar on desktop, reset the document scroll position to the top so scroll preserved from a longer page cannot clip the calendar.
- Preserve iPad/iPhone Calendar scrolling behavior.

### v2-272 targeted surface rules
- This version intentionally starts from v2-270; do not reintroduce the rejected broad v2-271 Budgets/Accounts remap.
- Accounts: connected cash-account list surface = Soft; Credit Utilization container = Secondary and each owner card = Soft; debt company header = Secondary and its opened debt-account list = Soft. Keep rows flat/connected.
- Budgets: preserve the v2-270 flat sections. Only the actual Spending by Category content, Budget Performance list, and Monthly Budget Targets list get a Soft backing surface; do not box every row into a separate card.
- Desktop Calendar should fill the viewport without a few pixels of document scrolling. Because calendar overflow must remain visible for popovers, round edge cells directly instead of restoring `overflow:hidden` on the grid.

### v2-270 palette surface rules
- `App background` (`--bg`) controls the page/workspace backdrop. Do not mix `Main panels` into the body background; this is what keeps strongly colored Main cards distinct from the page.
- Settings hierarchy: master groups/overview = Main panels; nested settings cards = Secondary panels; fields, summary/status cards, paycheck cards, rows, and ordinary ghost controls = Soft panels.
- Bills hierarchy: page panel = Main panels; Recurring Health, Filters/tools, archived containers, and bill-health detail containers = Secondary panels; filter controls, health chips, bill lists/rows = Soft panels.
- Keep the three palette surface roles semantically distinct instead of creating derived/blended replacements unless the blend is only a hover state.

Before editing, always inspect `README.md` and confirm the current version in the repository. If `README.md` shows a different version, continue from the repo version and mention the mismatch in your summary.

## App type

Money Nest is a static front-end app. It should remain GitHub Pages friendly.

Typical files:

- `index.html`
- `app.js`
- `styles.css`
- `README.md`
- `manifest.webmanifest`
- icons/favicon files
- any other static assets already present in the repo

Do not introduce a build system, framework, backend, server dependency, or package manager unless the user explicitly asks for it.

## Non-negotiable preservation rules

When making changes, do not remove, rename, disable, or break:

- localStorage saving/loading
- JSON backup/export/import
- CSV export/import
- Supabase manual cloud saving/loading/sync
- Supabase settings/config fields
- Supabase sync buttons or save/load behavior
- existing user data handling
- GitHub Pages compatibility
- PWA/mobile install support
- existing app pages unless explicitly requested

Supabase cloud sync is an additional manual cloud-save option. It does **not** replace localStorage or JSON backups.

Never create, commit, upload, or request real personal finance JSON backups or private user financial data.

## Data safety rules

Money Nest user data may contain sensitive financial information.

The app code belongs in GitHub. User backup/data files do not.

Do not commit:

- real JSON backups
- exported financial reports
- CSVs containing real user data
- Supabase secrets/private keys
- personal financial screenshots
- private account information

If sample data is needed, use clearly fake/sample data only.

## Required workflow for every change

Before editing:

1. Inspect the relevant files.
2. Confirm the current version from `README.md`.
3. Briefly identify the likely files to touch.
4. If the request is vague or risky, ask for clarification before editing.

When editing:

1. Make the smallest safe change that solves the request.
2. Preserve existing behavior unless the user explicitly asks to change it.
3. Avoid broad rewrites.
4. Keep desktop layout mostly the same unless the user asks for desktop changes.
5. Mobile/iPhone layout may be more app-like and can differ from desktop.

After editing:

1. Bump the app version to the next version.
2. Update `README.md` with version notes.
3. Run a JavaScript syntax check if possible, such as:
   ```bash
   node --check app.js
   ```
4. If there are other lightweight checks available, run them.
5. Summarize:
   - files changed
   - exact user-facing changes
   - tests/checks run
   - whether any data schema changed
   - whether JSON/CSV import/export compatibility was affected
6. Commit changes or open a PR according to the user's chosen GitHub workflow.

## Versioning rules

Money Nest uses versioned releases like:

- `money-nest-v2-188`
- `money-nest-v2-189`
- `money-nest-v2-190`
- `money-nest-v2-191`

For each completed change:

1. Increment the version by one.
2. Update the "Current version" line in `README.md`.
3. Add a new entry at the top of `README.md` Version Notes.
4. Mention whether there were JSON/CSV schema changes.

Example README note:

```md
### v2-189

* Fixed [issue].
* Improved [behavior].
* No JSON/CSV schema changes needed.
```



### v2-204

* Budget Review uses a compact full-width six-month trend card above a larger category pie chart.
* Pie slices do not scale on hover/focus, preventing SVG paint-order overlap between neighboring slices.

### v2-202

- Budget recurring-bill exclusion recognizes edited occurrence-only replacements, including older rows that lost direct recurrence metadata.
- One-time replacements preserve recurring-source metadata.

### v2-201
- Budget Review now has an `Include recurring bills` toggle instead of the older transfer/payment toggle. Recurring transactions are excluded consistently from summaries, pie/category review, trends, budget performance, and budget detail when disabled.
- Budgets support `categoryIds` for one or multiple categories. `categoryId` remains populated with the first selected category for backward compatibility.
- CSV budgets include `categoryIdsJSON`; older CSV/JSON data using only `categoryId` imports as a single-category budget.

### v2-200
- Banking is excluded from budgeting. Savings transfers net contributions by direction.

- Current version: money-nest-v2-356. Includes the iPhone task-first Home/Future experience and streamlined mobile transaction entry, plus the Bills next-date rendering fix, visual/UX overhaul passes, completed cleared-loan breakdown sampling across recurring occurrences, Dashboard breakdown completeness alerts, in-place recurring bill series replacement, cleared-history preservation, split-series repair, combinable Budget Review filters, global search, and data-health scanning.


### v2-205
- Global search modal polish, account quick-view selected states, and recurring bill duplicate suppression.


### v2-206
- Smart Cleanup duplicate detection is stricter and now provides Review 1, Review 2, Dismiss, and Restore dismissed actions.


### v2-208

- Bills cards reserve separate columns for status/archive controls and transaction amounts so totals remain aligned and visible.

### v2-207
- Bills page now separates active rules from a collapsed Ended / Archived section.
- `billArchived`, `billArchivedAt`, and `billArchivedPreviousRecurrenceUntil` are optional backward-compatible transaction fields and are included in transaction CSV import/export.
- Archive preserves cleared history, suppresses future generation, and removes non-cleared/future linked occurrence rows; Restore re-enables the stored recurrence rule.





### v2-223
- Desktop Search moved into the Recent Places card; mobile keeps the compact topbar search control.
- Original palette was merged into Custom. Legacy `paletteId: "legacy"` data migrates to editable Custom using the original colors.

### v2-221

- Preset palettes now use broader coordinated color families and include a Red/Orange/Gold option.
- All preset palettes can be adjusted and reset. Saved edits live under `settings.appearance.paletteOverrides` and must remain JSON/cloud compatible.
- Category roles and per-category custom overrides remain the source of category color assignment; CSV fields are unchanged.

### v2-220

- Removed Calendar density controls and restored comfortable density.
- Calendar title is integrated into the toolbar to save vertical space.

### v2-219

- Fixed app startup ordering so `data = loadData()` runs only after the palette constants and normalization helpers are initialized.
- This prevents the `Cannot access MONEY_NEST_PALETTES before initialization` runtime failure that blocked rendering and navigation.
- Palette and bulk category color features remain enabled; saved-data and import/export schemas are unchanged.

### v2-216
- Calendar density controls now visibly alter the calendar; Needs Review and Smart Cleanup/Data Health are unified in a collapsible Dashboard panel, and the standalone Review page was removed.

### v2-214

- Transaction records may include `linkedTransactionIds`, an array of related transaction IDs. Link editing must keep links reciprocal and remove missing/self references.
- Needs Review is a UI inbox built from existing transactions and health scans; dismissals are local browser preferences and do not delete data.
- Calendar density is a local UI preference with compact, comfortable, and detailed modes.
- Backup health uses local metadata timestamps and must not replace JSON export or manual Supabase safety warnings.

### v2-213
- Budget Review uses a compact four-metric summary strip instead of four separate mini-cards.
- Secondary comparison and trend information lives in a collapsed `budget-more-insights` details section.
- Smart Cleanup & Data Health is collapsed by default; no data model or import/export changes were made.

### v2-212
- Accounts and Debts are now combined into one Accounts page. Cash accounts render first and the unchanged debt grouping/tools render below.
- The standalone Debts navigation item and view were removed. Legacy `setView("debts")` calls redirect to Accounts for compatibility.
- Debt detail pages return to Accounts. No saved data fields or import/export formats changed.

### v2-211
- Budget Review Quick Views now use two combinable dimensions: one spending mode (`all`, `extra`, or `bills`) plus zero or more cash-account buttons (`Mak`, `Ty`, `Joint`).
- An empty account selection means all accounts. Multiple selected account IDs are stored in runtime state and applied consistently to review totals, income, charts, trends, comparisons, budget performance, and category drill-downs.
- The older Account dropdown and Include recurring bills checkbox were removed from the Budget Review UI; recurring inclusion is derived from the selected spending mode.

### v2-210
- Removed pie shadow/edge bleed and aligned archived bill action/amount columns.

### v2-209
- Bills cards now open a bill detail/history view instead of directly opening one transaction.
- Bill details show linked cleared history plus upcoming/generated occurrences, with each row available for individual editing.
- Added Edit series inside bill details; it starts at the next occurrence and updates only that occurrence and future uncleared occurrences while preserving cleared history.


## v2-216
- Added app-wide Original, Rose, Blue, Green, Purple, Warm Neutral, and Custom color palettes.
- Added stable category palette roles so bills/essentials can stay light and flexible spending can stay dark across palette changes.
- Added optional per-category custom color overrides and preserved legacy colors for backward compatibility.
- Added palette role/custom color fields to category CSV import/export.

## v2-223
- Consolidated the sidebar into a Quick Actions card with Search, recent places, and Add Transaction.
- Grouped Settings into Appearance, Data & Backup, Automation, and App Preferences.
- Added recurring-management guidance and shortcuts to Bills.
- Added a unified transaction detail screen before editing from calendar, search, bills, accounts, and review findings.
- Added app version, schema version, and last local save status in Settings.
- Added an automatic warning when substantially older saved data is normalized to the current schema.
- Added editable per-palette labels for each category color role.

### v2-224
- Made major cards, rows, forms, calendar cells, and sidebar surfaces follow the selected app palette instead of retaining hard-coded beige backgrounds.
- Reworked the palette editor into wider, roomier cards so role labels, editable names, and color controls no longer feel cramped.


### v2-226
- Unified cash and debt account transaction-filter UI. Cash accounts now use one timeline with Status filtering rather than separate Bank/Forecast views.
- Account balances use a compact summary row and ledger filters are collapsed until requested.


### v2-226
- Transaction modal date field height/alignment fix; no data model changes.

### v2-228
- Existing transaction selections now open the editor directly again; the v2-223 intermediate detail screen is bypassed.
- Transaction-linking data and editor controls remain supported.


### v2-228
- Dashboard list-card surfaces now consistently use palette variables.


### v2-229
- Settings grouping order now starts with Data & Backup, followed by Appearance, Automation, and App Preferences. The Settings Map remains above all grouped cards.


### v2-230
- Bill-series transaction lists now use chronological soonest-first ordering.


### v2-231
- Bills **Edit series** uses `replaceBillSeriesInPlace()` rather than the generic recurring “this and future” split behavior. It keeps one active recurring template and materializes cleared occurrences before replacing future schedule data.
- Exact legacy split fragments are identified when an older recurring template ends one day before a matching replacement starts. `repairSplitRecurringSeriesData()` consolidates those fragments conservatively.
- Bills rendering and bill details resolve the canonical active fragment so old split templates do not appear as separate active/ended cards.
- Bill-series deletion from bill details or the explicit series editor keeps cleared history as non-recurring rows and removes the rule plus uncleared linked rows.
- `billOccurrenceInfo()` tracks used loose matches and does not stop on an already-handled occurrence, preventing a single payment from skipping multiple weekly/monthly due dates.
- Transaction CSV recurring linkage columns: `recurringSourceId`, `recurrenceSourceId`, `originalDate`, and `wasRecurringOccurrence`. All are optional on import.


### v2-232
- `billOccurrenceInfo()` now treats loose matched planned rows as the active upcoming occurrence. Only cleared loose matches set `handled=true`, preventing the displayed Next date from skipping over a visible planned transaction.


### v2-233
- Bills page cards resolve their displayed `nextDate` through `billDisplayedNextDate()`, which selects the earliest non-cleared linked occurrence on or after today.
- The same resolved date is used for card text, Bills sorting, card occurrence metadata, and status context.


### v2-234
- Budgets now support an optional custom `emoji` field.
- `budgetCategoryLabel()` uses the saved budget emoji first, then falls back to the category or multi-category default icon.
- Budget CSV import/export includes an optional `emoji` column; old CSV and JSON data remain valid.


### v2-235
- Budget target and performance lists now sort alphabetically by displayed budget title.


### v2-236
- `billSeriesEditOccurrence()` resolves the first non-cleared linked occurrence in chronological order and supplies its effective/original dates to the series editor.
- `openBillSeriesEditor()` and its direct-editor override now use that helper, ensuring `replaceBillSeriesInPlace()` starts regeneration from the earliest uncleared occurrence and leaves cleared history unchanged.


### v2-237
- Recurring template IDs are the primary series identity. `dedupeRecurringBillRows()` no longer collapses independent rows based on matching title/content.
- `recurringScheduleSignature()` distinguishes monthly day, yearly month/day, weekly weekday, nth-weekday position, every-N-days anchor, interval, and weekend handling.
- Legacy split-lineage inference requires both compatible content/routing and the same schedule signature.
- `deleteRecurringSeriesAndOrphans()` deletes only the canonical lineage and rows explicitly linked to it.
- Loose payment matching excludes rows linked to another recurring lineage.


### v2-240
- Added tablet-only responsive modal sizing and spacing using a coarse-pointer media query, preserving desktop and phone layouts.


### v2-250
- Keep the transaction modal common-path-first. `transactionPayloadFromForm()` and recurrence/link/payment logic remain the source of truth; the overhaul is presentation and disclosure only.
- `matchingTransactionTemplateFamilies()` ranks a best option for each title family using the existing default/context/usage scoring. Additional variants must remain reachable and independently selectable.
- Main template management is scan-first: families closed by default, archived versions nested, and destructive/default/archive operations behind secondary controls.
- The simplified template editor must preserve saved values for disabled optional fields while setting only their `fields.*` application flags to false.
- No schema, JSON/CSV, localStorage, or Supabase shape changes. Schema remains 225.

### v2-249
- Use the shared 7-day grace helper for both Dashboard and integrated Needs Review past-planned findings.
- Credit Card statuses must be derived from linked payment evidence, not manually edited `paymentStatus`. The old field remains serialized for compatibility.
- Relevant card due dates should stay tied to the current saved statement cycle when `statementDate` is present; this is required for overdue-card detection.
- Automatic Unpaid status only becomes a Dashboard alert when the relevant due date is within 7 days or already overdue.

### v2-248
- `moveTransactionOccurrence()` keeps cleared recurring occurrence overrides synchronized with calendar drag/drop date changes.
- Do not remove or recreate the occurrence override when moving it; update its `date` in place so cleared status and any loan/payment/link metadata remain attached to the same occurrence.
- Schema remains 225.

### v2-247
- Phone-only Home/Future rendering is intentionally separate from desktop/iPad management views. Keep the mobile UI task-first rather than re-expanding hidden management surfaces by default.
- The mobile Future What-if calculator is non-persistent. Do not save hypothetical amounts into transactions unless the user explicitly creates one.
- The four-item iPhone nav hides Calendar/Bills/Budgets/Settings only at the phone breakpoint; those pages must remain reachable through the More sheet and must remain visible in desktop/iPad navigation.
- Transaction quick-entry classes must not remove form fields or change save semantics; they are presentation-only.
- Data schema remains 225.

### v2-246
- `dedupeRecurringBillRows()` groups by canonical recurring-series identity but returns the prepared render row so derived `nextDate` / `billInfo` values are not discarded.
- `billCardHTML()` resolves `displayDate` defensively and never intentionally renders an undefined date label.
- Recurrence generation, bill next-date selection, storage, exports, Supabase, and schema remain unchanged.

### v2-245
- `accountReorderMode` is an unsaved runtime UI state; it does not alter backup/schema formats.
- `renderAccounts()` keeps existing balance/Safe-to-Spend/savings calculations and only changes row presentation plus when existing reorder helpers are exposed.
- `renderDebts()` keeps debt totals/status/utilization/due calculations; list-level Update is removed because `quickDebtDue()` remains in debt detail.
- Cash/debt detail secondary actions are grouped under native `<details>` menus but call the same existing functions.
- No JSON/CSV/schema/Supabase changes.

### v2-244
- Dashboard Action Center sections are collapsed on every render.
- Bills rows are compact; list-level Archive/Restore controls were moved to bill details, with return values added to archive/restore helpers only to support closing the modal after successful confirmation.
- Bills filter/repair controls are inside a collapsed disclosure; existing IDs and event bindings remain unchanged.
- Budget Review and Monthly Budget Targets are visually flattened; budget calculations and editor behavior are unchanged.
- Data schema remains 225.

### v2-243
- Dashboard markup keeps the existing `summaryCards`, `mobileQuickReview`, `safeSpendList`, `upcomingList`, `needsReviewSummary`, `needsReviewList`, and `debtSnapshot` IDs so existing render/event hooks remain compatible.
- `renderDashboard()` keeps the same Safe to Spend, attention, debt-due, statement, and budget calculations; only presentation/order/preview length changed.
- Action Center groups use native `<details>` disclosure elements. Needs Attention opens automatically only when findings exist; debt and statement groups start collapsed.
- Shared panel/card shadow/radius adjustments are CSS-only. No schema, storage, import/export, Supabase, recurring-series, budget, or loan-calculation changes.


### v2-242
- `loanBreakdownSamples()` reads expanded cleared occurrences so occurrence-level loan breakdowns contribute to forecasting.
- Only complete Principal/Interest/Fees samples train forecasts; matching history-only samples are skipped when a real transaction exists.
- `clearedLoanPaymentsMissingBreakdown()` powers a persistent Action Center warning and per-payment Needs Review findings.
- No schema change was required; existing JSON/CSV fields and older backups remain compatible.


### v2-241
- Transaction templates are grouped by normalized title into families; variants have custom labels, default/archive state, and independent field-application rules.
- Automatic template remembering stores title/category only and ignores recurring series/occurrences.
- Template cleanup supports exact duplicate consolidation and deliberate selected-variant merge/archive/delete.
- Category cleanup reports transaction counts, last use, configured references, and supports safe category merge or unused deletion.
- Template CSV includes variantLabel, isDefault, archived, source, and createdAt.

- v2-287: Budget performance is full-month and independent of spending-view/account filters; category analysis remains filterable and no longer implies category-budget ownership.
- v2-289: Budget targets can be fixed, per-weekday occurrence, or per paycheck with optional month-specific overrides; effective targets are used consistently across performance/details/manager/CSV.



## Money Nest v2-347 — per-theme background images

Settings → Appearance → App theme → Background image & panel transparency now lets each theme use its solid background, the bundled Mak collage (`backgrounds/mak-collage.webp`), or a custom uploaded image. Drag Blur (0–25px), Image overlay/fade (0–85%), and Panel opacity (60–100%) for immediate live preview, then click Save background settings. The editor's image and sliders apply to the selected theme only; selecting another theme discards an unsaved preview. Each theme's optional `settings.appearance.themeWallpapers[themeId]` record stores `source`, `blur`, `overlay`, `panelOpacity`, and (only for custom uploads) a browser-compressed WebP/JPEG data URL. Uploaded images are automatically resized and bounded to keep localStorage, JSON backups, and Supabase manageable; the included collage stores only an asset selector, not base64 image data. The bundled image file must be uploaded to GitHub along with the new code. Built-in solid themes and the independent category palette remain backward compatible, and Reset app preset resets app colors without removing the separate background-image choice. No change to schema 230 or financial calculations.
