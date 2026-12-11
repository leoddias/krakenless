# Progress — living state

> Updated by every session via the `/handoff` skill. Newest session log first.
> This file is the handover between sessions and agents. Keep *Current state*
> and *Next up* truthful and short; move detail into the session log.

## Current state

- **Phase:** v0.1 feature-complete. Every buildable item in `docs/ROADMAP.md`
  M0–M5 is checked off; the only open item is the dogfood gate, which is two
  weeks of use, not code.
- **Deleting a tag locally offers its delete on origin** (2026-12-11,
  ADR-0071): only when the remote's tag is the same object (`remoteTagObject`,
  `tagStillOnRemote`), as a separate confirmed question. Open: the remote
  delete itself has no lease, so a tag moved between the lookup and the answer
  would still go (safety review m2). Not used by hand in the running app.
- **A worktree can be removed from its WIP row, and every finished-branch
  delete offers the next one** (2026-10-23, ADR-0065, ADR-0066): right-click a
  worktree's WIP row for Open Worktree / Copy path / Remove worktree…. Remove is
  `git worktree remove -- <path>`, safe first; git's refusal over uncommitted
  work becomes an armed `--force` question. Disabled for locked, main, busy, and
  a folder (or anything inside it) open in a tab. The dialog warns that ignored
  files (`.env`, `node_modules`) go without a check. After a remote branch
  delete (refs panel or commit menu) or a worktree removal, a separate question
  offers to delete the local branch (`localStandIn`, shared with ADR-0062),
  through the shared `views/history/branchDialog.ts` chain. Not used by hand in
  the running app.
- **A double click on HEAD's message edits it** (2026-10-04, ADR-0064): the
  subject of the HEAD row (and "Edit commit message…" on its menu) opens the
  whole message, read from git, in a dialog; Save runs
  `commit --amend --only --allow-empty -m`, so staged work stays out. Guarded
  by HEAD oid + branch, refused mid-operation or with conflicts, warns when
  the commit looks pushed, and undoes itself (`reset --soft`) if a pre-commit
  hook changed the tree. Only HEAD — older commits would need a rebase. Not
  used by hand in the running app.
- **A row can be dragged onto another, and a double click switches branch**
  (2026-09-29, ADR-0061, ADR-0062): dropping a commit row (or a branch chip) on
  any other commit row opens that row's context menu at the drop point, so the
  gesture ends in the same question a right-click asks. Double-clicking a
  *chip* (ADR-0063, not the row) switches to the branch it names — never a
  bare commit. A remote chip `origin/x` goes to the local branch that tracks it
  (or shares its name), switched to and fast-forwarded with `merge --ff-only`;
  with no such branch one is created from it (`views/history/remoteSwitch.ts`,
  `switchToRemote`). Not used by hand in the running app.
- **Ctrl+F finds commits by their message** (2026-09-29, ADR-0060): a find bar
  floats over the History list and matches subject and body, ignoring case,
  across the *loaded* commits only (`historyLimit`). Typing selects the first
  match, Enter / Shift+Enter walk them, non-matches dim, Escape closes. Pure
  rules in `views/history/commitSearch.ts`. Not used by hand in the running app.
- **The tag list groups by the prefix it shares, and Shift folds the lot**
  (2026-09-20, ADR-0059): `release-1.0.4` sits under `release`, `v2.0.0` under
  `v`, cut at `/`, `-`, `_` and at the seam between letters and digits — and
  only where two or more tags share that segment, so a lone `hotfix-1` keeps
  its whole name. The one list that defaults to grouped. Shift+click on a
  group or a section header does what that click does to every group in the
  same section; the branch tree answers Shift the same way.
- **A pasted-into-a-shell recovery line is only offered for a name a shell
  reads as a name** (2026-09-19, ADR-0058). Covers the branch recovery too.
- **Tags are listed, and can be deleted** (2026-09-19, ADR-0056): a third
  section in the refs panel, read by `for-each-ref` over `refs/tags` and sorted
  by version. A row selects the commit the tag resolves to, carries a Delete,
  and answers a right-click with push, delete-on-remote and copy
  (`views/refs/tagMenu.ts`). The commit row's menu offers the same two deletes
  per tag on it. Both are one confirmed step — git has no safe form of
  `tag -d` to try first — and both come with the way back:
  `git update-ref refs/tags/<name> <object>` locally, a push of the object
  remotely. The object, not the commit: restoring an annotated tag from its
  commit would recreate it as a lightweight one and drop the message.
- **A selection names a ref by its path** (2026-09-19, ADR-0057 amending
  ADR-0055): `refs/heads/main`, `refs/tags/v1.0`. Git lets a branch and a tag
  share a short name, and with tags on screen the short name would have
  highlighted both. Tag chips in the history select their row too now.
- **The branch lists can be a tree, and a chip names the branch it selects**
  (2026-09-19, ADR-0054 and ADR-0055). Local and Remote carry the List / Tree
  switch the file lists have, over the same `views/shell/pathTree.ts` builder
  with the branch name standing where a path does — one setting, `branchList`,
  default `flat`. A row inside the tree prints one segment and keeps the whole
  name in its accessible name, its tooltip and every button on it. Separately,
  `selection.ref` now travels with a selection: clicking a ref chip in the
  history, or a row in the panel, highlights exactly that branch — local or
  remote-tracking — instead of every branch sitting on that oid, scrolling it
  into view and unfolding what hides it. Remote rows are selectable for the
  first time. Not used by hand in the running app yet.
- **UI redesigned** (2026-08-20) to GitKraken's layout language — ADR-0017,
  with author pictures on the graph nodes (ADR-0018 derived badge, ADR-0021
  optional Gravatar/GitHub pictures) and resizable panels whose sizes persist
  (ADR-0020). Three passes of screenshot feedback are in.
- **Working-tree files can be edited in the app** (ADR-0022) — the first time
  Krakenless writes to a user's disk outside git. Read that ADR before touching
  `src-tauri/src/worktree.rs` or `src/fs/**`.
- **Verified in the running app**, by hand with screenshots: welcome + recent
  repos, history with the commit graph and ref decorations, working-tree panel
  (stage/unstage/discard/commit), diff viewer, remote bar, branches + stashes,
  conflict banner, settings, keyboard shortcuts, fs-watch refresh.
- **Working-tree file rows answer a right-click** (2026-09-03, ADR-0041):
  discard, delete from disk, reveal in the file manager, copy path / full path,
  acting on the selection when the clicked row is in it. Delete is the first
  thing Krakenless does with no route back — its confirmation counts untracked
  paths separately, and moving it to the OS trash is in the backlog.
- **Discard no longer stops halfway on a tracked file under an ignored
  directory** (2026-09-03): `--include-untracked` was on the tracked stash
  phase, where it makes git stage the pathspec and refuse the ignored path
  *after* the stash exists. The two flags are now mutually exclusive.
- **A rebase stashes for you** (2026-09-03, ADR-0042): every rebase carries
  `--autostash`, so a dirty working tree no longer greys the menu item out.
  When git cannot re-apply the stash it says so on stderr and still exits 0 —
  that case is read from the output and reported as a warning, because
  otherwise a "successful" rebase leaves conflict markers and a stash nobody
  mentioned.
- **Every column edge is draggable** (2026-09-04, ADR-0043): the history
  table's fixed columns and the changed-file list beside a diff, saved in
  `layout` like the panel sizes. The file list has a List / Tree switch
  (`diffFileList`). `useLayout` now lives in `views/shell/useLayout.ts`. Not
  yet used by hand in the running app.
- **A discard no longer stashes** (2026-09-04, ADR-0045): the file's bytes
  go into the object store as a blob first, then `restore --worktree` /
  `clean`; Undo lives in "Recent discards", grouped per discard, restored by
  Rust byte for byte (binaries included, missing files recreated). Nothing
  appears in the stash list or on the graph. "Discard all" over thousands of
  files is one `hash-object` and a few chunked `clean`s (ADR-0044's stdin
  pathspec and chunking stay; its stash chunking is gone).
- **Pull carries `--autostash`** (2026-09-04, ADR-0044): a dirty working tree
  no longer makes a pull fail; the autostash-conflict case is detected the
  same way the rebase's is (`autostash.ts`) and reported as a warning.
- **An untracked file shows its contents in the diff panel** as every line
  added, read through the editor's door (`openWorktreeFile`), no hunk buttons,
  also when the rest of the diff is empty.
- **The working-tree lists can be a directory tree** (2026-09-08, ADR-0046):
  Unstaged and Staged carry the same List / Tree switch the diff's file list
  has, over one shared builder (`views/shell/pathTree.ts`, generic
  `PathNode<T>`; `views/diff/fileTree.ts` is gone). One setting for both lists
  (`changesFileList`). Shift-ranges follow the rows as drawn and never reach
  into a folded directory; the selection now holds rows and expands to action
  paths at the point of acting, so a selected rename stages both halves.
- **The conflict screen is a three-way merge** (2026-09-09, ADR-0049): stage 1
  is no longer read and discarded — a run only one side moved away from the
  ancestor is applied and ticked (`auto`), and only what both sides changed is
  a question. Previous / Next walk those, and the screen opens on the first.
  Green for ours and blue for theirs, from the buttons through the panes to the
  runs of the Output, and any run of the Output is editable in place (the text
  goes back into the block, so `assemble` is still the only thing that builds
  the file). Add/add has no base and still asks about everything. Not used by
  hand in the running app yet.
- **A branch is deleted from the commit row it is on** (2026-09-09, ADR-0050):
  one item per name on the row, local and remote, over the refs panel's own
  questions and recovery push. `-d` first, `-D` only behind a second, armed
  question; the checked-out branch is disabled with the reason and
  `<remote>/HEAD` is never offered. Not used by hand yet.
- **A remote branch can be deleted from its row** (2026-09-08, ADR-0048):
  `push <remote> --delete refs/heads/<branch>` behind a confirmation that says
  it goes for everyone, with `git push <remote> <oid>:refs/heads/<branch>` kept
  as the way back (the oid is only knowable before the delete). Fully qualified
  so a same-named tag is never hit. Four real-git integration tests. Not used
  by hand yet.
- **A force push exists** (2026-09-08, ADR-0047): offered only on a branch
  whose upstream has commits it does not, behind a danger confirmation, and
  always `--force-with-lease=refs/heads/<branch>:<oid>` with the oid the branch
  list held — never the bare flag (this app's own background fetch would renew
  that lease) and never `--force`. A refused lease is its own error kind,
  `stale-info`, and the success notice carries the oid as the way back. The
  lease oid and the count in the question come from **one** `for-each-ref`
  read (`leaseRead`), and the button refuses while that read and the status
  disagree — the safety review caught them being refreshed at different
  moments by the auto-fetch, which now re-reads the status after fetching too.
  Proven against the real binary in `src/git/forcepush.integration.test.ts`.
  Not used by hand yet.
- **The remote toolbar shows success in green**: the button that just
  finished gets a check, a green tint and one pulse (none under
  `prefers-reduced-motion`), and goes back to normal after five seconds while
  the outcome line — green, with a check — stays. Announced through
  `data-done` too.
- **Test status:** `npm test` 2220 passing (103 files), `cargo test` 108 passing;
  oxlint, prettier and clippy clean. `cargo fmt` is *not* clean and never has
  been — see `docs/ROADMAP.md` § Backlog.
- **Git no longer runs on the UI thread** (ADR-0028). Every git command used to
  block the window for its duration — invisible for `status`, a frozen app for a
  `push`. `git_run` is now async over `spawn_blocking`. Any future command that
  waits on a network, a subprocess or a large file belongs there too.
- **Merge, worktrees, background fetch and a branch picker** landed on
  2026-08-27 — ADR-0025 through ADR-0029. None of them has been used by hand in
  the running app yet; see *Next up*.
- **`npm run build` must run before any cargo command** (ADR-0024): the frontend
  is compiled *into* the binary, and the codegen panics without `dist/`.
- **Right-clicking a commit opens a context menu** (ROADMAP § v0.2): checkout,
  branch/tag/annotated tag here, cherry-pick, revert, rebase the current branch
  onto it, reset it there (soft/mixed/hard), copy the sha, copy a remote link.
  Rebase and reset confirm first, and the git layer re-reads HEAD before running
  so a branch that moved between question and answer is refused.
- The discard path — the only code that takes work off disk — has integration
  tests that **read the backup blobs back and compare bytes** (ADR-0045).
  Keep that property for any future change to `stage.ts` or `worktree.rs`.
- **A diverged branch is no longer a dead end** (2026-08-31, ADR-0035): push is
  blocked with the reason while behind, and Pull becomes a confirmed
  "Pull (merge)". New error kinds `diverged` / `non-fast-forward`.
- **The background fetch is observable and brings tags** (2026-08-31,
  ADR-0034 superseding ADR-0025): `--no-tags` is gone, `--no-prune-tags` is
  explicit, ref snapshots decide which panels refresh, and one notice names
  what arrived. Neither change has been used by hand in the running app yet.
- **The diff panel no longer freezes on huge commits** (2026-09-01): commit
  diffs are LRU-cached by root+oid (`src/state/diffCache.ts`), and rendering
  is budgeted (`src/views/diff/renderPlan.ts`) — large files collapse behind
  explicit reveal-in-chunks controls, a truncated hunk withholds its
  stage/discard buttons, and a stale in-flight diff can no longer land behind
  a newer selection. Not yet used by hand.
- **The app can update itself on Windows** (2026-09-02, ADR-0036) — installers
  through `tauri-plugin-updater`, the portable `.exe` through `updater.rs`,
  which verifies a minisign signature and then swaps the running file. The signing key
  exists as of 2026-09-02: both secrets are set on the repository, the public
  half is in `updater.rs` and `tauri.conf.json`, and two tests hold it in place
  — one that the copies agree, one that the shipping key verifies a fixture
  signed by the real private half. **v0.1.10-alpha and v0.1.11-alpha are
  published and signed**, and the manifests on Pages point at v0.1.11. The
  published portable `.exe` and NSIS installer were both verified against the
  key compiled into the app, using `verify_signature` itself — the same call
  the Update button makes. **The swap is the one thing still unproven**: it
  needs a human to run the 0.1.10 build and press Update.
- **Test status now:** `npm test` 1878 passing (90 files), `cargo test` 97
  passing; oxlint (6 pre-existing warnings), prettier and clippy clean.
- **Not built:** conflict *resolution* UI, interactive rebase. Both are v0.2.

## Released

- **v0.20.0-alpha** (2026-12-11): published as Latest. Deleting a tag locally
  offers to delete it on the preferred remote (ADR-0071): after `tag --delete`
  succeeds, `ls-remote --tags --refs -- <remote> refs/tags/<name>` (15 s cap)
  is matched exactly, and only if the remote's oid equals the deleted tag's
  object does a second confirmed question offer the remote delete — refs panel
  (`runTagDelete`, with a lead line) and commit menu (`escalate`). Silent when
  offline, no remote, tag list unread, or a different object upstream.
  Manifests and landing page verified on 0.20.0; not used by hand in the
  running app, and the update swap is unproven.
- **v0.19.1-alpha** (2026-12-01): published as Latest. Conflicts never strand
  the user (ADR-0070, which supersedes ADR-0015 and ADR-0031 in part). A pull
  whose autostash conflicts (exit 0, no MERGE_HEAD, stash kept, clean files
  staged) gets an honest banner, a `StashConflictPanel` and the resolver labels
  "Committed (HEAD)" / "Your uncommitted changes". **Finish** unstages all but
  added files and drops exactly the remembered autostash (`keptAutostash`, by
  oid, message must be "autostash"). It refuses while anything is unmerged,
  while an operation is in progress, or when none of the stash's paths still
  differ from HEAD. No more "A merge is in progress" or "Pull finished" for
  this state. Data-loss fix: `readStage` treated every failure as "absent", so
  a binary conflict saved an empty file. Absence now requires git's exact
  sentence, and binary/non-UTF-8/too-large files get "keep one side whole"
  (`checkout --ours/--theirs` + `add`, or `rm`, confirmed, refused on a path no
  longer unmerged). The marker check ignores marker lines the sides already
  had. A non-UTF-8 diff opens, with only that entry `undecodable` (no
  hunks/serializer, no open/copy for a lossy path). Untracked files the editor
  refuses are shown via `preview_worktree`, and a conflicted file in the diff
  links to the resolver. Safety review: four majors found and fixed, re-check
  SAFE. Conventions review: majors (autocrlf pin, lossy-path menu) fixed.
  Integration test `stashconflict.integration.test.ts` runs the app's
  functions against real git through a git-backed `invoke`. Known minor:
  Finish's only-copy check is all-or-nothing per stash. Workflows, manifests
  (0.19.1, URLs 200) and landing page verified. Not verified by hand: the
  flow in the app against a real conflicted pull, and the in-app update swap.
- **v0.19.0-alpha** (2026-11-12): published as Latest. The conflict resolver
  opens large files (ADR-0069): line matching is Myers O(ND) in linear space
  over interned lines (`views/conflicts/lineDiff.ts`), same LCS answer as the
  quadratic table, on a work budget that leaves a too-different region
  unmatched (a bigger block, never an auto-merge). The 4000-line refusal is now
  a million-line guard; agreed and decided runs over 40 lines are folded to 5
  at each end in panes and Output. The reported 5,236-line `es.json` builds in
  ~7 ms; two 50k-line files with nothing shared in ~330 ms. Conventions review:
  no critical/major; minors fixed (no-op edit marked `edited`, fold button
  nested in an ARIA button, decided runs unfolded, stale copy). Workflows,
  manifests (0.19.0, URLs 200) and landing page verified. Not verified by
  hand: the resolver against a real conflicted large file in the app, and the
  in-app update swap.
- **v0.18.0-alpha** (2026-11-10): published as Latest. Checking out a branch
  another worktree holds now takes it from there (ADR-0068): the holder is
  detached at its commit (`switch --detach`, no files move) and the switch runs
  here, from the chip double click, refs panel, toolbar picker and remote-chip
  double click. Refused for a locked/prunable holder or one mid
  rebase/merge/cherry-pick/revert/bisect; the holder's HEAD is re-read before
  the detach and it is re-attached if the switch here fails. Safety review: no
  critical findings; its major (silent detach when the remote-chip
  fast-forward failed) and three hardening items were fixed before release.
  Release build green; both update manifests name 0.18.0 and their URLs answer
  200; the landing page advertises 0.18.0-alpha. Not tried by hand against the
  reporting repo.
- **v0.17.1-alpha** (2026-11-09): published as Latest. Fixes the conflict
  resolver's "Save and mark resolved" doing nothing on a conflicted file past
  2 MB, or one with mixed line endings: the save opened the file through the
  editor path, which refused it. It now uses a new `worktree_stamp` command
  (64 MB bound, taken when the resolver opens) and writes with no editor
  refusals. Save errors now show inside the dialog, because the notice bar sits
  under the modal. Release build green; both update manifests name 0.17.1 and
  their URLs answer 200; the landing page advertises 0.17.1-alpha. The fix was
  not tried by hand against the reporting repo.
- **v0.17.0-alpha** (2026-11-07): published as Latest. Carries image
  before/after previews in the diff and the dwell-to-open of a large collapsed
  diff (ADR-0067), plus the diff file list's context menu (reveal, open in
  editor, copy path/name). Release build green in 15 min; both update manifests
  name 0.17.0 and their URLs answer 200; the landing page advertises
  0.17.0-alpha. Not tried by hand.
- **v0.16.0-alpha** (2026-10-23): published as Latest via the new `/release`
  skill. Carries worktree removal from its row, the "also delete the local
  branch?" follow-up (ADR-0065/0066), double-click message fix on HEAD, and the
  chip double-click fixes. Supersedes the never-published v0.15.0-alpha draft
  (left as a draft). Both update manifests name 0.16.0 and their URLs answer
  200; the landing page advertises 0.16.0-alpha. Not tried by hand.
- **v0.1.9-alpha** (2026-09-01): all four installers; carries the diff
  performance work plus ADR-0034/0035.
- **v0.1.8-alpha** (2026-08-31): published with all four installers. Carries
  ADR-0034/0035 but not the diff performance work. *Correction (2026-09-01):*
  the pages deploy on this release actually **failed** — release events run on
  the tag ref and the `github-pages` environment only allowed `main`, so the
  landing page silently sat on v0.1.4-alpha the whole time. Fixed by adding a
  `v*` tag policy to the environment and re-deploying; the checked claim from
  2026-08-31 ("pages workflow ran") had verified `status: completed`, not the
  conclusion.
- **v0.1.2-alpha** (2026-08-21): the first build that actually contains the
  user interface — see ADR-0024 and the session log below. Published as a
  prerelease; the landing page's four download links point here and all four
  answer 200. Verified after the fact by downloading the published
  `x64_portable.exe` and finding `/assets/index-*.js` inside it.
- ~~**v0.1.1-alpha**~~ and ~~**v0.1.0-alpha**~~ (2026-08-20): **both shipped
  binaries with no UI in them**, and both were deleted from GitHub on
  2026-08-21. Their tags stay: the source at those tags is fine, it was the
  build that was broken.

## Next up (in order)

1. **Remove a finished worktree and delete a remote branch in the running app**
   (ADR-0065, ADR-0066): on Windows, check a clean worktree's folder goes, a
   dirty one asks the armed second question, the "Also delete the local
   branch" question follows both flows, and an IDE holding the folder gives a
   readable error (git leaves it half-removed — consider detecting
   `failed to delete` and saying so).
2. **Fix a typo by double-clicking HEAD's message in the running app**
   (ADR-0064): check the dialog opens with the full message and the caret at
   the end of the subject, that Ctrl+Enter saves, that staged files stay
   staged, and that the row and selection move to the new hash.
3. **Drag a row onto another and double-click a chip in the running app**
   (ADR-0061 to ADR-0063): check that the menu opens where the pointer let go,
   that the outline follows the row under the drag in WebView2, that the button
   row actually starts a drag without a click getting in the way, and that a
   chip drop on the checkout still asks to merge. Then the reported case: on a
   stale `main`, double-click the `origin/main` row and confirm `main` moves
   forward; on a diverged branch confirm the error notice and no merge commit.
   Chips are narrow — see whether the double click lands on them comfortably.
4. **Press Ctrl+F in the running app** (ADR-0060): search a keyword, walk the
   matches with Enter / Shift+Enter, check that the bar doesn't cover a match
   and that typing isn't slowed by the diff each move triggers. Try it from the
   commit message box too.
5. **Validate the update flow end to end.** v0.1.10-alpha is the first release
   carrying the updater, and the *swap* cannot be proven by it alone — a v0.1.9
   binary has no updater in it to do the swapping.

   **Steps a through c are done (2026-09-02); only the desktop half is left.** The release is published, the
   Pages workflow was dispatched from `main`, and both manifests answer 200
   naming `0.1.10` with URLs that resolve (`_x64-setup.exe` 3.7 MB,
   `_x64_portable.exe` 14.4 MB). The landing page advertises 0.1.10-alpha.
   The release-event Pages run failed first, exactly as ADR-0037 predicts —
   `no release asset matches \.nsis\.zip$` from the tag's stale copy of the
   step — which is the intended loud failure rather than a broken manifest.
   What remains is b through e, all of which need a human at a Windows
   desktop:
   a. ~~Publish the draft.~~ Done.
   a2. ~~Dispatch Pages from `main` — this release only, because a `release`
      event runs the workflow from the tag's commit (ADR-0037). From
      v0.1.11-alpha it is unnecessary.~~ Done.
   b. **Run the v0.1.10-alpha portable `.exe`** from a folder you can write to
      (not Program Files — there it classifies as `unknown` and refuses on
      purpose). The check runs *once per launch*, so it must be started after
      v0.1.11 was published for the bar to appear.
   c. ~~Tag and publish v0.1.11-alpha.~~ Done, and the Pages run fired from
      the `release` event with no manual dispatch, confirming ADR-0037's
      "one tag late" reading. Expect the bar, then Update, then a restarted app
      reporting 0.1.11 in Settings.
   d. Look in the folder for `krakenless.displaced-*.exe`, close and reopen the
      app, and confirm it is gone.
   e. Repeat (c) with the NSIS installer to exercise the plugin's path.
6. **Use the diverged-branch flow by hand** (ADR-0035): make a repo diverge,
   watch Push refuse with the reason, run "Pull (merge)" through its dialog —
   including a conflicted one. Also watch the background fetch tick (ADR-0034)
   report an arriving tag. Neither has been seen running, only asserted.
7. **Use the 2026-08-27 batch by hand.** All of it is tested and none of it has
   been run: a push while switching tabs (ADR-0028 — the whole point is that the
   window stays alive), dragging a branch chip onto the checkout to merge
   (ADR-0026), a repository with a real `git worktree` so the WIP row and the
   toolbar picker have something to show (ADR-0027), and pushing a tag
   (ADR-0029). The worktree row and the picker are the two that have never been
   *seen*, only asserted.
8. **Right-click a commit in the running app** — the context menu (ADR-less,
   ROADMAP § v0.2) has tests behind it but has never been used by hand. Worth
   checking the menu and its submenu near the bottom edge of the list, where the
   clamping code runs.
9. **Try the new editor on a real file** — it is the only code that writes to
   your disk, and it has not been used by hand yet. Consider a
   `safety-reviewer` pass over `src-tauri/src/worktree.rs` first.
10. **Look at the panels not yet seen running**: the diff, the working tree and
   its commit box, settings, welcome — plus dragging each edge, and the toolbar
   at narrow widths.
11. **The dogfood gate** (`docs/ROADMAP.md` § M5): use Krakenless as the only
   Git client for two weeks. Everything else in v0.1 is done, so this is the
   next real step and it produces the list that shapes v0.2.
11. Fix whatever the gate surfaces, in the order it hurts.
12. Then the validation checkpoint in `PLAN.md`: builds to 3–5 friends, and the
   decision to invest in v0.2 or stop.

## Blockers / open questions

- **Linux CI wedges the ubuntu runner** inside the Rust lib tests. Taken out of
  the CI gate on 2026-08-20 (not a v0.1 target); the bisecting workflow is
  `.github/workflows/linux.yml`, run on demand. Full findings and what was ruled
  out are in `docs/ROADMAP.md` § Backlog. Windows and macOS build and test green.

- **The update swap has never run.** Signing, manifest parsing, version
  comparison and the swap-and-rollback mechanics are all covered by tests,
  including fixtures signed by the real release key — but no binary has yet
  replaced another binary outside a temp directory. Proving it needs two
  published releases that both contain the updater, and v0.1.10-alpha is the
  first; see *Next up*.

- **Losing `~/.krakenless/updater.key` ends auto-update for every existing
  install.** It is not in any backup this repository knows about. Whatever
  backup exists should be made deliberately.

- **macOS has no update endpoint.** The configured endpoint template resolves
  to `darwin-aarch64.json`, which `pages.yml` does not write, so the check 404s
  and reports "no update" — correct for now, and the thing to revisit if macOS
  ever becomes a shipped target.

- None blocking. Two deliberate gaps, both documented in code comments:
  force-push is unreachable from the UI until the lease carries an explicit
  `<branch>:<oid>`, and pushing to a differently-named upstream is disabled
  until `buildPushCommand` emits a `<local>:<upstream>` refspec.

## Session log

### 2026-12-11 — offer the remote tag delete after a local one; v0.20.0-alpha

"Quando deletar uma tag local, se ela tiver origin, perguntar se deseja excluir
em origin também. Faça uma release." ADR-0071. Safety review blocked the first
cut (name-only match would delete a tag someone moved upstream); fixed by
comparing the ls-remote oid with the deleted object. Shipped as v0.20.0-alpha.

### 2026-10-23 — remove a worktree, and offer the local delete after the remote one

"Não consigo apagar worktrees abertas … meu gráfico fica poluído com trabalhos
já finalizados. Deletar uma branch origin deveria aparecer um pop up perguntando
se quer que já apaga local também." ADR-0065 supersedes the "never removed"
half of ADR-0027: `buildWorktreeRemoveCommand` + `assertAbsolutePath`,
`removeWorktree` (safe, then forced on git's uncommitted refusal),
`removeWorktreeAt` action refusing a folder open in a tab (`publishOpenRoots` /
`isOpenInTab` in `state/openRequests.ts`), `views/history/worktreeDialog.ts`,
and a context menu on the WIP row. ADR-0066: `localStandIn` extracted from
`remoteSwitchFor`; `deleteBranchDialog` moved to `views/history/branchDialog.ts`
and chained after remote deletes (CommitActions escalate, RefsView `lead`) and
worktree removals. Safety review: no critical; fixed its two majors (dialog
claimed git protects everything — ignored files go silently, now said and
pinned by an integration test; a tab open *inside* the worktree now counts).
Conventions review: pass; applied the minors (one follow-up title, quoted
branch, extra tests). Left: half-removal when an outside program holds the
folder on Windows (reported as git's error), prunable rows are never drawn so
need no refusal. Suite green apart from `DiffView` "enormous file" timing out
under full-suite load (untouched, passes alone).

### 2026-10-04 — edit HEAD's message with a double click

"Se eu der double click em cima de uma mensagem de um commit, faça com que seja
possível editar a commit message (amend), geralmente uso para corrigir um
typo." Built as a message-only amend of HEAD (ADR-0064): `buildRewordHeadCommand`
/ `buildTreeOfCommand` in `git/commands/stage.ts`, `rewordHead` in
`git/stage.ts`, `rewordHeadCommit` action, `views/history/rewordDialog.ts`, and
a `message` kind in `DialogHost`. The safety review reproduced a pre-commit
hook running `git add -u` sweeping unstaged work into the "message-only"
commit; fixed with a tree comparison and a soft reset back, covered by an
integration test with a real hook. Conventions review asked for unit tests of
the HEAD guard (`git/reword.test.ts`), a branch guard, a disabled menu item
mid-operation, and dropping a stale async read — all done. 2617 tests green.

### 2026-09-30 — the chip, not the row, answers the double click

"Nos precisamos que o checkout da branch aconteça quando a pessoa double click
na tag pois isso permite o checkout de um commit que pode estar em mais de uma
branch e/ou tag." The row-level rule from ADR-0061 took the first branch on
the row, which chose for the user. ADR-0063 moves the target to the chip:
local chip switches (unchanged), remote chip runs ADR-0062's rule for that
remote alone, row does nothing. `rowSwitchesTo` removed with its tests; chip
tooltips now say what the double click does. No git command changed.

`npm test` 2572 passing (115 files), `tsc` clean, oxlint at its 11
pre-existing warnings. **Not used by hand in the running app.**

### 2026-09-29 (later still) — the remote-only row answers the double click

Bug report right after ADR-0061 shipped: on a stale `main`, double-clicking
the `origin/main` row did nothing, "neste cenario deveriamos conseguir". The
rule only knew local chips. ADR-0062 adds the remote-only row: the local branch
tracking it (else its namesake) is switched to and fast-forwarded to the
remote; with neither, a local branch is created from it. `--ff-only` keeps it
a gesture — forward or refuse, never a merge commit — and the refusal already
classifies as `diverged` with the pull's sentence.

New git surface, all with tests: `buildFastForwardCommand` (`merge --ff-only`),
`fastForwardTo` (HEAD re-read, then the merge), `switchToRemote` (switch unless
current, then forward; stops at the first refusal). Pure rule in
`views/history/remoteSwitch.ts`. Safety review: no critical or major findings;
three of its minors applied — full `refs/remotes/…` revision, `--no-autostash`,
and a namesake tracking another remote is left alone. Left as is: the
`diverged` notice still says "pull", which is slightly off on this path.

`npm test` 2576 passing (115 files), `tsc` clean, oxlint at its 11
pre-existing warnings. **Not used by hand in the running app.**

### 2026-09-29 (later) — a row dropped on a row asks, a double click switches

"Eu quero que seja possivel arrastar uma linha na outra … Quando eu soltar o
click deveria abrir o menu de contexto." And, corrected mid-task: "nunca
direto em um commit" — the double click goes to the branch on the row, not to
the commit.

Both live in `HistoryView.tsx` (ADR-0061). The drag reuses the delegated
handlers ADR-0026 put on the list: `dragStart` now also reads the row's
`data-drag-oid`, and a drop resolves to either the existing merge (chip on the
checkout's chip) or `openMenuAt` for the row underneath. The row under the
drag carries `data-drop-row` for the outline. The double click is a row-level
handler behind `rowSwitchesTo`, a pure rule in `headRef.ts` with its own
tests; the chip's double click is untouched and still stops propagation. Two
older chip tests changed meaning: a double click on a remote chip or a tag
chip beside a local branch now switches to that local branch, because the
click falls through to the row.

No git command was built or parsed — `switchTo` and the menu already existed —
so no safety review was needed. `npm test` 2550 passing (114 files), `tsc`
clean, oxlint at its pre-existing warnings. **Not used by hand in the running
app.**

### 2026-09-29 — Ctrl+F finds commits by their message

"Quando eu apertar CTRL F na tela do projeto, o que eu quero é encontrar algum
commit message com aquela keyword que estou pesquisando." There was no search
anywhere in the history before this.

It filters the commits already loaded rather than asking `git log --grep`,
because a hit is only useful if it has a row to select (ADR-0060). The full-
history search is in the ROADMAP backlog. No git command was built or parsed,
so no safety review was needed. `resolveShortcut` gained `find`, which works
from inside text fields and is always `preventDefault`ed so the webview's own
page search never opens. App dispatches `krakenless:find-commits` on the
pane's `[data-find-commits]` element. That is not the `aria-label="History"`
region, because App wraps the panel in its own section with that label, and
the first version sent the event there, where it never arrived.

The conventions review failed the first pass on one major finding. The bar's
closed state lived in `CommitList`, which remounts after a failed load, so the
bar could reopen by itself and take focus. The open state now lives in
`HistoryView`, and requests are dropped while the list isn't ready. Also fixed
from the review:
- focus goes back to the list on close even when the selection is off the page;
- stash rows are searched by the label they show;
- Ctrl+F inside a modal dialog opens nothing;
- a match is revealed below the floating bar, not under it;
- matching rows say so in their accessible name.

Left as is: each keystroke that moves the selection runs a diff
(`selectCommit`). It's correct but could be debounced if it feels slow.

`npm test` 2533 passing (114 files); oxlint at its 11 pre-existing warnings,
prettier clean, `tsc -b` clean. **Not used by hand in the running app.**

### 2026-09-20 — tags fold by what their names share, Shift does the lot

"Precisamos de ter collapse/uncollapse para facilitar a gestão das tags,
segurar shift faz este trabalho como forma de atalho." Asked what to group by,
since the tags in the screenshot are `release-1.0.4` — hyphens, which the
branch tree's `/` rule would not touch — and the answer was: cut at any
separator, and Shift acts on the clicked section.

`views/refs/tagTree.ts` is its own builder and not `pathTree`: it cuts at `/`,
`-`, `_` and where letters run into digits, and it makes a group only where two
or more tags share the segment, because a group of one indents a name without
shortening it. What is left of a name keeps its own separators, so `1.0-rc1`
reads as itself under `release`.

Shift is one rule in two places (`toggleGroup`, `toggleSection`): the direction
comes from the row under the pointer, so it always ends up in the state its own
chevron promised, and it stops at the section it was used in. The branch tree
got the same treatment — it had the same problem with forty `feat/` branches.

Tags are the one list that starts grouped (`tagList`, default `tree`);
`asFileListMode` now takes the panel's own default so a missing key cannot land
on somebody else's.

`npm test` 2491 passing (113 files); oxlint at its 11 pre-existing warnings,
prettier clean. **Not used by hand in the running app.** One flake seen once in
`RefsView.test.tsx` ("checks out only from the Switch button") and not
reproduced in four further runs, full suite and file alone — noted rather than
explained.

### 2026-09-19 (later) — tags get a list, a delete, and a way back

"Preciso ser possível deletar tags e também quero vê-las listadas na esquerda
junto com as branches em uma seção própria." Krakenless could create a tag and
push it and never get rid of one, and there was nowhere to see them at all.

**The list** (ADR-0056). A third section rather than a third branch list: a tag
has no upstream, no divergence and no Switch — checking one out detaches HEAD,
which is the commit menu's question to ask. The row's shape follows from that:
select the commit, delete the name, everything else on a right-click through a
pure `buildTagMenu`.

**The deletes.** One confirmed step each, local and remote, because git has no
safe form of `tag -d` to escalate from — "merged" says nothing about a tag — so
the gate is the confirmation plus an honest way back. The local one is
`git update-ref refs/tags/<name> <object>` and not `git tag <name> <commit>`:
the second resolves an annotated tag to its commit and recreates it
*lightweight*, silently dropping the message and the tagger. That is why the
parser keeps `%(objectname)` and `%(*objectname)` apart and `Tag` carries both.

**The selection** (ADR-0057). Storing the short ref name was unambiguous only
while the panel held branches; git allows a branch and a tag both called
`release`. `selection.ref` is now a full ref path from one pure `refPath`, so a
click on the tag lights the tag's row and not the branch's — whose Delete
button means something entirely different.

**What the two reviews changed.** The safety review measured three things
against a real git that would otherwise have shipped as quiet lies, all now
pinned by `src/git/deletetag.integration.test.ts`: `%(refname:short)` prints a
tag as `tags/release` when a branch shares the name (undeletable row, nested
restore command) — the list reads `%(refname)` and strips the prefix itself;
`git push --delete` for a tag the remote never had exits **0** and prints
`- [deleted]`, so the outcome is read from the output and reported as "nothing
was deleted there"; and `%(contents:subject)` on a lightweight tag is the
*commit's* subject, which the parser now drops. It also found the recovery
lines were not shell-safe — a tag named `v1;rm -rf ~` rendered under "run this
to undo" — so they are offered only for names a shell reads as names
(ADR-0058), the branch recovery included.

The conventions review found the branch list lighting up on a *tag* selection:
filtering `selectedRef` to "a ref this list holds" re-enabled the oid fallback
for refs of another kind, which is exactly what ADR-0057 exists to prevent. The
fallback now lives only in `isRefSelected`, for a selection that named no ref
at all; a ref that no longer exists highlights nothing. It also caught the
remote-delete notice claiming a plain fetch removes the tag from everyone (it
does not — that needs `--prune-tags`), duplicated confirmation details now
shared through `labels.ts`, and the origin-first remote rule written out three
times, now `preferredRemote`.

`npm test` 2464 passing (112 files); oxlint at its 11 pre-existing warnings,
prettier clean. `cargo` untouched. **Not used by hand in the running app.**

**Known limit:** the restore command for a deleted tag lives in a notice, and
every notice dismisses itself after ten seconds (ADR-0051). A tag has no
reflog, so after that the object id is only in the panel's own outcome line
(which says it) and then in `git fsck --dangling`. Same standing as a dropped
stash today; worth revisiting if it bites in dogfooding.

### 2026-09-19 — branches read as a tree, and a chip points at its own row

One ask, with a screenshot of a sidebar holding fifty local branches: "Melhore
a exibição de branches. pode ser tree. E também garanta que quando eu clico em
um label de branch ela também seja selecionada na coluna de branch seja local
ou origin."

**The tree** (ADR-0054). Nothing new was built for it: `buildPathTree` already
arranges the working tree and the diff's file list, and a branch name is a path
for its purposes. Local and Remote share one switch and one setting
(`branchList`), because they are two halves of one panel. A remote name carries
its remote as its first segment, so `origin` becomes the outermost row without
the panel knowing what a remote is. The rows' buttons keep naming the whole
branch — `Delete feat/parser`, never `Delete parser` — since what a destructive
button says is what the user agreed to.

**The selection** (ADR-0055). `Selection` gained `ref`, set by
`selectCommit(store, oid, ref)` and cleared by any selection that names none. A
branch and the remote-tracking ref it was just pushed to share a commit, so
matching rows on the oid lit both of them up; the name is now carried from
wherever the click happened. `isBranchSelected` holds that rule on its own,
with the oid kept as the fallback for a selection made from a commit row or a
stash. The row scrolls itself into view and its section opens — adjusted during
render, the way this panel already reacts to the repository changing, so the
highlight is never painted inside a group that is shut.

`npm test` 2359 passing (107 files); oxlint back at its 11 pre-existing
warnings, prettier clean. `cargo` was not touched — nothing here leaves the
frontend. **Neither half has been used by hand in the running app.**


### 2026-09-09 — the conflict screen learns what a conflict is, and a branch is deleted from its row

Two asks, both from screenshots.

**The resolver.** "A tela de resolução de conflitos precisa ser mais
inteligente" — over a file where four of the four blocks were checkboxes beside
the words *nothing on this side*. The screen was asking about every
*difference* between stages 2 and 3, not about every *conflict*: stage 1 was
being read and thrown away. It is now a real three-way merge (ADR-0049,
`buildMergedBlocks`): a run only one side moved away from the base is applied,
ticked and labelled `auto`; only runs both sides changed differently stay
undecided. Previous / Next walk exactly those, and the screen opens standing on
the first one. The two sides are green and blue from the buttons through the
panes to the runs of the Output, and any run of the Output can be edited in
place — double-click, or Enter on it — with the text written back into the
block it came from, so `assemble` stays the only thing that builds the file.
An add/add conflict has no ancestor and still asks about everything.

**Deleting a branch.** "este commit ficou orfão e fica muito ruim de procurar o
nome de branch na lista" — the commit menu now carries one delete item per name
on the row, local and remote (ADR-0050), reusing the refs panel's questions,
actions and recovery push. The local one is still `-d` first, with the `-D`
question arriving behind an arming checkbox; the checked-out branch is offered
disabled rather than hidden, and `<remote>/HEAD` is not offered at all.

Neither is used by hand in the running app yet. `npm test` 2260 passing, lint,
format and build clean.

### 2026-09-08 (later still) — deleting a branch on the remote

"não está sendo possível deletar branch do origin", over the Remote list where
every row offered only Check out. The row now has a Delete beside it
(ADR-0048), asking a question that says the branch goes for everyone who uses
that remote — one stage, no arming checkbox, because unlike the local delete
there is nothing for git to refuse and escalate from.

Two details worth the ADR. The ref is pushed fully qualified: `--delete
release` with a branch *and* a tag of that name is ambiguous, and with only the
tag present git deletes the tag. And the recovery command is built *before* the
delete runs — `git push <remote> <oid>:refs/heads/<branch>` — because the
refresh that follows prunes the remote-tracking ref the oid came from, and
after that nothing in the app remembers where the branch was.

Not used by hand in the running app yet. `npm test` 2220 passing.

### 2026-09-08 (later) — the force push, and the lease that makes it allowed

"Eu deveria poder fazer git push force --with-lease", over a screenshot of a
branch 1 ahead and 1 behind with Push greyed out. The toolbar now grows a
Force push button in exactly that state (ADR-0047).

The part that took the thinking is the lease. Git's bare `--force-with-lease`
leases against the local remote-tracking ref — which this app's own five-minute
background fetch updates, silently renewing the lease over commits the user
never saw. So the lease carries an explicit oid, the one the branch list held
when the question was asked, and when that oid is unknown the button is refused
rather than falling back to the bare flag. `PushOptions.forceWithLease` is
`{ expect }` now, guarded by a new `assertOid`, and the old builder comment
that said "not safe to expose until the lease carries an explicit oid" is
finally answered.

Four integration tests against the real binary, because none of this is
assertable from an argument array: that git accepts the explicit lease form at
all, that a moved remote makes it refuse and leaves the other clone's commit
where it was, that the refusal says "stale info" (now its own error kind, so
the user is not told to "pull first" after asking to overwrite), and that the
recovery — fetch, look, lease against what arrived — goes through.

The `safety-reviewer` earned its place in the loop here: it found that the
lease oid (branch list, refreshed *after* the background fetch) and the "n
behind" in the question (status, refreshed *before* it) came from two reads a
fetch could land between — a dialog saying "dropping 1 commit" over a lease
that matched a remote holding four. Both now come from one `for-each-ref`
read, the button refuses while the two reads disagree, the auto-fetch re-reads
the status after fetching, the confirmed intent is re-derived at click time in
case the branch moved while the dialog was open, and the success notice keeps
the oid as `git branch recovered-…`.

Not used by hand in the running app yet. `npm test` 2190 passing. oxlint has
one new warning (`react(refs)` on the gate ref the re-check reads), the same
shape ChangesView already carries.

### 2026-09-08 — the working-tree lists get the tree too

"Quero a mesma feature de LIST e TREE que colocamos na área de diff para a área
de Staged e Unstaged." Both sections now carry the switch, over the diff's tree
builder made generic and moved to `views/shell/pathTree.ts` — two builders for
one shape is the kind of duplication that makes a sort order drift. One setting
for both lists: they are two halves of one panel.

Two things the tree forced open. A shift-range has to be measured down the rows
*as drawn*, or a range in tree mode selects files the user cannot see —
including files inside a folded directory, which is how "Stage 3 selected"
would touch work nobody looked at; `visiblePaths` answers that, and folding
hides rows without deselecting them. And the selection now holds one path per
row, expanding to the paths an action names (`pathsOf`) only at the point of
acting: it used to range over the expanded list, where a rename's *old* name is
a path with no row, so a range across one carried it silently. A selected
rename now stages both halves, as the row's own button always did.

Not used by hand in the running app yet. `npm test` 2141 passing.

### 2026-09-04 (evening) — the discard stops stashing

"Cliquei em discard e criou um stash, isso não é necessário." It was not: the
safety bar asks for a recoverable form, and the stash was only the first one
chosen. The whole-file discard now takes the same route the hunk discard has
taken since ADR-0032 — bytes into the object store as a blob, then
`restore --worktree` or `clean` — and the way back is the Undo button in
"Recent discards", which Rust performs byte for byte from `git cat-file`,
recreating a file `clean` removed. Many files fold into one row with Undo all.
`recovery.ts`, the stash chunking from the afternoon, and the printed
`git restore --source=` command are gone (ADR-0045). Not used by hand yet.

### 2026-09-04 (later) — four reports from one afternoon of use

**Discard all with 4,524 untracked files** said "Could not start git. Is it
installed and on PATH?". Windows refused to start the process: the paths were
the command line. The obvious fix — a pathspec on stdin — repairs `add` and
`restore` and does nothing for `stash push`, which hands the list to its own
`git clean` as arguments and dies *after* writing the entry. So the discard
chunks its pushes (ADR-0044), and every attempted route is a test against the
real binary so the next person does not retry them.

**Pull over an edited file** failed where git refuses to overwrite; both pulls
now carry `--autostash`, and the exit-0 conflict case is read the way the
rebase's is — the detector and the sentence moved to `autostash.ts`.

**An untracked file** clicked in the working-tree panel said "Nothing to diff
yet — stage it to see its contents". It now shows the file from disk as every
line added, through the ordinary file block told it is a preview.

**A push that succeeded** was one grey line. The button turns green with a
check and pulses once; the outcome line is green with a check.

None of the four has been used by hand in the running app yet.

### 2026-09-04 — every edge drags, and the file list can be a tree

A file list showing `docs/busi…` with no way to widen it, and a history header
whose graph column is 72px whether the repository has one lane or six. Both
widths were fixed in the stylesheet (ADR-0043 has the full reasoning).

The history columns take their widths from custom properties on the panel, so
a drag re-renders the header and moves every virtualised row without touching
them. The header's edges *are* the rows' gap, made draggable and invisible
until pointed at. Boundary rule: dragging the edge between two columns grows
the one on its left; the commit message column is flexible, so its trailing
edge narrows the author column instead. `useLayout` moved out of `App.tsx` and
`edgeHandlers` builds an edge's three closures from a getter, a setter and a
sign. The diff's file list gained the same edge plus a List / Tree switch;
`fileTree.ts` collapses single-child directory chains and is tested on its own.

### 2026-09-03 (later) — a rebase no longer sends you to a terminal

The commit menu greyed out "Rebase main onto this commit" over a dirty working
tree and explained that git will not rebase over uncommitted changes: commit or
stash them first. Correct, and useless — the user is being told to run by hand
the command git would run for them. Every rebase now carries `--autostash`
(ADR-0042).

The part worth remembering: when git cannot put the autostash back, it prints
`Applying autostash resulted in conflicts` **on stderr** and **exits 0**. The
branch was rebased, the command succeeded, and the working tree is full of
conflict markers with the user's work in a stash they were never told about.
`rebaseOnto` returns an outcome read from git's output for exactly that case,
and `rebaseBranchOnto` turns it into a warning naming the stash. Checked against
the real binary in `src/git/rebase.integration.test.ts`, exit code included.

### 2026-09-03 — the discard that stopped halfway, and a menu on the file rows

Two things, both from one screenshot of the app in real use.

**The discard bug.** `git stash push --keep-index --include-untracked -- <path>`
exits 1 *after* writing the stash when the path is tracked but sits under a
directory the `.gitignore` covers — a file committed once with `add -f` and
ignored since, which is what `project.inlang/cache/**` is in the repository this
was reported from. `--include-untracked` makes git stage the pathspec itself,
that step refuses the ignored directory, and the discard ends half done: the
stash exists, the worktree edit is still on disk, and the UI correctly reports
"failed partway" for a stash it cannot undo. The flag was never needed on the
tracked phase — the untracked phase is the one that carries it — so the two are
now mutually exclusive by construction (`buildDiscardCommand`). Reproduced
against git 2.39 before the fix and covered by an integration test that builds
the ignored-but-tracked repository, discards, and then runs the recovery command
the UI displays.

**The context menu** (ADR-0041). Right-clicking a file row used to open the
webview's own menu — Save as, Print. It now opens: Discard changes, Delete from
disk, Reveal in file manager, Copy path, Copy full path. It acts on the whole
selection when the clicked row is inside it and on that row alone otherwise.
Discard goes through the existing confirmation and stash; the menu is not a
second route to any write.

Delete is new, and it is the only thing this app does that cannot be undone.
Two Rust commands back the menu: `worktree_delete` (the editor's `resolve`
guards, one file per call, never recursive — it refuses `.git` in any casing, a
symlink, a directory and anything resolving outside the repository) and
`reveal_path` (Explorer wants `/select,<path>` as one argument with backslashes;
two arguments or forward slashes open the user's Documents folder and say
nothing). The confirmation counts untracked paths separately, because those are
the ones that exist nowhere else in the world. Moving the delete to the OS trash
is the recoverable form the safety bar wants and is in the backlog; ADR-0041
records why it is not in this change.

Neither change has been used by hand in the running app yet.

### 2026-09-02 — the app can replace itself

Every install of an alpha is a machine that quietly stays on that alpha, and
the portable `.exe` — the download for people who are not allowed to install
software — is the copy least likely to ever be replaced by hand. So the
updater covers both shapes of the Windows build, not just the installers.

Three facts shaped the design (ADR-0036):

- **Releases are drafts and prereleases**, so `releases/latest/download/`
  cannot see them. The manifest is served from GitHub Pages instead, written by
  `pages.yml`, which already fires on `release: published` — the exact moment a
  release's assets acquire public URLs. A draft advertises nothing.
- **`tauri-plugin-updater` only updates installers.** The portable path is
  written here: download to memory, verify, write beside the current
  executable, then two renames (Windows lets a running image be *renamed*, only
  not deleted or overwritten), with the first undone if the second fails. The
  displaced file is swept on the next launch.
- **The binaries carry no Authenticode signature**, so the minisign signature is
  not defence in depth — it is the only proof of provenance, and an updater
  without it would be a channel for running arbitrary downloaded code. Both
  paths verify against one key; a unit test fails if the copy in `updater.rs`
  and the copy in `tauri.conf.json` ever differ.

Installed and portable are told apart by a marker file shipped as a bundle
resource, not by guessing from the path. An unmarked executable sitting in
Program Files classifies as `unknown` and is left alone rather than
self-replaced.

Checking is on by default and is one unauthenticated GET of a static file;
installing always needs a click. `autoUpdateCheck` defaults to *on*, the
opposite of `remoteAvatars`, because the bad outcome here is an abandoned alpha
rather than a leaked identifier — the reasoning is in the schema comment.

**Files:** new `src-tauri/src/updater.rs` (+ fixtures under
`src-tauri/tests/fixtures/`), new `src/update/` (version compare, manifest
validation, check policy), new `src/views/update/` (the bar, the Settings
button); `src/config/schema.ts`, `src/App.tsx`,
`src/views/settings/SettingsView.tsx`, `src-tauri/{lib.rs,Cargo.toml,
tauri.conf.json,capabilities/default.json}`, both release/pages workflows,
`.gitattributes`, and the docs.

**Tests:** `npm test` 1878 passing (90 files), `cargo test` 97 passing; clippy,
prettier and tsc clean. The signature fixtures are the part worth keeping an
eye on — they prove the verifier accepts real `tauri signer` output and
rejects a single flipped byte.

The key was generated at the end of the session and both repository secrets
were set with `gh secret set`, reading from files so neither value passed
through a command line. Signing was smoke-tested through the same two
environment variables the workflow uses, and a fixture signed by that key is
committed so a mistyped public key fails the suite instead of a release.

**Two mistakes worth remembering, both caught by CI or by checking the real
artefacts rather than by the local suite:**

- The release version bump was done with a search-and-replace across
  `Cargo.lock`, and `version = "0.1.9"` matches `cargo-platform` long before it
  matches `krakenless`. The lock ended up naming a dependency version that does
  not exist, with the old checksum. A warm registry cache never re-resolves, so
  nothing local noticed; CI resolves from scratch and died on the first cargo
  command. Fixed with `cargo update -p krakenless`, verified with
  `cargo metadata --locked`, and written up in `docs/CONVENTIONS.md`
  § Cutting a release. The tag was moved to the fixed commit — it had produced
  no release object at all, so nothing published was invalidated.
- The workflows were written expecting `.nsis.zip` updater artefacts. Tauri 2
  signs the NSIS and MSI installers directly instead, so the manifest step
  would have found nothing — and the signature-verification step, which looped
  over globs, passed while silently checking almost nothing. Both corrected;
  the verification step now names the payloads it expects, so a missing one is
  as loud as an unsigned one. The corrected manifest was dry-run against the
  real draft's assets and fed through the app's own parser.

ADR-0037 corrects ADR-0036's claim that `releases/latest/download/` could not
serve the manifest: these releases are drafts, not prereleases, so it could
have. The manifest stays on Pages for reasons that survive the correction.

**Released the same day:** v0.1.10-alpha and v0.1.11-alpha, both published and
signed, so the two builds needed to exercise the swap now exist. The
v0.1.11-alpha Pages run fired from the `release` event without the manual
dispatch v0.1.10-alpha needed — the tag carried the corrected step, exactly as
ADR-0037 says it would.

Verified against the live release rather than against fixtures: the published
portable `.exe` and the published NSIS installer were downloaded and passed
through `verify_signature` with `UPDATE_PUBLIC_KEY`, which is the same call the
Update button makes. Both verify. A throwaway test module did that and was
deleted; if it is ever wanted again it is four lines around
`crate::updater::verify_signature`.

One more process trap worth naming: `npm run format:check | tail` reports the
exit code of `tail`, not of prettier, so a gate run through a pipe always looks
green. That let an unformatted `tauri.conf.json` into the release commit before
it was caught by checking `$?` properly. Any local gate run should test exit
codes, not read output.

**Not done:** the swap itself. Everything around it is now proven; what is left
is running the 0.1.10 build on a Windows desktop and pressing Update.

### 2026-09-01 — the diff panel stops freezing on huge commits

A user clicked a commit with an enormous diff and the window locked up; going
back to it froze again. The git call was long done both times — the freeze was
the DOM (every line of every file mounted) and the absence of any cache (every
revisit re-fetched, re-transferred and re-parsed the patch). Fixed in two
layers, per /task-loop: `src/state/diffCache.ts` (16-entry LRU keyed by
root+oid, commit diffs only — immutable by construction; frozen in place so a
mutation of live diff state throws instead of poisoning the cache; cleared on
open and close) and `src/views/diff/renderPlan.ts` (pure planner: 400-line
per-file budget, 2,000-line panel budget, 1,000-line reveal chunks; slices
keep the original hunk object so nothing trimmed can ever reach `git apply`).
DiffView renders the plan with memoized line rows. Safety review found two
majors, both fixed with regression tests: a truncated hunk offered
stage/discard buttons acting on unseen lines (now withheld until the hunk is
fully shown), and the cache made the pre-existing selection race deterministic
— a slow diff resolving after the user moved on overwrote the panel (now a
still-current guard drops late answers). Conventions minors fixed (honest
collapse copy, dead `countLines` removed). Suite: 1784 passing, 87 files.
Touched: `src/state` (actions, new diffCache), `src/views/diff`. Backlog: the
giant patch still crosses IPC once per first visit — a `--stat`-first lazy
per-file flow would cap that.

### 2026-08-31 — the diverged dead end, an honest background fetch, 0.1.8-alpha

A user report drove both halves: pushing while behind errored, pulling errored
too, and only the CLI got them out. Root cause one: `pull --ff-only` plus a
rejected push left divergence with no in-app resolution. Fixed by ADR-0035 —
`diverged`/`non-fast-forward` error kinds classified from real git stderr,
push blocked in the UI while behind (reason in visible text), and a confirmed
"Pull (merge)" running `pull --no-rebase --ff --no-edit`, reusing the
`DialogHost`. Root cause two (parallel task-worker in a worktree): the
background fetch *was* wired but unobservable — silent by design, `--no-tags`
made pushed tags invisible forever, and one rejected tick killed the schedule
for the life of the window. Fixed by ADR-0034: tags follow fetched history,
`--no-prune-tags` guards against `fetch.pruneTags=true`, ref snapshots
(`for-each-ref`, new parser) gate the panel refreshes, and one notice names
what arrived; the manual Fetch button reports "Fetched: 1 new tag (v1.0)."
Both halves went through the full loop: safety-reviewer blocked once each
(prune-tags deletion; loose conflict sniff; tag rejection misread as
non-fast-forward) and every finding was fixed with a test. Suite: 1756
passing, 84 files. Touched: `src/git` (errors, refs, commands/remote, new
commands/refsnapshot + parser, confirm), `src/state` (actions, autoFetch, new
fetchNews), `src/views/remote`. Released: tag `v0.1.8-alpha` pushed;
`release.yml` was still building at handoff time — see *Next up* item 0.

### 2026-08-27 — freshness, merging, worktrees, and git off the UI thread

- **The app only ever showed what it had already been told.** Two separate
  causes, both reported as "I have to fetch by hand". The watcher's refresh
  re-read status, commits and diff only, so a branch or commit made in a
  terminal never reached the branch or stash lists; it now refreshes every
  panel. And nothing fetched, so another developer's work was invisible by
  construction — ADR-0025 adds a silent background fetch, five minutes by
  default, configurable to Off/1/5/15/30 in Settings. Silent means no busy flag,
  no notice on failure, skipped while an operation runs, and never overlapping
  itself.
- **Merge** (ADR-0026): `Merge <ref> into <branch>` on the commit menu, one item
  per branch on the row, plus dragging a branch chip onto the checked-out chip.
  `git merge --no-edit`, HEAD re-read first, conflicts reported as news rather
  than as an error. Dropping onto a branch that is *not* checked out is
  deliberately inert: that would mean checking it out first, and a 200px gesture
  must not move somebody's working tree.
- **Worktrees** (ADR-0027): `git worktree list --porcelain` plus one
  `git status` per linked worktree, drawn as a WIP row hanging off the commit
  that worktree has checked out, and offered in a new toolbar picker alongside
  the branches. The WIP row is a *synthesised* commit (`worktree:<path>`, one
  parent) inserted into the list the graph runs over — nothing may ask git about
  that oid, and `HistoryView` refuses to select the row for that reason. Read
  only: `worktree add` writes outside the repository and `remove` deletes files,
  neither of which belongs in the same pass as the view.
- **Git ran on the UI thread, and always had** (ADR-0028). A sync Tauri command
  executes on the thread that paints the window, so a push froze every tab until
  it finished. Now async over `spawn_blocking`. Background fetching would have
  made this much worse — every tab stalling the window on its own schedule.
- **A tag could be created and never published** (ADR-0029): `Push tag <name> to
  <remote>` on the menu, and an unticked "Push it to <remote>" in the create-tag
  dialog. Never `--force`; a tag other people have fetched is not moved silently.
- Sidebar sections (Branches / Local / Remote / Stashes) collapse, with the
  count staying on a closed header.
- Not done: none of this has been exercised in the running app, and `cargo fmt`
  is still not clean.

### 2026-08-21 — a commit context menu, and the releases that had no UI in them

- **Right-click a commit in the history.** New `src/git/commands/history.ts`
  (tag, cherry-pick, revert, rebase, reset, plus a `symbolic-ref` HEAD read) and
  `src/git/commits.ts`. Two rules shaped the git layer. **All three reset modes
  need a confirmation**, not just `--hard`: `isDestructive` only recognises the
  hard one from the arguments, but soft and mixed still take a branch off
  commits. And **rebase and reset re-read HEAD before running** — the menu item
  says "Reset *main* to this commit" and a dialog sits between the question and
  the command, so HEAD can move; if it did, nothing runs. Same guard the stash
  list uses for a shifted `stash@{n}`. `revert` carries `--no-edit` and an
  annotated tag demands a message, because the runner scrubs `GIT_EDITOR` but
  not `core.editor`, and a spawned editor would hang until the timeout.
  `commitWebUrl` strips `user:token@` from a remote before building a link.
  Deferred to ROADMAP § Backlog: interactive rebase and everything on top of it,
  worktree, patch, AI recompose; Cloud Patch is refused outright.
- **v0.1.0-alpha and v0.1.1-alpha shipped with no user interface** (ADR-0024).
  The user ran the portable download and got "localhost refused to connect".
  `tauri-macros` decides at compile time with
  `dev: cfg!(not(feature = "custom-protocol"))`, and without it
  `generate_context!` embeds `devUrl` instead of the files. `tauri build` passes
  that feature itself — so a local build was always correct and the defect was
  only observable by running a *published* artefact. Proven by inspection: the
  shipped exe holds no `/assets/index-*` keys and a plain `cargo build --release`
  reproduces it byte-for-byte in behaviour. **Why CI lost the feature was never
  reproduced** — `cargo test` before the build does not cause it locally, and the
  CI log shows `tauri-macros` recompiling; `rust-cache` sharing `target/` is the
  standing suspect. The fix sidesteps the question by declaring the feature in
  the manifest, and `release.yml` now greps the built binary for the asset
  filename `vite` just emitted. That check was tested against both binaries: it
  passes the new one and fails the one that shipped.

### 2026-08-20 (fourth pass) — an editor, real avatars, a fixed graph

Three pieces, two of them built in parallel worktrees and merged here.

- **Files in the working tree can be edited in the app** (ADR-0022). New Rust
  module `src-tauri/src/worktree.rs` — the only code in the product that writes
  a user's file outside git, so the guards *are* the module: the path must
  resolve inside the repository after symlinks are followed, `.git` is refused,
  a symlink is refused rather than followed (the atomic replace would turn it
  into a regular file), >2 MiB and non-UTF-8 are refused, and every write names
  the content fingerprint it expects to replace. `src/fs/text.ts` measures line
  endings, byte-order mark and trailing newline and restores them on save;
  mixed-ending files are refused, because a text box cannot represent the
  difference and saving would rewrite every line. The entry point is an "Edit"
  button in the diff panel's file header, working tree only.
- **Author pictures are real** (ADR-0021, supersedes part of ADR-0019): GitHub
  by account number for noreply addresses, Gravatar (SHA-256 of the address) for
  everyone else, derived badge underneath so a blocked request leaves a face.
  Cached at `%APPDATA%/krakenless/avatars/`, one request per identity ever,
  negative results cached too, 30-day expiry. Still off by default.
  **The old `githubAvatars: true` is deliberately not inherited** — that switch
  promised "no email address is ever sent anywhere" and this one does not, so
  the answer to the narrower question does not carry. One checkbox, re-ticked.
- **The commit graph drew dangling lines.** Two defects: edges had no vertical
  vocabulary, so a merge's second-parent lane got a full-height line starting at
  the row's top edge attached to nothing; and lanes were never freed on a
  rejoin, leaving an orphan slot drawing a line to a commit that never came.
  `GraphEdge` now carries explicit `from`/`to` anchors. The reviewer fuzzed
  30,000 random histories against `buildGraph` afterwards.
- Both packets were reviewed by `conventions-reviewer`; the avatar packet was
  blocked once by `safety-reviewer` and fixed (size caps, no redirects followed,
  fetch timeout, same-host check on `response.url`).
- `docs/ARCHITECTURE.md` gained two invariants that were previously untrue:
  where the app may write a file, and which network calls it may make.
- **Not reviewed:** the working-tree write path in `worktree.rs` has not been
  through `safety-reviewer`. The convention names `src/git/**` and the runner,
  which this is not — but it writes user files, which deserves the same bar.

### 2026-08-20 (redesign, third pass) — GitHub pictures, and draggable edges

- **Author pictures, opt-in** (ADR-0019). The user asked why we could not have
  GitKraken's photos; the answer is that GitKraken uses Gravatar or an OAuth
  integration, and both break the privacy rule. The middle path we took: a
  setting, off by default, that resolves *only*
  `<id>+<login>@users.noreply.github.com` — the id in that address is the account,
  so the URL is built locally and fetched by number. No email, no hash, no token,
  no account. The derived badge stays underneath, so a blocked or missing image
  still shows a face. The setting is `remoteAvatars` since ADR-0021, and reads
  as `false` unless the file says exactly `true`.
- **Every inner edge drags now** (ADR-0020): sidebar/graph, graph/diff,
  graph/working tree. `Splitter` is an ARIA `separator` with a tabindex and arrow
  keys, so it is not a mouse-only feature. Sizes persist in `config.json` under
  `layout`, written once per drag rather than per mouse-move, and clamped by the
  same `clampLayout` on the screen and on the file. The responsive stacking was
  deleted — dragging replaces it.
- Config fixtures in the tests now build from `defaultConfig()`; two of them had
  already broken on a new field this session.
- Tests at handoff: `npm test` 997 passing; oxlint and prettier clean.
- **Still not verified by eye**: the diff and working-tree panels, settings,
  welcome, and the drag behaviour itself.

### 2026-08-20 (redesign, second pass) — first look at it, and the fixes

- The user ran the redesign and screenshotted two overlaps and one gap.
- Columns were sized for text that git makes longer than assumed: the oid
  column held 7.5ch while git abbreviates to 9+ in a large repository, and the
  "when" column held 11ch against "14 minutes ago". Both spilled over their
  neighbour. Widened to 12ch and 14ch, with `overflow: hidden` so the next
  failure clips instead of overlapping.
- The header row drifted from its columns by the width of the scrollbar. The
  list now reserves the gutter (`scrollbar-gutter: stable`) and the header pads
  by the same 10px, so the two agree whether or not the list scrolls.
- Ref chips were clipped by the group rather than shrinking, which eats a chip's
  *first* letters — "HEAD" rendered as "D". Chips now shrink to a 4ch floor and
  ellipsize, and the column went 132px → 176px.
- Author badges on the graph nodes, asked for after GitKraken's avatars. They
  are computed locally — initials over a hue hashed from the author's email —
  because the only alternative is a Gravatar request per author, which the
  privacy rule forbids. Locked as ADR-0018. Lanes went 10px → 18px to fit.
- Tests at handoff: `npm test` 955 passing; oxlint and prettier clean.

### 2026-08-20 (redesign) — the front end, rebuilt to look like GitKraken

- Pure re-design, at the user's request: no feature added, removed or rewired.
- `src/index.css` is now a token sheet (surfaces, lines, text, accents, ref-chip
  colours, metrics, font stacks). Every view stylesheet was rewritten onto it;
  the hard-coded hexes that had crept into history, diff and welcome are gone.
- New shell in `App.tsx`: title bar with the repository as a tab, a toolbar that
  reads *repository → branch* with the remote actions as icon-over-caption
  buttons, and a status bar carrying the path and the busy state. The workspace
  is refs sidebar | graph over diff | working tree.
- `RemoteBar` became that toolbar cluster. Its hints are now described rather
  than drawn, but a *blocked* action still states its reason in visible text —
  one line per blocked action, in the strip under the toolbar. That property has
  tests counting the reason elements, and they still pass.
- History rows are a real table: fixed columns (refs, graph, subject, author,
  oid, when) under a header row, `ROW_HEIGHT` 44 → 30, selection drawn as a
  filled row plus an accent rail.
- Sidebar and working-tree rows fade their per-row buttons in on hover or focus
  (opacity, never `visibility`, so the keyboard keeps them).
- Icons are hand-written inline SVGs in `src/views/shell/icons.tsx`.
- Dropped the branch name from the status bar rather than loosening the App test
  it broke: the toolbar already says it, and two copies is two things to sync.
- Recorded as ADR-0017. Tests at handoff: `npm test` 939 passing, oxlint and
  prettier clean. `cargo test` untouched — nothing outside `src/` changed.
- **Not verified by eye**: no screenshot was taken this session.

### 2026-08-20 (later) — v0.1 finished, final safety pass

- Closed M3–M5: conflict banner, settings, About, keyboard shortcuts
  (Ctrl+1..4, Ctrl+R/F5, Ctrl+Enter, Ctrl+`,`, Ctrl+W), commit graph lanes.
- Final `safety-reviewer` pass blocked twice more, both times correctly:
  - `git stash push --include-untracked` stores the file in the stash's *third
    parent*, so the recovery command shipped for an untracked discard could
    never work. Fixed by resolving `^3` to a literal oid (never emitting `^`,
    which cmd.exe eats) and naming only paths the source tree actually holds.
  - The two facts the fix produced — "cannot restore this path", "no command
    for this discard" — were computed and dropped before reaching the screen.
  - `describeStash` walked the whole repository tree, so one undecodable
    filename anywhere made a discard fail *after* moving work off disk.
- Took the backlog items the reviewers filed: `state.remotes` read from
  `git remote` (an unfetched remote was invisible), and `busyDepth` as a
  counter so an overlapping write cannot re-enable destructive controls.
- Running the app found what tests could not: the graph reserved the widest
  lane count on every row and pushed commit subjects off the line.
- Fixed suite flakiness: the three integration files spawn dozens of git
  processes and exceeded Vitest's 5s default under the parallel runner.
- Also corrected a false claim I made to the reviewer — I reported view-layer
  tests that a silently-failed edit had never written. They exist now.
- Tests at handoff: `npm test` 935 passing, `cargo test` 36 passing.

### 2026-08-20 — M1–M4 built with parallel packets and capped loops

- Ran six task packets through `/fanout` (status/log/diff parsers; welcome,
  history and diff views; changes panel; remote bar; refs panel), each in its
  own worktree with `conventions-reviewer` and, where it touched git, the
  `safety-reviewer`. Every packet needed 2–3 loop passes before its gate passed.
- Built: the git layer contract, staging (including hunk-level via
  `git apply --cached`), remotes, branches, stashes, the fs watcher, config,
  store and actions, the app shell, settings, and the conflict banner.
- ADRs added: 0013 (capped loops + parallel packets), 0014 (oxlint), 0015 (path
  encoding decided at the runner), 0016 (destructiveness derived from args).
- The safety reviewer blocked three times and was right each time. Fixed, each
  with a test: the log record separator let a commit message forge a whole fake
  commit; discard destroyed the *staged* snapshot while advertising a
  `stash pop` that could not restore it; the replacement undo command
  (`git checkout <oid> --`) clobbered that same snapshot; force-push
  self-approved through a module-level `CONFIRMED` constant; stash operations
  addressed entries by a shifting index; the Rust runner reported a truncated
  read as an empty success.
- Running the app by hand found three things no test caught: settings were
  written to `dev.krakenless.app` rather than the documented folder, the diff
  panel opened empty, and history rows cut oids mid-hash.
- Also fixed a test-harness bug: `beforeEach(() => mock.mockReset())` returns
  the mock, and Vitest calls a returned function as teardown — so mocks were
  being invoked after every test. Six occurrences.
- Tests at handoff: `npm test` 881 passing, `cargo test` 32 passing.

### 2026-08-19 — Parallel harness + M0 scaffold (complete)

- Installed the Rust toolchain locally (rustup via winget; MSVC C++ tools were
  already present from VS 2022). `cargo build`, `cargo clippy -D warnings` and
  `cargo test` all pass; `npm run tauri dev` opens the window — M0 closed.
- README gained a full contributor setup section: prerequisite table, winget
  commands, non-Windows notes, the pre-PR gate, and troubleshooting.

- Added the parallel-work harness: `docs/PARALLEL.md` (task packets with
  disjoint owned globs, worktree isolation, orchestrator-only integration),
  `docs/TASKS.md` board, `/fanout` and `/task-loop` skills, `task-worker` and
  `conventions-reviewer` agents. Locked as ADR-0013; wired into `CLAUDE.md`.
- Scaffolded the app (M0): Vite react-ts template into the repo, strict
  tsconfig, Vitest + jsdom + Testing Library with a passing App test, Prettier
  (markdown excluded so agent docs stay stable), oxlint (ADR-0014), Tauri 2
  init with renamed crate/identifier/window size, CI workflow.
- Verified locally: `npm test` green, `npm run build` green, `npm run lint`
  clean, `npm run format:check` clean. **Not** verified: anything Rust.
- Scaffolding was deliberately kept single-agent — per PARALLEL.md, fan-out
  needs ≥2 disjoint packets and a settled contract; M0 had neither.

### 2026-08-19 — Design interview + harness
- Ran full design interview (grill-me). Resolved product identity, stack,
  scope, money model, safety bar, validation checkpoint → `PLAN.md`.
- Discarded the original Python/Typer/SQLite prompt (ADR-0001).
- Created agent harness: `CLAUDE.md`, `docs/` (PROGRESS, ROADMAP, DECISIONS,
  ARCHITECTURE, CONVENTIONS), skills (`handoff`, `adr`, `next-task`),
  `safety-reviewer` agent, README, `.gitignore`.
- No application code written yet.
