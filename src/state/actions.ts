/**
 * The glue between the git layer and the store.
 *
 * Views never call git directly: they dispatch through these functions, which
 * own the loading/error transitions. Every one of them turns a thrown
 * {@link GitError} into an error state carrying the kind, so panels can say
 * something specific instead of "something went wrong".
 */

import { saveConfig } from '../config/store';
import { cacheDiff, clearDiffCache, getCachedDiff } from './diffCache';
import { describeFetchNews, fetchAndCompare, type FetchNews } from './fetchNews';
import { withRecentRepo, withoutRecentRepo } from '../config/schema';
import { getCommitDiff, getStagedDiff, getWorktreeDiff } from '../git/diff';
import { generateCommitMessage, type GeneratedMessage } from '../ai/message';
import { GitError } from '../git/errors';
import { readLog } from '../git/log';
import { openRepository } from '../git/repository';
import {
  applyHunks,
  commit,
  discardHunks,
  discardPaths,
  type DiscardBackupRecord,
  rewordHead,
  stagePaths,
  unstagePaths,
  type DiscardResult,
  type HunkDiscardResult,
} from '../git/stage';
import type { CommitOptions } from '../git/commands/stage';
import { userConfirmed } from '../git/confirm';
import { editorLaunch, launch, mergetoolLaunch } from '../config/launch';
import {
  cherryPick,
  createTag,
  mergeInto,
  rebaseOnto,
  resetTo,
  revertCommit,
  fastForwardTo,
  type MergeOutcome,
  type RebaseOutcome,
  type ResetMode,
} from '../git/commits';
import { autostashConflictMessage } from '../git/autostash';
import {
  abortMerge,
  applyStash,
  checkoutRevision,
  createBranch,
  deleteBranch,
  deleteRemoteBranch,
  dropStash,
  deleteRemoteTag,
  deleteTag,
  remoteTagObject,
  listBranches,
  listRemotes,
  listStashes,
  listTags,
  pull,
  pullMerge,
  push,
  pushTag,
  newestStashOid,
  finishAutostash,
  stashWorkingTree,
  switchNewBranch,
  type DeleteBranchOutcome,
  type PullMergeOutcome,
  type PullOutcome,
  type RemoteTagDeleteOutcome,
} from '../git/refs';
import { getStatus } from '../git/status';
import {
  abortOperation,
  continueOperation,
  noOperation,
  readOperation,
  skipOperation,
  type ContinuableKind,
  type OperationKind,
} from '../git/operation';
import {
  assertStillConflicted,
  hasConflictMarkers,
  takeConflictSide,
} from '../git/conflict';
import type { ConflictSideName } from '../git/commands/conflict';
import {
  listWorktreeSummaries,
  removeWorktree,
  switchTakingBranch,
  type RemoveWorktreeOutcome,
} from '../git/worktrees';
import { isOpenInTab } from './openRequests';
import {
  FileError,
  openWorktreeFile,
  saveWorktreeFile,
  stampWorktreeFile,
  writeWorktreeFile,
  type OpenFile,
  restoreFromBackup,
} from '../fs/file';
import type { FileDiff, Hunk } from '../git/types';
import type { DiscardBackup, Store } from './store';

/** Number of commits the history panel loads at once. */
/** Commits a fresh config reads into the graph; Settings can raise it. */
export const LOG_PAGE_SIZE = 200;

function describe(error: unknown): { message: string; kind?: string } {
  if (error instanceof GitError) {
    return { message: error.message, kind: error.kind };
  }
  return { message: error instanceof Error ? error.message : String(error) };
}

/** Opens a repository and loads the first view of it. */
export async function openRepo(store: Store, path: string): Promise<void> {
  store.dispatch({ type: 'repo/opening' });
  try {
    const repo = await openRepository(path);
    // Not strictly needed for correctness — the cache key carries the root —
    // but a fresh repository should not keep another one's diffs in memory.
    clearDiffCache();
    store.dispatch({ type: 'repo/opened', repo });
    await rememberRepo(store, repo.root);
    // The working tree is the default selection, so its diff is what the user
    // expects to see immediately — an empty panel on open reads as "no changes".
    await Promise.all([
      refreshStatus(store),
      refreshCommits(store),
      refreshDiff(store),
      refreshBranches(store),
      refreshTags(store),
      refreshRemotes(store),
      refreshStashes(store),
      refreshWorktrees(store),
      // A repository can be opened *while* stopped mid-rebase — the app was
      // closed and reopened, or the rebase was started from a terminal. The
      // way out has to be on screen from the first frame.
      refreshOperation(store),
    ]);
  } catch (error) {
    store.dispatch({ type: 'repo/failed', ...describe(error) });
  }
}

/** Records the repository in the recent list; a failed save is not fatal. */
async function rememberRepo(store: Store, root: string): Promise<void> {
  const config = withRecentRepo(store.getState().config, root, new Date());
  store.dispatch({ type: 'config/loaded', config });
  try {
    await saveConfig(config);
  } catch {
    // The repo is open either way; losing the recent entry is a cosmetic loss.
  }
}

export async function forgetRepo(store: Store, path: string): Promise<void> {
  const config = withoutRecentRepo(store.getState().config, path);
  store.dispatch({ type: 'config/loaded', config });
  try {
    await saveConfig(config);
  } catch {
    // Same reasoning as rememberRepo.
  }
}

function currentRoot(store: Store): string | null {
  const repo = store.getState().repo;
  return repo.state === 'ready' ? repo.value.root : null;
}

/**
 * The open repository, root *and* git directory.
 *
 * The rebase state lives in the git directory, and in a linked worktree that is
 * not `<root>/.git` — it is a file pointing somewhere else entirely. Anything
 * reading git's own bookkeeping needs the resolved path, not the root.
 */
function currentRepo(store: Store): { root: string; gitDir: string } | null {
  const repo = store.getState().repo;
  return repo.state === 'ready'
    ? { root: repo.value.root, gitDir: repo.value.gitDir }
    : null;
}

export async function refreshStatus(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'status/loading' });
  try {
    store.dispatch({ type: 'status/loaded', status: await getStatus(root) });
  } catch (error) {
    store.dispatch({ type: 'status/failed', ...describe(error) });
  }
}

export async function refreshCommits(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'commits/loading' });
  try {
    // The user's limit, not the constant: `LOG_PAGE_SIZE` is only the default
    // that lands in a fresh config, and a repository someone reads far back in
    // is exactly the one where the default is wrong.
    const limit = store.getState().config.historyLimit;
    const commits = await readLog(root, { limit, allRefs: true });
    store.dispatch({ type: 'commits/loaded', commits });
  } catch (error) {
    store.dispatch({ type: 'commits/failed', ...describe(error) });
  }
}

/**
 * Loads the diff for whatever is selected: a commit's changes, or the working
 * tree (unstaged plus staged) when nothing is selected.
 */
export async function refreshDiff(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  const { commitOid } = store.getState().selection;

  // A commit's diff is immutable, so a cached one is served without touching
  // git — and without a loading flash, which on a hit would only make the
  // panel blink between two renders of the same data.
  if (commitOid !== null) {
    const cached = getCachedDiff(root, commitOid);
    if (cached !== undefined) {
      store.dispatch({ type: 'diff/loaded', files: [...cached] });
      return;
    }
  }

  // True while the answer being awaited is still the question on screen. The
  // selection can change mid-flight — a slow commit diff, a click on a cached
  // one that answers instantly — and a late dispatch would put one commit's
  // diff behind another commit's selection, with the wrong side's stage and
  // discard buttons attached to it. A dropped result costs nothing: whichever
  // selection replaced this one runs its own refresh.
  const stillCurrent = (): boolean =>
    currentRoot(store) === root && store.getState().selection.commitOid === commitOid;

  store.dispatch({ type: 'diff/loading' });
  try {
    if (commitOid !== null) {
      const files = await getCommitDiff(root, commitOid);
      // Cached regardless: the data is correct for its oid even when the user
      // has moved on, and the next visit gets it for free.
      cacheDiff(root, commitOid, files);
      if (stillCurrent()) store.dispatch({ type: 'diff/loaded', files });
      return;
    }
    const [unstaged, staged] = await Promise.all([
      getWorktreeDiff(root),
      getStagedDiff(root),
    ]);
    // Staged entries come second: the working tree is what the user is looking
    // at, and a path can legitimately appear on both sides.
    if (stillCurrent()) {
      store.dispatch({ type: 'diff/loaded', files: [...unstaged, ...staged] });
    }
  } catch (error) {
    if (stillCurrent()) store.dispatch({ type: 'diff/failed', ...describe(error) });
  }
}

/**
 * Selects a commit (or the working tree, with `null`) and loads its diff.
 *
 * `ref` is the *full ref path* the selection was made through, when it was made
 * through one — `refs/heads/main`, `refs/tags/v1.0` — as minted by `refPath`. A
 * row in a list or a chip in the history supplies it. It only decides which row
 * the panels highlight; nothing about the diff depends on it.
 *
 * Selecting the working tree re-reads the *status* as well, not just the diff.
 * They are two different git commands answering one question, and refreshing
 * only one of them is how the working-tree panel ends up saying "clean" while
 * the diff beside it lists a modified file. A commit needs no status: it is
 * history, and nothing about it can have changed since the list was read.
 */
export async function selectCommit(
  store: Store,
  oid: string | null,
  ref: string | null = null,
): Promise<void> {
  store.dispatch({ type: 'selection/commit', oid, ref });
  await (oid === null
    ? Promise.all([refreshStatus(store), refreshDiff(store)])
    : refreshDiff(store));
}

export function closeRepo(store: Store): void {
  // The diffs of a closed repository have no business staying in memory.
  clearDiffCache();
  store.dispatch({ type: 'repo/closed' });
}

/**
 * Stages or unstages whole paths, then refreshes what the change affects.
 *
 * `busy` is set for the duration: the UI disables actions while a git command
 * that writes is in flight, so a double click cannot queue two conflicting
 * operations against the same index.
 */
async function mutate(store: Store, run: () => Promise<unknown>): Promise<void> {
  store.dispatch({ type: 'busy', busy: true });
  try {
    await run();
  } finally {
    // Same ordering rule as `operate`: the panels must be current before the
    // controls come back to life.
    await Promise.all([refreshStatus(store), refreshDiff(store)]);
    store.dispatch({ type: 'busy', busy: false });
  }
}

/**
 * Asks the configured AI CLI for a commit message and returns it.
 *
 * Returns the draft rather than writing it into the store: the message belongs
 * in the box the user is editing, and this function must not be able to commit
 * anything. Errors come back as a thrown {@link GitError} so the commit box can
 * show them where the user is looking, instead of a notice somewhere else.
 *
 * Not routed through `mutate`: nothing here writes to the repository, so the
 * panels must not be reloaded and the destructive controls must not be
 * disabled. It sets `busy` only so the button cannot be pressed twice.
 */
export async function suggestCommitMessage(store: Store): Promise<GeneratedMessage> {
  const root = currentRoot(store);
  if (root === null) {
    throw new GitError('command-failed', 'No repository is open.');
  }
  const { aiCommand, aiModel } = store.getState().config;
  if (aiCommand.trim().length === 0) {
    throw new GitError(
      'command-failed',
      'No AI command is configured. Set one in Settings.',
    );
  }

  store.dispatch({ type: 'busy', busy: true });
  try {
    return await generateCommitMessage(root, aiCommand, aiModel);
  } finally {
    store.dispatch({ type: 'busy', busy: false });
  }
}

export async function stage(store: Store, paths: string[]): Promise<void> {
  const root = currentRoot(store);
  if (root === null || paths.length === 0) return;
  await mutate(store, () => stagePaths(root, paths));
}

export async function unstage(store: Store, paths: string[]): Promise<void> {
  const root = currentRoot(store);
  if (root === null || paths.length === 0) return;
  await mutate(store, () => unstagePaths(root, paths));
}

/** Stages (or unstages, with `reverse`) a selection of hunks from one file. */
export async function stageHunks(
  store: Store,
  file: FileDiff,
  hunks: Hunk[],
  options: { reverse: boolean },
): Promise<void> {
  const root = currentRoot(store);
  if (root === null || hunks.length === 0) return;
  await mutate(store, () => applyHunks(root, file, hunks, options));
}

/**
 * Discards one hunk from the working tree.
 *
 * The undo command is surfaced as a notice rather than kept internally: this
 * removes an edit git was never told about, and the route back only counts as
 * a route back if the user is shown it.
 */
export async function discardHunk(
  store: Store,
  file: FileDiff,
  hunks: Hunk[],
  confirmationReason: string,
): Promise<void> {
  const root = currentRoot(store);
  if (root === null || hunks.length === 0) return;

  let result: HunkDiscardResult | null = null;
  try {
    await mutate(store, async () => {
      result = await discardHunks(root, file, hunks, userConfirmed(confirmationReason));
    });
  } catch (error) {
    store.dispatch({ type: 'notice', notice: { tone: 'error', ...describe(error) } });
    return;
  }

  if (result !== null) {
    const outcome: HunkDiscardResult = result;
    // Recorded before the notice: the notice is the announcement, this is the
    // route back, and the route back must not depend on the announcement
    // surviving the next click.
    store.dispatch({
      type: 'discard/recorded',
      backup: {
        path: outcome.path,
        blobOid: outcome.blobOid,
        at: new Date().toISOString(),
      },
    });
    const count = hunks.length;
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'info',
        message:
          `Discarded ${String(count)} hunk${count === 1 ? '' : 's'} from ` +
          `${file.newPath}. Undo it from Recent discards.`,
      },
    });
  }
}

/**
 * Puts a discarded file back from its backup blob.
 *
 * Written by Rust straight from the object store rather than through the
 * editor's text path: the blob may be a binary the editor refuses, and the
 * file may no longer exist at all (an untracked file the discard removed).
 * Never a shell redirect, either — `git cat-file -p <oid> > path` is
 * byte-exact in `cmd.exe` and `pwsh`, but Windows PowerShell 5.1 treats `>`
 * as `Out-File` and re-encodes the stream to UTF-16LE with a BOM.
 */
export async function undoDiscard(store: Store, backup: DiscardBackup): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;

  try {
    await mutate(store, () => restoreFromBackup(root, backup.path, backup.blobOid));
  } catch (error) {
    store.dispatch({ type: 'notice', notice: { tone: 'error', ...describe(error) } });
    return;
  }

  // Only once the write succeeded: dropping the record on a failed restore
  // would throw away the oid that is still the only way back.
  store.dispatch({ type: 'discard/forgotten', blobOid: backup.blobOid });
  store.dispatch({
    type: 'notice',
    notice: { tone: 'info', message: `Restored ${backup.path} from its backup.` },
  });
}

/**
 * Puts every file of one discard back, and says how many came back.
 *
 * One at a time and every one attempted: a failure on the third file must
 * not leave the other seventeen unrestored *and* unmentioned.
 */
export async function undoDiscards(
  store: Store,
  backups: DiscardBackup[],
): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;

  const failed: string[] = [];
  let firstReason: string | null = null;
  await mutate(store, async () => {
    for (const backup of backups) {
      try {
        await restoreFromBackup(root, backup.path, backup.blobOid);
        store.dispatch({ type: 'discard/forgotten', blobOid: backup.blobOid });
      } catch (error) {
        failed.push(backup.path);
        firstReason ??= describe(error).message;
      }
    }
  });

  const restored = backups.length - failed.length;
  store.dispatch({
    type: 'notice',
    notice:
      failed.length === 0
        ? {
            tone: 'info',
            message: `Restored ${String(restored)} file(s) from their backups.`,
          }
        : {
            tone: 'error',
            message: `Restored ${String(restored)} of ${String(backups.length)} file(s). Not restored: ${failed.join(', ')}. ${firstReason ?? ''} Their backups are still listed.`,
          },
  });
}

/**
 * Discards changes to `paths`, recording a backup of each file first.
 *
 * The records are dispatched the moment the blobs exist, before anything is
 * removed: a restore or a clean that fails halfway must not take the only
 * route back with it. They land in "Recent discards", where Undo puts a file
 * back — the discard is only defensible because that button exists.
 */
export async function discard(
  store: Store,
  paths: string[],
  confirmationReason: string,
): Promise<DiscardResult | null> {
  const root = currentRoot(store);
  if (root === null || paths.length === 0) return null;
  const at = new Date().toISOString();
  const record = (backups: DiscardBackupRecord[]): void => {
    for (const backup of backups) {
      store.dispatch({ type: 'discard/recorded', backup: { ...backup, at } });
    }
  };

  let result: DiscardResult | null = null;
  try {
    await mutate(store, async () => {
      // The token is minted from the text the user agreed to; a caller that
      // never asked has nothing to pass here.
      result = await discardPaths(root, paths, userConfirmed(confirmationReason), {
        onBackedUp: record,
      });
    });
  } catch (error) {
    // Dispatched *and* rethrown: a caller that treated this as "nothing
    // happened" would tell the user there is nothing to recover while the
    // backups above may already be the only copy of their work.
    store.dispatch({ type: 'notice', notice: { tone: 'error', ...describe(error) } });
    throw error;
  }

  if (result !== null) {
    const outcome: DiscardResult = result;
    store.dispatch({
      type: 'notice',
      notice: outcome.discarded
        ? { tone: 'info', message: discardedMessage(outcome) }
        : {
            tone: 'warning',
            message: 'Nothing to discard — those paths had no changes.',
          },
    });
  }
  return result;
}

/** The sentence a finished discard leaves behind. */
function discardedMessage(outcome: DiscardResult): string {
  const kept = outcome.backups.length;
  const restored = outcome.restoredFromIndex.length;
  const parts: string[] = [];
  if (kept > 0) {
    parts.push(
      `Discarded changes to ${String(kept)} file${kept === 1 ? '' : 's'}; a backup of each is in Recent discards, where Undo puts it back.`,
    );
  }
  if (restored > 0) {
    parts.push(
      `${String(restored)} deleted file${restored === 1 ? ' was' : 's were'} restored from git.`,
    );
  }
  return parts.join(' ');
}

export async function commitStaged(store: Store, options: CommitOptions): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  await mutate(store, () => commit(root, options));
  await refreshCommits(store);
  // Committed: whatever the autostash brought back is in history now, and the
  // panel's "git staged your changes" is no longer true.
  if (store.getState().keptAutostash !== null)
    store.dispatch({ type: 'autostash/cleared' });
}

/**
 * Rewrites the message of the commit at HEAD, which must still be `oid` on
 * `branch` (`null` for a detached HEAD).
 *
 * Only the message: what is staged stays staged (see `buildRewordHeadCommand`).
 * The reason is the sentence the user read in the dialog.
 */
export async function rewordHeadCommit(
  store: Store,
  oid: string,
  branch: string | null,
  message: string,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  const ok = await operate(store, () =>
    rewordHead(root, oid, branch, message, userConfirmed(confirmationReason)),
  );
  // The reworded commit is a new commit. A selection left on the old oid would
  // keep showing it (or nothing, once it drops out of the log), so it follows
  // HEAD to the new one — the commit the user is still looking at.
  const state = store.getState();
  if (ok && state.selection.commitOid === oid && state.commits.state === 'ready') {
    const head = state.commits.value.find((one) =>
      one.refs.some((ref) => ref.kind === 'head'),
    );
    if (head !== undefined && head.oid !== oid) {
      await selectCommit(store, head.oid, state.selection.ref);
    }
  }
  return ok;
}

// --- refs ------------------------------------------------------------------

export async function refreshBranches(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'branches/loading' });
  try {
    const branches = await listBranches(root, { includeRemotes: true });
    store.dispatch({ type: 'branches/loaded', branches });
  } catch (error) {
    store.dispatch({ type: 'branches/failed', ...describe(error) });
  }
}

/**
 * Reads every tag in the repository.
 *
 * Its own read rather than a field of the branch one: `for-each-ref` over
 * `refs/tags` answers a different question, and a repository with thousands of
 * tags should not make the branch list wait for them.
 */
export async function refreshTags(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'tags/loading' });
  try {
    store.dispatch({ type: 'tags/loaded', tags: await listTags(root) });
  } catch (error) {
    store.dispatch({ type: 'tags/failed', ...describe(error) });
  }
}

export async function refreshRemotes(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'remotes/loading' });
  try {
    store.dispatch({ type: 'remotes/loaded', remotes: await listRemotes(root) });
  } catch (error) {
    store.dispatch({ type: 'remotes/failed', ...describe(error) });
  }
}

/**
 * Reads the repository's worktrees and how much is uncommitted in each.
 *
 * The current checkout is skipped: its uncommitted work is the whole rest of
 * the window, and counting it again here would be a second answer to a question
 * already on screen.
 */
export async function refreshWorktrees(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'worktrees/loading' });
  try {
    const worktrees = await listWorktreeSummaries(root, { skip: root });
    store.dispatch({ type: 'worktrees/loaded', worktrees });
  } catch (error) {
    store.dispatch({ type: 'worktrees/failed', ...describe(error) });
  }
}

/**
 * Reads which operation the repository is stopped in the middle of.
 *
 * Never fails loudly: an unreadable answer becomes "nothing in progress", which
 * hides the continue/abort controls rather than offering the wrong ones. The
 * wrong ones are what stranded people before — `git merge --abort` during a
 * rebase fails, and there was nothing else on offer.
 */
export async function refreshOperation(store: Store): Promise<void> {
  const repo = currentRepo(store);
  if (repo === null) return;
  try {
    const operation = await readOperation(repo.root, repo.gitDir);
    store.dispatch({ type: 'operation/read', operation });
  } catch {
    store.dispatch({ type: 'operation/read', operation: noOperation() });
  }
}

/**
 * Resumes the stopped operation once its conflicts are staged.
 *
 * Git refuses while anything is still unmerged and says exactly that, which is
 * a better message than one this app could invent — so the refusal is passed
 * through rather than pre-empted.
 */
export async function continueStoppedOperation(
  store: Store,
  kind: ContinuableKind,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    continueOperation(root, kind, userConfirmed(confirmationReason)),
  );
}

/** Drops the commit the operation is stopped on and moves to the next one. */
export async function skipStoppedCommit(
  store: Store,
  kind: ContinuableKind,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    skipOperation(root, kind, userConfirmed(confirmationReason)),
  );
}

/**
 * Abandons the stopped operation, whichever one it actually is.
 *
 * The `kind` comes from {@link refreshOperation}, never from a guess: aborting
 * a rebase as though it were a merge is the failure this whole path exists to
 * make impossible.
 */
export async function abortStoppedOperation(
  store: Store,
  kind: OperationKind,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    abortOperation(root, kind, userConfirmed(confirmationReason)),
  );
}

/**
 * Writes a resolved file and marks it resolved.
 *
 * Two steps, in this order and no other: the bytes reach disk first, and only a
 * successful write is followed by `git add`. Staging first and writing second
 * would, on a failed write, leave the index claiming a resolution that the file
 * does not contain — a conflict committed as though somebody had settled it.
 *
 * The text is refused outright if it still carries conflict markers. That is
 * not a nicety: `git add` on a marked-up file is the single most common way a
 * conflict ends up in a commit, and the app must not be the thing that does it.
 */
export async function resolveConflict(
  store: Store,
  path: string,
  contents: string,
  /**
   * The stamp of the file as it was when the resolver opened, so an edit made
   * in an editor while it was open is refused rather than overwritten. `null`
   * when it could not be taken then; the file is stamped at save instead.
   */
  stamp: string | null = null,
  /**
   * The versions the result was merged from. A marker-shaped line one of them
   * already has is content — a Markdown heading underlined with seven `=` —
   * and must not block the save of a correct resolution forever.
   */
  mergedFrom: string[] = [],
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  if (hasConflictMarkers(contents, mergedFrom)) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'error',
        message: `"${path}" still contains conflict markers, so it was not staged. Resolve every block first.`,
      },
    });
    return false;
  }

  return operate(store, async () => {
    // Stamped, not opened: the file on disk is the conflict, both sides plus
    // markers, and the editor's refusals (its size limit, mixed line endings)
    // are about text it would *show*. Applying them here refused every
    // conflict in a file past 2 MB, though nothing of it is ever displayed.
    // Resolved elsewhere while the screen was open — or before it opened — is
    // not a file to write this resolution over.
    await assertStillConflicted(root, path);
    const expect = stamp ?? (await stampWorktreeFile(root, path));
    await writeWorktreeFile(root, path, contents, expect);
    await stagePaths(root, [path]);
  });
}

export async function refreshStashes(store: Store): Promise<void> {
  const root = currentRoot(store);
  if (root === null) return;
  store.dispatch({ type: 'stashes/loading' });
  try {
    store.dispatch({ type: 'stashes/loaded', stashes: await listStashes(root) });
  } catch (error) {
    store.dispatch({ type: 'stashes/failed', ...describe(error) });
  }
}

/** Refreshes everything a branch switch or network operation can change. */
export async function refreshAllPanels(store: Store): Promise<void> {
  await refreshAll(store);
}

async function refreshAll(store: Store): Promise<void> {
  await Promise.all([
    refreshStatus(store),
    refreshCommits(store),
    refreshDiff(store),
    refreshBranches(store),
    refreshTags(store),
    refreshRemotes(store),
    refreshStashes(store),
    refreshWorktrees(store),
    refreshOperation(store),
  ]);
}

function report(store: Store, error: unknown): void {
  store.dispatch({ type: 'notice', notice: { tone: 'error', ...describe(error) } });
}

/** Runs a repository-changing operation, reporting failure as a notice. */
async function operate(store: Store, run: () => Promise<unknown>): Promise<boolean> {
  store.dispatch({ type: 'busy', busy: true });
  try {
    await run();
    return true;
  } catch (error) {
    report(store, error);
    return false;
  } finally {
    // The refresh completes *before* busy clears. Clearing first re-enables
    // every button while the panels still show pre-operation state, so a click
    // aimed at one row can land on another once the new data arrives.
    await refreshAll(store);
    store.dispatch({ type: 'busy', busy: false });
  }
}

/**
 * Fetches on demand, and says what came back.
 *
 * A fetch that works and a fetch that silently does nothing look identical
 * without this: no panel changes when the remote has not moved, so the button
 * reads as broken. The answer is always stated — including "nothing new",
 * which is the answer the user is usually hoping for.
 */
export async function fetchRemote(store: Store): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  const outcome: { news: FetchNews | null } = { news: null };
  const ok = await operate(store, async () => {
    outcome.news = await fetchAndCompare(root, { prune: true });
  });
  if (!ok) return false;

  // `null` news means the ref comparison failed, not that nothing arrived;
  // claiming "nothing new" there would be a guess presented as a fact.
  const message =
    outcome.news === null
      ? 'Fetched.'
      : (describeFetchNews(outcome.news) ?? 'Fetched: nothing new.');
  store.dispatch({ type: 'notice', notice: { tone: 'info', message } });
  return true;
}

/**
 * Pulls fast-forward only, stashing uncommitted work around it.
 *
 * The one outcome that must never pass in silence is an autostash git could
 * not re-apply (see `autostash.ts`): the pull succeeded, so nothing looks
 * wrong, while the working tree holds conflict markers and the user's changes
 * sit in a stash they were never told about. Reported as a warning naming it.
 */
export async function pullCurrent(store: Store): Promise<PullOutcome | null> {
  const root = currentRoot(store);
  if (root === null) return null;

  let outcome: PullOutcome | null = null;
  const ran = await operate(store, async () => {
    outcome = await pull(root);
  });
  if (!ran) return null;

  if (outcome === 'autostash-conflicted') {
    await rememberKeptAutostash(store, root);
    store.dispatch({
      type: 'notice',
      notice: { tone: 'warning', message: autostashConflictMessage('The pull finished') },
    });
  }
  return outcome;
}

/**
 * Remembers the stash git just kept for a conflicted autostash (see
 * `keptAutostash` in the store). Best effort: failing to read it costs the
 * one-click drop at the end, never the warning or the resolution itself.
 */
async function rememberKeptAutostash(store: Store, root: string): Promise<void> {
  try {
    const oid = await newestStashOid(root);
    if (oid !== null) store.dispatch({ type: 'autostash/kept', oid });
  } catch {
    // The stash list panel still shows the entry; the user can drop it there.
  }
}

/**
 * Ends a conflicted autostash once every file is resolved: puts the changes
 * back as uncommitted work and drops the stash entry that held them.
 */
export async function finishKeptAutostash(
  store: Store,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  const oid = store.getState().keptAutostash;
  if (root === null || oid === null) return false;
  if (store.getState().operation.kind !== null) {
    // A plain `reset` deletes MERGE_HEAD and its kin: finishing here would
    // silently end a merge in progress. The panel is not shown then; this is
    // the second lock on the same door.
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'error',
        message:
          'An operation is in progress, so the autostash was not touched. Finish or abort it first.',
      },
    });
    return false;
  }

  let dropped = false;
  const ran = await operate(store, async () => {
    ({ dropped } = await finishAutostash(root, oid, userConfirmed(confirmationReason)));
  });
  if (!ran) return false;
  store.dispatch({ type: 'autostash/cleared' });
  store.dispatch({
    type: 'notice',
    notice: {
      tone: 'info',
      message: dropped
        ? `Your changes are back as uncommitted work, and the autostash (${oid.slice(0, 10)}) was dropped. Until git prunes it, "git stash apply ${oid.slice(0, 10)}" brings it back.`
        : 'Your changes are back as uncommitted work. The autostash was already gone from the stash list.',
    },
  });
  return true;
}

/**
 * Resolves a conflicted file by keeping one side whole — the way out for a
 * binary, a file that is not UTF-8, or one the line-by-line screen refuses.
 */
export async function resolveConflictWithSide(
  store: Store,
  path: string,
  side: ConflictSideName,
  sidePresent: boolean,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    takeConflictSide(root, path, side, sidePresent, userConfirmed(confirmationReason)),
  );
}

/**
 * The explicit merge-pull for a diverged branch. Follows `mergeRefInto`'s
 * shape: a conflicted stop is reported as a warning next to the conflict
 * banner, not as a failure — git did what the user confirmed, up to the point
 * where only they can decide. Returns the outcome (or `null` for a failure,
 * already reported as a notice) so the toolbar can describe what actually
 * happened instead of a generic "finished".
 */
export async function pullMergeCurrent(
  store: Store,
  confirmationReason: string,
): Promise<PullMergeOutcome | null> {
  const root = currentRoot(store);
  if (root === null) return null;

  let outcome: PullMergeOutcome | null = null;
  const ran = await operate(store, async () => {
    outcome = await pullMerge(root, userConfirmed(confirmationReason));
  });
  if (!ran) return null;

  if (outcome === 'conflicted') {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'warning',
        message:
          'The pull stopped on merge conflicts. Resolve them, then commit the merge — or abort it from the conflict banner.',
      },
    });
  } else if (outcome === 'autostash-conflicted') {
    await rememberKeptAutostash(store, root);
    store.dispatch({
      type: 'notice',
      notice: { tone: 'warning', message: autostashConflictMessage('The pull finished') },
    });
  }
  return outcome;
}

export async function pushCurrent(
  store: Store,
  options: { remote: string; branch: string; setUpstream?: boolean },
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => push(root, options));
}

/**
 * Overwrites a branch on the remote with the local one, under a lease.
 *
 * `expect` is the remote-tracking oid the toolbar had on screen when it asked
 * the question, and the lease is what makes this refusable: if the remote is
 * not still at that oid, git rejects the push and nothing on the server
 * changes. The confirmation is minted from the same sentence the user read,
 * because the git layer refuses a lease push without one (ADR-0016).
 *
 * The push itself moves the local remote-tracking ref, and `operate` re-reads
 * everything afterwards, so the counts on the toolbar describe the branch as
 * it is now rather than the divergence that led here.
 */
export async function forcePushCurrent(
  store: Store,
  options: { remote: string; branch: string; expect: string },
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  const pushed = await operate(store, () =>
    push(
      root,
      {
        remote: options.remote,
        branch: options.branch,
        forceWithLease: { expect: options.expect },
      },
      userConfirmed(confirmationReason),
    ),
  );
  if (pushed) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'info',
        message: `Force-pushed ${options.branch} to ${options.remote}. The commits that were on ${options.remote}/${options.branch} are no longer reachable from that branch.`,
        // The oid was on screen in the question and nowhere else, and the
        // notice is the last moment it exists in the app. The commits are in
        // this repository — the lease only matched because they had been
        // fetched — so the way back is one command, and without this the user
        // would have to find it in a reflog under time pressure.
        undoHint: `git branch recovered-${options.remote}-${options.branch} ${options.expect}`,
      },
    });
  }
  return pushed;
}

/**
 * Checks out a local branch here — taking it from another worktree that has it
 * checked out, if one does (ADR-0068).
 *
 * That worktree is detached at the commit it already had, and the notice says
 * so by path: it is a change to a checkout the user is not looking at, and the
 * one thing it alters there is that commits made in it stop moving the branch.
 */
export async function switchTo(store: Store, name: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  const outcome: { freedFrom: string | null } = { freedFrom: null };
  const ok = await operate(store, async () => {
    outcome.freedFrom = (await switchTakingBranch(root, name)).freedFrom;
  });
  announceTaken(store, name, outcome.freedFrom);
  return ok;
}

/**
 * Says which worktree a switch took its branch from, when it took one.
 *
 * `ok` false is a later step failing after the take — the fast-forward of a
 * remote-chip double click. The notice then keeps that step's error in front
 * and adds the detached worktree to it, so neither fact replaces the other.
 */
function announceTaken(
  store: Store,
  name: string,
  freedFrom: string | null,
  ok = true,
): void {
  if (freedFrom === null) return;
  const taken = `Switched to ${name}. It was checked out in ${freedFrom}, which is now detached at the same commit — nothing there changed on disk. Switch that worktree to a branch before committing in it.`;
  const failure = store.getState().notice;
  store.dispatch({
    type: 'notice',
    notice:
      !ok && failure !== null && failure.tone === 'error'
        ? { tone: 'error', message: `${failure.message}\n\n${taken}` }
        : { tone: 'info', message: taken },
  });
}

/**
 * What a double click on a row that carries only a remote-tracking branch
 * asks for (ADR-0062). Decided by `views/history/remoteSwitch.ts`; run here.
 */
export type RemoteSwitch =
  /** No local branch tracks it yet: create one from it, which records the upstream. */
  | { kind: 'create'; name: string; remoteRef: string }
  /**
   * A local branch already tracks it (or shares its name): switch to it
   * unless it is the checkout, then move it forward to the remote — only
   * forward, so a branch with commits of its own is refused, never merged.
   */
  | { kind: 'forward'; name: string; remoteRef: string; current: boolean };

export async function switchToRemote(
  store: Store,
  target: RemoteSwitch,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  // The full ref, not the short name: a local branch that happens to be called
  // `origin/main` would win the short name's resolution, and the branch moved
  // forward would not be the one the chip showed.
  const rev = `refs/remotes/${target.remoteRef}`;
  if (target.kind === 'create') {
    return operate(store, () => switchNewBranch(root, target.name, rev));
  }
  const outcome: { freedFrom: string | null } = { freedFrom: null };
  const ok = await operate(store, async () => {
    // `git switch` refuses over uncommitted work that the switch would touch,
    // and the fast-forward never runs when it does: the sequence stops at the
    // first refusal, and the working tree is where the user left it.
    if (!target.current) {
      outcome.freedFrom = (await switchTakingBranch(root, target.name)).freedFrom;
    }
    await fastForwardTo(root, target.name, rev);
  });
  // Whatever happened next: once the other worktree was detached, that is a
  // change the user must hear about even if the fast-forward then failed.
  announceTaken(store, target.name, outcome.freedFrom, ok);
  return ok;
}

export async function createAndSwitch(
  store: Store,
  name: string,
  startPoint?: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => switchNewBranch(root, name, startPoint));
}

/**
 * Deletes a branch. Without `force` this reports the unmerged warning instead
 * of deleting, so the UI can ask again with the consequence spelled out.
 */
export async function removeBranch(
  store: Store,
  name: string,
  confirmationReason: string,
  options: { force: boolean } = { force: false },
): Promise<DeleteBranchOutcome | null> {
  const root = currentRoot(store);
  if (root === null) return null;

  let outcome: DeleteBranchOutcome | null = null;
  await operate(store, async () => {
    outcome = await deleteBranch(root, name, userConfirmed(confirmationReason), options);
  });

  if (outcome !== null) {
    const result: DeleteBranchOutcome = outcome;
    if (!result.deleted && result.unmergedWarning !== undefined) {
      store.dispatch({
        type: 'notice',
        notice: { tone: 'warning', message: result.unmergedWarning },
      });
    }
  }
  return outcome;
}

/**
 * Removes a linked worktree. Without `force` this reports uncommitted work
 * instead of removing, so the UI can ask again with the consequence spelled
 * out — the same two steps a branch delete takes.
 *
 * Refused while the folder is open in a tab, checked here at the last moment
 * rather than only when the menu was built: the tab could have been opened
 * while the question was on screen, and its watcher is what turns a remove
 * into half a remove on Windows (see `openRequests.ts`).
 */
export async function removeWorktreeAt(
  store: Store,
  path: string,
  confirmationReason: string,
  options: { force: boolean } = { force: false },
): Promise<RemoveWorktreeOutcome | null> {
  const root = currentRoot(store);
  if (root === null) return null;
  if (isOpenInTab(path)) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'error',
        message: `Nothing was removed: ${path} is open in a tab. Close that tab first.`,
      },
    });
    return null;
  }

  let outcome: RemoveWorktreeOutcome | null = null;
  await operate(store, async () => {
    outcome = await removeWorktree(
      root,
      path,
      userConfirmed(confirmationReason),
      options,
    );
  });

  if (outcome !== null) {
    const result: RemoveWorktreeOutcome = outcome;
    store.dispatch({
      type: 'notice',
      notice: result.removed
        ? { tone: 'info', message: `Removed the worktree at ${path}.` }
        : {
            tone: 'warning',
            message: result.uncommittedWarning ?? `${path} was not removed.`,
          },
    });
  }
  return outcome;
}

/**
 * Deletes a branch on a remote.
 *
 * `undoHint` carries the push that puts it back, built from the oid the panel
 * had on screen. That number is about to stop existing anywhere in the app —
 * the next fetch prunes the remote-tracking ref the row was drawn from — and
 * the commits themselves are still in this repository, so the hint is a real
 * way back rather than a consolation. `null` when the caller could not supply
 * a usable oid; the notice then simply says what happened.
 */
export async function removeRemoteBranch(
  store: Store,
  target: { remote: string; branch: string },
  confirmationReason: string,
  recovery: string | null,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  const deleted = await operate(store, () =>
    deleteRemoteBranch(
      root,
      target.remote,
      target.branch,
      userConfirmed(confirmationReason),
    ),
  );
  if (deleted) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'info',
        message: `Deleted ${target.branch} from ${target.remote}. Anyone who fetches from it will lose that branch name too.`,
        ...(recovery === null ? {} : { undoHint: recovery }),
      },
    });
  }
  return deleted;
}

/**
 * Deletes a tag locally, and says how to put it back.
 *
 * `restore` is the `update-ref` that recreates the tag on the object it named
 * — the whole tag, message and date included, not a lightweight stand-in — and
 * it is offered because it stops being possible once git collects that object.
 * The caller supplies it, because the object id is only knowable before the
 * delete.
 */
export async function removeTag(
  store: Store,
  name: string,
  confirmationReason: string,
  restore: string | null,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  const deleted = await operate(store, () =>
    deleteTag(root, name, userConfirmed(confirmationReason)),
  );
  if (deleted) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'info',
        message: `Deleted tag ${name}. It is still on any remote it was pushed to.`,
        ...(restore === null ? {} : { undoHint: restore }),
      },
    });
  }
  return deleted;
}

/**
 * Whether a remote still has *this* tag — the same object `object` the local
 * one named — for offering its delete there after the local one (the tag
 * analogue of ADR-0066's follow-up question; ADR-0071).
 *
 * The object is compared, not only the name: a local tag goes stale whenever
 * someone moves it upstream (`fetch` never moves a tag that is already here),
 * and offering to delete "the copy origin still has" would then delete
 * somebody else's tag, with a recovery hint that pushes back the stale one.
 *
 * `false` on any failure — offline, no credentials, a remote that is gone —
 * and silently: the local delete already succeeded and said so. The cost is
 * only that the question is not asked; the tag menu still offers the remote
 * delete by hand.
 */
export async function tagStillOnRemote(
  store: Store,
  remote: string,
  name: string,
  object: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  try {
    return (await remoteTagObject(root, remote, name)) === object;
  } catch {
    return false;
  }
}

/**
 * Deletes a tag on a remote.
 *
 * The same shape as {@link removeRemoteBranch}, and the same reason for the
 * recovery command: the push that puts the ref back can only name the object
 * while this repository still has it.
 */
export async function removeRemoteTag(
  store: Store,
  target: { remote: string; tag: string },
  confirmationReason: string,
  recovery: string | null,
): Promise<RemoteTagDeleteOutcome | null> {
  const root = currentRoot(store);
  if (root === null) return null;

  let outcome: RemoteTagDeleteOutcome | null = null;
  await operate(store, async () => {
    outcome = await deleteRemoteTag(
      root,
      target.remote,
      target.tag,
      userConfirmed(confirmationReason),
    );
  });

  if (outcome === 'nothing-there') {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'warning',
        message: `${target.remote} had no tag called ${target.tag}, so nothing was deleted there. It is still here, if that is the one you meant.`,
      },
    });
  } else if (outcome === 'deleted') {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'info',
        // Not "everyone loses it on their next fetch": a plain `git fetch`
        // never removes a tag somebody already has — that needs
        // `--prune-tags`. What stops is anyone getting it from there again.
        message: `Deleted tag ${target.tag} from ${target.remote}. Nobody will get it from there again; copies already fetched stay until someone prunes tags. The command below recreates it from the object this repository has, which may not be the one ${target.remote} had.`,
        ...(recovery === null ? {} : { undoHint: recovery }),
      },
    });
  }
  return outcome;
}

// --- one commit from the history ------------------------------------------

/** Checks a commit out directly, leaving HEAD detached. */
export async function checkoutCommit(store: Store, oid: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => checkoutRevision(root, oid));
}

/**
 * Creates a branch at `oid`, and switches to it unless asked not to.
 *
 * Both routes go through `switch`/`branch` rather than a forced checkout, so a
 * working tree with changes in it is a refusal from git, never an overwrite.
 */
export async function createBranchAt(
  store: Store,
  name: string,
  oid: string,
  options: { checkout: boolean },
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    options.checkout ? switchNewBranch(root, name, oid) : createBranch(root, name, oid),
  );
}

/** Creates a tag at `oid`; annotated when a message is given. */
export async function createTagAt(
  store: Store,
  name: string,
  oid: string,
  options: { message?: string } = {},
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => createTag(root, name, oid, options));
}

/**
 * Publishes a tag that so far exists only here.
 *
 * Separate from creating it, and offered separately, because the two are
 * genuinely different decisions: a tag is often made to mark something locally
 * long before anyone else should see it.
 */
export async function pushTagTo(
  store: Store,
  remote: string,
  tag: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  const pushed = await operate(store, () => pushTag(root, remote, tag));
  if (pushed) {
    store.dispatch({
      type: 'notice',
      notice: { tone: 'info', message: `Pushed tag ${tag} to ${remote}.` },
    });
  }
  return pushed;
}

/** Replays `oid` on top of HEAD as a new commit. */
export async function cherryPickCommit(store: Store, oid: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => cherryPick(root, oid));
}

/** Records a new commit undoing `oid`. */
export async function revertCommitOnHead(store: Store, oid: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => revertCommit(root, oid));
}

/**
 * Replays `branch` onto `oid`.
 *
 * `branch` is the name the menu item showed, and the git layer refuses if HEAD
 * has moved off it since — the confirmation the user gave was about that
 * branch and no other.
 */
/**
 * Replays `branch` onto `oid`, stashing uncommitted work around it.
 *
 * The one outcome that must never pass in silence is an autostash git could not
 * re-apply: the rebase succeeded, so nothing looks wrong, while the working
 * tree holds conflict markers and the user's changes sit in a stash they were
 * never told about. It is reported as a warning naming both.
 */
export async function rebaseBranchOnto(
  store: Store,
  branch: string,
  oid: string,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  let outcome: RebaseOutcome | null = null;
  const ran = await operate(store, async () => {
    outcome = await rebaseOnto(root, branch, oid, userConfirmed(confirmationReason));
  });
  if (!ran) return false;

  if (outcome === 'autostash-conflicted') {
    await rememberKeptAutostash(store, root);
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'warning',
        message: autostashConflictMessage(`${branch} was rebased`),
      },
    });
  }
  return true;
}

/**
 * Merges `ref` into `branch`.
 *
 * `label` is what the user called the thing being merged — a branch name, or a
 * short sha for a commit that carries no ref — and it is only ever used in the
 * sentence that reports what happened.
 *
 * A conflicted merge is reported as news, not as an error: git stopped where it
 * always stops, the repository is mid-merge, and the conflict panel that
 * appears underneath this notice is where the job gets finished. Calling that a
 * failure would contradict the banner sitting next to it.
 */
export async function mergeRefInto(
  store: Store,
  branch: string,
  ref: string,
  label: string,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  let outcome: MergeOutcome | null = null;
  const ran = await operate(store, async () => {
    outcome = await mergeInto(root, branch, ref, userConfirmed(confirmationReason));
  });
  if (!ran) return false;

  store.dispatch({
    type: 'notice',
    notice:
      outcome === 'conflicted'
        ? {
            tone: 'warning',
            message: `Merging ${label} into ${branch} stopped on conflicts. Resolve them, then commit the merge — or abort it from the conflict banner.`,
          }
        : { tone: 'info', message: `Merged ${label} into ${branch}.` },
  });
  return true;
}

/** Moves `branch` to `oid`. Same guard, same reason. */
export async function resetBranchTo(
  store: Store,
  branch: string,
  oid: string,
  mode: ResetMode,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    resetTo(root, branch, oid, mode, userConfirmed(confirmationReason)),
  );
}

export async function restoreStash(
  store: Store,
  entry: { ref: string; oid: string },
  options: { pop: boolean },
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () =>
    applyStash(root, entry, options, userConfirmed(confirmationReason)),
  );
}

/**
 * Puts the tracked working tree aside as a stash entry.
 *
 * The caller passes the words the user actually saw, because that string is
 * what the runner's confirmation gate records — see `git/confirm.ts`.
 */
export async function stashAll(
  store: Store,
  options: { message?: string },
  confirmationReason: string,
): Promise<boolean> {
  const repo = currentRepo(store);
  if (repo === null) return false;
  return operate(store, async () => {
    // Read again here rather than trusting the menu that offered this. A merge,
    // rebase or cherry-pick keeps its state in the working tree, and `git stash`
    // takes that state with it — a rebase then reports success while the commit
    // it was replaying is gone from the branch. The UI disables the item
    // (`stashRefusalReason`); this is the check that does not depend on the UI
    // being right, and on a status that may be seconds old.
    const operation = await readOperation(repo.root, repo.gitDir);
    if (operation.kind !== null) {
      throw new GitError(
        'command-failed',
        `A ${operation.kind} is in progress. Stashing now would take its state with the working tree, and the commit being replayed would be lost. Finish or abort it first.`,
        { args: ['stash', 'push'] },
      );
    }
    await stashWorkingTree(repo.root, options, userConfirmed(confirmationReason));
  });
}

export async function removeStash(
  store: Store,
  entry: { ref: string; oid: string },
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => dropStash(root, entry, userConfirmed(confirmationReason)));
}

// --- external tools --------------------------------------------------------

/**
 * Opens a repository file in the user's editor.
 *
 * Failure is reported as a notice rather than thrown: the editor not starting
 * is a configuration problem, not a reason to break the panel the user clicked
 * from.
 */
export async function openInEditor(store: Store, path: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  const target = editorLaunch(store.getState().config.editorCommand, path);
  if (target === null) {
    store.dispatch({
      type: 'notice',
      notice: {
        tone: 'warning',
        message: 'No editor is configured. Set one in Settings to open files from here.',
      },
    });
    return false;
  }

  try {
    await launch(target, root);
    return true;
  } catch (error) {
    report(store, error);
    return false;
  }
}

/** Hands one conflicted file to `git mergetool`. */
export async function openMergetool(store: Store, path: string): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;

  try {
    await launch(mergetoolLaunch(store.getState().config.mergetool, path), root);
    return true;
  } catch (error) {
    report(store, error);
    return false;
  }
}

/**
 * Aborts a merge in progress, returning the tree to its pre-merge state.
 *
 * Destructive: it throws away conflict resolutions made so far, so the caller
 * passes the text the user agreed to.
 */
export async function abortMergeInProgress(
  store: Store,
  confirmationReason: string,
): Promise<boolean> {
  const root = currentRoot(store);
  if (root === null) return false;
  return operate(store, () => abortMerge(root, userConfirmed(confirmationReason)));
}

/**
 * Opens a working-tree file in the in-app editor.
 *
 * Errors are thrown rather than turned into a notice: the editor has to say
 * different things for "this file is binary" and "this file is gone", and the
 * shell's notice bar is one line for the whole window.
 */
export async function openFileForEdit(store: Store, path: string): Promise<OpenFile> {
  const root = currentRoot(store);
  if (root === null) {
    throw new FileError('not-found', 'No repository is open.');
  }
  return openWorktreeFile(root, path);
}

/**
 * Writes an edited file back to the working tree.
 *
 * `busy` is held for the write and the refresh that follows, for the same
 * reason staging does: a second save queued against a stamp that is already
 * stale would be refused, and the controls should not invite it. The panels are
 * re-read whether or not the write succeeded — on a refusal the file on disk is
 * exactly what the user needs to see.
 */
export async function saveEditedFile(
  store: Store,
  file: OpenFile,
  contents: string,
): Promise<OpenFile> {
  const root = currentRoot(store);
  if (root === null) {
    throw new FileError('write-failed', 'No repository is open.');
  }

  store.dispatch({ type: 'busy', busy: true });
  try {
    return await saveWorktreeFile(root, file, contents);
  } finally {
    await Promise.all([refreshStatus(store), refreshDiff(store)]);
    store.dispatch({ type: 'busy', busy: false });
  }
}
