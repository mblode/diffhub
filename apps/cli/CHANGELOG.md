# diffhub

## 1.1.0

### Minor Changes

- 374774c: Mark comments outdated when their code changes, and name skipped nested repositories.

  - A new comment stores the text of the line it is anchored to, read from the side the diff showed: for its scope, the merge base, `HEAD`, the index or the working tree. It also stores that view (the scope, and the base branch for "all" and "committed"). When comments are read, the view's sides are resolved again, and a comment whose line now differs or no longer exists is marked `outdated`. The viewer shows an "Outdated" badge and the original line. Comments are not re-anchored, and comments saved before this change are never marked outdated. `POST /api/comments` takes an optional `scope`, which defaults to `touched` as `/api/diff` does.
  - A nested repository (a folder with its own `.git`) is still left out of the diff, but `/api/files` now returns it in `skippedNestedRepos` and the viewer shows a notice naming it.

### Patch Changes

- baec09e: Fix three bugs found by new property and random-repository tests:

  - A new untracked file's line count skipped added lines that start with `++` (for example `++i;`).
  - A file with no content lines (an empty file, a mode-only change or a binary file) inside a folder whose path contains ` b/` was shown under a wrong name, so it no longer matched the file list.
  - A multi-line comment could break the copied review prompt: a line such as `- **x.ts:3**: ...` read as another comment, and a blank line ended the list. Continuation lines are now indented under their comment.

  Comments with a negative or fractional line number are now rejected.

  Discarding a file now treats its name literally. Before, git read a name such as `[a].txt` as a glob, so discarding it could revert `a.txt` instead.

  The local server now refuses write requests (POST, DELETE and others) whose `Origin` is another site, so a web page open in the same browser can no longer discard changes or edit comments.

  The local server also refuses any request whose Host is not localhost, 127.0.0.1 or [::1], which blocks DNS rebinding: a site whose name re-resolves to 127.0.0.1 can no longer read the diff or change anything.

- baec09e: Remove the unused per-file patch split. It found files with a regex over `diff --git` headers, which dropped files whose names git quotes (non-ASCII names, names with quotes) and mis-keyed paths containing ` b/`. Nothing read the result, so the diff snapshot no longer stores it. A new test checks that the file list and the streamed diff name the same files for those cases.
- eaa87e0: Upgrade Next.js from 16.4.2 to 16.5.3, the patched release in the same major, for the Next.js security advisories that affect 16.0.0 to 16.4.4.
- 9b6877a: Say plainly in the README and npm metadata that DiffHub is for reviewing code an AI agent wrote on a local branch, in cmux or any browser. Add keywords, the issues link and the package directory.

## 1.0.1

### Patch Changes

- a644f8e: Preserve whether each copied review comment refers to the old or new side of a
  diff, so agent review prompts identify the intended version of the file.
- b0865ce: Update the bundled viewer to Next.js 16.3.6, React 19.3 and the latest @pierre/diffs.
- 4347bfb: Fix diffs failing to render with "loadDiffFiles is required" after @pierre/diffs 1.5.1.
- a87ae2f: Replace the bundled Glide/Glide Mono typeface with Inter, loaded via `next/font/google` instead of the removed local woff2 files. Required by a licence takedown demand from Lineto GmbH; no functional or visual-weight change beyond the typeface swap.

## 1.0.0

### Major Changes

- cd92138: Release 1.0.

  DiffHub is used through its commands, its keyboard shortcuts, and the local server
  it opens, and 37 releases across the 0.x line have moved all three: the file watcher
  that drove auto-refresh was removed in favour of an explicit refresh, and the
  runtime dependency set was cut to `chokidar` and `commander` while `engines.node`
  relaxed to `>=20.11`.

  None of that could be signalled from 0.x in a way a version range would respect.
  1.0 is the commitment that it can be from here: a removed command, shortcut, or
  supported Node version now costs a major.

## 0.3.5

### Patch Changes

- d13ee6c: Point the npm homepage and author at blode.co

  The published package sent `homepage` to the GitHub readme and carried no
  `author` at all, so the npm page linked nowhere near blode.co/diffhub, which is
  the page that actually documents the product.

  Search Console has DiffHub earning 38 of the domain's 85 clicks over 90 days,
  all of it from `cmux *` queries. The npm page is one of the highest-authority
  surfaces this project has, and it was pointing away from the site it belongs to.

## 0.3.4

### Patch Changes

- 162fce5: Load Glide through next/font instead of serving it from public/. The woff2 files
  sat in public/, so they were also fetchable raw at /glide-variable.woff2; under
  app/fonts they are only reachable through the hashed URL next/font emits. The
  viewer also declares the 100 to 950 range the v2 files actually carry rather
  than 400 to 900, so the thin and black ends stop clamping, and it now loads the
  real italic instead of leaving the browser to slant the roman.

## 0.3.3

### Patch Changes

- adfd4f2: Describe DiffHub as a git diff viewer for cmux in the package description, keywords, and README. The previous description did not mention cmux, which is what people search for. No functional changes.

## 0.3.2

### Patch Changes

- c7b7623: Make `npx diffhub` install fast: runtime dependencies trimmed to `chokidar` + `commander` (the standalone server bundles everything else), sharp and server-side shiki langs/themes pruned from the package, and unused public assets removed. Tarball drops from 17.3 MB to 7.2 MB and a fresh install goes from hundreds of packages to 4. Also relaxes `engines.node` to `>=20.11`, matching what the CLI actually supports.

## 0.3.1

### Patch Changes

- 929c07d: Fix cmux launcher commands so stale debug socket environment variables no longer break `diffhub cmux`. The CLI now scrubs inherited cmux routing state and targets a live cmux socket when opening splits or sending notifications.

## 0.3.0

### Minor Changes

- bdc00de: Add Bun support as an alternative runtime to Node.js. The CLI now spawns the standalone server with whatever runtime launched it (`process.execPath`) instead of hardcoding `node`, and the startup gate accepts Bun 1.0.23+ (the version that added `import.meta.dirname`/`filename`, mirroring the existing Node 20.11+ floor). The `open-in-diffhub.sh` launcher detects `node` or `bun` and picks a matching build command.

### Patch Changes

- 08644ea: Show untracked files in local diffs by default. The CLI now exposes diff scope modes for touched, staged, unstaged, committed, and all changes, and synthesizes new-file patches for untracked files so they appear in the streamed diff and file list.

## 0.2.6

### Patch Changes

- 1d8822b: Fix the diff's vertical scrollbar rendering behind the content in Safari. The scroll container used a native overlay scrollbar, which WebKit paints beneath the diff's z-indexed gutter/annotation layers; it now uses a styled, reserved-gutter scrollbar that the content can't cover. Reverts the prior 0.2.5 change that targeted the wrong (per-file horizontal) scrollbar.

## 0.2.5

### Patch Changes

- 9be4947: Fix the diff viewer flickering constantly in Safari. The CodeView paint-nudge (a Chrome-only workaround that flicks the scroll container's opacity to force a first paint) was re-rasterizing the whole diff on every tick in WebKit; it's now skipped in Safari. Also: expand all file-tree folders by default, collapse the per-file horizontal scrollbar that rendered behind the gutter in Safari, and align the CLI favicon with the marketing site.

## 0.2.4

### Patch Changes

- d41c336: Stop the diff viewer from auto-refreshing. A background detector now surfaces an "Updates available" indicator on the refresh button instead of reloading the diff on its own, so the view only changes when you refresh (button or `R`). Also fixed the sidebar file tree flashing on diff updates by rebuilding it only when the set of files changes.

## 0.2.3

### Patch Changes

- 615078d: Fix the sidebar active-file highlight landing on the file _above_ the one you clicked.

  The active-file tracker read a `top` field off `getRenderedItems()` that `@pierre/diffs` does not provide, so it always fell back to the first item in the virtualized window — the file scrolled partially above the viewport. It now resolves the active file from the viewer's own scroll coordinates (`getScrollTop()` + `getTopForItem()`), selecting the section the viewport top actually sits inside, and reads geometry once per animation frame.

## 0.2.2

### Patch Changes

- 7634e2c: Fix the diff-viewer chrome styling in local dev and tighten the sidebar search alignment.
  - The shared `@diffhub/diff-core` chrome components (toolbar, switches, file list) rely on the consuming app's `@source` directive to generate their Tailwind utilities. Turbopack's dev server does not auto-expand the bare-directory `@source` form, so package-only classes (e.g. the `h-[52px]` toolbar, switch dimensions) silently failed to generate in `next dev`, leaving the viewer unstyled. Switching `@source` to an explicit `**/*.{ts,tsx}` glob restores generation in dev. The production build was already correct.
  - The sidebar search row is now `h-[51px]` so that, combined with the `SidebarHeader`'s 1px `border-b`, it totals 52px and aligns with the StatusBar header.

## 0.2.1

### Patch Changes

- 6216cf9: Fix the diff viewer occasionally rendering blank (line backgrounds only, no code) on first load until you scroll. The shared CodeView now reliably paints its first window. Internally, the diff viewer engine and chrome (status bar, file list, per-file header, sidebar) were extracted into a shared `@diffhub/diff-core` package that also powers the new blode.co/diffhub live PR viewer.

## 0.2.0

### Minor Changes

- 975bef7: Migrate the diff viewer to the virtualization-first `CodeView` component from
  `@pierre/diffs` (upgraded to 1.2.4). The entire change set now renders in a
  single virtualized surface that scales to thousands of files, replacing the
  per-file `PatchDiff` loop and the hand-rolled scale layer (scroll anchoring,
  `min-height` pinning, IntersectionObserver activation, and deferred-render
  placeholders) — all of which `CodeView` now owns natively. Comments, split/
  unified layout, theming, collapse/expand, and sidebar navigation are preserved.
- 43a7524: Migrate the file-tree sidebar to the virtualization-first `FileTree` from
  `@pierre/trees`, replacing the hand-rolled tree (manual tree-building, folder
  compaction, and per-row rendering) with a single virtualized surface that scales
  to thousands of files. Git-status colouring, VS Code-style folder compaction,
  comment-count badges, filter search, and scroll-driven active-file sync are
  preserved and mapped onto the package's native model API.

  The sidebar is rebuilt to full "Diffs and Trees" parity: a toolbar (file
  tree / comments-only / search), collapsible **Diff Stats** (F2) and **System
  Monitor** (F3) panels driven by the existing diff stats and file-watcher status,
  and a "Powered by Diffs and Trees" footer.

### Patch Changes

- 1f65c95: Refine the diff toolbar: merge the "Live" status pill and refresh button into a
  single status dot that doubles as force-refresh (showing a spinner while
  updating), use action-convention icons for the collapse/expand and split/unified
  toggles so each icon matches its tooltip, and default the sidebar to expanded on
  launch.

## 0.1.23

### Patch Changes

- 8190a90: Add file watcher event forwarder and refresh support for the files API

## 0.1.22

### Patch Changes

- e231a42: Add SSE-based file watcher for live repo change detection, bulk comment clearing, and watch status indicator in the status bar

## 0.1.21

### Patch Changes

- 7b9f3b6: Fix scroll jump in Safari near the bottom of long diffs

  Two defences keep the viewport stable while `@pierre/diffs` finishes its
  post-mount resize cascades:

  - Each file section now pins its `min-height` after a 200 ms resize-idle
    window. Once pinned, internal library resizes (Shiki tokenize, font swap,
    ResizeManager beats) are absorbed inside the section instead of pushing
    siblings.
  - A new `useScrollAnchor` hook observes every `[data-file-section]` and
    compensates `window.scrollY` when a section above the viewport changes
    height. This restores the scroll-anchor behaviour that Safari is missing
    ([WebKit #171099](https://bugs.webkit.org/show_bug.cgi?id=171099)).

## 0.1.20

### Patch Changes

- 8bb1594: Replace live file watcher with a manual refresh button

  The diff view used to auto-refresh whenever a file in the repo changed, which caused scroll-jump regressions during review. The watcher (chokidar + `/api/watch` + client polling) has been removed; refresh is now driven by the new toolbar button or the existing `R` keyboard shortcut.

## 0.1.19

### Patch Changes

- efd58fc: Fix diff scroll refresh stability

## 0.1.18

### Patch Changes

- e113e6e: Only render deferred large-file diffs on explicit navigation (active file, prev/neighbor, expanded collapse) instead of any visibility-driven `active` change. Reserve approximate placeholder height per file so scroll position stays stable as patches mount.

## 0.1.17

### Patch Changes

- e427451: Fix sidebar toggle button so a click actually collapses and expands the
  sidebar. `SidebarTrigger` was being wrapped by a Base UI `TooltipTrigger`
  render prop, which merged its own click handler into the rendered
  component's props. The custom trigger hard-coded `onClick={toggleSidebar}`
  before spreading `{...props}`, so the merged handler overwrote the toggle.
  Destructure `onClick` out of `props`, compose it with `toggleSidebar` in a
  `useCallback`, and spread props before the final `onClick`. Also drop
  `aria-expanded:bg-muted` from the ghost button variant so the trigger
  doesn't sit visually stuck-on while the sidebar is open.

## 0.1.16

### Patch Changes

- f91cdf2: Intra-line diff readability: adjacent changed words now render as one continuous highlighted pill instead of per-word pills with pale gaps between them. Also disables the line-hover state so diff colors don't shift when the cursor passes over a row.
  - Switch `@pierre/diffs` `lineDiffType` from `"word"` to `"word-alt"` in both server prerender and client renderer. This is the library's default behaviour ("word boundaries while minimizing single-char gaps").
  - Set `lineHoverHighlight: "disabled"` so row backgrounds stay put on hover; removes the corresponding hover CSS overrides.
  - Diff colors now track GitHub Primer 11.7 exactly; `diff-colors.test.ts` pins the parity.

## 0.1.15

### Patch Changes

- 513040e: Perf + UX: large diffs load ~4× faster and no longer flash "server hasn't responded" mid-request.
  - Raise the loading watchdog to 20s and soften the message; show a file-count hint while loading.
  - Deduplicate concurrent `/api/diff` work: in-flight promises are shared, snapshot TTL extended from 500ms to 15s, and stale-generation disk cache is no longer thrashed.
  - Cache server-prerendered diff HTML in a reviewKey-keyed LRU so repeat views and toggles are instant.
  - Under `diffhub cmux`, pre-warm the prerender cache whenever the watcher rebuilds a git snapshot.
  - Cap prerender concurrency and add per-phase timings (`gitMs`, `prerenderMs`, cache hit/miss counts) to the response log.
  - Prerender only the currently-displayed layout × theme variant instead of all four — 4× reduction in per-request Shiki work.

## 0.1.14

### Patch Changes

- eef9844: Stop post-paint DOM mutations above the viewport so `diffhub cmux` (WebKit/WKWebView) scrolls smoothly end-to-end.

  WebKit has no `overflow-anchor` implementation, and its momentum scroller clamps `scrollTop` to `scrollHeight − clientHeight` every frame. When content above the viewport grows or shrinks during scroll, WebKit cannot hold position and either shifts or rubber-bands. Two factors were changing layout mid-scroll in diffhub:

  - The `/api/diff` route prerendered only the first 4 files (`MAX_PRERENDER_FILES = 4`). Files 5+ shipped without highlighted HTML, so `@pierre/diffs` ran its async syntax-highlight path on the client, then swapped each section's hunk DOM via `innerHTML` after first paint.
  - React state updates were landing mid-scroll: `useDeferredValue(diffData)` forced a second render pass after `setDiffData`, the IntersectionObserver per section re-entered React on every scroll frame, `reconcileSelectedFile` was recreated on every diff-state change, poll cycles dispatched `setFilesData` + `setComments` during scroll, and every comment prop change re-filtered inside every section.

  Fixes:

  - `app/api/diff/route.ts` — remove the `MAX_PRERENDER_FILES` cap; prerender every file that isn't already deferred as a large diff. The server still respects `DIFFHUB_DISABLE_PRERENDER=1` and the per-file 3 s timeout.
  - `components/DiffViewer.tsx` — split `comments` into a `Map<string, Comment[]>` at the viewer level so each file section receives a stable reference; module-level rAF throttle collapses multiple IntersectionObserver callbacks into one `onVisible` per frame; derive `shouldRenderPatch` during render instead of via `useEffect`+`useState`; drop `onVisible` from the observer's deps; stabilise the `PatchDiff` render key so highlighted HTML is not discarded on layout/theme change.
  - `components/DiffApp.tsx` — remove `useDeferredValue(diffData)`; `scrollingRef` pauses polling for 200 ms after the last scroll event (applies to both the interval and file-watch pushes); `reconcileSelectedFile` reads `diffData`/`diffError` through refs so its identity stays stable; drop the `.focus({ preventScroll: true })` call in `scrollToFile` (WebKit ≤ 16.3 ignores the flag).

## 0.1.13

### Patch Changes

- 93966e1: Fix `diffhub cmux` hanging on "Loading diff…" or rendering empty panels. The cmux command was setting `DIFFHUB_DISABLE_PRERENDER=1` whenever the server ran with a log file, which bypassed server-side prerender on every cmux session. When client-side rendering then hit a transient race (a stale poll arriving mid-fetch, or the dynamic `PatchDiff` import resolving into a section with `content-visibility: auto`), the user was left with no diff at all.

  Changes:

  - Stop disabling prerender just because the server has a log file; only disable when shiki's standalone module aliases are actually missing.
  - Log silent prerender failures instead of swallowing them, and time out individual prerenders after 3 s so one bad file can't block the whole response.
  - Re-queue the diff fetch if the only response in flight is dropped as stale; give up and reset state after three consecutive stale drops.
  - Abort and surface an error if `/api/diff` takes longer than 15 s, with a 5 s watchdog that offers an explicit Retry button instead of pulsing forever.
  - Wrap the `PatchDiff` render in a per-file error boundary so a malformed patch reports the error rather than leaving the panel blank.
  - Drop the per-file `content-visibility: auto` / `contain-intrinsic-size: auto 300px` wrapper that could keep newly rendered diffs hidden when their dynamic chunk resolved after the IntersectionObserver had already fired.

## 0.1.12

### Patch Changes

- 19fd65b: Defer large single-file diffs behind a "Load diff" button to keep the diff list responsive on big changesets.

## 0.1.11

### Patch Changes

- Fix docs deployment and add asset proxy for blode.md documentation

## 0.1.10

### Patch Changes

- Patch version bump

## 0.1.9

### Patch Changes

- 41eb62e: Improve standalone packaging and diff review handling

## 0.1.8

### Patch Changes

- Add screenshot to README and clean up runtime, comments, and review flow

## 0.1.7

### Patch Changes

- Fix scroll position jumping when viewing diffs with multiple files and use muted text styling across sidebar, diff headers, and navbar

## 0.1.6

### Patch Changes

- Remove dead code: delete unused components, un-export internal-only symbols, and clean up cascading unused UI primitives

## 0.1.5

### Patch Changes

- Fix CLI to work from any subdirectory within a git repository

## 0.1.4

### Patch Changes

- Fix diff viewer always showing light mode by pre-rendering both light and dark theme variants

## 0.1.3

### Patch Changes

- Server-side pre-render diff HTML for faster initial load and CLI auto-syncs static assets at startup

## 0.1.2

### Patch Changes

- Improve diff rendering and simplify diff helper formatting

## 0.1.1

### Patch Changes

- Fix port conflict on startup, stuck "Loading diff…" on clean repos, and page freeze on large monorepos with 500+ changed files.
