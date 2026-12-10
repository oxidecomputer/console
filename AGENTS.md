# Principles & setup

- The console is a thin client over the Oxide API. Minimize client-only state, surface API concepts directly, and use routes to capture state.
- Before starting a feature, skim an existing page or form with similar behavior and mirror the conventions—this codebase is intentionally conventional. Look for similar pages in `app/pages` and forms in `app/forms` to use as templates.
- `@oxide/api` is at `app/api` and `@oxide/api-mocks` is at `mock-api/index.ts`.
- The language server often has out of date errors. TypeScript 7 is extremely fast, so confirm errors that come from the language server by running `npm run tsc`.
- This repo uses oxfmt and oxlint, not prettier or eslint.
- Use Node.js `^24.15.0` and npm 12+ (see `engines`/`devEngines` in `package.json`), then install deps and start the mock-backed dev server (skip if `npm run dev` is already running in another terminal):

  ```sh
  npm install
  npm run dev
  ```

- `npm run build` renders `index.html` through a temporary local preview server, so it needs to bind a localhost port. If you're running in a sandbox that blocks local port binding, the build fails at the prerender step with `listen EPERM`; run it outside the sandbox.
- To upgrade the pinned Omicron version, follow `docs/update-pinned-api.md`.

# React & TypeScript conventions

- Use `useEffect` as a last resort. Try to find a non-effect version first; see https://react.dev/learn/you-might-not-need-an-effect.md for the hard cases.
- Don't reach for `useMemo` for simple ternary/conditional logic; reserve it for genuinely expensive computation or when referential identity matters for downstream deps. `useMemo` with an empty dependency array is a sign the value belongs at module scope.
- Define helper components at the module level, not inside other components' render functions. Nested definitions get a new identity every render, which breaks state and hurts performance. This is a convention, not a lint rule. Extract nested components to the top level and pass any needed values as props.
- Use ts-pattern exhaustive match when doing conditional logic on union types, even when the union has only two variants (e.g., an API state or result union), so a variant added by the backend fails to compile until handled.
- When multiple boolean states control mutually exclusive UI, consolidate into a single discriminated union type (pairs with ts-pattern exhaustive matching).
- Avoid type casts (`as`) where possible; prefer type-safe alternatives like `satisfies`, `.returnType<T>()` for ts-pattern, or `as const`.
- Use `satisfies` to catch type errors masked by `any`-typed callbacks (e.g., react-hook-form's `onChange`). The assertion costs nothing at runtime but catches mismatches at build time.
- Add explicit type annotations on `.then`/`.catch` callbacks in generic API wrappers to prevent `any` from leaking.
- When using `!` (non-null assertion), add a comment justifying why the value is guaranteed to exist.
- Use generated API types from `@oxide/api` rather than redeclaring their shape as inline object types.
- Use `remeda` (imported as `R`) for sorting and data transformations—e.g., `R.sortBy(items, (x) => x.key1, (x) => x.key2)` instead of manual `.sort()` comparators.
- Prefer small composable predicates (e.g., `poolHasIpVersion(versions)`) that chain with `.filter()` over monolithic filter functions with multiple optional parameters.
- Comment the _why_, not the _what_. If a line's purpose isn't obvious from context, give a short reason (e.g., `// clear API error state`).

# Testing code

- Before sending a PR, run `npm run fmt`, `npm run lint`, `npm run tsc`, and `npm test run`. For e2e, run only the specs your change touches, filtered by file and test name like `npm run e2ec -- instance -g 'boot disk'`. CI runs the full e2e suite.
- Keep Playwright specs focused on user-visible behavior—use accessible locators (`getByRole`, `getByLabel`), the helpers in `test/e2e/utils.ts` (`expectToast`, `expectRowVisible`, `selectOption`, `clickRowAction`), and close toasts so follow-on assertions aren't blocked. Avoid Playwright's legacy string selector syntax like `page.click('role=button[name="..."]')`; prefer `page.getByRole('button', { name: '...' }).click()` and friends. Avoid `getByTestId` in e2e tests—prefer scoping with accessible locators like `page.getByRole('dialog')` when possible. Treat `expectVisible`/`expectNotVisible` as deprecated: use `expect().toBeVisible()`/`toBeHidden()` in new code. In spec files, prefer `expect(loc).toBeVisible()` over `loc.waitFor()`.
- Cover role-gated flows by logging in with `getPageAsUser`; exercise negative paths (e.g., forbidden actions) alongside happy paths as shown in `test/e2e/system-update.e2e.ts`.
- Co-locate Vitest specs next to the code they cover. Plain `.spec.ts` files run in node with no DOM, so keep them to pure logic. Anything that renders a component or touches a browser API goes in a `.browser.spec.{ts,tsx}` file, which runs in real browsers via Vitest Browser Mode—use `vitest-browser-react`'s async `render`/`renderHook` (`app/ui/lib/FileInput.browser.spec.tsx`, `app/hooks/use-pagination.browser.spec.ts`).
- Treat Vitest browser specs as small e2e tests: query by accessible role, label, or visible text and use retrying browser matchers. Avoid selectors coupled to CSS classes or internal DOM structure; inspect layout or computed styles only when the behavior has no semantic representation. Assert unmounted elements with `expect.element(loc).not.toBeInTheDocument()` (`.not.toBeVisible()` fails on unmounted nodes). Avoid module mocks in Browser Mode (inject callbacks or dependencies as props instead).
- For sweeping styling, layout, or routing changes, coordinate with the visual regression harness and follow `test/visual/README.md` for the workflow.
- Fix root causes of flaky timing rather than adding `sleep()` or speculative waits in tests.
- When an intermittent browser or E2E failure does not reproduce under normal repetition, retry under controlled CPU contention before concluding it is CI-only. Keep the load bounded so the browser and test runner can still make progress, enable failure-only traces (`--trace retain-on-failure`, off by default locally), and use a shell trap to clean up every churn process.
- Local Playwright runs write a compact plain-text report to `.e2e-logs/` (gitignored, one timestamped `.log` per run, last 10 kept) via the custom reporter at `test/e2e/compact-reporter.ts`. Top line is `status: ... total=N passed=N ...`; each failure is a `── UNEXPECTED|FLAKY file:line title` block followed by the error (ANSI stripped). Latest run: `ls .e2e-logs | tail -1` — Read it directly, no parsing needed.

# Mock API work

- Only implement what is necessary to exercise the UI; keep the db seeded via `mock-api/msw/db.ts` and handlers in `mock-api/msw/handlers.ts`.
- Before writing a mock handler, read the Nexus code behind the endpoint (the handler in `nexus/src/external_api/http_entrypoints.rs` and the app-layer function it calls) at the pinned `OMICRON_VERSION` rather than guessing from the OpenAPI types. Optional query params often aren't defaulted the way they look: e.g., a parent selector may be required when the child is given by name and rejected when it's given by ID. Link the Nexus source in a comment where the mock mirrors a non-obvious rule.
- Store full API response objects in the mock tables when possible so subsequent calls see the updated state.
- Enforce role checks with `requireFleetViewer`/`requireFleetCollab`/`requireFleetAdmin`, and return realistic errors (e.g., downgrade guard in `targetReleaseUpdate`).
- All UUIDs in `mock-api/` must be valid RFC 4122 (a safety test enforces this). Use `uuidgen` to generate them—do not hand-write UUIDs.
- To test error paths in E2E tests, add a sentinel (a well-known name, id, or fixture value) to the mock handler that makes it return the desired error, and drive the test through the real UI (oxlint bans `page.route`). Branch on an input the user controls (e.g., `if (body.name === '<sentinel>') throw 500`) or, if no such input is available, add a sentinel fixture that is otherwise inert. Keeping the mock backend authoritative makes the failure path reproducible in the dev server too.
- MSW starts fresh with a new db on every page load, so in E2E tests, use client-side navigation (click links/breadcrumbs) after mutations instead of `page.goto` to preserve db state within a test.

# Routing & loaders

- Add routes in `app/routes.ts` with React Router framework route helpers. Route files export a default component, `clientLoader`, and `handle` as needed. Use the local `empty()` helper for outlet-only routes; breadcrumb-bearing routes need a module exporting `handle`. Keep ordinary helper functions out of route exports so Fast Refresh can accept them.
- In route modules, use generated `Route.ClientLoaderArgs` and `Route.ComponentProps` from `./+types/<module>` for typed params. Even when delegating to a shared loader helper, wrap it in `export async function clientLoader({ params }: Route.ClientLoaderArgs)` rather than re-exporting it directly, so route params are checked per route. Shared components can keep the selector hooks (`useProjectSelector`, `useInstanceSelector`, etc.) for scoped params and memoized objects. Run `npm run tsc` to regenerate route types after changing the route config.
- In loaders, destructure the params you need (`const { project, vpc } = params`) rather than passing `params` through. It also holds params from child routes, which TypeScript won't flag as extra keys, and a query builder that forwards its argument as the API query would add them to the request and the cache key, so the component's query misses the prefetch.
- Export navigation helpers via `pb` in `app/util/path-builder.ts`, using typed `href()` calls. Every new route should get a path-builder entry and appear in `app/util/path-builder.spec.ts`'s snapshot. The spec also checks that Nexus serves `index.html` for every route (`app/api/__generated__/nexus-console.ts`), so a new non-wildcard path needs a matching Nexus route in Omicron.
- Breadcrumbs come from route `handle.crumb`; use `makeCrumb`/`titleCrumb` and provide a `path` when the parent route redirects (`app/hooks/use-crumbs.ts`). Use `titleCrumb` for side modal forms that should appear in page title but not nav breadcrumbs (check `Crumb.titleOnly` flag).
- When adding tabs or redirects, wire the canonical link in the path builder (e.g., point to the default tab) and update the sidebar/quick actions as needed.
- For tabs synced with the URL, use `QueryParamTabs` (`app/components/QueryParamTabs.tsx`).
- Keep bookmarkable filters and queries in the URL with `useSearchParams`. To update them, modify a `new URLSearchParams(searchParams)` copy and pass it to the setter—mutating `searchParams` in place changes what the current render reads before the navigation commits.

# Data fetching & error handling

- Define queries with `q(api.endpoint, params)` for single items or `getListQFn(api.listEndpoint, params)` for lists. In `clientLoader`, await required queries with `queryClient.fetchQuery` (so errors go straight to the error boundary, and throw `trigger404` on real misses) and read them with `usePrefetchedQuery`. For on-demand fetches (modals, secondary data), use `useQuery` directly.
- `usePrefetchedQuery` requires that the loader fetched and awaited the same query — the hook throws if the data isn't in the cache. Because of that guarantee, do not add `if (!data) return` guards on its results. If the loader's fetch is conditional or not awaited, the guarantee doesn't hold: use `useQuery` with a loading fallback instead.
- A query with a `refetchInterval` should also set `refetchOnWindowFocus: true`. React Query skips interval ticks while the tab is hidden, and focus refetch is off by default (`app/api/client.ts`), so without it a user returning to the tab sees stale data until the next tick.
- Use `ALL_ISH` from `app/util/consts.ts` when UI needs "all" items. Pass `sortBy` explicitly when recency matters (time-sorted Nexus list endpoints default to oldest first), and check for truncation (`items.length >= ALL_ISH`) before treating a count as complete or disabling an action based on it. After a mutation, invalidate with `queryClient.invalidateEndpoint` or seed the cache with `queryClient.setQueryData`.
- When a loader needs per-item data for a list, await the list with `queryClient.fetchQuery`, then kick off `prefetchQuery` for each item without awaiting, so render isn't blocked. Read the per-item queries with `useQuery` and a skeleton fallback — they may not have resolved by first render (see `app/pages/project/affinity/AffinityPage.tsx`).
- When modals need async data, fetch with `queryClient.ensureQueryData` before opening the modal so cached data is reused and there's no content pop-in.
- Use `qErrorsAllowed` in loaders for endpoints where some users may lack permission, so the page degrades gracefully instead of the loader throwing (see `app/pages/system/silos/SiloScimTab.tsx`).
- Don't format API errors by hand. They already pass through `processServerError` (`app/api/errors.ts`), and 401/403 handling lives in the client and error boundary.

# Mutations & UI flow

- Wrap writes in `useApiMutation` and surface results with `addToast` (`app/stores/toast.ts`). Guard destructive flows with the zustand confirm helpers `confirmDelete`/`confirmAction` (`app/stores/confirm-delete.tsx`, `app/stores/confirm-action.ts`), passing a `mutateAsync` lambda so the modal can catch failures and toast them.
- In toasts and confirm modal content, wrap resource names in `<HL>` (e.g., `<p>Are you sure you want to detach <HL>{disk.name}</HL>?</p>`).
- When a form's `onSuccess` always navigates away, pass `loading={mutation.isPending || mutation.isSuccess}` to the form shell. `isPending` alone flips false before the navigation unmounts the modal, so the button's spinner animates back out right before close. Skip `isSuccess` if the form can stay open and be reused after success, or if the mutation lives in a component that survives the modal (e.g., a tab page with `{open && <Modal/>}`) — there success closes the modal synchronously so `isPending` alone is glitch-free, and a sticky `isSuccess` would strand a spinner on next open.
- Mutation error display depends on context. In forms, errors display inline via `submitError={mutation.error}` — do not add `onError` with a toast to the `useApiMutation` call. In `confirmAction`/`confirmDelete` flows, the confirm modal catches the error and shows a toast using `errorTitle` — do not also add `onError` on the mutation, or the user will see two toasts. For standalone actions (fire-and-forget `mutate` calls not wrapped in a confirm modal or form), use `onError` on the mutation to show an error toast.
- When closing a modal that uses `useApiMutation`, call `mutation.reset()` in the dismiss handler to clear stale error state so it doesn't persist on next open.
- When a page should be discoverable from the command palette, extend `useQuickActions` with the new entry so it appears in the quick actions menu (see `app/pages/ProjectsPage.tsx`).
- Gate per-resource actions with capability helpers (`instanceCan.start(instance)`, `diskCan.delete(disk)`, etc.) and use `*Transitioning` helpers to decide when to poll and show a spinner. Always use these instead of inline state checks—they keep the business logic in one place, with a `.states` list of allowed states on each capability and Omicron source links for each restriction (`app/api/util.ts`).
- Prefer disabling actions with an explanatory `disabledReason` over hiding them so users can discover the action exists—including `Delete` in row menus and unavailable form options. State blockers in domain terms rather than raw API state enums, and when an action is blocked by a prerequisite step, explain the prerequisite rather than listing all valid states.

# Forms

- Forms live under `app/forms`; start by copying a nearby example such as `app/forms/project-create.tsx`.
- Use `react-hook-form` with the shared shells (`SideModalForm`, `ModalForm`, `FullPageForm`) so UX and submit handling stay consistent (`app/components/form/SideModalForm.tsx`).
- Prefer the existing field components (`app/components/form/fields`) and only introduce new ones when the design system requires it.
- Let form state mirror the form's UI structure, not the API request shape. Transform to the API shape in `onSubmit` by explicitly picking API fields rather than passing the form values object directly as `body`, even when the shapes currently match. Otherwise, a UI-only field added later will leak into the request without TypeScript (which only checks excess properties on object literals), MSW's Zod schemas, or Nexus rejecting it.
- Use react-hook-form's `watch` and conditional rendering to keep fields in sync. Avoid `useEffect` to propagate form values between fields—it causes extra renders and subtle ordering bugs. Reset related fields in change handlers instead. Compute default values up front in `useForm({ defaultValues })` rather than using `useEffect` + `setValue`.
- Never access react-hook-form internals like `control._formValues`; use `useWatch` or restructure so you don't need the value.
- For nested sub-forms inside an outer form, wrap the sub-form's fields in `<Subform>` (`app/components/form/Subform.tsx`), which handles bubbling `Enter` and renders Clear/Add buttons.
- For standalone modals with a `<form>`, pass `formId={useId()}` to `Modal.Footer` instead of `onAction={handleSubmit(...)}` so Enter submits. Never render a `<form>` inside a modal mounted under an outer form's React tree—React bubbles `submit` through portals to the outer form; omit `<form>` and use `onAction` instead.
- In submit handlers, prefer early return over `invariant` for states that form validation should have prevented—crashing the app is worse than a silent noop for an edge case no user can reach.

# Tables & detail views

- Use the shared `Columns` helpers in `app/table/columns/common.tsx` for common columns like ID, description, size, and timestamps.
- Compose row actions with `useColsWithActions`; prime modals by seeding list data into the cache (e.g., `queryClient.setQueryData`) so edits open immediately (`app/pages/ProjectsPage.tsx`).
- `getActionsCol` automatically includes "Copy ID" if the row has an `id` field, and actions labeled "delete" get destructive styling. Keep `Delete` last when present, and pass `disabled` with a `ReactNode` tooltip explaining why an action is unavailable (`app/table/columns/action-col.tsx`).
- For paginated tables, pass a `getListQFn` query to `useQueryTable` (`app/table/QueryTable.tsx`) instead of wiring up TanStack Table and pagination yourself (see `app/pages/ProjectsPage.tsx`). For client-sorted full lists, fetch with `limit: ALL_ISH` and use `useReactTable` (see `app/pages/system/inventory/SledsTab.tsx`).
- Use the `PropertiesTable` compound component for detail views (`app/ui/lib/PropertiesTable.tsx`).
- Hoist static column definitions to module scope.

# Layout & accessibility

- Build pages inside the shared `PageContainer`/`ContentPane` (`app/layouts/helpers.tsx`).
- Keep page scaffolding consistent with `PageHeader`, `PageTitle`, `DocsPopover`, and `CardBlock`. Include `RefreshButton` only on pages whose resources have transitional states and polling (e.g., instances, support bundles, system updates).
- To put page-level buttons or pagination in the sticky footer at the bottom of `ContentPane`, wrap them in `PageFooter` (`app/components/PageFooter.tsx`), which portals its children there. `FullPageForm` actions and the `Pagination` component already do this.
- For global loading states, reuse `PageSkeleton`—it keeps the MSW banner and grid layout stable, and `skipPaths` lets you opt-out for routes with custom layouts (`app/components/PageSkeleton.tsx`).
- Enforce accessibility at the type level: use `AriaLabel` type from `app/ui/util/aria.ts` which requires exactly one of `aria-label` or `aria-labelledby` on custom interactive components.

# UI components & styling

- Reach for primitives in `app/ui` before inventing page-specific widgets; that directory holds router-agnostic building blocks.
- When you just need Tailwind classes on a DOM element, use the `classed` helper instead of creating one-off wrappers (`app/util/classed.ts`).
- Reuse utility components for consistent formatting—`TimeAgo`, `BigNum` (`app/ui/lib/BigNum.tsx`), `EmptyMessage`, etc.
- Reserve `Badge` for discrete states or categories, not plain metadata.
- Import icons from `@oxide/design-system/icons/react` with size suffixes: `16` for inline/table, `24` for headers/buttons, `12` for tiny indicators.
- Keep help URLs in `links`/`docLinks` (`app/util/links.ts`).
- For external links, use `ExternalLink` (`app/ui/lib/ExternalLink.tsx`) or one of the wrappers that uses it instead of writing `<a target="_blank" rel="noreferrer">`. For example, external links inside `Message` content should be `MessageLink`s, inside a `TextInputHint` should be `HintLink`s, and so on. Prefer the existing wrappers over creating new ones.
- Prefer flexbox `gap` for spacing between inline elements over margin utilities like `ml-*`.
- Use the semantic z-index CSS variables in `app/ui/styles/vars.css` (`z-(--z-popover)`, `z-(--z-sticky)`, etc.) instead of hardcoded `z-10`/`z-20`.
- Use proper casing in badge and label source text even when CSS `text-transform` changes display, since screen readers and clipboard copy use the source. Add `normal-case` when displaying case-sensitive identifiers or patterns (UUIDs, alert classes, globs) inside uppercase `Badge` or `text-mono-*` styles.
- Write UI microcopy for infrastructure engineers who know standard cloud concepts: explain Oxide-specific behavior and constraints, and skip basic definitions, redundant field `description`s or `EmptyMessage` `body` copy, and reminders that resources can be edited later. Keep copy concise and imperative ("Manage resources", not "Can manage resources"), match Oxide API, CLI, and public docs terminology, avoid semicolons, and never use internal component names (`Nexus`, `Crucible`, `OPTE`, `Steno`) in user-facing text.
- Use Title Case for `PageTitle`, sidebar nav items, and resource breadcrumbs; use sentence case for buttons, links, modal titles, column headers, and form labels. Top-level create buttons use `New <resource>`, while `Add <item>` adds to a parent form or collection.
- Wrap literal resource names and user-entered identifiers in `<HL>` (`app/components/HL.tsx`) in toasts, modals, and tooltips.
- Don't use default prop values that force callers to pass empty strings to opt out; make props truly optional.

# API utilities & helpers

- API constants and business rules live in `app/api/util.ts` (and friends). Treat it as a thin translation layer: mirror backend rules only when the UI needs them, keep the client copy minimal, and always link to the authoritative Omicron source so reviewers can verify the behavior. Only keep 7 chars of the commit hash in the URL. Import shared constants and validators from `app/api/util.ts` into `mock-api/msw/handlers.ts` rather than duplicating them.
- Check `app/util/*` for string formatting, date handling, IP parsing, etc. Check `types/util.d.ts` for type helpers.
- Use `validateIp` and `validateIpNet` (`app/util/ip.ts`) for IP validation. `NameField` and `DescriptionField` wire up `validateName` and `validateDescription` automatically (`app/components/form/fields/NameField.tsx`, `app/components/form/fields/DescriptionField.tsx`).
- Role helpers live in `app/api/roles.ts`.
