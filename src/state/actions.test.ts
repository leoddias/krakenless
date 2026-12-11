import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeRepo,
  fetchRemote,
  forcePushCurrent,
  removeRemoteBranch,
  pullCurrent,
  finishKeptAutostash,
  resolveConflictWithSide,
  removeBranch,
  removeRemoteTag,
  removeStash,
  removeTag,
  tagStillOnRemote,
  removeWorktreeAt,
  resolveConflict,
  rewordHeadCommit,
  switchTo,
  switchToRemote,
  commitStaged,
  discard,
  forgetRepo,
  openRepo,
  refreshDiff,
  selectCommit,
  stage,
  stageHunks,
  undoDiscard,
  undoDiscards,
  unstage,
} from './actions';
import { createStore, isBusy } from './store';
import { defaultConfig } from '../config/schema';
import { GitError } from '../git/errors';
import { publishOpenRoots, resetOpenRequests } from './openRequests';

const openRepository = vi.hoisted(() => vi.fn());
const getStatus = vi.hoisted(() => vi.fn());
const readLog = vi.hoisted(() => vi.fn());
const getWorktreeDiff = vi.hoisted(() => vi.fn());
const getStagedDiff = vi.hoisted(() => vi.fn());
const getCommitDiff = vi.hoisted(() => vi.fn());
const saveConfig = vi.hoisted(() => vi.fn());
const stagePaths = vi.hoisted(() => vi.fn());
const unstagePaths = vi.hoisted(() => vi.fn());
const applyHunks = vi.hoisted(() => vi.fn());
const commit = vi.hoisted(() => vi.fn());
const rewordHead = vi.hoisted(() => vi.fn());
const discardPaths = vi.hoisted(() => vi.fn());
const discardHunks = vi.hoisted(() => vi.fn());
const openWorktreeFile = vi.hoisted(() => vi.fn());
const saveWorktreeFile = vi.hoisted(() => vi.fn());
const stampWorktreeFile = vi.hoisted(() => vi.fn());
const writeWorktreeFile = vi.hoisted(() => vi.fn());
const restoreFromBackup = vi.hoisted(() => vi.fn());
const listBranches = vi.hoisted(() => vi.fn());
const listStashes = vi.hoisted(() => vi.fn());
const listTags = vi.hoisted(() => vi.fn());
const deleteTagFn = vi.hoisted(() => vi.fn());
const remoteTagObjectFn = vi.hoisted(() => vi.fn());
const deleteRemoteTagFn = vi.hoisted(() => vi.fn());
const fetchRemoteFn = vi.hoisted(() => vi.fn());
const readRefSnapshot = vi.hoisted(() => vi.fn());
const pullFn = vi.hoisted(() => vi.fn());
const pushFn = vi.hoisted(() => vi.fn());
const switchBranch = vi.hoisted(() => vi.fn());
const switchTakingBranch = vi.hoisted(() => vi.fn());
const switchNewBranch = vi.hoisted(() => vi.fn());
const fastForwardTo = vi.hoisted(() => vi.fn());
const deleteBranch = vi.hoisted(() => vi.fn());
const deleteRemoteBranchFn = vi.hoisted(() => vi.fn());
const applyStash = vi.hoisted(() => vi.fn());
const dropStash = vi.hoisted(() => vi.fn());
const newestStashOid = vi.hoisted(() => vi.fn());
const finishAutostash = vi.hoisted(() => vi.fn());
const takeConflictSide = vi.hoisted(() => vi.fn());
const assertStillConflicted = vi.hoisted(() => vi.fn());
const removeWorktree = vi.hoisted(() => vi.fn());

vi.mock('../git/repository', () => ({ openRepository }));
vi.mock('../git/status', () => ({ getStatus }));
vi.mock('../git/log', () => ({ readLog }));
vi.mock('../git/diff', () => ({ getWorktreeDiff, getStagedDiff, getCommitDiff }));
vi.mock('../config/store', () => ({ saveConfig }));
vi.mock('../git/worktrees', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../git/worktrees')>()),
  removeWorktree,
  switchTakingBranch,
}));
vi.mock('../git/commits', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../git/commits')>()),
  fastForwardTo,
}));

vi.mock('../git/refs', () => ({
  listBranches,
  listStashes,
  listTags,
  deleteTag: deleteTagFn,
  remoteTagObject: remoteTagObjectFn,
  deleteRemoteTag: deleteRemoteTagFn,
  fetch: fetchRemoteFn,
  readRefSnapshot,
  pull: pullFn,
  push: pushFn,
  switchBranch,
  switchNewBranch,
  deleteBranch,
  deleteRemoteBranch: deleteRemoteBranchFn,
  applyStash,
  dropStash,
  newestStashOid,
  finishAutostash,
}));
vi.mock('../git/conflict', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../git/conflict')>()),
  takeConflictSide,
  assertStillConflicted,
}));
vi.mock('../git/stage', () => ({
  stagePaths,
  unstagePaths,
  applyHunks,
  commit,
  rewordHead,
  discardPaths,
  discardHunks,
  discardHunkRefusal: () => null,
}));
vi.mock('../fs/file', () => ({
  openWorktreeFile,
  saveWorktreeFile,
  stampWorktreeFile,
  writeWorktreeFile,
  restoreFromBackup,
  FileError: class extends Error {},
}));

const STASH_OID = 'c0ffee'.padEnd(40, '0');
const REPO = {
  root: 'C:/repos/app',
  gitDir: 'C:/repos/app/.git',
  bare: false,
  empty: false,
};
const STATUS = {
  branch: 'main',
  head: 'abc',
  detached: false,
  ahead: 0,
  behind: 0,
  entries: [],
  hasConflicts: false,
};

function file(path: string) {
  return {
    oldPath: path,
    newPath: path,
    kind: 'modified' as const,
    binary: false,
    conflicted: false,
    side: 'unstaged' as const,
    headerLines: [],
    hunks: [],
  };
}

describe('actions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    openRepository.mockResolvedValue(REPO);
    getStatus.mockResolvedValue(STATUS);
    readLog.mockResolvedValue([]);
    getWorktreeDiff.mockResolvedValue([]);
    getStagedDiff.mockResolvedValue([]);
    getCommitDiff.mockResolvedValue([]);
    saveConfig.mockResolvedValue(undefined);
    stagePaths.mockResolvedValue(undefined);
    unstagePaths.mockResolvedValue(undefined);
    applyHunks.mockResolvedValue(undefined);
    commit.mockResolvedValue(undefined);
    listBranches.mockResolvedValue([]);
    listStashes.mockResolvedValue([]);
    fetchRemoteFn.mockResolvedValue({
      stdout: '',
      stderr: '',
      code: 0,
      timedOut: false,
      stdoutLossy: false,
    });
    pullFn.mockResolvedValue(undefined);
    pushFn.mockResolvedValue(undefined);
    switchBranch.mockResolvedValue(undefined);
    switchTakingBranch.mockResolvedValue({ freedFrom: null });
    switchNewBranch.mockResolvedValue(undefined);
    deleteBranch.mockResolvedValue({ deleted: true });
    applyStash.mockResolvedValue(undefined);
    dropStash.mockResolvedValue(undefined);
    discardPaths.mockResolvedValue({
      discarded: true,
      backups: [{ path: 'a.txt', blobOid: 'c'.repeat(40) }],
      restoredFromIndex: [],
    });
  });

  it('opens a repository and loads every panel', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const state = store.getState();
    expect(state.repo).toEqual({ state: 'ready', value: REPO });
    expect(state.status.state).toBe('ready');
    expect(state.commits.state).toBe('ready');
    // The working tree is the default selection: leaving the diff idle would
    // read as "this repository has no changes".
    expect(state.diff.state).toBe('ready');
    expect(state.branches.state).toBe('ready');
    expect(state.stashes.state).toBe('ready');
    expect(getStatus).toHaveBeenCalledWith(REPO.root);
  });

  it('records the repository in the recent list under its real root', async () => {
    // The user may pick a subdirectory; the recent entry must be the root git
    // reported, not what was clicked.
    const store = createStore();
    await openRepo(store, 'C:/repos/app/src');

    expect(store.getState().config.recentRepos[0]?.path).toBe(REPO.root);
    expect(saveConfig).toHaveBeenCalledTimes(1);
  });

  it('keeps the repository open when saving the recent list fails', async () => {
    saveConfig.mockRejectedValue(new Error('disk full'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    expect(store.getState().repo.state).toBe('ready');
  });

  it('surfaces the git error kind when opening fails', async () => {
    openRepository.mockRejectedValue(
      new GitError('not-a-repository', 'Not a git repository'),
    );
    const store = createStore();
    await openRepo(store, 'C:/tmp');

    expect(store.getState().repo).toEqual({
      state: 'error',
      message: 'Not a git repository',
      kind: 'not-a-repository',
    });
    expect(getStatus).not.toHaveBeenCalled();
  });

  it('reports a failing status without losing the open repository', async () => {
    getStatus.mockRejectedValue(new GitError('timeout', 'git status timed out'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    expect(store.getState().repo.state).toBe('ready');
    expect(store.getState().status).toMatchObject({ state: 'error', kind: 'timeout' });
  });

  it('loads the working-tree diff when nothing is selected', async () => {
    getWorktreeDiff.mockResolvedValue([file('a.txt')]);
    getStagedDiff.mockResolvedValue([file('b.txt')]);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await refreshDiff(store);

    const diff = store.getState().diff;
    expect(diff.state).toBe('ready');
    expect(diff.state === 'ready' && diff.value.map((f) => f.newPath)).toEqual([
      'a.txt',
      'b.txt',
    ]);
    expect(getCommitDiff).not.toHaveBeenCalled();
  });

  it('loads a commit diff when a commit is selected', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await selectCommit(store, '9f1c2ab');

    expect(getCommitDiff).toHaveBeenCalledWith(REPO.root, '9f1c2ab');
    expect(store.getState().selection.commitOid).toBe('9f1c2ab');
  });

  it('serves a revisited commit from cache instead of re-running git', async () => {
    // The user's freeze report: a huge commit diff, clicked away from and
    // back, was fetched, transferred and parsed all over again. A commit's
    // diff is immutable, so the second visit must cost nothing.
    getCommitDiff.mockResolvedValue([file('big.lock')]);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await selectCommit(store, '9f1c2ab');
    await selectCommit(store, 'other01');
    await selectCommit(store, '9f1c2ab');

    const commitReads = getCommitDiff.mock.calls.filter((call) => call[1] === '9f1c2ab');
    expect(commitReads.length).toBe(1);
    const diff = store.getState().diff;
    expect(diff.state === 'ready' && diff.value.map((f) => f.newPath)).toEqual([
      'big.lock',
    ]);
  });

  it('never caches the working-tree diff, which is mutable', async () => {
    getWorktreeDiff.mockResolvedValue([file('a.txt')]);
    getStagedDiff.mockResolvedValue([]);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    getWorktreeDiff.mockClear();

    await selectCommit(store, null);
    await selectCommit(store, null);

    expect(getWorktreeDiff.mock.calls.length).toBe(2);
  });

  it('drops the diff cache when a repository is opened', async () => {
    getCommitDiff.mockResolvedValue([file('a.txt')]);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await selectCommit(store, '9f1c2ab');
    getCommitDiff.mockClear();

    await openRepo(store, 'C:/repos/app');
    await selectCommit(store, '9f1c2ab');

    expect(getCommitDiff).toHaveBeenCalledTimes(1);
  });

  it('re-reads the status when the working tree is selected', async () => {
    // The status and the diff are two commands answering one question. Reading
    // only the diff is how the working-tree panel ends up saying "clean" beside
    // a diff that lists a modified file.
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    getStatus.mockClear();

    await selectCommit(store, null);

    expect(getStatus).toHaveBeenCalledWith(REPO.root);
    expect(getWorktreeDiff).toHaveBeenCalled();
  });

  it('does not re-read the status for a commit, which cannot have changed', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    getStatus.mockClear();

    await selectCommit(store, '9f1c2ab');

    expect(getStatus).not.toHaveBeenCalled();
  });

  it('does nothing when no repository is open', async () => {
    const store = createStore();
    await refreshDiff(store);
    expect(getWorktreeDiff).not.toHaveBeenCalled();
    expect(store.getState().diff.state).toBe('idle');
  });

  it('reports an undecodable diff instead of showing a mangled one', async () => {
    getWorktreeDiff.mockRejectedValue(
      new GitError('undecodable-output', 'not valid UTF-8'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await refreshDiff(store);

    expect(store.getState().diff).toMatchObject({
      state: 'error',
      kind: 'undecodable-output',
    });
  });

  it('forgets a recent repository', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await forgetRepo(store, REPO.root);
    expect(store.getState().config.recentRepos).toEqual([]);
  });

  it('closing keeps the config and clears the repository', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    closeRepo(store);

    expect(store.getState().repo.state).toBe('idle');
    expect(store.getState().config.recentRepos).toHaveLength(1);
  });

  it('stages paths and refreshes what the change affects', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    getStatus.mockClear();

    await stage(store, ['a.txt']);

    expect(stagePaths).toHaveBeenCalledWith(REPO.root, ['a.txt']);
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(isBusy(store.getState())).toBe(false);
  });

  it('ignores an empty selection instead of staging everything', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    await stage(store, []);
    await unstage(store, []);
    expect(stagePaths).not.toHaveBeenCalled();
    expect(unstagePaths).not.toHaveBeenCalled();
  });

  it('marks the app busy while a write is in flight', async () => {
    let release: () => void = () => {};
    stagePaths.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const pending = stage(store, ['a.txt']);
    expect(isBusy(store.getState())).toBe(true);
    release();
    await pending;
    expect(isBusy(store.getState())).toBe(false);
  });

  it('clears busy even when the git command fails', async () => {
    stagePaths.mockRejectedValue(new GitError('command-failed', 'nope'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(stage(store, ['a.txt'])).rejects.toThrow();
    expect(isBusy(store.getState())).toBe(false);
  });

  it('passes hunk selections through to the patch path', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const target = file('a.txt');

    await stageHunks(
      store,
      target,
      [{ header: '@@', oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [] }],
      {
        reverse: false,
      },
    );

    expect(applyHunks).toHaveBeenCalledWith(REPO.root, target, expect.any(Array), {
      reverse: false,
    });
  });

  it('says nothing was discarded when no path had changes', async () => {
    // Claiming success over an unchanged path would promise a backup that
    // was never taken.
    listBranches.mockResolvedValue([]);
    listStashes.mockResolvedValue([]);
    fetchRemoteFn.mockResolvedValue({
      stdout: '',
      stderr: '',
      code: 0,
      timedOut: false,
      stdoutLossy: false,
    });
    pullFn.mockResolvedValue(undefined);
    pushFn.mockResolvedValue(undefined);
    switchBranch.mockResolvedValue(undefined);
    switchTakingBranch.mockResolvedValue({ freedFrom: null });
    switchNewBranch.mockResolvedValue(undefined);
    deleteBranch.mockResolvedValue({ deleted: true });
    applyStash.mockResolvedValue(undefined);
    dropStash.mockResolvedValue(undefined);
    discardPaths.mockResolvedValue({
      discarded: false,
      backups: [],
      restoredFromIndex: [],
    });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await discard(store, ['a.txt'], 'Discard changes to a.txt?');

    expect(store.getState().notice).toMatchObject({ tone: 'warning' });
    expect(store.getState().notice?.undoHint).toBeUndefined();
  });

  it('reads as much history as the settings ask for', async () => {
    const store = createStore();
    store.dispatch({
      type: 'config/loaded',
      config: { ...defaultConfig(), historyLimit: 2_000 },
    });
    readLog.mockClear();
    await openRepo(store, 'C:/repos/app');

    // The constant is only what a fresh config starts at; a repository someone
    // reads far back in is exactly the one where that default is wrong.
    expect(readLog).toHaveBeenCalledWith(
      REPO.root,
      expect.objectContaining({ limit: 2_000 }),
    );
  });

  it('refreshes the history after committing', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    readLog.mockClear();

    await commitStaged(store, { message: 'feat: thing' });

    expect(commit).toHaveBeenCalledWith(REPO.root, { message: 'feat: thing' });
    expect(readLog).toHaveBeenCalled();
  });

  it('forgets a kept autostash once its changes are committed', async () => {
    // "Git staged your changes" stops being true the moment they are history.
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'autostash/kept', oid: STASH_OID });

    await commitStaged(store, { message: 'feat: thing' });

    expect(store.getState().keptAutostash).toBeNull();
  });

  it('reports a failed pull as a notice instead of throwing at the view', async () => {
    pullFn.mockRejectedValue(
      new GitError('command-failed', 'Your branch and its upstream have diverged.'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(pullCurrent(store)).resolves.toBeNull();
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice?.message).toContain('diverged');
  });

  it('refreshes everything after a fetch, including branches and stashes', async () => {
    readRefSnapshot.mockResolvedValue(new Map());
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    listBranches.mockClear();
    listStashes.mockClear();

    await expect(fetchRemote(store)).resolves.toBe(true);

    expect(fetchRemoteFn).toHaveBeenCalledWith(REPO.root, { prune: true });
    expect(listBranches).toHaveBeenCalled();
    expect(listStashes).toHaveBeenCalled();
    expect(isBusy(store.getState())).toBe(false);
  });

  it('says what a fetch brought back, tags included', async () => {
    // Without this the button is indistinguishable from a broken one: nothing
    // on screen moves when the news is a tag.
    readRefSnapshot
      .mockResolvedValueOnce(new Map())
      .mockResolvedValueOnce(new Map([['refs/tags/v1.0', 'a'.repeat(40)]]));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(fetchRemote(store)).resolves.toBe(true);
    expect(store.getState().notice).toMatchObject({
      tone: 'info',
      message: 'Fetched: 1 new tag (v1.0).',
    });
  });

  it('says so plainly when a fetch brought nothing', async () => {
    const same = new Map([['refs/remotes/origin/main', 'b'.repeat(40)]]);
    readRefSnapshot.mockResolvedValue(same);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(fetchRemote(store)).resolves.toBe(true);
    expect(store.getState().notice?.message).toBe('Fetched: nothing new.');
  });

  it('reports a failed fetch as the error it is, with no success line over it', async () => {
    readRefSnapshot.mockResolvedValue(new Map());
    fetchRemoteFn.mockRejectedValue(
      new GitError('command-failed', 'Could not resolve host'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(fetchRemote(store)).resolves.toBe(false);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  it('says which worktree a switch took the branch from', async () => {
    switchTakingBranch.mockResolvedValue({
      freedFrom: 'C:/repos/app/.claude/worktrees/main-fix',
    });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(switchTo(store, 'main')).resolves.toBe(true);

    expect(switchTakingBranch).toHaveBeenCalledWith('C:/repos/app', 'main');
    expect(store.getState().notice).toMatchObject({ tone: 'info' });
    expect(store.getState().notice?.message).toContain(
      'C:/repos/app/.claude/worktrees/main-fix, which is now detached at the same commit',
    );
  });

  it('says nothing extra when no worktree held the branch', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(switchTo(store, 'topic')).resolves.toBe(true);
    expect(store.getState().notice).toBeNull();
  });

  it('keeps the panels consistent when a branch switch fails', async () => {
    // A failed switch leaves the old branch checked out; the panels must be
    // re-read rather than left showing the branch the user tried to reach.
    switchTakingBranch.mockRejectedValue(new GitError('command-failed', 'local changes'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    getStatus.mockClear();

    await expect(switchTo(store, 'topic')).resolves.toBe(false);
    expect(getStatus).toHaveBeenCalled();
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  describe('rewordHeadCommit', () => {
    const OLD = 'a'.repeat(40);
    const NEW = 'b'.repeat(40);
    const logEntry = (oid: string, head: boolean) => ({
      oid,
      shortOid: oid.slice(0, 7),
      parents: [],
      authorName: 'A',
      authorEmail: 'a@example.com',
      authorDate: '2026-01-01T00:00:00Z',
      subject: 'x',
      body: '',
      refs: head
        ? [
            { kind: 'head', name: 'HEAD' },
            { kind: 'branch', name: 'main' },
          ]
        : [],
    });

    it('rewords with a token carrying the sentence the user read', async () => {
      rewordHead.mockResolvedValue(undefined);
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await expect(
        rewordHeadCommit(store, OLD, 'main', 'fix: typo', 'Rewrite the message'),
      ).resolves.toBe(true);

      expect(rewordHead).toHaveBeenCalledWith(
        'C:/repos/app',
        OLD,
        'main',
        'fix: typo',
        expect.objectContaining({ reason: 'Rewrite the message' }),
      );
    });

    it('moves a selection on the old commit to the new HEAD', async () => {
      rewordHead.mockResolvedValue(undefined);
      readLog.mockResolvedValue([logEntry(OLD, true)]);
      const store = createStore();
      await openRepo(store, 'C:/repos/app');
      await selectCommit(store, OLD, 'refs/heads/main');
      readLog.mockResolvedValue([logEntry(NEW, true)]);

      await rewordHeadCommit(store, OLD, 'main', 'fix: typo', 'Rewrite the message');

      expect(store.getState().selection).toMatchObject({
        commitOid: NEW,
        ref: 'refs/heads/main',
      });
    });

    it('reports a refusal and leaves the selection alone', async () => {
      rewordHead.mockRejectedValue(new GitError('command-failed', 'HEAD moved'));
      readLog.mockResolvedValue([logEntry(OLD, true)]);
      const store = createStore();
      await openRepo(store, 'C:/repos/app');
      await selectCommit(store, OLD);

      await expect(rewordHeadCommit(store, OLD, 'main', 'x', 'Rewrite')).resolves.toBe(
        false,
      );
      expect(store.getState().notice).toMatchObject({ tone: 'error' });
      expect(store.getState().selection.commitOid).toBe(OLD);
    });
  });

  describe('switchToRemote', () => {
    it('creates the local branch from the remote one, which records the upstream', async () => {
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await expect(
        switchToRemote(store, { kind: 'create', name: 'main', remoteRef: 'origin/main' }),
      ).resolves.toBe(true);

      expect(switchNewBranch).toHaveBeenCalledWith(
        'C:/repos/app',
        'main',
        'refs/remotes/origin/main',
      );
      expect(fastForwardTo).not.toHaveBeenCalled();
    });

    it('switches first, then fast-forwards, when the branch is not the checkout', async () => {
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await switchToRemote(store, {
        kind: 'forward',
        name: 'main',
        remoteRef: 'origin/main',
        current: false,
      });

      expect(switchTakingBranch).toHaveBeenCalledWith('C:/repos/app', 'main');
      expect(fastForwardTo).toHaveBeenCalledWith(
        'C:/repos/app',
        'main',
        'refs/remotes/origin/main',
      );
      expect(switchTakingBranch.mock.invocationCallOrder[0]).toBeLessThan(
        fastForwardTo.mock.invocationCallOrder[0] ?? 0,
      );
    });

    it('only fast-forwards when the branch is already checked out', async () => {
      const store = createStore();
      await openRepo(store, 'C:/repos/app');
      switchTakingBranch.mockClear();

      await switchToRemote(store, {
        kind: 'forward',
        name: 'main',
        remoteRef: 'origin/main',
        current: true,
      });

      expect(switchTakingBranch).not.toHaveBeenCalled();
      expect(fastForwardTo).toHaveBeenCalledWith(
        'C:/repos/app',
        'main',
        'refs/remotes/origin/main',
      );
    });

    it('still says the other worktree was detached when the fast-forward then fails', async () => {
      switchTakingBranch.mockResolvedValue({ freedFrom: 'C:/repos/app-fix' });
      fastForwardTo.mockRejectedValue(
        new GitError('command-failed', 'not a fast-forward'),
      );
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await expect(
        switchToRemote(store, {
          kind: 'forward',
          name: 'main',
          remoteRef: 'origin/main',
          current: false,
        }),
      ).resolves.toBe(false);

      const notice = store.getState().notice;
      expect(notice?.tone).toBe('error');
      // Both facts, the failure first.
      expect(notice?.message).toContain('not a fast-forward');
      expect(notice?.message).toContain('C:/repos/app-fix, which is now detached');
    });

    it('stops at a refused switch and never fast-forwards the wrong branch', async () => {
      switchTakingBranch.mockRejectedValue(
        new GitError('command-failed', 'local changes'),
      );
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await expect(
        switchToRemote(store, {
          kind: 'forward',
          name: 'main',
          remoteRef: 'origin/main',
          current: false,
        }),
      ).resolves.toBe(false);

      expect(fastForwardTo).not.toHaveBeenCalled();
      expect(store.getState().notice).toMatchObject({ tone: 'error' });
    });

    it('reports a branch that cannot be fast-forwarded in git\u2019s words', async () => {
      fastForwardTo.mockRejectedValue(
        new GitError('command-failed', 'Not possible to fast-forward, aborting.'),
      );
      const store = createStore();
      await openRepo(store, 'C:/repos/app');

      await expect(
        switchToRemote(store, {
          kind: 'forward',
          name: 'main',
          remoteRef: 'origin/main',
          current: true,
        }),
      ).resolves.toBe(false);
      expect(store.getState().notice).toMatchObject({
        tone: 'error',
        message: expect.stringContaining('Not possible to fast-forward'),
      });
    });
  });

  it('surfaces the unmerged warning instead of deleting', async () => {
    deleteBranch.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'Branch "topic" has commits that are not merged anywhere.',
    });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const outcome = await removeBranch(store, 'topic', 'Delete branch topic?');

    expect(outcome?.deleted).toBe(false);
    expect(store.getState().notice).toMatchObject({ tone: 'warning' });
  });

  it('passes the confirmation the user saw down to the stash drop', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await removeStash(store, { ref: 'stash@{0}', oid: 'abc' }, 'Drop stash@{0}?');

    expect(dropStash).toHaveBeenCalledWith(
      REPO.root,
      { ref: 'stash@{0}', oid: 'abc' },
      expect.objectContaining({ reason: 'Drop stash@{0}?' }),
    );
  });
});

describe('refreshDiff — a stale answer never lands behind a newer selection', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    openRepository.mockResolvedValue(REPO);
    getStatus.mockResolvedValue(STATUS);
    readLog.mockResolvedValue([]);
    getWorktreeDiff.mockResolvedValue([file('worktree.txt')]);
    getStagedDiff.mockResolvedValue([]);
    saveConfig.mockResolvedValue(undefined);
    listBranches.mockResolvedValue([]);
    listStashes.mockResolvedValue([]);
  });

  it('drops a slow commit diff that resolves after the user moved on', async () => {
    // The freeze scenario made this deterministic: a huge commit diff takes
    // seconds, and a click on a cached commit (or the working tree) answers
    // instantly. The late result must not overwrite what the user is looking
    // at — with the wrong side's action buttons attached to it.
    let resolveSlow: (files: unknown) => void = () => {};
    getCommitDiff.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSlow = resolve;
      }),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const slow = selectCommit(store, 'slowoid');
    await selectCommit(store, null);
    resolveSlow([file('huge.lock')]);
    await slow;

    const diff = store.getState().diff;
    expect(diff.state === 'ready' && diff.value.map((f) => f.newPath)).toEqual([
      'worktree.txt',
    ]);
  });

  it('drops a slow worktree diff that resolves after a commit was selected', async () => {
    let resolveSlow: (files: unknown) => void = () => {};
    getCommitDiff.mockResolvedValue([file('committed.txt')]);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    // Armed only now: openRepo runs its own refreshDiff, which must not eat
    // the one slow answer this test is about.
    getWorktreeDiff.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSlow = resolve;
      }),
    );

    const slow = refreshDiff(store);
    await selectCommit(store, '9f1c2ab');
    resolveSlow([file('worktree.txt')]);
    await slow;

    const diff = store.getState().diff;
    expect(diff.state === 'ready' && diff.value.map((f) => f.newPath)).toEqual([
      'committed.txt',
    ]);
  });
});

describe('pullCurrent — the autostash', () => {
  beforeEach(() => {
    newestStashOid.mockReset();
  });

  it('warns when the stashed changes did not come back cleanly', async () => {
    // git exits 0 here. Without this notice the pull reads as a success while
    // the working tree holds conflict markers and the work sits in a stash.
    pullFn.mockResolvedValue('autostash-conflicted');
    newestStashOid.mockResolvedValue(STASH_OID);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(pullCurrent(store)).resolves.toBe('autostash-conflicted');

    expect(store.getState().notice).toMatchObject({ tone: 'warning' });
    expect(store.getState().notice?.message).toMatch(/still in the stash/);
  });

  it('remembers which stash git kept, so the end can drop exactly that one', async () => {
    pullFn.mockResolvedValue('autostash-conflicted');
    newestStashOid.mockResolvedValue(STASH_OID);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await pullCurrent(store);

    expect(newestStashOid).toHaveBeenCalledWith(REPO.root);
    expect(store.getState().keptAutostash).toBe(STASH_OID);
  });

  it('still warns when the kept stash could not be read', async () => {
    pullFn.mockResolvedValue('autostash-conflicted');
    newestStashOid.mockRejectedValue(new GitError('command-failed', 'locked'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(pullCurrent(store)).resolves.toBe('autostash-conflicted');

    expect(store.getState().keptAutostash).toBeNull();
    expect(store.getState().notice).toMatchObject({ tone: 'warning' });
  });

  it('says nothing extra about a pull whose stash came back', async () => {
    pullFn.mockResolvedValue('pulled');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'notice', notice: null });

    await expect(pullCurrent(store)).resolves.toBe('pulled');

    expect(store.getState().notice).toBeNull();
    expect(newestStashOid).not.toHaveBeenCalled();
    expect(store.getState().keptAutostash).toBeNull();
  });
});

describe('finishKeptAutostash', () => {
  beforeEach(() => {
    finishAutostash.mockReset();
  });

  it('finishes with the oid the pull remembered, then forgets it', async () => {
    finishAutostash.mockResolvedValue({ dropped: true });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'autostash/kept', oid: STASH_OID });

    await expect(finishKeptAutostash(store, 'Drop it')).resolves.toBe(true);

    expect(finishAutostash).toHaveBeenCalledWith(REPO.root, STASH_OID, expect.anything());
    expect(store.getState().keptAutostash).toBeNull();
    // The way back is named: the oid outlives the stash entry until git prunes.
    expect(store.getState().notice?.message).toContain(
      `git stash apply ${STASH_OID.slice(0, 10)}`,
    );
  });

  it('keeps remembering when it was refused, so the user can try again', async () => {
    finishAutostash.mockRejectedValue(
      new GitError('command-failed', 'Some files are still conflicted.'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'autostash/kept', oid: STASH_OID });

    await expect(finishKeptAutostash(store, 'Drop it')).resolves.toBe(false);

    expect(store.getState().keptAutostash).toBe(STASH_OID);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  it('refuses while an operation is in progress: a reset would end a merge', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'autostash/kept', oid: STASH_OID });
    store.dispatch({
      type: 'operation/read',
      operation: { kind: 'merge', commit: null, step: null, steps: null, branch: null },
    });

    await expect(finishKeptAutostash(store, 'Drop it')).resolves.toBe(false);

    expect(finishAutostash).not.toHaveBeenCalled();
    expect(store.getState().keptAutostash).toBe(STASH_OID);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  it('does nothing when no autostash is remembered', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(finishKeptAutostash(store, 'Drop it')).resolves.toBe(false);
    expect(finishAutostash).not.toHaveBeenCalled();
  });

  it('forgets it when another repository is opened', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'autostash/kept', oid: STASH_OID });

    await openRepo(store, 'C:/repos/app');

    expect(store.getState().keptAutostash).toBeNull();
  });
});

describe('resolveConflictWithSide', () => {
  beforeEach(() => {
    takeConflictSide.mockReset().mockResolvedValue(undefined);
  });

  it('keeps the side chosen, confirmed with the sentence the user read', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      resolveConflictWithSide(store, 'img.png', 'theirs', true, 'Keep theirs whole'),
    ).resolves.toBe(true);

    expect(takeConflictSide).toHaveBeenCalledWith(
      REPO.root,
      'img.png',
      'theirs',
      true,
      expect.objectContaining({ reason: 'Keep theirs whole' }),
    );
  });

  it('reports a refusal as a notice, not a throw', async () => {
    takeConflictSide.mockRejectedValue(
      new GitError('command-failed', 'does not have their version'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      resolveConflictWithSide(store, 'a', 'theirs', true, 'Keep'),
    ).resolves.toBe(false);
    expect(store.getState().notice?.message).toContain('does not have their version');
  });
});

describe('discard — the backups are the route back', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    openRepository.mockResolvedValue(REPO);
    getStatus.mockResolvedValue(STATUS);
    readLog.mockResolvedValue([]);
    getWorktreeDiff.mockResolvedValue([]);
    getStagedDiff.mockResolvedValue([]);
    saveConfig.mockResolvedValue(undefined);
    listBranches.mockResolvedValue([]);
    listStashes.mockResolvedValue([]);
  });

  it('records every backup before the files are touched, with one stamp per discard', async () => {
    // The hook fires from inside the git layer before its first destructive
    // command; the records must already be in the store by then.
    discardPaths.mockImplementation(
      async (
        _root: string,
        _paths: string[],
        _c: unknown,
        hooks: { onBackedUp?: Function },
      ) => {
        hooks.onBackedUp?.([
          { path: 'a.txt', blobOid: 'a'.repeat(40) },
          { path: 'b.txt', blobOid: 'b'.repeat(40) },
        ]);
        return {
          discarded: true,
          backups: [
            { path: 'a.txt', blobOid: 'a'.repeat(40) },
            { path: 'b.txt', blobOid: 'b'.repeat(40) },
          ],
          restoredFromIndex: [],
        };
      },
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await discard(store, ['a.txt', 'b.txt'], 'Discard changes to 2 files?');

    const discards = store.getState().discards;
    expect(discards.map((entry) => entry.path)).toEqual(['b.txt', 'a.txt']);
    expect(new Set(discards.map((entry) => entry.at)).size).toBe(1);
    expect(store.getState().notice?.message).toMatch(/2 files.*Recent discards/);
    expect(store.getState().notice?.undoHint).toBeUndefined();
  });

  it('keeps the records when the discard fails after backing up', async () => {
    // The clean died halfway: whatever it removed is only in the blobs now.
    discardPaths.mockImplementation(
      async (
        _root: string,
        _paths: string[],
        _c: unknown,
        hooks: { onBackedUp?: Function },
      ) => {
        hooks.onBackedUp?.([{ path: 'a.txt', blobOid: 'a'.repeat(40) }]);
        throw new GitError('command-failed', 'fatal: cannot spawn git');
      },
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(discard(store, ['a.txt'], 'Discard?')).rejects.toThrow(/cannot spawn/);

    expect(store.getState().discards.map((entry) => entry.path)).toEqual(['a.txt']);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(isBusy(store.getState())).toBe(false);
  });

  it('says a deleted file came back from git rather than from a backup', async () => {
    discardPaths.mockResolvedValue({
      discarded: true,
      backups: [],
      restoredFromIndex: ['gone.txt'],
    });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await discard(store, ['gone.txt'], 'Discard?');

    expect(store.getState().discards).toEqual([]);
    expect(store.getState().notice?.message).toMatch(
      /1 deleted file was restored from git/,
    );
  });
});

describe('undoDiscard', () => {
  const BACKUP = {
    path: 'src/a.ts',
    blobOid: 'a'.repeat(40),
    at: '2026-08-31T10:00:00.000Z',
  };

  beforeEach(() => {
    restoreFromBackup.mockReset().mockResolvedValue(undefined);
  });

  async function opened() {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    store.dispatch({ type: 'discard/recorded', backup: BACKUP });
    return store;
  }

  it('writes the blob back through Rust, byte for byte, never a shell redirect', async () => {
    const store = await opened();

    await undoDiscard(store, BACKUP);

    expect(restoreFromBackup).toHaveBeenCalledWith(REPO.root, 'src/a.ts', BACKUP.blobOid);
    expect(store.getState().discards).toEqual([]);
    expect(store.getState().notice?.message).toContain('Restored src/a.ts');
  });

  it('keeps the backup listed when the restore fails', async () => {
    // Dropping the record on a failed restore would throw away the oid that is
    // still the only way back to the discarded work.
    restoreFromBackup.mockRejectedValue(new GitError('command-failed', 'disk full'));
    const store = await opened();

    await undoDiscard(store, BACKUP);

    expect(store.getState().discards).toEqual([BACKUP]);
    expect(store.getState().notice?.tone).toBe('error');
  });

  it('restores a whole discard, attempts every file, and names what did not come back', async () => {
    const second = { ...BACKUP, path: 'src/b.ts', blobOid: 'b'.repeat(40) };
    restoreFromBackup.mockImplementation(async (_root: string, path: string) => {
      if (path === 'src/a.ts') throw new GitError('command-failed', 'locked');
    });
    const store = await opened();
    store.dispatch({ type: 'discard/recorded', backup: second });

    await undoDiscards(store, [BACKUP, second]);

    expect(restoreFromBackup).toHaveBeenCalledTimes(2);
    expect(store.getState().discards).toEqual([BACKUP]);
    expect(store.getState().notice?.tone).toBe('error');
    expect(store.getState().notice?.message).toMatch(/Restored 1 of 2.*src\/a\.ts/);
  });
});

describe('forcePushCurrent — the lease and the way back', () => {
  const EXPECT = 'c'.repeat(40);

  it('leases against the oid it was given, under a confirmation', async () => {
    pushFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      forcePushCurrent(
        store,
        { remote: 'origin', branch: 'main', expect: EXPECT },
        'Replace origin/main with your main, dropping 2 commits…',
      ),
    ).resolves.toBe(true);

    const [, options, confirmation] = pushFn.mock.calls[0] ?? [];
    expect(options).toEqual({
      remote: 'origin',
      branch: 'main',
      forceWithLease: { expect: EXPECT },
    });
    // The git layer refuses a lease push without one of these, and it is
    // minted from the sentence the user read — not from a fixed string.
    expect(confirmation).toBeDefined();
  });

  it('keeps the oid on screen as the way back to the dropped commits', async () => {
    // The oid existed in the confirmation dialog and nowhere else, and the
    // dialog is gone. The commits are still in this repository — the lease
    // only matched because they had been fetched.
    pushFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await forcePushCurrent(
      store,
      { remote: 'origin', branch: 'main', expect: EXPECT },
      'reason',
    );

    expect(store.getState().notice).toMatchObject({ tone: 'info' });
    expect(store.getState().notice?.undoHint).toBe(
      `git branch recovered-origin-main ${EXPECT}`,
    );
  });

  it('claims nothing when git refused the push', async () => {
    // The refusal is the good case for a lease, and it must not arrive as a
    // notice saying commits were dropped.
    pushFn.mockRejectedValue(new GitError('stale-info', 'the remote moved'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      forcePushCurrent(
        store,
        { remote: 'origin', branch: 'main', expect: EXPECT },
        'reason',
      ),
    ).resolves.toBe(false);

    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice?.message).toMatch(/moved/);
  });
});

describe('removeRemoteBranch — the name goes, the way back is kept', () => {
  const TARGET = { remote: 'origin', branch: 'feat/x' };

  it('deletes under a confirmation and keeps the push that puts it back', async () => {
    deleteRemoteBranchFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const recovery = `git push origin ${'e'.repeat(40)}:refs/heads/feat/x`;

    await expect(
      removeRemoteBranch(store, TARGET, 'Delete "feat/x" from origin?', recovery),
    ).resolves.toBe(true);

    const [, remote, branch, confirmation] = deleteRemoteBranchFn.mock.calls[0] ?? [];
    expect([remote, branch]).toEqual(['origin', 'feat/x']);
    expect(confirmation).toBeDefined();
    expect(store.getState().notice).toMatchObject({ tone: 'info' });
    // The oid is about to stop existing anywhere in the app: the refresh that
    // follows prunes the remote-tracking ref the row was drawn from.
    expect(store.getState().notice?.undoHint).toBe(recovery);
  });

  it('says what happened even when no recovery command could be built', async () => {
    deleteRemoteBranchFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await removeRemoteBranch(store, TARGET, 'reason', null);

    expect(store.getState().notice?.message).toMatch(/Deleted feat\/x from origin/);
    expect(store.getState().notice?.undoHint).toBeUndefined();
  });

  it('claims nothing when the remote refused', async () => {
    // A protected branch, a server-side hook, no permission — all ordinary,
    // and none of them may arrive as "deleted".
    deleteRemoteBranchFn.mockRejectedValue(
      new GitError('command-failed', 'remote: refusing to delete the current branch'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(removeRemoteBranch(store, TARGET, 'reason', null)).resolves.toBe(false);

    expect(store.getState().notice).toMatchObject({ tone: 'error' });
    expect(store.getState().notice?.message).toMatch(/refusing to delete/);
  });
});

describe('removeWorktreeAt — the folder goes, never under an open tab', () => {
  const WIKI = 'C:/repos/app-wiki';

  beforeEach(() => {
    resetOpenRequests();
    removeWorktree.mockReset();
  });

  it('removes under the confirmation the user saw, and says so', async () => {
    removeWorktree.mockResolvedValue({ removed: true });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const outcome = await removeWorktreeAt(store, WIKI, 'Remove the worktree?');

    expect(outcome).toEqual({ removed: true });
    expect(removeWorktree).toHaveBeenCalledWith(
      REPO.root,
      WIKI,
      expect.objectContaining({ reason: 'Remove the worktree?' }),
      { force: false },
    );
    expect(store.getState().notice).toMatchObject({ tone: 'info' });
  });

  it('surfaces the uncommitted warning instead of removing', async () => {
    removeWorktree.mockResolvedValue({
      removed: false,
      uncommittedWarning: 'The worktree has changes that are not committed.',
    });
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    const outcome = await removeWorktreeAt(store, WIKI, 'Remove the worktree?');

    expect(outcome?.removed).toBe(false);
    expect(store.getState().notice).toMatchObject({
      tone: 'warning',
      message: expect.stringContaining('not committed'),
    });
  });

  it('touches nothing while a tab has a folder inside it open', async () => {
    // A repository cloned into the worktree goes with it, and its tab's
    // watcher holds the folder just the same.
    publishOpenRoots(['C:/repos/app-wiki/vendor/lib']);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      removeWorktreeAt(store, WIKI, 'Remove the worktree?'),
    ).resolves.toBeNull();
    expect(removeWorktree).not.toHaveBeenCalled();
  });

  it('is not fooled by a sibling folder sharing the prefix', async () => {
    removeWorktree.mockResolvedValue({ removed: true });
    publishOpenRoots(['C:/repos/app-wiki-old']);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await removeWorktreeAt(store, WIKI, 'Remove the worktree?');
    expect(removeWorktree).toHaveBeenCalledTimes(1);
  });

  it('touches nothing while a tab has the folder open', async () => {
    // Its watcher holds the directory on Windows: git would delete the files
    // and then fail on the folder.
    publishOpenRoots(['C:/repos/app', 'c:\\repos\\APP-WIKI']);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      removeWorktreeAt(store, WIKI, 'Remove the worktree?'),
    ).resolves.toBeNull();

    expect(removeWorktree).not.toHaveBeenCalled();
    expect(store.getState().notice).toMatchObject({
      tone: 'error',
      message: expect.stringContaining('open in a tab'),
    });
  });
});

describe('removeTag — the name goes, the way back is kept', () => {
  const V1 = {
    name: 'v1.0',
    oid: 'a'.repeat(40),
    object: 'b'.repeat(40),
    annotated: true,
    date: '2026-09-19T10:00:00+00:00',
    subject: 'ship it',
  };

  it('deletes under a confirmation and keeps the command that restores it', async () => {
    deleteTagFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const restore = `git update-ref refs/tags/v1.0 ${V1.object}`;

    await expect(removeTag(store, 'v1.0', 'Delete tag "v1.0"?', restore)).resolves.toBe(
      true,
    );

    const [, name, confirmation] = deleteTagFn.mock.calls[0] ?? [];
    expect(name).toBe('v1.0');
    expect(confirmation).toBeDefined();
    expect(store.getState().notice).toMatchObject({ tone: 'info' });
    expect(store.getState().notice?.undoHint).toBe(restore);
  });

  it('says the tag is still on the remote, because deleting here does not touch it', async () => {
    deleteTagFn.mockResolvedValue(undefined);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await removeTag(store, 'v1.0', 'reason', null);

    expect(store.getState().notice?.message).toMatch(/still on any remote/);
    expect(store.getState().notice?.undoHint).toBeUndefined();
  });

  it('claims nothing when git refused', async () => {
    deleteTagFn.mockRejectedValue(
      new GitError('command-failed', "error: tag 'v1.0' not found."),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(removeTag(store, 'v1.0', 'reason', null)).resolves.toBe(false);
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });
});

describe('tagStillOnRemote — whether to offer the remote delete too', () => {
  const OBJECT = 'b'.repeat(40);

  it('is true when the remote has the same object under the tag', async () => {
    remoteTagObjectFn.mockResolvedValue(OBJECT);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(tagStillOnRemote(store, 'origin', 'v1.0', OBJECT)).resolves.toBe(true);
    expect(remoteTagObjectFn).toHaveBeenLastCalledWith('C:/repos/app', 'origin', 'v1.0');
  });

  it('is false when the remote has a different tag under that name', async () => {
    // Somebody moved it upstream; offering the delete would take *their* tag.
    remoteTagObjectFn.mockResolvedValue('c'.repeat(40));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(tagStillOnRemote(store, 'origin', 'v1.0', OBJECT)).resolves.toBe(false);
  });

  it('is false when the remote has no such tag', async () => {
    remoteTagObjectFn.mockResolvedValue(null);
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(tagStillOnRemote(store, 'origin', 'v1.0', OBJECT)).resolves.toBe(false);
  });

  it('is false, and raises no error, when the remote cannot be reached', async () => {
    remoteTagObjectFn.mockRejectedValue(new GitError('command-failed', 'could not read'));
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const before = store.getState().notice;

    await expect(tagStillOnRemote(store, 'origin', 'v1.0', OBJECT)).resolves.toBe(false);
    expect(store.getState().notice).toBe(before);
  });

  it('is false with no repository open', async () => {
    remoteTagObjectFn.mockClear();
    await expect(tagStillOnRemote(createStore(), 'origin', 'v1.0', OBJECT)).resolves.toBe(
      false,
    );
    expect(remoteTagObjectFn).not.toHaveBeenCalled();
  });
});

describe('removeRemoteTag — it goes for everyone who fetches', () => {
  const TARGET = { remote: 'origin', tag: 'v1.0' };

  it('deletes under a confirmation and keeps the push that puts it back', async () => {
    deleteRemoteTagFn.mockResolvedValue('deleted');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const recovery = `git push origin ${'b'.repeat(40)}:refs/tags/v1.0`;

    await expect(
      removeRemoteTag(store, TARGET, 'Delete tag "v1.0" from origin?', recovery),
    ).resolves.toBe('deleted');

    const [, remote, tag, confirmation] = deleteRemoteTagFn.mock.calls[0] ?? [];
    expect([remote, tag]).toEqual(['origin', 'v1.0']);
    expect(confirmation).toBeDefined();
    expect(store.getState().notice?.undoHint).toBe(recovery);
  });

  it('claims nothing when the remote refused', async () => {
    deleteRemoteTagFn.mockRejectedValue(
      new GitError('command-failed', 'remote: refusing to delete a protected tag'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(removeRemoteTag(store, TARGET, 'reason', null)).resolves.toBeNull();
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  it('never calls a no-op a delete', async () => {
    // git exits 0 for a tag the remote never had. Saying "deleted" there tells
    // the user a release tag is gone from the server while it sits right where
    // it was, under the name they meant to type.
    deleteRemoteTagFn.mockResolvedValue('nothing-there');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(removeRemoteTag(store, TARGET, 'reason', 'git push …')).resolves.toBe(
      'nothing-there',
    );

    expect(store.getState().notice).toMatchObject({ tone: 'warning' });
    expect(store.getState().notice?.message).toMatch(/had no tag called v1\.0/);
    // No way back is offered for something that never went away.
    expect(store.getState().notice?.undoHint).toBeUndefined();
  });
});

describe('resolveConflict — write, then stage, and only then', () => {
  beforeEach(() => {
    assertStillConflicted.mockReset().mockResolvedValue(undefined);
    stagePaths.mockReset().mockResolvedValue(undefined);
    openWorktreeFile.mockReset();
    stampWorktreeFile.mockReset();
    writeWorktreeFile.mockReset();
  });

  it('writes over the stamp taken when the resolver opened, then stages', async () => {
    writeWorktreeFile.mockResolvedValue('9-new');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      resolveConflict(store, 'big.surql', 'resolved\n', '3000000-old'),
    ).resolves.toBe(true);

    // Never opened as an editor file: a conflicted file past the editor's size
    // limit, or with mixed endings, must still be resolvable.
    expect(openWorktreeFile).not.toHaveBeenCalled();
    expect(stampWorktreeFile).not.toHaveBeenCalled();
    expect(writeWorktreeFile).toHaveBeenCalledWith(
      REPO.root,
      'big.surql',
      'resolved\n',
      '3000000-old',
    );
    expect(stagePaths).toHaveBeenCalledWith(REPO.root, ['big.surql']);
  });

  it('stamps at save when no stamp was taken at open', async () => {
    stampWorktreeFile.mockResolvedValue('5-now');
    writeWorktreeFile.mockResolvedValue('9-new');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await resolveConflict(store, 'a.txt', 'x\n');

    expect(writeWorktreeFile).toHaveBeenCalledWith(REPO.root, 'a.txt', 'x\n', '5-now');
  });

  it('does not stage when the write was refused', async () => {
    writeWorktreeFile.mockRejectedValue(
      new Error('a.txt changed on disk since it was opened'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(resolveConflict(store, 'a.txt', 'x\n', '1-a')).resolves.toBe(false);

    expect(stagePaths).not.toHaveBeenCalled();
    expect(store.getState().notice).toMatchObject({ tone: 'error' });
  });

  it('refuses text that still carries markers, without touching the file', async () => {
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(
      resolveConflict(
        store,
        'a.txt',
        '<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs\n',
        '1-a',
      ),
    ).resolves.toBe(false);

    expect(writeWorktreeFile).not.toHaveBeenCalled();
    expect(stagePaths).not.toHaveBeenCalled();
  });

  it('writes nothing over a file that was resolved elsewhere meanwhile', async () => {
    assertStillConflicted.mockRejectedValue(
      new GitError('command-failed', 'a.txt is no longer conflicted'),
    );
    const store = createStore();
    await openRepo(store, 'C:/repos/app');

    await expect(resolveConflict(store, 'a.txt', 'x\n', '1-a')).resolves.toBe(false);

    expect(assertStillConflicted).toHaveBeenCalledWith(REPO.root, 'a.txt');
    expect(writeWorktreeFile).not.toHaveBeenCalled();
    expect(stagePaths).not.toHaveBeenCalled();
    expect(store.getState().notice?.message).toContain('no longer conflicted');
  });

  it('saves a marker-shaped line that the merged versions already had', async () => {
    writeWorktreeFile.mockResolvedValue('9-new');
    const store = createStore();
    await openRepo(store, 'C:/repos/app');
    const ours = ['Title', '=======', 'mine', ''].join('\n');

    await expect(
      resolveConflict(store, 'docs/index.md', ours, '1-a', [ours, 'other\n']),
    ).resolves.toBe(true);

    expect(stagePaths).toHaveBeenCalledWith(REPO.root, ['docs/index.md']);
  });
});
