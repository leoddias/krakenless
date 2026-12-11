# Decision log (ADRs)

Append-only. To change a decision, add a new entry that supersedes the old
one (use the `/adr` skill). Format: number, date, status, decision, why,
consequences.

---

## ADR-0001 — Discard the Python/Typer/SQLite prompt
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** The original prompt (AI CLI: index repo → call model → propose
diffs) is not the product. Only its hygiene rules survive (local-first, no
telemetry, .env discipline, tests, import/export, honest UI states).
**Why:** It described an AI coding assistant competing with Aider/Claude Code
while explicitly excluding frontier model quality — unwinnable. The stated
goal ("replace GitKraken") requires a GUI.
**Consequences:** No Typer, no SQLite, no Python runtime in the product.

## ADR-0002 — Product identity: Git GUI; AI is an optional extra
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Krakenless is a fast, private desktop Git GUI. AI features are
strictly optional, BYOK, from v0.2.
**Why:** GitKraken's real weaknesses are account requirement, subscription,
bloat, telemetry — not lack of AI. Never compete on model quality.

## ADR-0003 — Stack: Tauri 2 + React + TypeScript (Vite)
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Tauri 2 shell (thin Rust), React+TS frontend.
**Why:** Small fast binary embodies the anti-bloat pitch; web frontend has the
best ecosystem for virtualized lists/diff viewers and the best AI-codegen
support for a vibecoded project. Flutter/Electron/PySide rejected (FFI cost /
bloat contradiction / packaging pain respectively).

## ADR-0004 — Git backend: shell out to system `git`
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Execute the user's `git` binary with args arrays; parse
porcelain/`--format` output. No libgit2.
**Why:** Behavior-correct by definition; credentials (GCM/ssh-agent), hooks,
LFS work because it IS git. Users are developers; git being installed is fine.
**Consequences:** Parsers and command builders are the safety-critical core →
ADR-0008.

## ADR-0005 — App data: plain JSON in `%APPDATA%/krakenless`
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Settings, recent repos, window state in human-readable JSON.
No database. Import/export = file copy.
**Why:** Git is the database for repo data; SQLite solved a problem this app
doesn't have. Revisit only as an optional graph cache for huge repos.

## ADR-0006 — Windows-first; cross-platform-capable stack
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** v0.1 builds and is tested on Windows only. Mac/Linux deferred
until a real user wants a build (Mac signing costs $99/yr — post-validation).

## ADR-0007 — v0.1 scope: core loop + hunk staging; conflicts = honest banner
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** In: open repo, graph, file+hunk staging, commit/amend,
push/pull/fetch, branches, stash, honest conflict banner with editor/mergetool
handoff. Out: conflict editor, interactive rebase, tabs, forge APIs, AI.
**Why:** Smallest thing that can replace GitKraken daily; hunk staging is half
the reason people open a Git GUI. Conflict editor would double time-to-dogfood.

## ADR-0008 — Testing bar: paranoid core, light UI
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Every git-output parser and command builder is unit-tested
(Vitest); integration suite runs real git against disposable temp repos
covering the full loop incl. hunk staging. Destructive ops confirm in UI and
prefer recoverable forms. No window-driving e2e in v0.1.
**Why:** The app mutates repositories; a misparsed path in a `checkout --`
destroys work. Vibecoded discipline lives in the test suite.

## ADR-0009 — Money: donations only (phase 1); AGPL-3.0
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Public repo + Sponsors/Ko-fi from day 1. Paid builds / open-core
reconsidered only after the validation checkpoint passes.

## ADR-0010 — "Krakenless" is a dev codename only
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Rename before any public launch + donations push. The name
references Axosoft's GitKraken trademark; asking for money while invoking a
competitor's mark is the scenario that triggers cease-and-desists.

## ADR-0011 — Auth: inherit system git credentials
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** No credential storage in the app. HTTPS via Git Credential
Manager, SSH via user's agent — free consequence of ADR-0004. No forge OAuth
in v0.1.

## ADR-0012 — Validation checkpoint gates further investment
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** 2 weeks solo dogfood (GitKraken closed) → builds to 3–5 friends
→ ≥2 friends still using after 2 more weeks ⇒ invest in v0.2 + real name +
wedge. Otherwise stop investing; keep as personal tool.

## ADR-0013 — Work is executed as capped loops, parallelized by worktree packets
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Every non-trivial task runs the loop build → test → review → fix
with a hard gate (green suite + no unresolved critical/major findings) and a
cap of 3 passes before it must escalate as blocked. Parallel work is done by
splitting a milestone into task packets with *disjoint owned file globs*, one
`task-worker` agent per packet in its own git worktree, integrated one at a
time by the orchestrator. Protocol: `docs/PARALLEL.md`.
**Why:** Agent-written code is cheap to produce and expensive to trust; the
bottleneck is verification, so verification is built into the unit of work
rather than left to a later pass. Worktree isolation with exclusive file
ownership is what makes concurrency safe without runtime coordination — the
alternative (several agents editing one tree) trades review time for merge
archaeology. The iteration cap exists because a loop that can't converge in 3
passes signals a mis-specified task, not insufficient effort.
**Consequences:** Splitting cost is paid up front (contracts committed before
fan-out); shared files are orchestrator-only, so workers *request* those edits.
Max 4 concurrent packets. Sequential single-agent work remains the default.

## ADR-0014 — oxlint instead of ESLint
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** Lint with oxlint (the Vite react-ts template's default); format
with Prettier, configured to leave markdown alone so docs stay stable across
agent sessions. Supersedes the "ESLint + Prettier" wording in ROADMAP M0.
**Why:** oxlint is what the current template ships, needs no plugin stack for
React/TS rules, and runs fast enough to sit in every task loop's gate. ESLint's
extra configuration surface buys nothing this project needs.
**Consequences:** Rules live in `.oxlintrc.json`. If a rule we need turns out to
be ESLint-only, add ESLint alongside rather than switching back.

## ADR-0015 — Path encoding and git invocation defaults are decided at the runner
**Date:** 2026-08-19 · **Status:** accepted; superseded in part by ADR-0070 — a diff is read lossily and parsed, with every entry that went through the replacement marked `undecodable` and kept from patches, editors and file paths
**Decision:** Every git invocation is prefixed by the Rust runner with
`--no-pager -c core.quotePath=false`, runs with a scrubbed `GIT_*` environment,
and reports whether stdout decoded as valid UTF-8. Output that decoded lossily
is refused by the TypeScript runner unless the caller explicitly opts in, and
never for output that will be parsed into paths.
**Why:** Path quoting, paging and environment inheritance are properties of
*how git is called*, not of any single command; deciding them per builder means
the first author who forgets produces a parser that silently mangles non-ASCII
paths. Inherited `GIT_INDEX_FILE`/`GIT_DIR`-style variables can redirect writes
to a foreign index — launching the app from inside a rebase hook would be enough.
A lossy path fed back into a write command is the exact "misparse becomes data
loss" case the safety bar exists to prevent.
**Consequences:** Parsers may assume unquoted UTF-8 paths. Builders must not
re-specify these globals. Binary-ish output (e.g. `show` of a binary blob) needs
`allowLossyOutput` at the call site.

## ADR-0016 — Destructiveness is derived from the arguments, not declared
**Date:** 2026-08-19 · **Status:** accepted
**Decision:** `runGit` refuses to execute an unconfirmed command when either the
builder marked it destructive *or* `isDestructive(args)` recognizes it from the
argument array (`reset --hard`, `checkout/restore`, `clean`, `branch -D`,
`push --force`/`+refspec`, `stash drop|clear|pop`, `rebase`, `gc`, ...).
Supersedes the flag-only gate described in ADR-0008's original wording.
**Why:** A gate that depends on every future builder remembering a boolean fails
the first time someone forgets one — and the failure mode is an unconfirmed
`reset --hard`. Deriving it from the args makes the check mechanical at a single
chokepoint. The list is deliberately over-inclusive: a false positive costs one
confirmation dialog, a false negative costs the user's work.
**Consequences:** Read-only commands that happen to match must pass
`confirmed: true` explicitly, which is intentional friction.

## ADR-0017 — The UI follows GitKraken's layout language, driven by tokens
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** The shell is five bands — title bar with the repository tab,
toolbar (repository → branch on the left, the remote actions as icon-over-caption
buttons, settings on the right), banners, workspace, status bar — and the
workspace is three columns: refs sidebar, the graph over its diff, and the
working tree as the detail panel. Every colour, radius and metric comes from the
tokens in `src/index.css`; view stylesheets may not hard-code a colour. Icons are
hand-written inline SVGs in `src/views/shell/icons.tsx` — no icon font, no
sprite, no network request.
**Why:** The product is positioned as the anti-GitKraken, which only works if a
GitKraken user recognizes the app on sight. The previous layout put four panels
side by side and captioned every toolbar button with a sentence, which read as a
form rather than a git client. Tokens exist so the palette can be retuned once,
and so a light theme has a single seam to cut along.
**Consequences:** A toolbar button's hint is now described, not drawn — but the
rule from ADR-0008's safety bar survives intact: an action that is *blocked*
still states its reason in visible text, in the strip under the toolbar, because
a disabled control can be neither focused nor hovered. Row actions in the
sidebar and the working tree are faded until hover or focus, never `visibility:
hidden`, so the keyboard still reaches them.

## ADR-0018 — Author avatars are derived locally, never fetched
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** The graph node is drawn as the author's badge: initials over a
colour derived from a hash of their email (`src/views/history/avatar.ts`).
Krakenless does not request avatar images from Gravatar, GitHub, or any other
host. Adding such a lookup requires a new ADR superseding this one, and it would
have to be off by default and named for what it is.
**Why:** A commit carries a name and an email and no picture, so the only ways
to show a face are to ask a third party or to make one up. Asking means sending
a hash of the author's email — of *every* author on screen, on every scroll — to
a company the user never chose, from a product whose entire pitch is that it
makes no network calls except to git remotes. A derived badge gives the same
scanning benefit (one glance tells you who wrote a run of commits) for nothing.
**Consequences:** Two people whose emails differ get different colours even if
they are the same human; the badge is an identity marker, not a photograph.
Colour is derived from the email rather than the name so a contributor who
changes how they spell their name keeps one badge.

## ADR-0019 — GitHub pictures are opt-in, by account id, from the email alone
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** A setting (`githubAvatars`, **off** by default) lets the graph
fetch author pictures from `avatars.githubusercontent.com`. It resolves only
`<id>+<login>@users.noreply.github.com` addresses, because the id in that address
*is* the account — the URL is built locally, requested by number, and no email,
hash of an email, token or account is involved. Everyone else keeps the derived
badge from ADR-0018, which stays underneath the picture so a blocked, offline or
missing image leaves a face rather than a hole. Refines ADR-0018; the local badge
remains the default and the only behaviour when the setting is off.
**Why:** The user asked for GitKraken's avatars. GitKraken gets them from
Gravatar (a hash of every visible author's email, sent to Automattic) or from an
OAuth integration (an account, which this product does not have). The noreply
form is the one case where the commit already tells us who the author is on
GitHub, so it buys most of the benefit at the smallest possible cost — one host,
contacted only for people who already chose to hide their address.
**Consequences:** The privacy rule now reads "no network calls except git
remotes, and avatar requests the user switched on". The About text in Settings
says so, and changes wording when the setting is on. Anything broader — Gravatar,
the GitHub API, GitLab — needs a new ADR; do not add it because it looks like a
small extension of this one. A malformed `githubAvatars` value in `config.json`
reads as `false`, because the safe reading of a broken privacy flag is the
private one.

## ADR-0020 — Panel sizes are the user's, and live in `config.json`
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** The three inner edges — sidebar/graph, graph/diff, graph/working
tree — are draggable, and the sizes persist in `config.json` under `layout`.
Each edge is an ARIA `separator` with a `tabindex` and arrow-key support, so the
layout is not mouse-only. `clampLayout` is the single rule for what is allowed,
applied both while dragging and when reading the file. The width-based responsive
stacking is gone: the user resolves a narrow window by dragging.
**Why:** Fixed panels only fit the repository they were measured against — a
branch list of eighty names and a diff of long lines want opposite splits. Sizes
are written once per drag, not per mouse-move, so a drag is not hundreds of file
writes. Bounds exist so no panel can be dragged to a width it cannot be dragged
back from; a hand-edited config is pulled back inside them on read.
**Consequences:** `AppConfig` gained a `layout` object, so every config fixture
in the tests builds from `defaultConfig()` rather than listing fields. A failed
save costs the size, not the session — it is swallowed, and the layout on screen
stands.

## ADR-0021 — Author pictures come from Gravatar too, cached on disk, opt-in
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** The opt-in author-picture setting is renamed `remoteAvatars` and
now covers everyone, not just GitHub noreply addresses. With it on, each author
is resolved once: `avatars.githubusercontent.com/u/<id>` when the commit email
is `<id>+<login>@users.noreply.github.com`, otherwise
`https://www.gravatar.com/avatar/<sha256 of the lowercased address>?s=32&d=404`.
`d=404` is required, so "this identity has no picture" stays distinguishable
from Gravatar's invented default. Every answer — the bytes, or the fact that
there is none — is written to `%APPDATA%/krakenless/avatars/<hash>.<ext>` and
stands for thirty days, so scrolling costs nothing. The fetch happens in the
webview; Rust (`avatars.rs`) only stores and returns bytes under a key it
validates as 64 hex digits. The locally derived badge (ADR-0018) stays
underneath every picture and is the only thing drawn when the setting is off.
**Supersedes the scope of ADR-0019** — the noreply path it defined survives
unchanged, as the first source tried; its promise that Gravatar would never be
contacted does not.
**Why:** The user asked for real pictures, and ADR-0019's answer only worked for
people who had turned on GitHub's email privacy — in their own repositories that
is nobody, so the feature showed nothing at all. Gravatar is the only way to
resolve an ordinary address without an account, and it costs a hash of that
address plus the user's IP. That is a real disclosure and it is theirs to make,
which is why the setting stays off by default, why the Settings copy names the
host and says that a hash identifies a person to anyone who already has their
address, and why the cache exists: the price is paid once per author, not once
per scroll. Thirty days for pictures and for "no picture" alike, because the
expiry is not about correctness — a month-old face is not a bug — but about how
often a decorative feature may touch the network.
**Consequences:** The privacy rule now reads "no network calls except git
remotes, and the author-picture requests the user switched on". `githubAvatars`
in an existing `config.json` is **not** inherited: an install that had the old
switch on starts with the new one off. Dropping a setting on a rename is rude,
and this was very nearly implemented the other way — but it is not really a
rename. The old switch was described to the user as fetching a picture by
account number with "no email address is ever sent anywhere"; the new one hashes
every author's address and sends it to Automattic. Inheriting the answer would
answer a question that was never asked, which is exactly the move this product
exists to not make. The cost is one checkbox, ticked once, beside copy that
says what now happens.
A malformed value still reads as `false`. A failed request caches nothing, so
being offline once does not cost a face for a month, while a 404 is cached.
Redirects are not followed: following one makes the onward request, which would
carry the hash and the IP to a host the user never agreed to, and checking
afterwards would be too late. If either host ever starts redirecting this
endpoint the picture is simply lost and the badge stays. Rust gained no HTTP
client — that is a dependency and its own decision — so a webview that blocks
the request (CORS, a proxy) simply leaves the derived badge showing.
## ADR-0022 — Krakenless may edit working-tree files, under a stamped write
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** A file in the working tree can be edited in the app and written
back. The write path is a new Rust module, `src-tauri/src/worktree.rs`, and it
is the only code in the product that puts bytes on a user's disk outside git.
Its guards are the module: the path resolves inside the repository root *after*
symlinks are followed, nothing under `.git` is editable, a symbolic link is
refused rather than followed (the atomic replace would turn it into a regular
file), files over 2 MiB and files that do not decode as UTF-8 are refused, and
every write names the fingerprint of the bytes it expects to replace — a file
that changed on disk since it was opened is refused, not overwritten. The
replacement is written to a temporary file in the same directory and renamed
over the original. TypeScript owns what the bytes *mean*: `src/fs/text.ts`
measures the file's line endings, byte-order mark and trailing newline and
restores them on save, and refuses files with mixed endings, because a text box
reports every line the same way and saving would rewrite all of them.
**Why:** The user asked for it. It is a real reversal: `PLAN.md` puts a conflict
editor out of v0.1 and the product's answer to "I want to change this file" has
been "open your editor" ever since. The reversal is theirs to make, and the
feature earns its place — the common case is a one-line fix seen in a diff, and
bouncing to another program to make it is the kind of friction this client
exists to remove. What is *not* negotiable is the safety bar: writing a file is
the only operation here that git cannot undo, so the module ships with sixteen
Rust tests covering every refusal, including one proving that a stale save
leaves the newer file untouched.
**Consequences:** The privacy and scope claims in `PLAN.md` need rereading: this
app now writes files. The fingerprint is content-based (FNV-1a over the bytes),
not an mtime, because filesystem clocks are coarse enough that two edits inside
one tick share a timestamp. A successful save re-reads the diff, so a file whose
edit made it identical to HEAD disappears from the list and takes its editor
with it — correct, but abrupt. Anything richer than a text box (syntax
highlighting, an editor component) is a dependency and needs its own ADR.

## ADR-0023 — Several repositories at once, one store per tab
**Date:** 2026-08-20 · **Status:** accepted
**Decision:** Krakenless opens more than one repository. The title bar carries
one tab per open repository plus the app name, which is a button back to the
repository list; opening a repository that is already open activates its tab
instead of adding a second. Each tab owns its own `Store` — the tab list itself
is `src/views/shell/tabs.ts`, pure functions over an immutable list. Every open
tab stays mounted (hidden when it is not on screen) so its filesystem watch
keeps running and its panels stay current. Settings are *not* per tab: they are
published to every live store through `src/state/stores.ts`. Supersedes the
single-repository assumption in ADR-0007's v0.1 scope, which listed repo tabs as
out of scope.
**Why:** The user asked for it, and the shape was already half-built: the
redesign (ADR-0017) drew a tab strip for one repository because that is what
GitKraken looks like. Two things made it more than cosmetics. Multiple watches:
the Rust watcher held a single slot, so a second repository would have silently
stopped the first one's watch — it now keeps a map keyed by the token from the
watcher fix, and the change event carries that token so a change in one tab does
not re-read every panel of every other. And keyboard scope: every mounted pane
listened on `window`, so one Ctrl+W would have closed every repository at once;
only the pane on screen binds shortcuts, and panel focus is scoped to that pane
because every tab has a panel called "History".
**Consequences:** Repository paths are compared case-insensitively and with
separators normalised, so `C:/repos/App` and `C:\repos\app` are one tab. That is
deliberately wrong on a case-sensitive filesystem, and wrong in the safe
direction: one tab for one path, rather than two tabs writing to one index.
Nothing persists the open tabs yet — a restart comes back to the repository
list. N repositories mean N watchers and N sets of git processes on refresh;
there is no cap, and a user who opens twenty will feel it.

## ADR-0024 — The production feature is declared in the manifest, and the release proves the UI is in the binary

**Decision:** `src-tauri/Cargo.toml` declares
`default = ["custom-protocol"]` / `custom-protocol = ["tauri/custom-protocol"]`,
so any `cargo build --release` embeds the frontend rather than relying on the
Tauri CLI to pass the flag. Both workflows run `npm run build` before their
first cargo command, because the codegen now needs `dist/` to exist. And
`release.yml` gains a step that greps the built binary for the asset filename
`vite` just emitted, failing the release if it is absent.
**Why:** v0.1.0-alpha and v0.1.1-alpha both shipped binaries with **no user
interface inside them**. `tauri-macros` decides at compile time with
`dev: cfg!(not(feature = "custom-protocol"))`; without that feature
`generate_context!` embeds `devUrl` instead of the files, and the app opens
`http://localhost:1420`. On a developer machine with `npm run dev` running that
is invisible — the app looks perfect. Everywhere else it is a "connection
refused" page, which is what the user saw when they ran the portable download.
`tauri build` does pass `--features tauri/custom-protocol` (verified with
`--verbose`), so the local build was always correct and the defect could only
ever be observed by running a *published* artefact. Proven by inspection: the
shipped exe contains no `/assets/index-*` keys, and a plain `cargo build
--release` reproduces it exactly.
**Consequences:** Why CI lost the feature when a local `tauri build` does not
was **not** reproduced — `cargo test` before the build does not cause it here,
and the CI log shows `tauri-macros` recompiling for the release. `rust-cache`
sharing `target/` across runs is the leading suspect. The fix does not depend on
knowing: declaring the feature removes the CLI from the trust path entirely. The
cost is that `cargo test`, `cargo clippy` and `cargo check` now fail with "the
`frontendDist` configuration is set to `../dist` but this path doesn't exist"
until the frontend is built once — a confusing first-run error for a
contributor, which is why the manifest comment says so. Every published
v0.1.x-alpha artefact before this change is broken and should be replaced, not
just superseded.
## ADR-0025 — Krakenless fetches in the background, on by default, silently

**Status:** superseded by ADR-0034

**Decision:** The app runs `git fetch --no-tags --prune --all` against the open
repository every five minutes by default, configurable in Settings to Off, 1, 5,
15 or 30 minutes (`autoFetchMinutes` in `config.json`; `0` means off and starts
no timer at all). The fetch is silent: it never raises the busy flag, never
disables a control, and never reports a failure as a notice. It is skipped while
a user-started operation is in flight, skipped when the repository has no
remote, and never overlaps itself — the interval is a gap *between* fetches, so
a slow remote is never caught up on with a burst. Afterwards only what a fetch
can move is re-read: branches, commits, status and the remote list. The manual
Fetch button is unchanged and still reports errors.
**Why:** Nothing local can reveal that a colleague pushed a branch — git has
never been told it exists. The filesystem watcher answers "what changed on this
machine" and no amount of watching answers the other question, so before this
the branch list was only ever as fresh as the last manual fetch, and users were
clicking Fetch as a refresh button. On by default because a Git client that
shows a stale branch list by default is wrong in the way that costs people work,
and because a fetch to the user's own git remote is the one network destination
this app has always had (see ADR-0021 for the line: Gravatar and GitHub are
*not* that, and stay opt-in). Silent because the failure modes are a closed
laptop lid, a VPN that is not up and an SSH agent nobody has unlocked yet —
normal states that must not produce a notice every five minutes forever.
**Consequences:** A repository open in the app now generates periodic network
traffic and periodic authentication against the remote; a user on a metered
connection or with a credential prompt on every fetch has to turn it off, and
Settings says how. `--prune` deletes remote-tracking refs for branches removed
upstream, which is the point of it, and can never delete a local branch. A
background fetch and a user operation can still interleave on a slow remote —
the guard skips the tick only when the app is *already* busy, so an operation
started a millisecond later runs alongside a fetch. That is what git's own index
and ref locks exist for, and a fetch touches neither the index nor any local
ref. The fetch interval is honoured per open repository, so N tabs mean N
schedules and N processes; ADR-0023's "no cap" warning applies here too. One
interaction is deliberate and worth knowing: the post-fetch `refreshStatus`
marks the status stale for a few hundred milliseconds, and a discard confirmed
inside that window is refused with "could not check" rather than run, because
`ChangesView` treats stale as not knowing. Refusing to take work off disk
against an answer known to be out of date is the safe direction, and the user
simply confirms again.
## ADR-0026 — Merge is git's default merge, and a drag lands only on the checkout

**Decision:** The commit menu offers `Merge <ref> into <branch>` — one item per
branch on the row, or the sha when the row carries no branch — and a branch chip
in the graph can be dragged onto the chip of the checked-out branch to start the
same merge. Both run `git merge --no-edit <ref>`: fast-forward when git can,
merge commit when it cannot. No `--no-ff` variant, no `--squash`. The only drop
target is the branch that is checked out; dropping onto any other branch does
nothing. Every merge asks first, and the sentence the user reads is the
confirmation reason the git layer records. A conflicted merge is reported as a
warning notice naming what to do next, never as an error.
**Why:** "Merge that into what I am on" is the whole of what people came for,
and it is the one merge that needs no checkout, no stash and no explanation.
Dropping onto a branch that is *not* checked out is GitKraken's behaviour and it
means silently checking that branch out first — a 200px gesture that moves
somebody's working tree, which is exactly the class of thing this app asks about
rather than does. Defaulting to git's own merge rather than `--no-ff` keeps the
history the same shape the command line would have produced, so nobody has to
learn that this app decides differently. Conflicts are not failures: git stopped
where it always stops, the repository is mid-merge, and the conflict banner is
already on screen — calling it an error would contradict the banner beside it.
**Consequences:** Merging into a branch you are not on is a checkout away, and
the app does not shortcut it. `--no-ff` and `--squash` are unavailable from the
UI; if they are wanted they are a submenu on the same item, not a setting.
Drag-and-drop is a mouse gesture and inaccessible on its own, which is why the
identical merge lives on the context menu — the keyboard path is the menu, and
it must stay that way. Merge is deliberately *not* blocked over a dirty working
tree the way rebase is: git merges happily as long as no file it must write is
one the user edited, and refusing more than git does would refuse work git would
have accepted. The refusal git does produce is surfaced in its own words.
## ADR-0027 — Worktrees are shown and opened, never created or removed

**Status:** superseded in part by ADR-0065 — removing a worktree is built; adding one still is not — and by ADR-0068: a branch another worktree holds is taken from it, not offered disabled

**Decision:** The app reads `git worktree list --porcelain`, runs one
`git status` inside each linked worktree to count what is uncommitted there,
and surfaces the result in two places: a WIP row on the timeline hanging off the
commit that worktree has checked out, with the counts and an "Open Worktree"
control, and a branch/worktree picker in the toolbar. Picking a **branch**
checks it out here; picking a **worktree** opens that directory in a tab and
touches this checkout not at all. A branch another worktree holds is offered
disabled, naming the worktree that holds it. Nothing here writes:
`git worktree add` and `git worktree remove` are not built.
**Why:** A worktree is invisible in every other panel — the filesystem watcher
covers this checkout and nothing else — so the only evidence one exists is a
branch that mysteriously "cannot be checked out". The counts have to be asked
for one status at a time because that is the only way to learn them; they are
cheap (N worktrees, N processes) and they are what make the row worth drawing.
`add` and `remove` are excluded on purpose: `add` writes a directory outside the
repository, which is the boundary ADR-0022 exists to guard, and `remove` deletes
files off disk — the most destructive thing in the whole worktree surface, and
not something to ship in the same pass as the read-only view.
**Consequences:** The WIP row is a *synthesised* commit — oid `worktree:<path>`,
one parent, no author, no date of its own — inserted into the list the graph
layout runs over, which is what makes the stub connect to its commit. Nothing
may ask git about that oid: `HistoryView` refuses to select the row for exactly
that reason, and `isWorktreeRow` is the check. A worktree whose HEAD is not in
the loaded page gets no row at all, because a stub pointing at a commit that is
not on screen draws a line into nothing; it appears as soon as that commit
loads. "Open Worktree" goes through a module-level channel
(`state/openRequests.ts`) rather than a prop chain, because the tab list lives in
`App` and is the one place allowed to decide whether a path needs a new tab.
Counts are refreshed with everything else, so a repository with many worktrees
spawns that many `git status` processes per refresh — the same uncapped shape
ADR-0023 already warns about for tabs.
## ADR-0028 — Git runs off the UI thread

**Decision:** `git_run` is an `async` Tauri command whose body is handed to
`tauri::async_runtime::spawn_blocking`. It is not a plain `fn`, and it is not a
bare `async fn` either.
**Why:** Tauri executes a *synchronous* command on the main thread — the one
that owns the event loop and paints the window — so every git command this app
has ever run has blocked the entire UI for its duration. A `status` is
milliseconds and invisible; a `push` to a slow remote is tens of seconds during
which no tab can be switched, nothing repaints, and the app looks hung while it
is in fact working perfectly. That is what the user hit: a push in one tab froze
the other tabs. Background fetching (ADR-0025) made it worse by design — every
open tab would have stalled the window on its own schedule. `spawn_blocking`
rather than a bare `async fn` because the body genuinely blocks: it waits on a
child process and drains its pipes, and putting that on the async runtime's
worker threads would starve every other task as soon as a few tabs run git at
once. The blocking pool exists for exactly this shape of work.
**Consequences:** Several git commands can now be in flight at once, which is
what makes tabs independent — and which git's own index and ref locks are what
protect. Nothing in the frontend changed: `invoke('git_run', …)` returns the same
shape. A panicking task or a runtime shutting down comes back as `IoFailed`
rather than as an empty success, because "no output" is parsed downstream as
"no changes". The other commands (`config_*`, `avatar_*`, `worktree_*`,
`watch_repo`, `open_external`) are still synchronous: each is a bounded local
operation measured in milliseconds. Any future command that waits on a network,
a subprocess, or a large file belongs on the blocking pool for the same reason
this one does.

## ADR-0029 — A tag can be pushed, and never force-pushed

**Decision:** `Push tag <name> to <remote>` appears on the commit menu once per
tag on the row, in the same group as the items that create tags, and the
create-tag dialog offers "Push it to <remote>" as an unticked box. Both run
`git push --progress <remote> refs/tags/<tag>:refs/tags/<tag>`. There is no
force variant and no way to delete a remote tag from the app.
**Why:** `git push` does not carry tags with it. A tag made in this app existed
on one machine and nowhere else, with nothing in the UI to say so or to fix it —
which is how a release tag ends up living on somebody's laptop. The box is
unticked because a tag is often made to mark something locally long before
anyone else should see it, and because publishing one cannot be undone from
here. Fully qualified on both sides of the refspec for the reason the branch
push already is: a tag named `+v1.0` would otherwise be read as a force refspec.
**Consequences:** A tag the remote already has, pointing somewhere else, is
refused by git and the refusal is shown — moving a tag other people have already
fetched is an edit that appears in no diff, and this app will not do it
silently. The app cannot yet tell which tags the remote already has, so the item
is offered for every tag; pushing one that is already there and unchanged is a
no-op git reports as "Everything up-to-date". The remote is chosen the way the
copy-link item chooses it — first one, `origin` sorted first — so the menu never
offers two different answers to "which remote".
## ADR-0030 — The app knows which operation it is stopped in, and offers that one's way out

**Decision:** A new `src/git/operation.ts` reads what the repository is in the
middle of — rebase, cherry-pick, revert or merge — from git's own pseudo-refs
(`REBASE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `MERGE_HEAD`), with the
rebase counters read from `rebase-merge/`/`rebase-apply/` by a new Rust command
(`rebase_state`). The rebase directory is checked **first** and is the
authority. An `OperationPanel` sits where the commit box is and offers
`Continue`, `Skip commit` and `Abort` named after the operation actually
running; during a rebase it *replaces* the commit box. Continue runs with
`-c core.editor=true`. The conflict banner no longer owns any way out.
**Why:** Every conflict was treated as a merge. The banner said "merge" and its
only button ran `git merge --abort`, which during a rebase fails with "There is
no merge to abort (MERGE_HEAD missing)" — the user is stopped, detached, and
nothing in the UI can move them forwards or backwards. That is the worst state a
Git client can put somebody in. Rebase order matters because the merge backend
writes a `MERGE_HEAD` *too*, so asking about merges first reproduces the bug.
The counters come from files because the only git command that reports them
prints prose that git translates into the user's language. `core.editor=true`
because continuing opens an editor for the commit message and this process has
no terminal to host one — the command would hang until the timeout, mid-rebase.
**Consequences:** The commit box is hidden during a rebase, which is correct
(git makes that commit itself when the rebase resumes) and will surprise anyone
used to committing by hand mid-rebase. `Continue` is disabled while any path is
unmerged, with the count as the reason — git refuses too, and this says so
before the command runs rather than after. The Rust command reads only a fixed
allowlist of filenames under a caller-supplied git directory, and reports a
failure as "no rebase" so the refs still decide what may be offered. Interactive
rebase — reordering, squashing, `edit` — is still not built; this makes the
*conflict* path of a plain rebase survivable, which is what was breaking.

## ADR-0031 — Conflicts are resolved in the app, block by block, from the index

**Status:** superseded in part by ADR-0069 — the diff is Myers O(ND) on a work budget and the 4000-line guard is gone — and by ADR-0070: binary, non-UTF-8 and too-large conflicts are served by keeping one side whole; everything else stands

**Decision:** Clicking a conflicted file opens a full-window resolver: the two
sides side by side, a checkbox per differing block on each side, and an Output
pane showing the file that will be written. Save writes the assembled text
through the working-tree writer and then stages it. The sides are read from
index stages 2 and 3 (`git show :2:path`), never from the marked-up working
copy. Text that still carries conflict markers is refused before staging. Files
over 4000 lines a side are refused with a pointer to the merge tool.
**Why:** The app previously refused to help at all — "resolve these in your
editor first" — which is honest but leaves the most error-prone task in Git
outside the tool. The index stages are exact; the working copy's markers are
ambiguous, since a file may legitimately contain a line of seven angle
brackets. The Output pane is produced by the same `assemble` the Save button
writes, so what the user reads *is* the result rather than an approximation of
it. An undecided block contributes no lines, which makes a half-finished
resolution visibly incomplete instead of quietly defaulting to one side and
looking finished; Save stays disabled until every block is answered. The
marker check exists because `git add` on a marked-up file is the single most
common way a conflict reaches a commit.
**Consequences:** The pane labels swap round during a rebase — stage 2 is the
branch being rebased *onto* and stage 3 is the user's own commit — and
`sideLabels` is the one place that knows it; getting that backwards would throw
away somebody's work with a confident-looking UI. The block model is a plain
LCS over lines: quadratic, which is why the size guard exists, and predictable,
which is why it was not swapped for a heuristic. Binary files and delete/modify
conflicts are not served by this screen (there is no text to choose between);
they still need the merge tool or an editor. The trailing newline is carried
from the original rather than assumed. `resolveConflict` writes before staging,
never the reverse: staging first would, on a failed write, leave the index
claiming a resolution the file does not contain.

## ADR-0032 — Hunks are staged and discarded one at a time, and every diff entry knows its side

**Decision:** The diff panel offers per-hunk actions in each hunk header:
`Stage Hunk` / `Discard Hunk` on an unstaged entry, `Unstage Hunk` on a staged
one, and nothing on a commit. To make that possible every `FileDiff` now
carries a `side` (`'unstaged' | 'staged' | 'commit'`), stamped in
`src/git/diff.ts` by the function that chose the command; the parser returns
`ParsedFileDiff`, which has no side, because a patch reads identically whichever
comparison produced it. Staging and unstaging reuse the existing
`applyHunks` (`git apply --cached`, `--check` first). Discarding is new:
`discardHunks` writes the file's current bytes to the object store with
`git hash-object -w --no-filters`, runs `git apply --check --reverse`, then
`git apply --reverse` against the **working tree**, and returns the oid. The
app keeps that oid in a bounded store slice (`discards`) surfaced as a *Recent
discards* bar with an **Undo** button that writes the blob back itself. Discard
is offered only on the unstaged side; no hunk actions at all are offered for
binary, conflicted, renamed, copied or symlink entries; and discard in
particular is withheld for added, deleted and type-changed files. The reverse
patch is serialized with `target: 'worktree'`, which omits the file-level
`old mode`/`new mode` lines and positions each hunk by its parsed *new*-side
numbers.
**Why:** The panel concatenates the worktree and cached diffs, so one path can
appear twice and the two rows were previously indistinguishable — a button
there would have been a coin flip between staging and unstaging. The side is
the only thing that answers it, so it is carried as data rather than inferred.
Discarding a hunk is the sharpest operation in the app: unlike every other
discard it removes an edit git has never been told about, so there is no stash
and no reflog to fall back on, and the blob backup is the entire recovery
route — it is therefore taken *before* the apply, and a backup that fails to
produce an oid aborts the discard rather than proceeding unprotected.
`--no-filters` is load-bearing: with a clean driver or `core.autocrlf` in play
git would store normalised content, and restoring it would rewrite lines the
discard never touched.

The undo is a **button, not a printed command**. `git cat-file -p <oid> > path`
is byte-exact in `cmd.exe` and in `pwsh` 7, but in Windows PowerShell 5.1 — the
default shell on Windows 11, this app's primary platform — `>` is `Out-File`,
which re-encodes the stream as UTF-16LE with a byte-order mark and appends a
newline. Printing it would have handed the user a "recovery" that corrupts the
file it claims to restore. For the same reason the oid lives in the store
rather than in a notice: a notice is replaced by the very next operation, and
this oid is the only handle on work that has no stash, no reflog and no commit
behind it.

Symlinks are refused because a symlink's patch body is its *target string*:
restoring it by writing that text to the path follows the link and truncates
whatever it points at — a file outside the repository the user never selected.
Added files are refused because reverse-applying a `new file mode` patch
deletes the file from disk, which is not what the confirmation describes. Mode
lines are dropped from the reverse patch because they describe the file rather
than any hunk, so a one-hunk discard would otherwise silently revert an
executable bit the content backup cannot restore. Discard is withheld on the staged side because "discard"
there has two plausible meanings (drop from the index, or from both) and the
user cannot tell which they are getting; unstaging first makes the question
concrete. The refused file kinds are exactly the shapes `serializeHunks` throws
on — for a rename, a patch carrying only some hunks would record the content
without the rename.
**Consequences:** The undo command restores the **whole file**, not just the
discarded hunks, because that is the state that actually existed and can be
described honestly. `git apply --reverse` on the worktree is recognised as
destructive by `isDestructive()` from its arguments, independently of the
builder's flag. The dry run uses exactly the flags the real apply will use,
including `--unidiff-zero`, so it proves something about the apply that follows.
`--unidiff-zero` is decided with `every`, not `some`: it is a per-*patch* flag,
so one context-free hunk must not turn off git's position check for every other
hunk travelling with it.
`ParsedFileDiff` is what `serializeHunks` accepts, so the serializer stays
usable from tests and from parser output without inventing a side.

## ADR-0033 — The AI commit message comes from a CLI the user already trusts, not from an API client

**Decision:** An "AI Commit" button sits beside Commit. It runs a
user-configured program (`aiCommand`, default `claude`) with a fixed argument
list, writes the staged diff to that program's standard input, and puts the
one line it prints into the commit message box. Two settings exist: the program
and the model (`aiModel`, default `haiku`). Krakenless ships no HTTP client, no
API client library, and stores no credential. The button never commits.
Supersedes the "BYOK AI in v0.2+" clause of ADR-0021's privacy rule: there is
no key to bring.
**Why:** The app's whole architecture is "shell out to a binary the user
installed" — that is how it uses git, and it works here for the same reasons.
An in-app API client would need a key, and a key needs somewhere to live: the
config file is plain text the docs invite users to hand-edit, and an OS
keychain is a dependency and a new failure mode. Shelling out has none of that.
Authentication is the CLI's problem and it is already solved on the user's
machine; the app never sees a token, so it cannot leak one.

Every flag is load-bearing. `-p` makes it non-interactive — without it the CLI
opens a session and the app hangs until the timeout. `--restricted` removes the
tools that run commands or code: a commit-message button must not be able to
execute anything in the repository. `--no-session-persistence` keeps a private
diff out of a transcript on disk. `--system-prompt` *replaces* the CLI's own
prompt rather than appending, which drops the coding-agent preamble — cheaper
and less of an invitation to do more than answer. `--bare` is deliberately
absent despite looking right: it forces authentication to an API key and never
reads the CLI's own login, which is the one thing this design depends on.

The diff travels on **stdin**, never in the argument list, for the same reason
`git apply` reads a patch that way — an argument list is visible to every
process on the machine.
**Consequences:** The staged diff leaves the machine if the configured CLI
sends it somewhere. That is a real change to the privacy stance and it is
stated in Settings in those words, next to the field that causes it — the
honest framing is that the user chooses the tool and Krakenless hands it the
code. Nothing happens until the button is pressed, and an empty `aiCommand`
turns the feature off entirely.

The result is a *draft*: it lands in the message box and a person presses
Commit. That is the safety property the whole feature rests on, and it has a
test that fails if the button ever commits. It also makes prompt injection from
diff content a non-event — the worst case is a strange sentence the user reads
before accepting.

A patch over 60,000 characters is replaced by `git diff --cached --stat`, and
the UI **says so**. Truncating the patch instead would produce a confident
message about whichever files happened to come first, with nothing downstream
able to tell that had happened.

The Rust side reuses `run_capture`, extracted from `run_git`: the pipe-reader
threads, the process-tree kill and the bounded waits are the parts that hang or
silently truncate when copied, so there is one copy. `ai_runner` refuses a
program name containing whitespace — `claude --print` in that field is a
command line, and running it looks for a file of that literal name.

## ADR-0034 — The background fetch brings tags, says what it brought, and redraws only what moved (supersedes ADR-0025)

**Date:** 2026-08-31 · **Status:** accepted

**Decision:** The background fetch runs `git fetch --progress --prune
--no-prune-tags --all`. `--no-tags` is gone: a tag pointing into fetched
history now arrives, which is git's own default; `--tags` is still not passed.
`--no-prune-tags` is stated explicitly because `fetch.pruneTags=true` in a
user's config turns `--prune` into a tag deleter, and a tag created here and
never pushed is exactly what it deletes. Each tick re-reads the status
unconditionally; branches, commits and remotes are re-read only when a ref
actually moved, decided by comparing `for-each-ref` snapshots taken either
side of the fetch. When refs moved, one `info` notice names them — but never
over a warning or an error already on screen. Failure stays silent, as
ADR-0025 said, and a rejected tick no longer kills the schedule.

**Why:** A silent fetch that also redraws nothing is indistinguishable from
one that never runs, which is how a working schedule was reported as broken.
`--no-tags` made every tag anybody else pushed invisible forever. Refreshing
four panels twelve times an hour to redraw identical numbers costs processes
and blanks lists mid-scroll; the status is the exception because it is the
panel that lies loudest when stale. Rejected alternatives: `--tags` (drags
down every historic tag whether or not its commits arrived), refreshing
everything every tick (ADR-0025's behavior, the churn named above), and
keeping full silence (the bug report this supersession answers).

**Consequences:** Tags now arrive without being asked for. A repository whose
remote is busy produces a notice line per tick; a quiet one produces none.
The ref snapshot is two extra local git processes per tick and must never
become the input to a write path. The manual Fetch button now reports what
arrived ("Fetched: 1 new tag (v1.0).") instead of a bare "Fetch finished".

## ADR-0035 — A diverged branch resolves through a confirmed merge-pull, never an implicit one

**Date:** 2026-08-31 · **Status:** accepted

**Decision:** Pull stays `git pull --ff-only`. When the branch and its
upstream have diverged, the ff-only refusal and the push rejection are
classified as their own error kinds (`diverged`, `non-fast-forward`) with
actionable messages; push is blocked in the UI whenever the branch is behind,
with the reason in visible text; and the Pull button becomes "Pull (merge)",
which asks a confirmation naming both refs and both counts and then runs
`git pull --no-rebase --ff --no-edit`. The flags pin the strategy against
`pull.rebase` and `pull.ff=only` in the user's config: the sentence the user
agreed to describes a merge that rewrites nothing, so no config may quietly
turn it into a rebase or a refusal loop. A conflicted stop is an outcome, not
a failure — the conflict banner and merge-abort already handle it.

**Why:** Divergence used to be a dead end: push rejected, pull refused, and
the only way out was the command line — the exact failure a git GUI exists to
prevent. Rejected alternatives: defaulting pull to merge or rebase (makes a
history-shaping decision on the user's behalf, the thing `--ff-only` was
chosen to avoid); offering rebase as the escape hatch (rewrites commits under
a button labelled "pull"); force push (never offered, ADR unchanged); doing
nothing and improving only the error text (leaves the dead end in place).

**Consequences:** The merge-pull writes a merge commit the user did not
author, so it is only reachable through a confirmation dialog that mints the
token in the words shown. The push gate now refuses on `behind > 0` as of the
last fetch; a remote that rewound past that fetch makes the block
conservative, which is the only safe direction. Every new stderr pattern
ships with real-sample tests, including the negatives (a rejected tag push is
not "non-fast-forward"; a refname echoing the divergence sentence is not
"diverged").

## ADR-0036 — Krakenless updates itself from its own GitHub releases, and never runs a binary it has not verified

**Date:** 2026-09-02 · **Status:** accepted

**Decision:** The app checks for a new version once per launch against a
static JSON manifest on the project's GitHub Pages site, and offers — never
performs — an update. Four rules bound it:

1. **The manifest is on Pages; the binaries are on the release.** Pages
   already deploys on `release: published`, which is the exact moment a
   release's assets acquire public download URLs. A draft release therefore
   advertises nothing. The alternative, `releases/latest/download/`, cannot
   work at all while every release is a prerelease.
2. **Nothing is executed without a valid minisign signature over its bytes.**
   The shipped binaries carry no Authenticode signature, so this is not
   defence in depth — it is the only proof of provenance there is. The
   installed path gets this from `tauri-plugin-updater`; the portable path
   verifies the same way, against the same public key, before the downloaded
   file is allowed anywhere near the running executable.
3. **Two manifests, not one.** `windows-x86_64.json` is the updater plugin's
   own format; `windows-x86_64-portable.json` is this project's. Extending
   the first with extra keys would stake the portable path on an undocumented
   property of the plugin's deserializer.
4. **Checking is a setting; installing is a question.** `autoUpdateCheck`
   defaults to on and is one unauthenticated GET of a static file — no
   identifier, no request body, no second request when the version matches.
   Turning it off makes the app issue no request at all. Downloading and
   installing always require a click.

The portable executable updates itself by exploiting the one thing Windows
permits against a running image: it can be *renamed*, only not deleted or
overwritten. The new file is downloaded beside the current one, verified,
checked for a PE header, and only then swapped in by two renames, with the
first reversed if the second fails. The displaced file is deleted on the next
launch.

Installed builds are told apart from portable ones by a marker file shipped
as a bundle resource. Installers copy resources next to the executable; a
`krakenless.exe` copied out of `target/release` has no neighbours. When the
marker is absent but the executable sits in a managed install location, the
kind is `unknown` and self-replacement is refused rather than guessed.

**Why:** Every install of an alpha is a machine that will silently stay on an
alpha. The portable build makes that worse, not better: it is the download
for people who cannot install software, so it is the one least likely to ever
be replaced by hand, and leaving it out would have meant shipping an updater
that skips the users who most need it. Rejected alternatives: querying the
GitHub API from the app (rate-limited per IP, sends more metadata, and
duplicates discovery logic the plugin already has for the installed case);
attaching the manifest to the release itself (only works once releases stop
being prereleases); a manual "Check for updates" button alone (honest, and in
practice never clicked); shipping the updater for installers only (abandons
the portable users); trusting the download because it came from
`github.com` over TLS (transport security says the bytes arrived intact from
whoever GitHub handed them over for, not that this project built them).

**Consequences:** The privacy rule now reads "no network calls except git
remotes, opt-in author pictures, and one update check that the user can turn
off." The signing key becomes release infrastructure: losing it means no
already-installed copy can ever be updated again, and leaking it means an
attacker who can also serve the manifest can ship a signed binary. It lives
only in GitHub Actions secrets, and the public key is compiled into the app,
so moving to a new key requires a release users install by hand. The release
workflow signs the portable executable separately — the bundler signs what it
bundles, and the portable executable is not a bundle. The Pages workflow
gains a second job: it must fail the deploy if a manifest names an asset the
release does not hold, for the same reason the download links are already
checked. `updater.rs` is the only code in the project that writes an
executable file, which puts it under the safety bar: its swap, rollback and
sweep are unit-tested against real files on disk.

## ADR-0037 — The update manifest stays on Pages, for the real reason (corrects ADR-0036)

**Date:** 2026-09-02 · **Status:** accepted

**Decision:** ADR-0036's first stated reason is wrong and is withdrawn. It
claimed `releases/latest/download/` cannot serve the manifest "because every
release is a prerelease". Every release in this repository has
`prerelease=false`; they are *drafts* until published, and `v0.1.9-alpha` is
marked `isLatest=true`. A manifest attached as a release asset and fetched from
`releases/latest/download/` would in fact work.

The manifest stays on GitHub Pages anyway, on grounds that survive the
correction:

1. **It can be changed without cutting a release.** Pulling a bad build means
   editing one static file, not publishing a new version to every machine that
   already downloaded the old one. A manifest that lives inside the release it
   advertises cannot retract that release.
2. **The URL does not depend on release naming or on which release GitHub
   considers "latest"** — a rule that has draft, prerelease and publication
   date wound into it, and that this project has already misread once.

**Why this correction matters more than the conclusion:** the next person to
touch the updater would have inherited a false fact about how GitHub serves
releases and designed around it.

**Consequences, and one operational hazard found the same day:** a `release`
event runs the workflow **from the tag's commit**, not from the default branch.
So a fix to `pages.yml` only takes effect from the *next* tag onward — the
manifest generation for a release is frozen at whatever the tag contained. This
bit v0.1.10-alpha: its tag carries a manifest step that looks for a
`.nsis.zip`, an artefact Tauri 2 no longer produces, because it signs the NSIS
and MSI installers directly with a `.sig` beside each. For that release the
manifests are deployed by running the Pages workflow with `workflow_dispatch`
from `main`, whose dispatch path resolves "the latest release" itself. From
v0.1.11-alpha onward the tag carries the corrected step and no manual run is
needed. Anyone changing `pages.yml` release behaviour must remember it lands
one tag late.

## ADR-0038 — The update check is hourly and asks in a dialog (amends ADR-0036)

**Date:** 2026-09-02 · **Status:** accepted

**Decision:** Two parts of ADR-0036 are replaced. The check no longer runs
"once per launch": it runs about ten seconds after start and then once an hour
for as long as the window is open, on a chained timeout rather than an interval
so a slow check cannot stack a queue behind it. And an available update is no
longer announced in a bar above the window — it opens a modal dialog with
Update and Later, focus moved into it, Escape as Later, and the release notes
in their own scrolling box.

Three rules keep an hourly question from becoming nagging:

1. **A declined version stays declined for the session.** Only a version newer
   than the one turned down asks again, because that is the only case where the
   answer might have changed.
2. **An offer never replaces an offer already on screen**, so a tick landing
   mid-install cannot swap the thing the user just agreed to.
3. **Turning the setting off stops the requests**, not just the dialog. The
   manual button in Settings keeps working, and now opens the same dialog
   rather than printing a promise about the next launch.

**Why:** the bar was wrong twice over, and the screenshot showed both at once.
Release notes are Markdown of arbitrary length, so a fixed-height bar clipped
them mid-sentence — made worse by the manifest itself sending `head -3` of the
release body, which cut mid-sentence before the app ever saw it. And a strip of
text at the top of a window is the thing users have trained themselves not to
see; replacing the running application is a question, and a question gets a
dialog. The cadence was the deeper error: this is a desktop application that
stays open for days, so a once-per-launch check never fires on the machine it
matters most on. It was chosen for being the cheapest thing to build, and
cheapness is not a reason.

**Consequences:** the app now makes up to 24 requests a day instead of one,
each a GET of a small static file, which is nothing beside the git traffic it
already makes — but the privacy note in Settings had to stop saying "once each
time the app starts", and does. `plainNotes` strips the Markdown markers that
read as noise in a plain text node; it is deliberately not a Markdown renderer,
because a parser for text arriving over the network is a thing to own on
purpose. The manifest now carries up to 4 kB of release notes in whole lines
rather than three lines cut anywhere.

## ADR-0039 — Merging to main cuts the release; publishing it is the only manual step

**Date:** 2026-09-02 · **Status:** accepted

**Decision:** `version.yml` runs on every push to `main`. It derives the next
version from the Conventional Commits since the last tag (`feat` or a `!`
breaking marker → minor, everything else → patch; pre-1.0, so nothing earns a
major), writes it, regenerates `Cargo.lock` with `cargo update -p krakenless`,
proves the result resolves and formats, commits `chore(release): x.y.z-alpha`,
tags, and dispatches the build. It skips when nothing outside `docs/` changed.
Publishing the resulting draft stays a human act — that is what makes the
binaries public and deploys the update manifests.

`ci.yml` returns as a gate on pull requests and pushes to `main`: the same
checks as the release minus the installers, so it finishes in minutes.

Two mechanics worth writing down, because both are non-obvious and the design
depends on them:

- **A push made with `GITHUB_TOKEN` raises no workflow event.** That is what
  stops the release train re-triggering itself, and it is also why the tag push
  cannot start `release.yml` — so the build is started explicitly with
  `gh workflow run release.yml --ref <tag>`, and `release.yml` now names its
  tag rather than inferring it from a ref that is no longer a tag-push ref.
- **The tag is created last.** Version consistency, formatting and
  `cargo metadata --locked` all run before it exists, so a lockfile that will
  not resolve can no longer reach a tag. Deleting and re-pushing a tag is
  cheap only while nobody has fetched it.

**Why:** the ask was that a contributor be able to help with no manual steps
beyond approving a release, and the version bump was the visible friction —
five files, one of them a trap. But the larger friction was that **there was no
CI on pull requests at all**: the per-push workflow had been removed and the
release was the only gate, so a contributor got no feedback until somebody cut
a release forty-five minutes long. Rejected alternatives: a release-PR bot
(release-please), which gives a changelog but costs a second manual act and the
question was explicitly about removing manual acts; and a local `npm run
release` script, which removes the traps but still requires a maintainer's
machine and so does not answer the question at all.

**Consequences:** every merge that touches code produces a build and a draft.
Drafts accumulate if they are not published, which is noise but not risk —
nothing is public until published. Version numbers advance faster than before
and gaps appear where a run failed; on an alpha that is not worth defending
against. Contributors do not need the signing secrets: only `release.yml`
touches them, and it runs from `main`. A fork's pull request cannot read them,
which is correct and means a fork can never cut a release.

## ADR-0040 — Pages deploys only from `main`; a published release bounces through a dispatch (supersedes the workaround in ADR-0037)

**Date:** 2026-09-02 · **Status:** accepted

**Decision:** `pages.yml` no longer listens for `release: published`. A new
`publish.yml` listens for it instead and does one thing —
`gh workflow run pages.yml --ref main` — so every Pages deployment is made from
the default branch.

**Why:** a Pages deployment made from a **tag** ref reports success, is recorded
by GitHub as the active deployment, and never becomes the live site. This is
not the environment protection rule ADR-0037 blamed; that was fixed, and the
runs since then have all been green. Measured on 2026-09-02: publishing
v0.1.12-alpha and v0.1.13-alpha produced two deployments, the second marked
active and the first `inactive`, while the site kept serving the previous
`main` deployment — `last-modified` stayed at that earlier deploy and the
manifests still named 0.1.11. An identical run dispatched from `main` minutes
later went live immediately, with a new `last-modified` and `age: 0`.

The failure is silent in the worst way. The workflow is green, the deployment
record is green and active, and the only symptom is that the site — including
the update manifests every installed copy of Krakenless polls — is quietly
stale. It had already been diagnosed once, in ADR-0036's session, and
misattributed to the environment's ref policy.

**Consequences:** publishing a release now updates the site on its own, which
is what the release train needs to hold its promise that publishing the draft
is the only manual step. The "a `pages.yml` fix lands one tag late" hazard from
ADR-0037 is **gone**: `pages.yml` always runs from `main`, so a fix takes
effect on the next publish rather than the next tag. Which release the page
advertises is now always "the latest published one" as GitHub reports it,
rather than the tag from the event; for a release just published these are the
same, and when they differ — someone publishing an older release — advertising
the latest is the better answer anyway. `publish.yml` needs only
`actions: write`, and does no deployment itself, so it does not care which ref
it runs from.


## ADR-0041 — A right-click on a working-tree file offers discard, delete, reveal and copy; delete removes the file for good and says so

**Date:** 2026-09-03 · **Status:** accepted

**Decision:** the file rows in the changes panel answer a right-click with a
context menu: **Discard changes**, **Delete from disk**, **Reveal in file
manager**, **Copy path**, **Copy full path**. It acts on the whole selection
when the clicked row is inside it and on that row alone otherwise. Discard goes
through the existing confirmation and the existing stash — the menu is not a
second route to the same write. Delete is a new capability: `worktree_delete`
in `src-tauri/src/worktree.rs`, guarded by the same `resolve` the editor's write
uses, one file per call and never recursive. Reveal is `reveal_path` in
`external.rs`, which selects the file rather than opening its folder.

**Why:** every one of these was a trip to a terminal or to Explorer from a panel
that already knows the path. Discard was reachable only through a row button
that appears on hover, which is why the first thing anyone tries — right-click —
did nothing but open the webview's own menu (see the report that started this:
a user right-clicking a modified file got Chrome's "Save as / Print").

**The part that needed deciding is delete.** It breaks the promise the rest of
this app makes. Discard, reset, branch -D, even a rebase all leave a route back
through the reflog or a stash; a file removed from disk has none, and an
*untracked* file removed from disk has never existed anywhere else. Three
options were on the table: refuse to offer it at all, move the file to the OS
trash, or delete it and say plainly what that costs. The trash is the recoverable
form the safety bar asks for, and it is the right answer — it needs a
platform-specific shell call (`SHFileOperation` / `NSFileManager` / `gio trash`)
or a crate, and that is a change of its own. Until then the menu deletes, and
the confirmation says, in the user's words rather than git's: these files are
removed from disk, Krakenless keeps no stash of them, the committed version of a
tracked file survives and any change since the last commit does not, and an
untracked file exists nowhere else. Untracked paths are counted separately in the
dialog for exactly that reason.

**Consequences:** `src/fs/**` and `worktree.rs` now delete as well as read and
write, which widens what ADR-0022 opened — read that ADR before touching either.
The menu model lives in `src/views/changes/fileMenu.ts`, pure and tested, in the
shape `commitMenu.ts` established: every item that cannot run stays on the menu,
disabled, carrying its reason. Nothing in the menu bypasses a confirmation that
the equivalent button already asks for, and nothing that writes is offered while
another git command is running. Moving delete to the OS trash later changes only
`worktree_delete` and the wording of one dialog. Backlog: the trash, and the same
menu on conflicted rows, which today have no menu at all.

## ADR-0042 — A rebase always carries `--autostash`; a dirty working tree stops being a refusal

**Date:** 2026-09-03 · **Status:** accepted

**Decision:** `buildRebaseCommand` emits `git rebase --autostash <onto>`,
unconditionally. The commit menu no longer disables "Rebase <branch> onto this
commit" over a dirty working tree — `dirtyBlock` is gone — and the confirmation
gains a sentence, only when there is something to stash, saying the uncommitted
changes are put aside and brought back. `rebaseOnto` returns an outcome rather
than `void`, and the one outcome that matters is `autostash-conflicted`.

**Why:** git refuses to rebase over uncommitted changes, and the app relayed
that refusal as a greyed-out item reading "Commit or stash them first" — which
sent the user to a terminal to run the command git will run for them. That is
the shape of answer this project exists to avoid. `--autostash` is git's own
solution, it has been in git since 2.9, it is recoverable throughout (the work
is in a stash entry the whole time), and on a clean tree it creates nothing.

**The trap, and why the return type changed.** When re-applying the autostash
conflicts, git prints `Applying autostash resulted in conflicts` **on stderr**
and **exits 0**. Nothing else distinguishes it from a clean rebase: the branch
really was rebased, the command really succeeded, and the working tree is
quietly full of conflict markers with the user's work sitting in a stash nobody
mentioned. So the outcome is read from git's output — matched, because a status
read afterwards cannot tell these markers from ones that were already there —
and reported as a warning notice naming the stash and both ways out.
`src/git/rebase.integration.test.ts` runs all of this against the real binary,
including the exit-0 case, so a change in git's wording is caught here rather
than in someone's repository.

**Consequences:** the only remaining reason the rebase item is disabled is a
detached HEAD, an unread branch, a busy runner or unresolved conflicts — every
one of them a state where the operation genuinely has no meaning. The
confirmation string is still the token the git layer records, so the autostash
sentence is conditional: it has to be true of the command that runs. Cherry-pick
and revert are untouched — git has no `--autostash` for them — and `git merge`
does support one, which is a separate decision nobody has needed yet.

## ADR-0043 — Every column and list edge is draggable, and the diff's file list can be a tree

**Date:** 2026-09-04 · **Status:** accepted

**Decision:** the history table's five fixed columns (branch/tag, graph,
author, commit, when) and the changed-file list beside a diff get draggable
edges, saved in `layout` next to the panel sizes (`historyColumns`,
`diffFilesWidth`, with bounds in `HISTORY_COLUMN_BOUNDS` / `LAYOUT_BOUNDS`).
The commit message column has no saved width: it takes whatever is left, so
the table always fills its panel. The file list gets a List / Tree switch,
saved as `diffFileList`; the tree collapses single-child directory chains into
one row and folds on click. `useLayout` moves out of `App.tsx` into
`views/shell/useLayout.ts` so every panel remembers sizes through one path,
and `edgeHandlers` builds the three drag closures an edge needs from a getter,
a setter and a sign — the sign was the part that got hand-copied wrong.

**Why:** a screenshot of a file list showing `docs/busi…` beside a diff of
`docs/business/marketing/guia-streamers.html`, with no way to widen it. The
widths were fixed in the stylesheet on the assumption that a 17rem list and a
13ch author column suit everyone; a monorepo path and a long name each prove
otherwise in the first minute. The same request covered the history header:
the graph column is 72px whether the repository has one lane or six.

**How the widths reach the rows.** As custom properties on the panel
(`--column-refs` and so on), read by the same `.columnX` classes the header
and every row already share. A drag re-renders the header and moves a
thousand virtualised rows without touching them. The header's edges are the
rows' `0.5rem` gap made draggable, invisible until pointed at, so the header
stays over its columns with no second set of numbers to keep in step.

**The boundary rule.** Dragging the edge between two columns grows the column
on its left — unless that column is the flexible message, in which case it
narrows the column on its right. That is what a boundary between two columns
does in every table people have used, and the alternative (an edge that does
nothing) reads as broken.

**Consequences:** the config schema grows five column widths, one list width
and one enum, all clamped the same way the panel sizes are, so a hand-edited
file cannot leave a column at zero (the floor is 24px — enough to grab back).
An existing install looks exactly as before: the defaults are the widths the
stylesheet used to hard-code. `ConflictResolver` keeps its own local share
state for now; moving it onto `useLayout` is a small follow-up. A header
column's edge is a `separator` with a `tabindex`, so the widths are reachable
from the keyboard like the panel edges are (ADR-0020).

## ADR-0044 — A long path list goes to git on stdin, and a stash push is chunked; the pull carries `--autostash` (amends ADR-0042)

**Date:** 2026-09-04 · **Status:** accepted

**Decision — the path list.** `pathspecInput` puts a pathspec after `--` as
before while it is short, and past 8,000 characters (`PATHSPEC_ARGV_LIMIT`)
sends it NUL-separated on stdin with `--pathspec-from-file=- --pathspec-file-nul`.
`add` and `restore --staged` take that route. `stash push` cannot: given a
pathspec file it still hands the paths as *arguments* to the `git clean` and
`git checkout` it spawns underneath, and on Windows that inner spawn fails with
"cannot spawn git: Filename too long" **after the stash entry is written** —
verified against git 2.39 with 5,000 paths, and kept as a test so a git that
fixes it is noticed. So `discardPaths` runs one push per chunk of paths that
fits the budget (`chunkPathspec`), each entry labelled `(k/N)`, each its own
route back; a failure keeps the routes the earlier pushes earned, and the
partway message now quotes git's own error. `planDiscard` no longer runs
`ls-files` and `diff` over the requested paths — neither accepts stdin — and
reads one `status` instead. The Rust runner reports a command line past the
platform's limit as a bad argument rather than "git could not be started".

**Why.** "Discard all" over 4,524 untracked build files failed with "Could not
start git. Is it installed and on PATH?" — Windows refused to start the
process (error 206) because the paths were the command line. Every fix short of
chunking was tried and is recorded in the tests: stdin fixes `add` and
`restore`; it does not fix `stash push`, and neither does staging the files
first and stashing without `-u`. Twenty stash entries for a four-thousand-file
discard is ugly; it is also recoverable, which a single entry that git could
not finish was not.

**Decision — the pull.** Both pull builders carry `--autostash`, for the reason
the rebase does (ADR-0042). `pull` and `pullMerge` return an outcome read from
git's output, and `autostash-conflicted` is reported as a warning. The
detector moved to `autostash.ts`, shared by the rebase and the pull, along with
the one sentence the user is told.

**Consequences.** `GitCommand` gained `stdin`, which the runner sends when the
caller passed none. The discard's recovery notice can list many commands; the
stash list can gain many entries from one click, all labelled as parts of one
discard. Backlog: a "drop all parts" control for those. The untracked-file
preview and the green success state on the remote toolbar shipped in the same
session and are product changes, not decisions; PROGRESS has them.

## ADR-0045 — A whole-file discard backs the bytes up as a blob and never stashes (supersedes the stash half of ADR-0044)

**Date:** 2026-09-04 · **Status:** accepted

**Decision:** discarding a file's working-tree changes no longer creates a
stash. `discardPaths` writes every affected file's current bytes into the
object store first (`hash-object -w --no-filters --stdin-paths`, one call for
any number of files), hands the oids to the caller, and only then removes:
`restore --worktree` for tracked files (which leaves a staged snapshot exactly
as it was, and brings a deleted file back), `clean --force` for untracked ones,
a chunk at a time. The records go into "Recent discards" — the panel the hunk
discard has used since ADR-0032 — where Undo puts a file back and a discard of
many files folds into one row with Undo all. The restore is done in Rust
(`worktree_restore_blob`): `git cat-file blob` to bytes, written atomically,
creating the file if `clean` removed it. `recovery.ts` and the printed
`git restore --source=` command are gone.

**Why:** "Cliquei em discard e criou um stash, isso não é necessário." Every
discard left an entry in the stash list and a node on the graph, and the
notice printed a shell command to paste. The safety bar asks for a recoverable
form, not for a stash: the stash was the recoverable form that happened to be
chosen first, and it had grown three costs since. It is visible where the user
did not put it. It cannot take a long path list at all — ADR-0044 chunked it
into twenty entries for one click. And its way back was a command in a notice,
which on Windows PowerShell 5.1 would have corrupted a binary had anyone
adapted it to one. A loose blob is invisible, holds any number of files in one
command, and comes back through a button that writes bytes.

**What the blob route does not have.** A stash entry survives the app closing;
a blob survives too (`git gc` leaves unreferenced objects alone for two weeks),
but its *name* lives only in the app's memory — the oid is printed on the row
for that reason, and the row cap is five thousand so a build-directory discard
keeps every record. `git fsck --lost-found` finds the rest.

**Consequences:** the discard's git layer is `status` → `hash-object` →
`restore`/`clean`, all of which take or chunk a long list, so "Discard all"
over thousands of files is one backup and a few cleans. The confirmation and
the notice say "backup" and "Recent discards" instead of "stash" and a
command. `DiscardBackup.at` is now the discard's identity: every file of one
click shares it, and the panel groups on it. The runner-level `stdin` and the
`clean` chunking from ADR-0044 stay; the stash chunking and its labels are
deleted along with `recovery.ts`. Backlog item "a chunked discard leaves many
stash entries" is moot and removed.

## ADR-0046 — The working-tree lists get the same List / Tree switch, over one shared tree builder (extends ADR-0043)

**Date:** 2026-09-08 · **Status:** accepted

**Decision:** Unstaged and Staged carry the List / Tree switch the diff's file
list has, saved as `changesFileList` — **one** setting for both lists, not one
each. The tree builder moves out of `views/diff/fileTree.ts` into
`views/shell/pathTree.ts`, generic over what a row carries (`PathNode<T>`,
`buildPathTree(items, pathOf)`), and both panels use it. The diff panel's rows
are unchanged; its file node's payload is now `item` rather than `plan`.

**Why:** the same complaint the diff list produced — a truncated
`services/website/project.inlang/cache/plugins/…` in a narrow panel — applies
to the panel where files are actually staged, and that panel is the one a user
looks at all day. Two builders for the same shape would have been the greater
cost: the collapsing rule and the sort order are the part that goes subtly
wrong, and one implementation means one place to be wrong in.

**One setting for two lists.** Unstaged and Staged are two halves of one panel,
and the same file crosses between them on every stage — a panel that redrew
one half as a tree and left the other flat would say the two lists are
different kinds of thing. Both headers carry the switch because that is where
a user reaches for it; either one flips both.

**Ranges follow the rows as drawn.** A shift-click selects the rows between two
points *on screen*, so in tree mode the order comes from the tree, skipping
what a folded directory hides (`visiblePaths`). Measuring in the flat order
instead would build a selection out of files the user can see nothing of, and
the next "Stage n selected" would act on them. Folding hides rows, it does not
deselect them: the selection is pruned against every row in the section, so
opening a folder gives back the selection that was there.

**Rows versus paths.** The selection now holds one path per row — the entry's
own — and expands to the paths an action names only at the point of acting
(`pathsOf`, which for a rename is the old name and the new one). The old code
measured ranges over the expanded list, where a rename's old name is a path no
row can be clicked on; a range across one silently carried it. A selection of a
rename now stages both halves, which is what the row's own button already did.

**Consequences:** `changesFileList` joins `diffFileList` in the config, read the
same way and defaulting to `flat`, so an existing install looks exactly as it
did. `displayName` in `labels.ts` gives the tree its labels — a rename reads
`old.ts → new.ts` by name, with the full paths in the row's tooltip and in the
label of every action button, because "Discard c.ts" is an ambiguous thing to
have agreed to. `fileTree.ts` and its tests are gone, replaced by
`pathTree.ts` and `pathTree.test.ts`. The conflicted list stays flat: its rows
open a resolver rather than being staged, and it is short by nature.

## ADR-0047 — A force push exists, leased against the oid the user was shown, and only where divergence makes it the answer

**Date:** 2026-09-08 · **Status:** accepted

**Decision:** the remote toolbar gains a **Force push** button. It appears only
when the current branch tracks an upstream of the same name that has commits
this branch does not — the exact case where Push is refused — and it is hidden
otherwise. It asks first, in a danger dialog that names the branch, how many of
the remote's commits come off it, and the oid it leases against; the sentence
the user reads becomes the confirmation token the git layer requires. The
command is always `--force-with-lease=refs/heads/<branch>:<oid>` with an
explicit oid, never the bare flag and never `--force`. `PushOptions.forceWithLease`
changes from `true` to `{ expect }`, `assertOid` guards the value, and a refused
lease gets its own error kind, `stale-info`.

**Why an explicit oid.** Git's bare `--force-with-lease` leases against the
local remote-tracking ref, so it is only as fresh as the last fetch — and this
app fetches in the background every five minutes (ADR-0025/0034). That
background fetch would silently renew the lease over commits the user never
saw: they read "1 behind", the timer fetched twice, and the lease now protects
nothing they looked at. The explicit form leases against the oid the branch
list held when the question was asked, which is the same read the history draws
`origin/<branch>` from. When that oid is unknown — branch list unread, tracking
ref gone — the button is refused rather than falling back to the bare flag.
That is the whole safety story of this feature: without the lease it is
`--force` wearing a longer name.

**The oid and the count come from one read.** The first version of this took
the oid from the branch list and the "n behind" from the status, and the safety
review found that those are refreshed at different moments: the background
fetch re-reads the status *before* it fetches and the branch list *after*. A
tick that brought three commits therefore left the app holding a fresh oid
beside a count that predated them — the dialog would have said "dropping 1
commit" and leased against a remote that had four, so git would have accepted
and three commits the user was told did not exist would have come off the
branch. The bug was the same one the explicit oid exists to prevent, arriving
through the back door. Both halves now come from `leaseRead`, one
`for-each-ref` invocation, and the block refuses outright while the two reads
disagree, because a confirmation given over a panel that is lying is not a
confirmation. The auto-fetch also re-reads the status *after* the fetch now:
ahead/behind is exactly what a fetch changes.

**The confirmed intent is re-checked before it runs.** Nothing locks the
repository while the dialog is on screen, and the refspec sends whatever the
branch points at when it runs — a commit or a reset in a terminal changes what
gets pushed under a sentence the user already agreed to. The intent is derived
again at click time from the latest gate and compared; anything moved and the
push does not run.

**Why it is hidden rather than always present.** A control that overwrites
other people's work sitting next to Push all day gets clicked by habit. It
appears where it is the answer to what the panel is already saying, next to the
merge-pull, which stays the first offer. Ahead-zero is refused outright with
its own sentence: a push that only deletes commits and puts nothing in their
place is `git push --delete` written the hard way, and it is not what this
button is for.

**What the confirmation has to say.** How many commits stop being on the remote
branch, that they survive locally for now and the oid that finds them, that
people who already pulled them must reconcile by hand, and that the lease means
a remote which moved since the last fetch is a *refusal* rather than a wider
overwrite. Those are the terms the token records the user as having agreed to.

**Proven against the real binary.** `forcepush.integration.test.ts` pushes
between directories on disk: the explicit lease form is accepted by git at all
(a lease git does not parse protects nothing); a remote that moved makes git
refuse and leaves the other clone's commit exactly where it was; the refusal
says "stale info", which is what `classifyFailure` reads; and the recovery —
fetch, look, lease against what arrived — goes through. Nothing else on the
remote moves, because the lease names one ref and the refspec pushes one ref.

**The way back is recorded.** The success notice carries an `undoHint` naming
`git branch recovered-<remote>-<branch> <oid>`, the way the stash-drop notice
does. The oid lived in the dialog and nowhere else, and the dialog is gone by
the time anyone realises; the commits are in the local repository, because the
lease only matched if they had been fetched, and the integration test proves
that branch can still be created afterwards.

**Consequences:** `push` in the git layer still refuses any lease push without
a confirmation, and `isDestructive` still flags the command through its
`--force` prefix rule, so the two independent gates from ADR-0016 both hold.
The `stale-info` kind exists so the user is told "somebody else pushed and
Krakenless did not overwrite them" instead of "failed to push some refs", and
so the non-fast-forward advice — "pull first" — is not given to someone who
just asked to overwrite. Push's own promise is unchanged and its hint now says
it plainly: Push never overwrites; replacing a remote branch is a separate,
confirmed control.

## ADR-0048 — A remote branch can be deleted from its row, confirmed, with the push that puts it back

**Date:** 2026-09-08 · **Status:** accepted

**Decision:** every row under **Remote** in the refs panel gets a **Delete**
button beside Check out. It opens a one-stage danger confirmation naming the
branch, the remote, and that the branch goes *for everyone who uses that
remote*; the sentence becomes the confirmation token. The command is
`git push --progress <remote> --delete refs/heads/<branch>`, built by
`buildDeleteRemoteBranchCommand`, marked destructive, and refused by the git
layer without a token. On success the notice carries an `undoHint`:
`git push <remote> <oid>:refs/heads/<branch>`, built from the oid the row was
drawn with. A remote-tracking name this panel cannot split into a remote and a
branch — `origin/HEAD`, anything without both halves — gets no button at all.

**Why:** the panel listed three remote branches and offered "Check out" on
each, so a branch merged and finished had to be deleted from a terminal. That
is the operation the app was closest to already having: it holds the name, the
remote and the oid.

**Why one stage and no arming checkbox.** The local delete has two, because git
itself refuses `-d` on an unmerged branch and the second question is asked with
git's own warning in view. Nothing analogous exists here: git will delete a
remote branch that is merged nowhere without a murmur, so the only gates are
this confirmation and whatever the server enforces. Cancel takes focus, as it
does in every question in this panel, and the button says "Delete on
&lt;remote&gt;" rather than "Delete" so the sentence is complete on the control.

**Why the ref is fully qualified.** `git push origin --delete release` is
ambiguous when a branch and a tag share the name, and with only the tag present
it deletes the *tag* — a ref nobody asked about, and the kind that is often the
only name left on a commit. `refs/heads/<branch>` cannot do that, and the
integration test holds the property against the real binary.

**Why the recovery command is built before the delete.** Deleting a remote
branch removes the name, not the commits: they stay on the server until it
collects them, and they are in this clone, because the row was drawn from a
remote-tracking ref pointing at them. So the way back is one push. The oid is
only knowable *before* the operation — the refresh that follows prunes the ref
it came from — so it is captured with the question and carried through to the
notice, the way the stash-drop recovery is (ADR-0031).

**Consequences:** four integration tests against the real binary — the branch
and only the branch goes, a same-named tag survives, the recovery push
recreates the branch at its oid, and a server's refusal (deleting the branch
HEAD points at) comes back as a failure with git's words rather than as
silence. `splitRemoteBranch` and the two sentences live in `views/refs/labels.ts`
with the rest of the panel's pure logic. The confirmed question is checked
against the open repository before it runs, like every other question here:
branch names collide across repositories, and the action layer resolves the
root from current state.

## ADR-0049 — The conflict screen is a real three-way merge, walks the conflicts, and its result is editable (amends ADR-0031)

**Decision:** Four changes to the resolver ADR-0031 built.

1. **The common ancestor is used.** Stage 1 was already read and thrown away;
   the block list now comes from a diff3 over all three stages
   (`buildMergedBlocks`). A run of lines only one side moved away from the base
   is applied and its box is ticked, flagged `auto` and labelled "auto" in both
   panes. Only runs both sides changed differently stay `choice: null`. When
   stage 1 is absent — add/add — the old two-sided `buildBlocks` still runs and
   every difference stays a question.
2. **Previous / Next**, above the panes, walking `navigable` blocks: the ones
   the merge did *not* decide. The screen opens standing on the first of them.
3. **Green and blue**, one colour per side, from the "take all" buttons through
   the pane headings and blocks to the runs of the Output, which are tinted by
   the side each came from (`assembleSegments`).
4. **The Output is editable in place.** Double-clicking a run (or Enter on it)
   opens a textarea over exactly those lines; the text is written back into the
   block it came from, and the block is flagged `edited` in both panes.

**Why:** The screen ADR-0031 shipped asked the user about every *difference*
between the two sides, not about every *conflict*. A file whose branch changed
forty lines and whose incoming commit changed two produced forty-two questions,
forty of them with the words "nothing on this side" under an empty pane — a
checkbox whose only sensible answer is yes. That is not a resolution UI, it is
`diff` with tickboxes. Git does not ask about those runs and neither should
this: with the base in hand, "they edited this and we did not" is a fact, not a
preference. ADR-0031's rule that *nothing is chosen until somebody chooses it*
is kept where it means something — a genuine conflict still contributes no
lines and still blocks Save — and dropped where it was ceremony.

Automatic decisions are **shown, not hidden**: the block is still drawn, still
ticked, still tickable the other way, and the header says how many were merged
for the user. A merge the user cannot see is one they cannot disagree with, and
"0 of 2 left" over a file where thirty other runs were quietly applied would be
the screen lying about what it did.

Editing lands in the block rather than beside it, so `assemble` stays the only
thing that builds the file — the invariant ADR-0031 exists to protect. The
alternative, a free-text box holding the whole result, forks the model in two
(which copy wins?) and loses every colour on the way, which is the opposite of
what the editing was asked for.

Blue rather than the violet the Output first used: violet is the graph's colour
for another worktree, and red — the other obvious pairing with green — is this
app's colour for a deletion. Neither side of a conflict is the wrong one.

**Consequences:** `resolve.ts` grows `alignment` and `buildMergedBlocks` (two
more quadratic tables, so `tooLargeToCompare` now counts the base as well),
`navigable`, `autoCount`, `editLines`, and `OutputSegment` carries the address
(`blockIndex` + `part`) an edit is written back through. Blocks gain `auto` and
`edited`. Unticking an `auto` block yields `neither`, not "undecided" — the
same semantics a hand-made choice has had since ADR-0031 — so the lines vanish
rather than the question returning; `navigable` still admits an undecided block
so nothing that blocks Save can be unreachable. The two panes stop being a
faithful picture of stages 2 and 3 once a run is edited, which is what the
`edited` tag on both halves is for. Twenty-eight tests over the new functions
and the screen, including the add/add fallback and the both-sides-deleted case.

## ADR-0050 — A branch is deleted from the commit row it is on, local or remote (extends ADR-0048)

**Decision:** The commit context menu grows a section, one item per name on the
row: "Delete branch &lt;name&gt;" for each local branch and "Delete &lt;branch&gt;
on &lt;remote&gt;" for each remote-tracking one. Both reuse the refs panel's
questions, actions and recovery strings — `deleteBranchQuestion`,
`forceDeleteBranchQuestion`, `deleteRemoteBranchQuestion`,
`remoteDeleteRecovery`, `removeBranch`, `removeRemoteBranch` — so the two places
that can delete a branch cannot describe it differently or record a different
confirmation reason. The local delete is still `-d` first and `-D` only after a
second question carrying git's own warning, and that second question arrives
disarmed behind a checkbox, exactly as the panel's does. The checked-out branch
gets a disabled item saying why; `<remote>/HEAD` gets no item at all. An empty
section is dropped rather than drawn.

**Why:** The name is the handle git needs, and the row on screen already *is*
the branch. Finding "feat/quest-line" in a list of two hundred to delete the
thing the user is pointing at is the slow way round, and it is the moment the
wrong name gets clicked. Nothing about the safety story changes by moving the
entry point: the confirmation is still the gate, the reason string is still what
the user read, and the git layer still validates the token.

**Consequences:** `ConfirmDialog` grows three optional fields — `detail` (what
the user needs to know, kept out of the sentence the git layer records), `arm`
(the checkbox a replacing question waits for) and `escalate` (the question that
replaces this one, given what `run` returned) — and `DialogHost` an optional
`onReplace`. The confirm body is keyed on the question, so a replacement is a
fresh mount: focus returns to Cancel and the checkbox starts unticked. Hosts
with no escalating questions (`RemoteBar`, `HistoryView`) pass neither and are
unaffected. `commitMenu.ts` now imports `splitRemoteBranch` from
`views/refs/labels.ts`, which is where the parsing that refuses `<remote>/HEAD`
already lives. The remote delete captures the row's oid as its recovery push
before running, for the reason ADR-0048 gives: the refresh afterwards prunes the
ref the oid came from.

## ADR-0051 — Every dismissible notice goes away on its own after ten seconds (amends ADR-0031, ADR-0045)

**Decision:** One hook, `useAutoDismiss` (`src/views/shell/autoDismiss.ts`),
gives every dismissible thing in the app the same lifetime: it removes itself
`DISMISS_AFTER_MS` — ten seconds — after it appears. It is wired into the five
places that had a `Dismiss` button: the `NoticeBar`, both row kinds of the
"Recent discards" panel, the `ChangesView` recovery and failure notices, and
the `RefsView` stash-drop recovery, failure and outcome notices. The delay is
fixed: it does not pause on hover, does not pause while the window is in the
background, and does not restart when the same notice is re-shown. The buttons
stay, for anyone who wants the notice gone sooner. A notice is keyed by its
identity — a notice id, a discard's `at`, a blob oid, the repository plus the
message text — so a second notice replacing a first gets a full ten seconds of
its own rather than inheriting what was left of the first one's.

**Why:** "Depois de 10 segundos podemos dar dismiss — isso vale para todos
dismiss do krakenless." The panels had accumulated a notice lifetime each, and
"Recent discards" in particular grows one row per discard and never shrinks on
its own, so a working session ends with a stack of rows nobody is reading. A
single rule that holds everywhere is worth more than a per-panel judgement
about which notice deserves to linger.

**What this overrides, and what it costs.** `NoticeBar` used to say in so many
words that *nothing here is on a timer*, because a discard's recovery command
was the only route back to discarded work and a notice that fades takes that
route with it. Two things make the override survivable rather than reckless.
ADR-0045 had already moved that route out of the notice: the way back is now a
button in "Recent discards", and the backup is a blob in the object store that
no dismissal touches — dismissing has never been what loses the work. And the
oid is printed on the row for exactly the case where the handle is needed after
the row is gone. What is genuinely lost is *convenience*: after ten seconds the
Undo button and the oid are off the screen, and recovering means
`git fsck --lost-found` (a discard) or `git fsck --unreachable` (a dropped
stash) instead of one click. That was weighed and accepted.

**Consequences:** A discard of many files is undoable by button for ten seconds
and by `git fsck` after that. The timer runs while a git command is in flight,
so a long operation can take a row away while its Undo button is disabled — the
fixed delay was chosen over a pause knowingly, on the grounds that a timer that
stops and starts is one nobody can predict. `ChangesView`'s failure line became
a component (`FailureNotice`) so it could hold a hook, since hooks cannot be
called from inside a conditional. Re-showing a notice whose key equals the one
already displayed does not restart the clock; the notice never left the screen,
so the seconds the user has already had are the seconds that count.

## ADR-0052 — Double-clicking a local branch chip in the history switches to it

**Decision:** A `branch` chip on a commit row that is not the current checkout
answers a double click by running `switchTo` — the same `git switch` the
toolbar's branch picker uses. The gesture is announced in the chip's tooltip,
because a double click is otherwise invisible. It is refused while a git
command is running, and the event stops propagating so the row's click does not
also move the commit selection. `chipSwitchesOnDoubleClick` is pure and
exported: the rule that decides whether a double click moves somebody's working
tree is asserted on its own.

**Why:** "Deveria ser possível switch de branch quando double click em cima
destas marcações de branch." The chips are where the branches are visible, and
reaching the toolbar picker to switch to one that is already on screen and
under the cursor is a detour. `switch` refuses on a dirty working tree rather
than overwriting it, which is what makes a checkout safe to hang off a gesture
as cheap as a double click.

**Consequences:** Remote-tracking chips are deliberately inert. `git switch
origin/main` detaches HEAD rather than checking that branch out, and the thing
a user means by double-clicking one — create the local branch that tracks it —
is a ref the repository does not have yet and a name it must be asked for;
`RemoteRow` in the refs panel already owns that question. Tags and `HEAD` have
nothing to switch to. The chip stays a `<span>` rather than becoming a button,
because it is nested inside the row's button and a button inside a button is
invalid; the gesture is therefore an accelerator and not a keyboard route, and
the picker and the commit context menu remain the reachable ones.

## ADR-0053 — The working-tree row counts what is uncommitted, and stashes it from a right-click

**Decision:** The history's working-tree row shows the uncommitted counts as
`+15 M3 -2` — additions, modifications, deletions — and answers a right-click
with a menu whose one item is `Stash tracked changes…`, behind the same
`DialogHost` confirmation every other destructive action uses. `tallyWorkingTree`
(`views/history/workingTreeTally.ts`) is pure and counts **one path, one
bucket**: the working-tree side decides unless it is unmodified, untracked
files count as additions, renames count once as a modification, conflicted
paths count as modified, and ignored paths are not counted. Zero counts are not
drawn. The glyphs are `aria-hidden`; the row's accessible name and the tooltip
say "15 added, 3 modified, 2 deleted" instead.

**Why:** "Uncommitted changes" is the same sentence whether one line moved or
four hundred files did, and stashing was reachable only by leaving the panel.
Counting each path once matters more than it sounds: a file that is edited and
staged has two states, and adding the sides up separately reports it as two
changes — a number that is wrong in the direction that makes people stop
trusting the rest of the panel.

**Untracked files are not stashed, and that is git's fault, not a choice.**
`--include-untracked` is broken under the runner's global `--literal-pathspecs`
(ADR-0015): git writes the untracked files into the stash entry **and leaves
them on disk**, so the `git stash pop` that should undo the stash refuses with
"could not restore untracked files from stash" and the entry stays behind.
Verified against git 2.39.2 — with the flag the file survives on disk, without
it the same command removes it. `stashpush.integration.test.ts` pins that
behaviour deliberately: if a future git fixes it, or the runner stops sending
the flag, the test fails and the option can be reconsidered, which is exactly
when it should be. `--all` is not offered either, for the older reason: it
sweeps in ignored files — build output, local secrets — that nobody asked to
have moved.

**Two preconditions are enforced, and both were found by review rather than
by design.** The stash is refused while `state.operation.kind` is not null —
during a merge, cherry-pick, rebase or revert. Git keeps those operations'
state in the repository (`MERGE_HEAD`, `CHERRY_PICK_HEAD`, the rebase
directory) and `git stash` takes it with the working tree. Git's own refusal
while paths are unmerged looks like protection but is not: this app's conflict
resolver *stages* resolutions, so by the time the last conflict is answered the
tree is no longer unmerged and the stash goes through. Measured against git
2.39.2 — a merge loses `MERGE_HEAD` and can no longer be aborted or committed
as a merge; a cherry-pick can no longer be continued; and a rebase prints
"Successfully rebased and updated refs/heads/<branch>" while the replayed
commit is *gone from the branch*, alive only in the stash entry and the reflog,
with nothing on screen saying so. `stashpush.integration.test.ts` pins that
last one against real git, because the guard is only worth keeping while it
stays true. It is checked twice: `stashRefusalReason` disables the menu item
with the reason, and `stashAll` re-reads the operation before running, so the
guarantee does not rest on the UI being right about a status that may be
seconds old.

The second precondition is that something *tracked* has changed.
`tallyTracked` exists for this: a tree holding only untracked files is not
clean — the row rightly shows `+3` — but `git stash push` on it prints "No
local changes to save" and **exits 0**, so without the check the user would
answer a question promising three files would move, get a success, and find
nothing had happened.

**Consequences:** `buildStashPushCommand` carries no `--` terminator. It buys
nothing without a pathspec, and an *empty* pathspec after `--` is what flips
git into pathspec mode under `--literal-pathspecs` — a token that changes the
command's meaning while appearing to guard it is worse than none. The message
is safe regardless: it sits behind `--message` as its own argument, and `push`
is spelled out so a message starting with `drop` cannot become a subcommand.
`stash push` was already classified destructive (`destructive.ts`), so the
runner demands a confirmation token and there is no path to stashing without a
question — the architecture, not the UI, is what guarantees that. The old test
asserting the working-tree row has *no* context menu is replaced by one
asserting it does not get the *commit* menu. The command carries a 120-second
timeout like the other tree-touching builders, not the 30-second default:
`stash push` restores the whole working tree, and being killed part-way through
that on a large tree is the case this is most worth offering on.

## ADR-0054 — The branch lists can be a tree of the names' slashes, one setting for both halves

**Decision:** Local and Remote carry the same List / Tree switch the
working-tree and diff file lists have, over the same builder
(`views/shell/pathTree.ts`, generic `PathNode<T>`), with the branch name
standing where a path does. One setting for both halves, `branchList` in the
config, defaulting to `flat`. A row inside the tree prints one segment and
carries the whole name in its accessible name, its tooltip and every button on
it; folded groups are remembered per half, and a selection that names a branch
unfolds whatever hides it.

**Why:** "Melhore a exibição de branches. pode ser tree." A working repository
has fifty local branches and they nearly all start with `feat/`, `fix/` or
`chore/` — the half of every row that says nothing, in the column narrow enough
that the half that identifies the branch is the half clipped away. The same
argument as ADR-0046 for the working tree, so the same answer and the same
code: a second tree builder specialised for branches would be a second place
the shape can be wrong. A remote name carries its remote as its first segment,
so `origin` becomes the outermost row without anything in the panel knowing
what a remote is.

**Consequences:** `flat` stays the default, as it is for the two file lists —
a small repository reads better as a list, and the switch is on the Branches
header where it is one click away. The rows' buttons keep naming the full
branch (`Delete feat/parser`, never `Delete parser`): what a destructive button
says is what the user agreed to, and a leaf segment is shared by branches under
different prefixes. `pathTree`'s single-child collapse applies unchanged, so
`origin/feat` is one row when only one branch lives under it.

## ADR-0055 — A selection carries the ref it was made through

**Decision:** `Selection` gains `ref: string | null` — the branch name as the
panels print it (`main`, `origin/main`) — set by `selectCommit(store, oid,
ref)` and reset to `null` by any selection that names no ref. Clicking a
branch or remote-branch chip in the history selects through it; so does
clicking a row in the branch list, local or remote-tracking. The branch list
marks the row whose name matches, falling back to the oid when the selection
names no ref (`isBranchSelected`, pure and tested), and scrolls that row into
view, opening the section and unfolding the groups that hide it.

**Why:** "Garanta que quando eu clico em um label de branch ela também seja
selecionada na coluna de branch seja local ou origin." The oid alone cannot
answer which branch is being looked at: a branch and the remote-tracking ref it
was just pushed to sit on the same commit, and matching on the oid lights both
of them up — which is not the question the click asked. Carrying the
name was preferred to having the refs panel guess from the history's state,
because two panels deriving the same answer separately is how they come to
disagree.

**Consequences:** Remote rows became selectable for the first time — reading
`origin/main` is the same question as reading `main`, and a row that cannot be
selected is a row a chip has no way to point at. Nothing about the diff depends
on `ref`; it decides a highlight and nothing else, so a stale or unknown name
costs a highlight, never a wrong diff. The chip's click stops propagating and selects
the same commit the row's click would have, so nothing is lost by taking the
event. ADR-0052's double click still switches: a browser sends its clicks
first, so a double click selects the branch and then checks it out — the
selection it leaves behind is of the commit that branch is on, which is where
the user is going anyway.

## ADR-0056 — Tags are a list of their own, and can be deleted here and on the remote

**Decision:** The refs panel grows a third section, Tags, read by
`for-each-ref` over `refs/tags` (`listTags`, `src/git/commands/tag.ts`, sorted
`-v:refname` so `v1.10` follows `v1.9`). A row selects the commit the tag
resolves to and carries a visible Delete; its context menu — built by the pure
`buildTagMenu` — adds Push to `<remote>`, Delete on `<remote>`, and copying.
The same two deletes are offered on the commit row's menu, one item per tag on
the row, beside the Push tag item that was already there. Both deletes are one
confirmed step: `git tag --delete` locally, `git push <remote> --delete
refs/tags/<name>` on a server, each with the question as the confirmation
reason and a recovery command in the notice afterwards.

**Why:** "Preciso ser possível deletar tags e também quero vê-las listadas na
esquerda junto com as branches em uma seção própria." Krakenless could create
and push a tag and never get rid of one, so a mistyped release tag was a
terminal — and there was nowhere to *see* the tags at all, which is the half
that makes the delete findable. A third branch list was rejected: a tag is not
somewhere work happens, it has no upstream, no divergence and no Switch
(checking one out detaches HEAD, which is the commit menu's question), so it
gets rows of its own shape.

The remote delete is offered without asking the server whether it has that tag,
which is the bet `pushTagItems` already makes: a round trip per row costs more
than git's own accurate refusal.

Three things the safety review measured against a real git, each of which
would otherwise have shipped as a quiet lie. `%(refname:short)` prints a tag as
`tags/release` when a branch of that name exists — a name `git tag --delete`
does not answer to — so the list reads `%(refname)` and strips the namespace
itself. `git push --delete` for a tag the remote never had **exits 0** and
prints `- [deleted]`, so the outcome is read from the output the way an
autostash conflict is, and reported as "nothing was deleted there" rather than
as success. And `%(contents:subject)` on a lightweight tag returns the
*commit's* subject, which the parser drops: a commit message in a field called
`subject` on a tag is a caption waiting to be printed as something it is not.

**Consequences:** `tag --delete` was already classified destructive by
`isDestructive`, and the builders carry the flag as well, so both gates agree.
Unlike a branch this is one stage and not two — git has no safe form to try
first and no refusal to escalate from, because "merged" says nothing about a
tag — so the whole gate is the confirmation plus the honesty of the recovery.
The recovery is `git update-ref refs/tags/<name> <object>` rather than
`git tag <name> <commit>`: the second resolves an annotated tag's object to its
commit and silently recreates it as a lightweight tag, dropping the message and
the tagger. That is why the parser keeps both object ids (`%(objectname)` and
`%(*objectname)`) and why `Tag` carries both: the commit is the row the history
has, the object is what a restore has to name.

## ADR-0058 — A recovery command is only offered for a name a shell reads as a name

**Decision:** The commands Krakenless prints under "Run this to undo" —
`tagRestoreCommand`, `remoteTagDeleteRecovery`, `remoteDeleteRecovery` — are
built only when the ref name matches `^[A-Za-z0-9._][A-Za-z0-9._/-]*$` and the
oid is an oid. Anything else gets no command at all.

**Why:** `assertRefName` rejects what would confuse *git* — a leading dash, a
space, `~ ^ : ? * [ \` — and lets `;`, `$`, a backtick, `|`, `&` and quotes
through, because git is happy with them. A shell is not. A tag arriving from
someone else's repository is a name they chose, and
`git update-ref refs/tags/v1;rm -rf ~ <oid>` rendered under a label that says to
run it is a command this app told the user to trust. Quoting was rejected:
correct quoting depends on the shell the user will paste into, which this code
cannot know, and offering nothing is the honest answer for a name that cannot
be shown as typed.

**Consequences:** A tag with an exotic name is still listed, selectable and
deletable — only the undo line goes. The delete's own notice still says what
happened. The same guard covers the pre-existing branch recovery, which had it
missing for the same reason.

## ADR-0057 — A selection names a ref by its path, not its short name (amends ADR-0055)

**Decision:** `Selection.ref` holds a full ref path — `refs/heads/main`,
`refs/remotes/origin/main`, `refs/tags/v1.0` — minted by one pure `refPath`
(`src/views/shell/refName.ts`) wherever a selection is made through a ref: a
chip in the history, a branch row, a tag row. `isRefSelected` compares paths,
with the oid still the fallback for a selection that named no ref.

**Why:** ADR-0055 stored the short name, which was unambiguous only while the
panel held branches. Git allows a branch, a remote-tracking branch and a tag to
share a short name — `release` is the one people actually hit — and with tags
now listed, a click on the tag `release` would have highlighted the branch
`release` as well, on a row whose Delete button means something entirely
different. The alternative, a `{kind, name}` pair, says the same thing in two
fields that can disagree; the path is the name git itself uses.

**Consequences:** Tag chips in the history select as branch chips do, which
they did not before — there was nothing on the left for them to point at. HEAD
chips still do not: HEAD is where the checkout is, not a ref anybody selects,
and it is folded into the branch chip beside it anyway. The branch tree strips
the namespace before folding (`shortNameOf`), so `refs/heads/feat/ui` still
lives under `feat`.

## ADR-0059 — Tags group by the prefix they share, and Shift folds the whole list

**Decision:** The tag list is drawn as groups of the prefix its names share,
built by `views/refs/tagTree.ts`: a name is cut at `/`, `-`, `_` and where
letters run into digits, a group is made only where **two or more** tags share
that first segment, and a tag with no company keeps its whole name on its row.
It is the one list in the app that defaults to grouped (`tagList: 'tree'`), with
the same List / Tree switch the others carry. Holding **Shift** while clicking a
group, or a section header, applies what that click does to every group in the
same section — collapsing an open one folds them all, expanding a folded one
opens them all. The branch tree answers Shift the same way.

**Why:** "Precisamos de ter collapse/uncollapse para facilitar a gestão das
tags, segurar shift faz este trabalho como forma de atalho." A repository with
ten years of releases is a sidebar of `release-1.0.4`, `release-1.0.3`,
`release-1.0.2` — the half of every row that identifies it is the half the
column clips, and folding a hundred groups one at a time is the work the
grouping was supposed to save.

`pathTree` was not reused: it cuts on `/` alone, and the tags people actually
have are separated by a hyphen or by nothing at all (`v2.0.0`). Grouping by any
separator was chosen over grouping by longest common prefix, which would have
made `release-1.0` and `release-1.1` share a group called `release-1.` — a name
that is not a name.

**Consequences:** The "two or more" rule is what keeps the tree honest: a group
of one indents a name without shortening it and hides it behind a fold for
nothing, so `hotfix-1` beside a pile of `release-…` stays a row reading
`hotfix-1`. Tags with no seam at all (`nightly`) are rows too, which means
Shift-folding everything leaves them on screen — they are in no group, so there
is nothing to fold them into. Shift stops at the section it was used in: Local,
Remote and Tags are three lists, and a shortcut that folded all of them at once
is one nobody can aim. The outer Branches header keeps its plain toggle; its two
halves have their own.

## ADR-0060 — Ctrl+F finds commits by their message, within the loaded history

**Decision:** Ctrl+F in a repository tab opens a find bar over the History list.
It matches the query as plain text, ignoring case, against the **subject and
body** of the commits already loaded (`views/history/commitSearch.ts`) — no
`git log --grep`. Typing selects the first match at or after the current
selection, and leaves a selection that still matches where it is; Enter and
Shift+Enter walk the matches with wrap-around; rows that do not match dim
rather than disappear, and the matched text is marked in the subject. Escape
closes the bar, clears the query and hands focus back to the selected row.
Ctrl+F is honoured from inside text fields too — it has no text-editing
meaning — and is always swallowed so the webview's own page search never opens,
but from inside a modal dialog it opens nothing. A stash row is searched by the
label it shows, not git's `WIP on main: <sha> …` subject, so every match is
visible. The bar's open state lives above the list, and a request that arrives
while the history is loading or failed is dropped, not queued.

**Why:** "Quando eu apertar CTRL F na tela do projeto, o que eu quero é
encontrar algum commit message com aquela keyword que estou pesquisando." A
match is only useful if it can be selected and its diff shown, and a commit
older than the loaded page has no row to select; asking git for the whole
history would return answers the list cannot point at. Filtering the loaded
list is instant, touches no git command, and keeps the graph intact so a match
is read on the branch it sits on.

**Consequences:** How far back the search looks is the `historyLimit` setting
(200 by default); the match counter's tooltip says so, so "No matches" reads as
"not in the loaded commits", not "does not exist". Searching the full history —
`git log --grep` with a way to load up to the hit — is the natural follow-up
and is in the backlog. The bar floats over the list instead of pushing it down,
because the windowing measures the viewport height once. Ctrl+F is claimed in
text fields, so the commit message box no longer reaches the webview's page
search, which only ever found the rows that happened to be mounted.

## ADR-0061 — A row dropped on another opens that row's menu, and a double click switches to the branch on the row, never to the commit

**Decision:** Every commit row in the History list is draggable. Dropping it —
or a branch chip — on any *other* commit row opens that row's context menu
where the pointer let go, after selecting the row, exactly as a right-click
would. Nothing runs from the drop itself. The one exception stays as ADR-0026
left it: a branch chip dropped on the checked-out branch's own chip goes
straight to the merge question. Separately, a double click anywhere on a
commit row runs `git switch` to the first local branch drawn on that row that
is not the checkout (`rowSwitchesTo` in `views/history/headRef.ts`). A row
with no local branch — a bare commit, a remote-tracking branch, a tag — does
nothing on double click, and the row of the checkout does nothing either. The
chip's own double click (a specific branch when several share a row) is
unchanged and still wins, because it stops the event.

**Why:** "Eu quero que seja possivel arrastar uma linha na outra … Quando eu
soltar o click deveria abrir o menu de contexto." ADR-0026 refused a drop on a
branch that is not checked out because GitKraken's answer is to silently check
it out first; opening the menu is the other answer — the gesture ends in a
question the user already knows, with every option ADR-0026 wanted them to
choose consciously (merge, rebase, reset, cherry-pick) and nothing chosen for
them. Both ends of the gesture read as rows, so the whole row is the handle,
not the chip alone. On the double click: the user's correction was explicit,
"nunca direto em um commit". A detached HEAD from a double click is a state
nobody asked for and the way out of it is the reflog; switching to the branch
whose tip is that commit is what the click meant.

**Consequences:** `Checkout this commit` remains on the menu as the deliberate
route to a detached HEAD; the cheap gesture never reaches it. A double click on
a row carrying only `origin/x` is silent rather than creating a tracking
branch — that needs a name, and the refs panel asks for it. The keyboard path
to everything a drop offers is still the context menu, unchanged. The drop
target is outlined while a drag is over it (`data-drop-row`); the working-tree
row and the row a drag started on are not targets. A drag still carries a
plain-text payload (the branch name, or the sha for a row) so Firefox starts
it and so it can be dropped into an editor.

## ADR-0062 — A double click on a remote-only row goes to the local branch that stands for it, moved forward

**Decision:** Amends ADR-0061 for the row whose only branch is a remote-tracking
one (`origin/main` with no local chip beside it). A double click there runs,
in this order of preference (`views/history/remoteSwitch.ts`): the local branch
whose upstream is that remote branch; else the local branch sharing its short
name; else a new local branch created from it with `git switch --create <name>
<remote>`, which records the upstream. An existing branch is switched to
(unless it is the checkout) and then moved to the remote with
`git merge --ff-only --no-autostash refs/remotes/<remote>` (`fastForwardTo`, guarded by the same HEAD
re-read as `mergeInto`). Nothing happens before the branch list has been read,
when no local name can be derived (`origin/HEAD`), or when the checkout already
stands on that commit. A namesake that tracks a *different* remote (a fork's
`main` following `upstream/main`) is neither moved nor shadowed: nothing
happens. HEAD is never detached.

**Why:** "Se eu estou em uma branch, e tento fazer checkout com o double click
para origin/main e havendo uma main local defasada, ao dar o double click ele
não deixa. neste cenario deveriamos conseguir." The click is aimed at a commit
the remote branch is on; landing on a stale local branch three commits back
would read as the click not working, and `git switch origin/main` — the literal
reading — leaves HEAD detached, which ADR-0061 rules out. `--ff-only` is what
keeps this a gesture: it moves a ref forward or refuses, writes no merge commit
and rewrites nothing, and its refusal is already classified as `diverged` with
the pull's own sentence. Ahead/behind counts are not consulted because they are
only as fresh as the last fetch; git's check cannot be stale.

**Consequences:** A local branch with commits of its own is switched to and
then refused by the fast-forward — the user ends on the branch they named, one
error notice tells them why it did not move, and the merge is a context menu
away as before. The sequence stops at the first refusal, so a dirty working
tree that blocks the switch never reaches the fast-forward. The refs panel's
"Check out" button and this double click derive the local name by the same
rule (`localNameFor`). The chip's own double click still does nothing on a
remote chip; the row underneath is what answers. The revision is the full
`refs/remotes/…` path so a local branch that happens to be named `origin/main`
cannot win the short name's resolution, and `--no-autostash` pins the refusal
over uncommitted work against a `merge.autoStash` config (safety review).

## ADR-0063 — The chip is the double-click target, not the row

**Decision:** Amends ADR-0061 and ADR-0062. A double click on a commit row
does nothing. The chips on it answer: a local branch chip switches to that
branch (as before), a remote-tracking chip goes to the local branch that stands
for *that* remote, moved forward (ADR-0062's rule, now applied per chip via
`remoteSwitchFor([chip], …)`). Tag and HEAD chips stay inert, and a bare
commit is never checked out. The chip's tooltip says what its double click
does — "switch to main and move it here", "create main from it and switch to
it".

**Why:** "Nos precisamos que o checkout da branch aconteça quando a pessoa
double click na tag pois isso permite o checkout de um commit que pode estar
em mais de uma branch e/ou tag." A commit with two branches on it has two
answers, and a row-level rule that took the first one was choosing for the
user. The chip is the one thing on the row that names a single ref, so it is
the one thing a switch can be hung on. The same goes for two remotes on one
commit in a fork workflow: `origin/main` and `upstream/main` are different
branches to move.

**Consequences:** `rowSwitchesTo` is gone; `chipSwitchesOnDoubleClick` and
`remoteSwitchFor` are the two rules left, both pure and tested. A double click
on the row's empty space or its message does nothing, which is also what
keeps a mis-aimed double click from moving the working tree. Chips are
narrow: hitting one is the cost of being asked which branch was meant.

## ADR-0064 — A double click on HEAD's message edits it; only HEAD
**Date:** 2026-10-04 · **Status:** accepted
**Decision:** Amends ADR-0063 for the HEAD row. A double click on the subject
of the commit HEAD is on opens its whole message (read with `log -1 --format=%B`,
not reassembled from the row) in a dialog; saving runs
`git commit --amend --only --allow-empty --message <text>`. `--only` with no
paths keeps the commit's own tree, so whatever is staged stays staged and out
of the commit. The command is refused if HEAD is no longer the oid that was
double-clicked or no longer on the same branch (or detachment), and the dialog is not offered during a merge, rebase,
cherry-pick or revert, or with conflicts. "Edit commit message…" on the HEAD
row's context menu opens the same dialog. After the amend the new tree is
compared with the old one: a pre-commit hook that `git add`s (a formatter
ending in `git add -u`) puts files into the commit despite `--only`, and when
the trees differ the amend is undone with `reset --soft <old>` — index and
working tree stay as the hook left them — and the user is told. Hooks still
run, so a commit-msg hook (Gerrit's Change-Id) keeps working; `--no-verify`
was rejected for that reason. When the commit already looks
pushed (a remote-tracking branch on it, or the branch not ahead of its
upstream) the dialog says a force push will follow; it does not refuse.
**Why:** "Se eu der double click em cima de uma mensagem de um commit, faça com
que seja possível editar a commit message (amend), geralmente uso para
corrigir um typo." The typo is almost always in the commit just made. The
commit box's Amend checkbox commits the index too, which is the wrong tool for
a typo when other work is staged.
**Consequences:** Every other row's message still answers a double click with
nothing. Rewording an older commit needs a rebase that replays everything after
it — a separate feature, not this one. The dialog's sentence is the
confirmation reason, as everywhere else.
## ADR-0065 — A worktree can be removed from its row on the timeline
**Date:** 2026-10-23 · **Status:** accepted
**Decision:** Supersedes the "never removed" half of ADR-0027. A right-click on
a worktree's WIP row opens a menu — Open Worktree, Copy path, Remove worktree…
Remove runs `git worktree remove -- <absolute path>` behind a confirmation
whose sentence names the folder. Git's own refusal of a worktree with
modified or untracked files becomes a second, armed question that runs
`--force` once; a single `--force` does not get past a lock, and the app never
sends it twice. The item is disabled, with the reason, for a locked worktree,
the main worktree, while a command runs, and while the folder is open in a tab
(re-checked in the action at the moment it runs). The git layer refuses the
worktree it is running in and any path that is not absolute or climbs with
`..`. Ignored files are not something git checks, so the safe form deletes
them too (a `.env`, `node_modules`); the dialog says so before the click.
A tab open on a folder *inside* the worktree counts as open. Adding a worktree
is still not built.
**Why:** "Não consigo apagar worktrees abertas … meu gráfico fica poluído com
trabalhos já finalizados." Every finished worktree keeps a WIP row on the graph
until it is removed, and the only way out was a terminal. The safe-then-forced
pair is the shape the branch delete already has, so a dirty worktree costs a
second, deliberate answer rather than being either impossible or silent.
Refusing an open tab rather than closing it: on Windows the tab's watcher holds
the directory, so git deletes the files and then fails on the folder — half a
checkout. Rejected: `remove -f -f` for locked worktrees (a lock is somebody's
explicit "not this one"), and moving the folder to the trash first (git keeps
the worktree's admin files in `.git/worktrees/`, and a trash copy would not be
a working checkout again without them).
**Consequences:** `git worktree remove` is the second command in the app that
deletes files off disk outside the open checkout's index (after ADR-0022's
editor delete). `--force` destroys uncommitted work with no copy anywhere; the
armed checkbox and git's own refusal are the only gates. Open tabs are
published from `App` through `state/openRequests.ts` so the history can ask
"is this folder open?" without knowing about tabs.
## ADR-0066 — Deleting a branch's remote or its worktree offers to delete the local branch next
**Date:** 2026-10-23 · **Status:** accepted
**Decision:** After a remote branch delete succeeds — from the refs panel or a
commit row's menu — the app asks, as a separate question, whether to delete the
local branch that stood for it: the one tracking it, else a namesake tracking
nothing else (the rule ADR-0062's double click uses, now `localStandIn`). After
a worktree is removed, the same question is asked about the branch it had
checked out. Either way the question is the ordinary local delete — `branch -d`
first, `-D` only through its own armed second question — and it is not asked
for the branch checked out here or one another worktree holds, both of which
git refuses. The candidate is decided when the first question opens, because
the push removes the remote-tracking ref the rule reads.
**Why:** "Deletar uma branch origin deveria aparecer um pop up perguntando se
quer que já apaga local também." Cleaning up a finished branch is three
deletes (remote, worktree, local) and the second and third were each a
separate hunt. Rejected: a checkbox on the remote question ("also delete
locally"). It would tie the local `-d`/`-D` escalation to an answer given
before git said whether the branch is merged, and a remote delete that failed
would leave the meaning of the ticked box unclear.
**Consequences:** One more dialog after every remote delete that has a local
counterpart; Cancel (focused) declines it. `deleteBranchDialog` moves to
`views/history/branchDialog.ts` so the three places that end in a branch
delete share one chain.

## ADR-0067 — Images in a diff are drawn, and a large file opens after a dwell
**Date:** 2026-11-05 · **Status:** accepted
**Decision:** A binary file whose extension is a raster image (png, jpg, gif,
webp, bmp, ico, avif — not SVG) is drawn in the diff panel instead of the
"Binary file" sentence: before and after side by side on a checkerboard, each
with its size and dimensions, sprites under 96 px enlarged by a whole factor
with nearest-neighbour scaling. The pairing follows what the diff compared — a
commit against its first parent (`<oid>^:`, matching `show -m --first-parent`),
staged against `HEAD`, unstaged against the index with the disk as the after —
and an untracked image is drawn from disk. Bytes come from two read-only
commands: `preview_blob` (the spec resolved once with `rev-parse --verify`,
then `cat-file -s` and `cat-file blob` on that id, the spec held to
`<rev>:<path>` — rev being the index, `HEAD`, or a full oid with at most one
`^` — checked in TypeScript and again in Rust) and `preview_worktree` (the
editor's path guard). 16 MB cap per version. Separately, a file collapsed for
size renders its first 1,000 lines by itself after 1.5 s on screen.
**Why:** "Gostaria que fosse possível o preview de arquivos .png" and "se
clicar e ficar parado por alguns segundos deveria ter um auto show". Repos of
game assets change images in every other commit, and "Binary file" says nothing
about what changed. The dwell keeps the reason the collapse exists — walking
the history with the arrow keys must never render a file only passed through —
while removing the click for the file the user stopped on. Only the first chunk
opens: a dwell means "show me this file", not "all of it". SVG is excluded
because git already shows it as text and it is a document that can run script.
**Consequences:** `git_runner` gains `run_git_raw` / `run_capture_raw`, the one
path whose stdout is not decoded as UTF-8; everything else still goes through
the decoding wrapper and its lossy flag. Previewing a large commit's image costs
two `cat-file` processes per side. The pure pairing lives in
`views/diff/imageSides.ts`, the spec in `git/commands/blob.ts`. A loaded image
is keyed on the diff's `index <old>..<new>` line, so a refresh with new content
at the same path reads it again rather than keep drawing the first load.
## ADR-0068 — Checking out a branch another worktree holds takes it from that worktree
**Date:** 2026-11-10 · **Status:** accepted
**Decision:** Checking out a local branch that another worktree has checked
out (double click on the chip, the refs panel, the toolbar picker, or the local
side of a remote-chip double click) first detaches that worktree with
`git switch --detach` run inside it, with no start point, then runs the switch
here. The other worktree keeps its commit, index, files and uncommitted changes;
only its HEAD stops being the branch. A notice names that worktree by path. Not
done, and the refusal stands, when the holder is locked, prunable, or in the
middle of a rebase, merge, cherry-pick, revert or bisect. The holder's HEAD is
read again (`symbolic-ref`) just before the detach, and nothing is done there if
it has moved off the branch since the list was read. If the switch here fails after
the detach, the holder is switched back onto the branch, and if that fails too,
the error says the holder was left detached. The picker offers such a branch as
"name — take from <path>" and disables it only for a locked or gone holder.
**Why:** "Estou tentando fazer checkout para uma branch e fica dando erro. Eu
não quero nem saber, eu deveria conseguir fazer checkout." Git's refusal (`'main'
is already checked out at …`) is a dead end in a GUI. The holder is often a
worktree nobody is looking at, like an agent's under `.claude/worktrees/`.
Rejected: `git switch --ignore-other-worktrees`, which puts one branch in two
worktrees, so a commit in one shows up in the other as staged changes undoing
it. Rejected: a confirmation dialog, because detaching at the current commit
loses nothing and is undone with one `git switch <branch>` there. Asking would
put back the friction the user complained about, and the safety bar reserves
confirmations for destructive operations. Rejected: opening the other worktree
instead, which answers a different question than "check out here".
**Consequences:** One operation now writes to a checkout other than the open
one (`switchTakingBranch` in `git/worktrees.ts`). Commits made later in the
detached worktree land on no branch until someone switches it to one; the
notice says so. Checking for an operation in progress costs a `rev-parse` and
the rebase-state read in the holder, but only when a holder exists. The plain
switch path is unchanged when no other worktree holds the branch.

## ADR-0069 — The conflict resolver diffs with Myers O(ND) and folds unchanged runs
**Date:** 2026-11-12 · **Status:** accepted
**Decision:** The resolver's line matching (`lineDiff.ts`) is Myers' O(ND)
diff in linear space (middle snake), over lines interned to integers, after
matching the common prefix and suffix. It still finds a longest common
subsequence, the same answer as the table it replaces. The search runs on a work
budget; a region too different to search within it is left unmatched and
becomes one larger block, shown on both sides and asked about. The 4000-line
refusal is replaced by a guard at a million lines a side. Agreed runs longer
than 40 lines are drawn folded to five lines at each end in both panes and in
the Output, with a button that opens the run in all three at once; `assemble`
still writes every line.
**Why:** The quadratic table made a 5,236-line locale file unopenable: the
cost was the product of the sizes, not the size of the change. Myers costs the
size times the number of differing lines, which is milliseconds for a real
conflict (7 ms for that file) and is what git and VS Code use. Rejected: a
heuristic diff (patience, histogram), which aligns differently from what the
panes promise, as ADR-0031 argued; running the table in a worker, which keeps the
window alive but still takes minutes and gigabytes; virtualizing the panes,
which a single shared grid with level rows makes hard and folding makes
unnecessary. The budget trades a minimal diff for a bounded one only on
pathological input, and its failure mode is a bigger question, never an
automatic merge: an unmatched line is never treated as unchanged.
**Consequences:** Worst-case build time is bounded (about a third of a second
for two 50,000-line files with nothing in common). A file over the budget can
show one large block where a perfect diff would show several. Unfolding is per
screen and not remembered.

## ADR-0070 — A conflict never strands the user: stash conflicts are a state of their own, and every file has a way out
**Date:** 2026-12-01 · **Status:** accepted
**Decision:** Conflicts with no operation in progress (no `MERGE_HEAD`, no
rebase/cherry-pick/revert state) are treated as what they almost always are, a
stash that did not go back cleanly, usually a pull's or rebase's autostash.
The banner says so and stops pointing at controls that are not there. A
`StashConflictPanel` sits by the commit box. The resolver calls stage 2
"Committed (HEAD)" and stage 3 "Your uncommitted changes". When a command
reports a conflicted autostash, the app remembers the oid of the stash git kept
(`keptAutostash`, in memory; checked to be named "autostash"). Once nothing
is unmerged, it offers Finish: unstage what git staged while applying it
(`reset --quiet -- <paths>`, leaving files new to the index added, as a clean
`stash apply` does), then drop that entry, found by oid and confirmed. Finish
refuses, keeping the stash, while anything is unmerged, while an operation is
in progress, and when none of the paths the stash changed differs from `HEAD`.
That last case is a working tree reset or discarded back to clean, where the
stash is the only copy. A commit clears the remembered oid. The toolbar says "Some files have unresolved
conflicts" instead of "A merge is in progress", and a pull that ends this way
gets no "Pull finished" line. Every conflicted file now has a way out in the
resolver. A binary, a file that is not UTF-8, one too large to compare, and one
whose sides could not be read are offered **keep one side whole**
(`checkout --ours|--theirs` + `add`, or `rm` when that side deleted it),
confirmed in place, and refused on a path no longer unmerged (where
`checkout --ours` would silently write the index copy over later edits). A
resolution is not written over such a path either, and neither side present
means "resolved elsewhere", with no Save. `readStage` calls a side absent only
on git's exact "not at stage" / "does not exist (neither on disk nor in the
index)" sentence with no `error:` line, and reads lossily so a binary is
reported as one, never as absent. The marker check ignores marker-shaped lines a merged version already
had. A diff with a non-UTF-8 file opens, with only that file's entries marked
`undecodable` and refused by every hunk action and the serializer; a path
that itself went through the replacement is never opened, revealed, copied or
resolved. An untracked
file the editor refuses is shown through the read-only preview reader (16 MB).
A conflicted file in the diff panel links to the resolver.
**Why:** A pull with uncommitted work stopped in exactly this state, and the
app had nothing for it. The banner sent the user to an empty spot, the toolbar
claimed a merge, the bar said the pull finished, the resolver labelled their
own work "incoming", and the stash stayed behind unexplained. They finished in
VS Code. Separately, `readStage` swallowed every error as "absent", so a binary
conflict produced an empty Save that wrote an empty file. Rejected: inventing a
fake operation with Continue/Abort, because git has nothing to continue, and an
"abort" means `reset --hard`, which is only safe if the stash really holds
everything. Also rejected: dropping the autostash automatically once the
conflicts are gone, since git keeps it on purpose and the user must agree.
Also rejected: refusing non-UTF-8 diffs whole, which made one Latin-1 file hide
every other file's diff. Also rejected: decoding binaries for the line view,
since the written result would not be the same bytes.
**Consequences:** The finish step is offered only in the session that saw the
autostash conflict. After a restart the panel explains, and the stash is
dropped from the stash list by hand. Keep-a-side is destructive to the
marked-up file on disk (the other side stays in its commit), so it always asks.
Lossy text is display-only everywhere, with no patch built from it and no editor
opened on it.

## ADR-0071 — Deleting a tag locally offers to delete it on the remote that still has it
**Date:** 2026-12-11 · **Status:** accepted
**Decision:** After a local tag delete succeeds — refs panel or a commit row's
menu — the app asks the preferred remote (`origin`, else the first; the rule
the tag menu uses) whether it still has the tag, with
`git ls-remote --tags --refs -- <remote> refs/tags/<name>` matched exactly, and
only if the remote's tag names the *same object* the deleted one did asks a
second, separately confirmed question to delete it there. The remote and the
object are captured before the local delete. No question when there is no
remote, the tag list was unread (nothing to compare), the remote's tag is a
different object, the local delete failed, or the lookup failed — the lookup's failure is silent, since the local
delete already succeeded and said so.
**Why:** "Quando deletar uma tag local, se ela tiver origin, perguntar se
deseja excluir em origin também." The tag mirror of ADR-0066. A live lookup
because git keeps no remote-tracking refs for tags: a fetched tag looks the
same here whether the server still has it or not, so asking blind would offer
deletes of tags that were never pushed. Rejected: a checkbox on the local
question — it would commit to a remote delete before knowing the remote has
the tag. Rejected: matching by name alone — `fetch` never moves a tag that is
already here, so a local tag goes stale when someone moves it upstream, and the
offer would then delete their tag with a recovery hint for the stale one.
**Consequences:** A network round trip after every local tag delete in a
repository with a remote, capped at 15 s; the dialog stays busy while it runs. Offline, the
follow-up is simply not offered; the tag menu still has "Delete tag on
<remote>".
