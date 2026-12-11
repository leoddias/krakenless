import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Branch, StashEntry, Tag } from '../../git/types';
import {
  createAndSwitch,
  refreshBranches,
  refreshStashes,
  refreshTags,
  pushTagTo,
  removeBranch,
  removeRemoteBranch,
  removeRemoteTag,
  removeStash,
  removeTag,
  tagStillOnRemote,
  restoreStash,
  selectCommit,
  switchTo,
} from '../../state/actions';
import { StoreProvider } from '../../state/hooks';
import { createStore, type Store } from '../../state/store';
import { registerStore, resetStoreRegistry } from '../../state/stores';
import { RefsView } from './RefsView';

vi.mock('../../state/actions', () => ({
  refreshBranches: vi.fn(),
  refreshStashes: vi.fn(),
  refreshTags: vi.fn(),
  switchTo: vi.fn(),
  createAndSwitch: vi.fn(),
  removeBranch: vi.fn(),
  removeRemoteBranch: vi.fn(),
  removeTag: vi.fn(),
  removeRemoteTag: vi.fn(),
  tagStillOnRemote: vi.fn(),
  pushTagTo: vi.fn(),
  restoreStash: vi.fn(),
  removeStash: vi.fn(),
  selectCommit: vi.fn(),
}));

const refreshBranchesMock = vi.mocked(refreshBranches);
const refreshStashesMock = vi.mocked(refreshStashes);
const refreshTagsMock = vi.mocked(refreshTags);
const switchToMock = vi.mocked(switchTo);
const createMock = vi.mocked(createAndSwitch);
const removeBranchMock = vi.mocked(removeBranch);
const removeRemoteBranchMock = vi.mocked(removeRemoteBranch);
const removeTagMock = vi.mocked(removeTag);
const removeRemoteTagMock = vi.mocked(removeRemoteTag);
const tagStillOnRemoteMock = vi.mocked(tagStillOnRemote);
const pushTagToMock = vi.mocked(pushTagTo);
const restoreStashMock = vi.mocked(restoreStash);
const removeStashMock = vi.mocked(removeStash);
const selectCommitMock = vi.mocked(selectCommit);

function branch(overrides: Partial<Branch> & { name: string }): Branch {
  return {
    current: false,
    oid: 'a'.repeat(40),
    ahead: 0,
    behind: 0,
    remote: false,
    ...overrides,
  };
}

function stash(
  overrides: Partial<StashEntry> & { ref: string; oid: string },
): StashEntry {
  return {
    index: 0,
    message: 'WIP on main: work',
    date: new Date().toISOString(),
    ...overrides,
  };
}

const BRANCHES: Branch[] = [
  branch({ name: 'main', current: true, upstream: 'origin/main', ahead: 2, behind: 1 }),
  branch({ name: 'feature/x', oid: 'f'.repeat(40) }),
  branch({ name: 'origin/main', remote: true }),
];

const STASHES: StashEntry[] = [
  stash({
    ref: 'stash@{0}',
    oid: 'b'.repeat(40),
    index: 0,
    message: 'WIP on main: parser',
    branch: 'main',
    date: '2026-08-19T10:00:00Z',
  }),
  stash({
    ref: 'stash@{1}',
    oid: 'c'.repeat(40),
    index: 1,
    message: 'WIP on feature/x: layout',
    branch: 'feature/x',
    date: '2026-08-10T10:00:00Z',
  }),
];

function openRepo(store: Store): void {
  store.dispatch({
    type: 'repo/opened',
    repo: { root: '/repo', gitDir: '/repo/.git', bare: false, empty: false },
  });
}

function renderRefs(prepare: (store: Store) => void = () => {}): Store {
  const store = createStore();
  prepare(store);
  render(
    <StoreProvider store={store}>
      <RefsView />
    </StoreProvider>,
  );
  return store;
}

/** Repository open with both lists loaded — the ordinary case. */
function renderLoaded(
  branches: Branch[] = BRANCHES,
  stashes: StashEntry[] = STASHES,
): Store {
  return renderRefs((store) => {
    // `repo/opened` resets derived state, so it has to come first.
    openRepo(store);
    store.dispatch({ type: 'branches/loaded', branches });
    store.dispatch({ type: 'stashes/loaded', stashes });
  });
}

/** Presses the Switch button on a branch's row. */
async function clickSwitchFor(name: string): Promise<void> {
  const row = screen.getByRole('button', { name }).parentElement as HTMLElement;
  await click(within(row).getByRole('button', { name: 'Switch' }));
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    fireEvent.click(element);
  });
}

function region(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function dialog(): HTMLElement {
  return screen.getByRole('alertdialog');
}

function forceButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Delete anyway and drop those commits' });
}

/** Ticks the "I understand" box that arms the forcing button. */
async function arm(): Promise<void> {
  await click(
    within(dialog()).getByRole('checkbox', {
      name: 'I understand those commits will be lost',
    }),
  );
}

beforeEach(() => {
  refreshBranchesMock.mockReset().mockResolvedValue(undefined);
  refreshStashesMock.mockReset().mockResolvedValue(undefined);
  switchToMock.mockReset().mockResolvedValue(true);
  createMock.mockReset().mockResolvedValue(true);
  removeBranchMock.mockReset().mockResolvedValue({ deleted: true });
  removeRemoteBranchMock.mockReset().mockResolvedValue(true);
  restoreStashMock.mockReset().mockResolvedValue(true);
  removeStashMock.mockReset().mockResolvedValue(true);
  refreshTagsMock.mockReset().mockResolvedValue(undefined);
  removeTagMock.mockReset().mockResolvedValue(true);
  removeRemoteTagMock.mockReset().mockResolvedValue('deleted');
  tagStillOnRemoteMock.mockReset().mockResolvedValue(false);
  pushTagToMock.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  // Testing Library only auto-cleans with `globals: true`, which this project
  // does not use.
  cleanup();
});

describe('loading on mount', () => {
  it('loads both lists once a repository is open', () => {
    const store = createStore();
    openRepo(store);
    render(
      <StoreProvider store={store}>
        <RefsView />
      </StoreProvider>,
    );
    expect(refreshBranchesMock).toHaveBeenCalledWith(store);
    expect(refreshStashesMock).toHaveBeenCalledWith(store);
  });

  it('asks git for nothing while no repository is open', () => {
    renderRefs();
    expect(refreshBranchesMock).not.toHaveBeenCalled();
    expect(refreshStashesMock).not.toHaveBeenCalled();
  });
});

describe('panel states', () => {
  it('invites the user to open a repository while idle', () => {
    renderRefs();
    expect(
      screen.getByText('Open a repository to see its branches.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Open a repository to see its stashes.')).toBeInTheDocument();
  });

  it('announces loading for both lists', () => {
    renderRefs((store) => {
      openRepo(store);
      store.dispatch({ type: 'branches/loading' });
      store.dispatch({ type: 'stashes/loading' });
    });
    const live = screen.getAllByRole('status').map((node) => node.textContent);
    expect(live.some((text) => text?.includes('Loading branches…'))).toBe(true);
    expect(live.some((text) => text?.includes('Loading stashes…'))).toBe(true);
  });

  it('shows the branch error and its kind', () => {
    renderRefs((store) => {
      openRepo(store);
      store.dispatch({
        type: 'branches/failed',
        message: 'fatal: not a git repository',
        kind: 'not-a-repository',
      });
    });
    expect(screen.getByText('Could not read the branches')).toBeInTheDocument();
    expect(
      screen.getByText(/fatal: not a git repository \(not-a-repository\)/),
    ).toBeInTheDocument();
  });

  it('shows the stash error and its kind', () => {
    renderRefs((store) => {
      openRepo(store);
      store.dispatch({
        type: 'stashes/failed',
        message: 'could not read the stash list',
        kind: 'parse-failed',
      });
    });
    expect(screen.getByText('Could not read the stashes')).toBeInTheDocument();
    expect(
      screen.getByText(/could not read the stash list \(parse-failed\)/),
    ).toBeInTheDocument();
  });

  it('says both lists are empty rather than showing nothing', () => {
    renderLoaded([], []);
    expect(screen.getByText('No local branches yet.')).toBeInTheDocument();
    expect(screen.getByText('No remote-tracking branches.')).toBeInTheDocument();
    expect(screen.getByText('No stashes.')).toBeInTheDocument();
  });
});

describe('collapsing the sections', () => {
  function header(name: string): HTMLElement {
    return screen.getByRole('button', { name: new RegExp(`^${name}(,|$)`) });
  }

  it('starts with every section open', () => {
    renderLoaded();
    for (const name of ['Branches', 'Local', 'Remote', 'Stashes']) {
      expect(header(name)).toHaveAttribute('aria-expanded', 'true');
    }
    expect(screen.getByRole('button', { name: 'feature/x' })).toBeVisible();
    expect(screen.getByText('WIP on main: parser')).toBeVisible();
  });

  it('hides a section\u2019s contents when its header is clicked, and brings them back', async () => {
    renderLoaded();
    await click(header('Branches'));

    expect(header('Branches')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'feature/x' })).not.toBeInTheDocument();
    // The stash list is a separate section and is left alone.
    expect(screen.getByText('WIP on main: parser')).toBeVisible();

    await click(header('Branches'));
    expect(header('Branches')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'feature/x' })).toBeVisible();
  });

  it('keeps the count on a collapsed header, so the section still says how much it holds', async () => {
    renderLoaded();
    await click(header('Stashes'));
    expect(header('Stashes')).toHaveAccessibleName('Stashes, 2');
    expect(screen.queryByText('WIP on main: parser')).not.toBeVisible();
  });

  it('collapses the local list without touching the remote one', async () => {
    renderLoaded();
    await click(header('Local'));

    expect(screen.queryByRole('button', { name: 'feature/x' })).not.toBeInTheDocument();
    expect(within(region('Remote branches')).getByText('origin/main')).toBeVisible();
  });
});

describe('branch list', () => {
  it('separates local from remote branches', () => {
    renderLoaded();
    const local = within(region('Local branches'));
    expect(local.getByRole('button', { name: 'feature/x' })).toBeInTheDocument();
    expect(local.queryByText('origin/main')).not.toBeInTheDocument();
    expect(
      within(region('Remote branches')).getByText('origin/main'),
    ).toBeInTheDocument();
  });

  it('marks the current branch, and clicking it selects rather than switches', async () => {
    renderLoaded();
    const current = screen.getByRole('button', { name: /main\s*\(current branch\)/ });
    expect(current).toHaveAttribute('aria-current', 'true');

    await click(current);

    expect(switchToMock).not.toHaveBeenCalled();
    expect(selectCommitMock).toHaveBeenCalledWith(
      expect.anything(),
      'a'.repeat(40),
      'refs/heads/main',
    );
  });

  it('offers no Switch button for the branch already checked out', () => {
    renderLoaded();
    const row = screen.getByRole('button', { name: /main\s*\(current branch\)/ })
      .parentElement as HTMLElement;
    expect(within(row).getByRole('button', { name: 'Switch' })).toBeDisabled();
  });

  it('shows ahead and behind counts per branch', () => {
    renderLoaded();
    const row = screen.getByRole('button', { name: /main\s*\(current branch\)/ })
      .parentElement as HTMLElement;
    expect(within(row).getByText(/↑2/)).toBeInTheDocument();
    expect(within(row).getByText(/↓1/)).toBeInTheDocument();
    expect(within(row).getByTitle('Tracks origin/main, 2 ahead, 1 behind')).toBeTruthy();
  });

  // The behaviour this replaced ran `git switch` on a click. In a repository
  // with uncommitted work that either churns the whole working tree or is
  // refused after blocking the window — for the sake of *reading* a branch.
  it('selects the commit a branch points at, and moves nothing on disk', async () => {
    const store = renderLoaded();

    await click(screen.getByRole('button', { name: 'feature/x' }));

    // The name travels with the oid: several branches routinely sit on one
    // commit, and the row that was clicked is the one that must light up.
    expect(selectCommitMock).toHaveBeenCalledWith(
      store,
      'f'.repeat(40),
      'refs/heads/feature/x',
    );
    expect(switchToMock).not.toHaveBeenCalled();
  });

  it('marks the branch whose commit is on screen', async () => {
    const store = renderLoaded();
    await act(async () => {
      store.dispatch({ type: 'selection/commit', oid: 'f'.repeat(40) });
    });

    expect(screen.getByRole('button', { name: 'feature/x' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('checks out only from the Switch button, which says what it does', async () => {
    const store = renderLoaded();
    const row = screen.getByRole('button', { name: 'feature/x' })
      .parentElement as HTMLElement;
    const switchButton = within(row).getByRole('button', { name: 'Switch' });
    expect(switchButton).toHaveAttribute(
      'title',
      expect.stringContaining('changes the files in your working tree'),
    );

    await click(switchButton);

    expect(switchToMock).toHaveBeenCalledWith(store, 'feature/x');
  });

  it('never lets a refused switch look like a switch', async () => {
    const store = renderLoaded();
    switchToMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: {
          tone: 'error',
          message: 'error: Your local changes to a.ts would be overwritten by checkout',
        },
      });
      return false;
    });
    await clickSwitchFor('feature/x');

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not switch to "feature/x"');
    expect(alert).toHaveTextContent('You are still where you were.');
    expect(alert).toHaveTextContent('would be overwritten by checkout');
  });

  it('says nothing extra when the switch worked', async () => {
    renderLoaded();
    await clickSwitchFor('feature/x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reaches the branch with the keyboard', () => {
    renderLoaded();
    const target = screen.getByRole('button', { name: 'feature/x' });
    act(() => target.focus());
    expect(document.activeElement).toBe(target);
    // jsdom does not synthesise the native Enter/Space activation of a button,
    // so the assertion is on the thing that guarantees it: the switch is a real
    // <button> with the button role, not a click-only div.
    expect(target.tagName).toBe('BUTTON');
    expect(target).not.toHaveAttribute('tabindex', '-1');
  });

  it('checks a remote branch out as a local one instead of switching to it', async () => {
    const store = renderLoaded();
    await click(screen.getByRole('button', { name: 'Check out as main' }));
    expect(switchToMock).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledWith(store, 'main', 'origin/main');
  });

  it('keeps the branch name out of the button, so the row can show it', () => {
    // The visible label used to be "Check out as <branch>", which made every
    // row's button a different width. The button never shrinks, so the branch
    // name beside it was squeezed down to two or three letters — the one thing
    // the row exists to show. The name belongs to the accessible name and the
    // tooltip, not to the visible label.
    renderRefs((store) => {
      store.dispatch({
        type: 'branches/loaded',
        branches: [
          branch({ name: 'origin/feat/a-rather-long-branch-name', remote: true }),
        ],
      });
    });

    const button = screen.getByRole('button', {
      name: 'Check out as feat/a-rather-long-branch-name',
    });
    expect(button).toHaveTextContent(/^Check out$/);
  });

  it('says so when checking a remote branch out did not happen', async () => {
    const store = renderLoaded();
    createMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: { tone: 'error', message: "fatal: a branch named 'main' already exists" },
      });
      return false;
    });
    await click(screen.getByRole('button', { name: 'Check out as main' }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Local branch "main" was not created from origin/main.',
    );
    expect(alert).toHaveTextContent("fatal: a branch named 'main' already exists");
  });

  it('disables every action while a git command is in flight', () => {
    renderRefs((store) => {
      openRepo(store);
      store.dispatch({ type: 'branches/loaded', branches: BRANCHES });
      store.dispatch({ type: 'stashes/loaded', stashes: STASHES });
      store.dispatch({ type: 'busy', busy: true });
    });
    // Opening and closing a section is not a git command, so those headers
    // stay live while one runs — and neither is looking inside a stash, which
    // is why the stash rows are excluded here and asserted below instead. The
    // List / Tree switch is excluded for the same reason: it redraws this
    // panel and touches nothing in the repository.
    const stashRows = new Set(within(region('Stashes')).getAllByRole('button'));
    const layout = new Set(
      ['Branch list layout', 'Tag list layout'].flatMap((name) =>
        within(screen.getByRole('group', { name })).getAllByRole('button'),
      ),
    );
    const actions = screen
      .getAllByRole('button')
      .filter((button) => !button.hasAttribute('aria-expanded'))
      .filter((button) => !stashRows.has(button) && !layout.has(button));
    for (const button of actions) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByLabelText('New branch')).toBeDisabled();
  });

  it('still lets a stash be read while a git command is in flight', async () => {
    const store = renderRefs((prepared) => {
      openRepo(prepared);
      prepared.dispatch({ type: 'stashes/loaded', stashes: STASHES });
      prepared.dispatch({ type: 'busy', busy: true });
    });
    // Selecting a stash runs no command against the repository, and a user
    // waiting on a push should not also be stopped from reading one.
    const row = screen.getByText('WIP on main: parser').closest('button');
    await click(row as HTMLElement);
    expect(selectCommitMock).toHaveBeenCalledWith(store, 'b'.repeat(40));
  });
});

describe('creating a branch', () => {
  function type(value: string): void {
    fireEvent.change(screen.getByLabelText('New branch'), { target: { value } });
  }

  it('creates and switches, from the current branch by default', async () => {
    const store = renderLoaded();
    type('feature/y');
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(createMock).toHaveBeenCalledWith(store, 'feature/y', undefined);
  });

  it('uses the selected commit as the start point when asked', async () => {
    const store = renderRefs((prepared) => {
      openRepo(prepared);
      prepared.dispatch({ type: 'branches/loaded', branches: BRANCHES });
      prepared.dispatch({ type: 'stashes/loaded', stashes: STASHES });
      prepared.dispatch({ type: 'selection/commit', oid: 'f'.repeat(40) });
    });
    type('feature/y');
    await click(screen.getByRole('checkbox'));
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(createMock).toHaveBeenCalledWith(store, 'feature/y', 'f'.repeat(40));
  });

  it('cannot offer a start point when nothing is selected', () => {
    renderLoaded();
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(screen.getByText(/no commit selected/)).toBeInTheDocument();
  });

  it('refuses an option-shaped name in the field, without calling git', async () => {
    renderLoaded();
    type('--force');
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(createMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'A branch name may not start with a dash.',
    );
    expect(screen.getByLabelText('New branch')).toHaveAttribute('aria-invalid', 'true');
  });

  it.each([
    ['', 'Enter a branch name.'],
    ['my branch', 'A branch name may not contain spaces'],
    ['refs/heads/main', 'Use the short name'],
    ['a..b', 'may not contain ".."'],
  ])('rejects %s in the field', async (name, message) => {
    renderLoaded();
    type(name);
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(createMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it('reports a refused creation next to the field and keeps the name', async () => {
    createMock.mockResolvedValue(false);
    renderLoaded();
    type('feature/y');
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Branch "feature/y" was not created.',
    );
    expect(screen.getByLabelText('New branch')).toHaveValue('feature/y');
  });

  it('quotes git when it refused the name the field accepted', async () => {
    const store = renderLoaded();
    createMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: { tone: 'error', message: 'fatal: not a valid object name: nope' },
      });
      return false;
    });
    type('feature/y');
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'fatal: not a valid object name: nope',
    );
  });

  it('clears the field after a successful creation', async () => {
    renderLoaded();
    type('feature/y');
    await click(screen.getByRole('button', { name: 'Create and switch' }));
    expect(screen.getByLabelText('New branch')).toHaveValue('');
  });
});

describe('deleting a branch', () => {
  async function askDelete(): Promise<void> {
    await click(screen.getByTitle('Delete feature/x'));
  }

  it('does not delete anything before the question is answered', async () => {
    renderLoaded();
    await askDelete();
    expect(dialog()).toHaveTextContent('Delete branch "feature/x"?');
    expect(removeBranchMock).not.toHaveBeenCalled();
  });

  it('never offers to delete the checked-out branch', () => {
    renderLoaded();
    const disabled = screen.getByTitle(
      'The checked-out branch cannot be deleted. Switch away first.',
    );
    expect(disabled).toBeDisabled();
    expect(disabled.parentElement).toHaveTextContent('main');
    expect(screen.getByTitle('Delete feature/x')).toBeEnabled();
  });

  it('asks git without force first, passing the question the user answered', async () => {
    const store = renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(removeBranchMock).toHaveBeenCalledTimes(1);
    expect(removeBranchMock).toHaveBeenCalledWith(
      store,
      'feature/x',
      'Delete branch "feature/x"?',
      { force: false },
    );
    expect(screen.getByRole('status')).toHaveTextContent('Deleted branch "feature/x".');
  });

  it('shows the unmerged warning and does NOT force until it is confirmed again', async () => {
    removeBranchMock.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'Branch "feature/x" has commits that are not merged anywhere.',
    });
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));

    expect(removeBranchMock).toHaveBeenCalledTimes(1);
    expect(removeBranchMock.mock.calls[0]?.[3]).toEqual({ force: false });
    // Every call so far was a safe one — nothing escalated on its own.
    for (const call of removeBranchMock.mock.calls) {
      expect(call[3]).toEqual({ force: false });
    }
    expect(dialog()).toHaveTextContent(
      'Branch "feature/x" has commits that are not merged anywhere.',
    );
    // Present, but inert: it arrives disarmed so a click aimed at the safe
    // question cannot land on it.
    expect(forceButton()).toBeInTheDocument();
    expect(forceButton()).toBeDisabled();
    await click(forceButton());
    expect(removeBranchMock).toHaveBeenCalledTimes(1);
  });

  it('arms the forcing button only through its own separate gesture', async () => {
    removeBranchMock.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'not merged',
    });
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(forceButton()).toBeDisabled();
    await arm();
    expect(forceButton()).toBeEnabled();
  });

  it('forces only on the second confirmation, with its own reason', async () => {
    removeBranchMock.mockResolvedValueOnce({
      deleted: false,
      unmergedWarning: 'not merged',
    });
    removeBranchMock.mockResolvedValueOnce({ deleted: true });
    const store = renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    await arm();
    await click(forceButton());

    expect(removeBranchMock).toHaveBeenCalledTimes(2);
    expect(removeBranchMock).toHaveBeenLastCalledWith(
      store,
      'feature/x',
      'Delete branch "feature/x" anyway, dropping the commits that are not merged anywhere?',
      { force: true },
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('lets the user walk away from the forcing question', async () => {
    removeBranchMock.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'not merged',
    });
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    await click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(removeBranchMock).toHaveBeenCalledTimes(1);
  });

  it('puts focus on Cancel when the question becomes the forcing one', async () => {
    removeBranchMock.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'not merged',
    });
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    // A keystroke aimed at the first question must not land on the second.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('keeps Tab inside the question while it is open', async () => {
    renderLoaded();
    await askDelete();
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    const confirm = screen.getByRole('button', { name: 'Delete branch' });
    expect(document.activeElement).toBe(cancel);

    // Backwards off the first control wraps to the last one inside the
    // question instead of landing on a Delete button behind it.
    fireEvent.keyDown(dialog(), { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(confirm);
    fireEvent.keyDown(dialog(), { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
  });

  it('closes on Escape without deleting', async () => {
    renderLoaded();
    await askDelete();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(removeBranchMock).not.toHaveBeenCalled();
  });

  it('says the branch survived when the delete did not happen', async () => {
    removeBranchMock.mockResolvedValue(null);
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Branch "feature/x" was not deleted.',
    );
  });

  it('quotes what git reported when the delete failed', async () => {
    const store = renderLoaded();
    removeBranchMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: { tone: 'error', message: 'error: branch is checked out at /other' },
      });
      return null;
    });
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'error: branch is checked out at /other',
    );
  });

  it('runs one command per answer, even when clicked again mid-flight', async () => {
    let release: (() => void) | null = null;
    removeBranchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ deleted: true });
        }),
    );
    renderLoaded();
    await askDelete();
    const confirm = screen.getByRole('button', { name: 'Delete branch' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await act(async () => {
      release?.();
    });
    expect(removeBranchMock).toHaveBeenCalledTimes(1);
  });

  it('does not reopen a question the user dismissed while it was in flight', async () => {
    let release: (() => void) | null = null;
    removeBranchMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve({ deleted: false, unmergedWarning: 'not merged anywhere' });
        }),
    );
    renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    // Cancelled before git answered: the answer must not put a destructive
    // dialog back on screen.
    await click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => {
      release?.();
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('forgets the question rather than resurrecting it on the way back', async () => {
    removeBranchMock.mockResolvedValue({
      deleted: false,
      unmergedWarning: 'not merged anywhere',
    });
    const store = renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(dialog()).toHaveTextContent('not merged anywhere');

    const elsewhere = {
      root: '/other',
      gitDir: '/other/.git',
      bare: false,
      empty: false,
    };
    act(() => store.dispatch({ type: 'repo/opened', repo: elsewhere }));
    act(() =>
      store.dispatch({
        type: 'repo/opened',
        repo: { root: '/repo', gitDir: '/repo/.git', bare: false, empty: false },
      }),
    );
    // Stale evidence about a repository that has moved on since is not shown
    // as though it were fresh.
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not show a message about one repository over another', async () => {
    const store = renderLoaded();
    await askDelete();
    await click(screen.getByRole('button', { name: 'Delete branch' }));
    expect(screen.getByRole('status')).toHaveTextContent('Deleted branch "feature/x".');

    act(() =>
      store.dispatch({
        type: 'repo/opened',
        repo: { root: '/other', gitDir: '/other/.git', bare: false, empty: false },
      }),
    );
    expect(screen.queryByText('Deleted branch "feature/x".')).not.toBeInTheDocument();
  });

  it('drops the question when the open repository changes', async () => {
    const store = renderLoaded();
    await askDelete();
    act(() =>
      store.dispatch({
        type: 'repo/opened',
        repo: { root: '/other', gitDir: '/other/.git', bare: false, empty: false },
      }),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(removeBranchMock).not.toHaveBeenCalled();
  });
});

describe('stash list', () => {
  function stashRow(message: string): HTMLElement {
    return screen.getByText(message).closest('li') as HTMLElement;
  }

  /** The row's own control — the one that opens the stash and its menu. */
  function stashButton(message: string): HTMLElement {
    return within(stashRow(message)).getByRole('button');
  }

  /** Right-click the row, then choose an item from the menu that opens. */
  async function chooseStashAction(message: string, item: string): Promise<void> {
    await act(async () => {
      fireEvent.contextMenu(stashButton(message));
    });
    await click(screen.getByRole('menuitem', { name: item }));
  }

  it('shows the message, the branch and a relative date', () => {
    renderLoaded();
    const row = within(stashRow('WIP on main: parser'));
    expect(row.getByText('stash@{0}')).toBeInTheDocument();
    expect(row.getByText('on main')).toBeInTheDocument();
    expect(row.getByTitle('2026-08-19T10:00:00Z')).toBeInTheDocument();
  });

  it('keeps its actions on a context menu, not on the row', () => {
    renderLoaded();
    // Nothing destructive sits a few pixels from the message: the row's only
    // control opens the stash.
    expect(within(stashRow('WIP on main: parser')).getAllByRole('button')).toHaveLength(
      1,
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('offers show, apply, pop and delete on the right-click menu', async () => {
    renderLoaded();
    await act(async () => {
      fireEvent.contextMenu(stashButton('WIP on main: parser'));
    });
    const menu = within(
      screen.getByRole('menu', { name: 'Actions for stash stash@{0}' }),
    );
    for (const item of ['Show changes', 'Apply Stash', 'Pop Stash', 'Delete Stash']) {
      expect(menu.getByRole('menuitem', { name: item })).toBeInTheDocument();
    }
  });

  it('shows what a stash changed when its row is clicked', async () => {
    const store = renderLoaded();
    await click(stashButton('WIP on feature/x: layout'));
    // The oid the row was drawn from, so the diff panel cannot end up showing
    // another entry that has since taken that `stash@{n}`.
    expect(selectCommitMock).toHaveBeenCalledWith(store, 'c'.repeat(40));
  });

  it('carries the whole message in the row tooltip', () => {
    renderLoaded();
    // The row draws one clipped line of it; a stash cannot be judged from
    // "On main: Auto stash before checking ou…".
    expect(stashButton('WIP on main: parser')).toHaveAttribute(
      'title',
      expect.stringContaining('WIP on main: parser'),
    );
  });

  it('refuses to act while a git command is running', async () => {
    const store = renderLoaded();
    act(() => store.dispatch({ type: 'busy', busy: true }));
    await act(async () => {
      fireEvent.contextMenu(stashButton('WIP on main: parser'));
    });
    await click(screen.getByRole('menuitem', { name: 'Pop Stash' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(restoreStashMock).not.toHaveBeenCalled();
  });

  it('applies the entry it was rendered from, oid included', async () => {
    const store = renderLoaded();
    await chooseStashAction('WIP on feature/x: layout', 'Apply Stash');
    await click(screen.getByRole('button', { name: 'Apply stash' }));
    expect(restoreStashMock).toHaveBeenCalledWith(
      store,
      { ref: 'stash@{1}', oid: 'c'.repeat(40) },
      { pop: false },
      'Apply stash "WIP on feature/x: layout" to the working tree, keeping it in the list?',
    );
  });

  it('pops with the oid, so a shifted list cannot be popped by position', async () => {
    const store = renderLoaded();
    await chooseStashAction('WIP on feature/x: layout', 'Pop Stash');
    await click(screen.getByRole('button', { name: 'Pop stash' }));
    expect(restoreStashMock).toHaveBeenCalledWith(
      store,
      { ref: 'stash@{1}', oid: 'c'.repeat(40) },
      { pop: true },
      'Pop stash "WIP on feature/x: layout" — apply it to the working tree and remove it from the list?',
    );
  });

  it('drops with the oid and the question the user answered', async () => {
    const store = renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    await click(screen.getByRole('button', { name: 'Drop stash' }));
    expect(removeStashMock).toHaveBeenCalledWith(
      store,
      { ref: 'stash@{0}', oid: 'b'.repeat(40) },
      'Drop stash "WIP on main: parser" without applying it?',
    );
  });

  it('does not touch a stash until the question is answered', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    expect(dialog()).toHaveTextContent('Drop stash "WIP on main: parser"');
    expect(removeStashMock).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(removeStashMock).not.toHaveBeenCalled();
  });

  it('shows the recovery command after a drop, naming the oid', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    await click(screen.getByRole('button', { name: 'Drop stash' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      `git stash apply ${'b'.repeat(40)}`,
    );
  });

  it('reports a refused drop honestly and does not retry', async () => {
    const store = renderLoaded();
    removeStashMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: {
          tone: 'error',
          message: 'The stash list changed since it was loaded. Refresh and try again.',
        },
      });
      return false;
    });
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    await click(screen.getByRole('button', { name: 'Drop stash' }));

    expect(removeStashMock).toHaveBeenCalledTimes(1);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('did not complete');
    expect(alert).toHaveTextContent('The stash list changed since it was loaded.');
    // No recovery command: nothing was dropped, so nothing can be recovered.
    expect(screen.queryByText(/git stash apply/)).not.toBeInTheDocument();
  });

  it('never claims a failed pop left the working tree alone', async () => {
    const store = renderLoaded();
    restoreStashMock.mockImplementation(async () => {
      store.dispatch({
        type: 'notice',
        notice: { tone: 'error', message: 'CONFLICT (content): Merge conflict in a.ts' },
      });
      return false;
    });
    await chooseStashAction('WIP on main: parser', 'Pop Stash');
    await click(screen.getByRole('button', { name: 'Pop stash' }));

    const alert = screen.getByRole('alert');
    // A conflicting pop fails *after* writing the working tree, so the panel
    // must not report it as "nothing happened".
    expect(alert).not.toHaveTextContent('did not run');
    expect(alert).toHaveTextContent('did not complete');
    expect(alert).toHaveTextContent('your working tree already contains the changes');
    expect(alert).toHaveTextContent('CONFLICT (content): Merge conflict in a.ts');
  });

  it('keeps the recovery command on screen through later clicks', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    await click(screen.getByRole('button', { name: 'Drop stash' }));
    expect(screen.getByRole('status')).toHaveTextContent('git stash apply');

    await click(screen.getByRole('button', { name: 'feature/x' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      `git stash apply ${'b'.repeat(40)}`,
    );
  });

  it('names the repository the dropped stash lives in', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    await click(screen.getByRole('button', { name: 'Drop stash' }));
    expect(screen.getByRole('status')).toHaveTextContent('/repo');
  });

  it('shows one question at a time', async () => {
    renderLoaded();
    await click(screen.getByTitle('Delete feature/x'));
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(dialog()).toHaveTextContent('Drop stash "WIP on main: parser"');
  });

  it('drops the stash question when the open repository changes', async () => {
    const store = renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Delete Stash');
    act(() =>
      store.dispatch({
        type: 'repo/opened',
        repo: { root: '/other', gitDir: '/other/.git', bare: false, empty: false },
      }),
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(removeStashMock).not.toHaveBeenCalled();
  });

  it('says which side of pop happened', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Pop Stash');
    await click(screen.getByRole('button', { name: 'Pop stash' }));
    expect(screen.getByRole('status')).toHaveTextContent('it is no longer in the list');
  });

  it('says an applied stash is still there', async () => {
    renderLoaded();
    await chooseStashAction('WIP on main: parser', 'Apply Stash');
    await click(screen.getByRole('button', { name: 'Apply stash' }));
    expect(screen.getByRole('status')).toHaveTextContent('it is still in the list');
  });

  it('falls back to the ref for an entry git recorded no message for', () => {
    renderLoaded(BRANCHES, [
      stash({ ref: 'stash@{3}', oid: 'd'.repeat(40), message: '' }),
    ]);
    expect(screen.getAllByText('stash@{3}').length).toBeGreaterThan(0);
  });
});

describe('deleting a branch on the remote', () => {
  const REMOTE_OID = 'e'.repeat(40);

  function withRemote(): Store {
    return renderLoaded([
      branch({ name: 'main', current: true }),
      branch({ name: 'origin/feat/mysql-pitr', remote: true, oid: REMOTE_OID }),
    ]);
  }

  /** The row's own Delete, told apart from the local list's by its label. */
  function remoteDeleteButton(name = 'origin/feat/mysql-pitr'): HTMLElement {
    return screen.getByRole('button', { name: `Delete ${name} on the remote` });
  }

  it('offers a delete on the remote row, beside Check out', () => {
    withRemote();

    expect(remoteDeleteButton()).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Check out as feat/mysql-pitr' }),
    ).toBeInTheDocument();
  });

  it('asks before anything is sent, saying it is for everyone', async () => {
    withRemote();

    await click(remoteDeleteButton());

    expect(dialog()).toHaveTextContent(/Delete "feat\/mysql-pitr" from origin/);
    expect(dialog()).toHaveTextContent(/for everyone/);
    expect(removeRemoteBranchMock).not.toHaveBeenCalled();
  });

  it('focuses the safe choice, so a stray Enter deletes nothing', async () => {
    withRemote();

    await click(remoteDeleteButton());

    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('deletes on confirmation, with the question as the reason and a way back', async () => {
    const store = withRemote();

    await click(remoteDeleteButton());
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(removeRemoteBranchMock).toHaveBeenCalledTimes(1);
    const [passedStore, ref, reason, recovery] =
      removeRemoteBranchMock.mock.calls[0] ?? [];
    expect(passedStore).toBe(store);
    expect(ref).toEqual({ remote: 'origin', branch: 'feat/mysql-pitr' });
    expect(reason).toMatch(/for everyone/);
    // Built from the oid the row was drawn with, *before* the delete: the
    // refresh that follows prunes the ref that number came from.
    expect(recovery).toBe(`git push origin ${REMOTE_OID}:refs/heads/feat/mysql-pitr`);
    expect(
      screen.getByText('Deleted "origin/feat/mysql-pitr" on origin.'),
    ).toBeInTheDocument();
  });

  it('then offers the local branch that stood for it, as its own delete (ADR-0066)', async () => {
    removeBranchMock.mockResolvedValue({ deleted: true });
    const store = renderLoaded([
      branch({ name: 'main', current: true }),
      branch({ name: 'feat/mysql-pitr', upstream: 'origin/feat/mysql-pitr' }),
      branch({ name: 'origin/feat/mysql-pitr', remote: true, oid: REMOTE_OID }),
    ]);

    await click(remoteDeleteButton());
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    // A second question, never a second delete on its own.
    expect(removeBranchMock).not.toHaveBeenCalled();
    expect(dialog()).toHaveTextContent(/is gone from origin/);
    expect(dialog()).toHaveTextContent('Delete branch "feat/mysql-pitr"?');

    await click(screen.getByRole('button', { name: 'Delete branch' }));

    expect(removeBranchMock).toHaveBeenCalledWith(
      store,
      'feat/mysql-pitr',
      'Delete branch "feat/mysql-pitr"?',
      { force: false },
    );
  });

  it('offers nothing when the local branch is the one checked out', async () => {
    renderLoaded([
      branch({ name: 'feat/mysql-pitr', current: true }),
      branch({ name: 'origin/feat/mysql-pitr', remote: true, oid: REMOTE_OID }),
    ]);

    await click(remoteDeleteButton());
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(removeRemoteBranchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('offers nothing when the remote delete failed', async () => {
    removeRemoteBranchMock.mockResolvedValue(false);
    renderLoaded([
      branch({ name: 'main', current: true }),
      branch({ name: 'feat/mysql-pitr', upstream: 'origin/feat/mysql-pitr' }),
      branch({ name: 'origin/feat/mysql-pitr', remote: true, oid: REMOTE_OID }),
    ]);

    await click(remoteDeleteButton());
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(removeBranchMock).not.toHaveBeenCalled();
  });

  it('sends nothing when the question is cancelled', async () => {
    withRemote();

    await click(remoteDeleteButton());
    await click(within(dialog()).getByRole('button', { name: 'Cancel' }));

    expect(removeRemoteBranchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('says the branch is still there when the delete failed', async () => {
    removeRemoteBranchMock.mockResolvedValue(false);
    withRemote();

    await click(remoteDeleteButton());
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      '"origin/feat/mysql-pitr" was not deleted. It is still on origin.',
    );
  });

  it('offers no delete for a name it cannot split', () => {
    // `origin/HEAD` is a symref, not a branch. The parser drops it, but a
    // list from anywhere else must not produce a delete button either.
    renderLoaded([
      branch({ name: 'main', current: true }),
      branch({ name: 'origin/HEAD', remote: true }),
    ]);

    expect(
      screen.queryByRole('button', { name: /on the remote$/ }),
    ).not.toBeInTheDocument();
  });

  it('replaces a local delete question rather than stacking two', async () => {
    // Only one question is ever on screen; the panel's rule is that the open
    // one sits above everything so nothing shifts a destructive button under
    // the pointer.
    renderLoaded([
      branch({ name: 'main', current: true }),
      branch({ name: 'topic' }),
      branch({ name: 'origin/feat/mysql-pitr', remote: true, oid: REMOTE_OID }),
    ]);
    const topicRow = screen.getByRole('button', { name: 'topic' })
      .parentElement as HTMLElement;
    await click(within(topicRow).getByRole('button', { name: 'Delete' }));
    expect(dialog()).toHaveTextContent('Delete branch "topic"?');

    await click(remoteDeleteButton());

    expect(screen.getAllByRole('alertdialog')).toHaveLength(1);
    expect(dialog()).toHaveTextContent(/from origin/);
  });
});

describe('a branch named by the selection', () => {
  // Two branches on one commit is the ordinary case — a branch and the
  // remote-tracking ref it was just pushed to — so the oid alone cannot say
  // which row the user pointed at.
  const TWINS: Branch[] = [
    branch({ name: 'main', current: true, oid: 'a'.repeat(40) }),
    branch({ name: 'origin/main', remote: true, oid: 'a'.repeat(40) }),
  ];

  it('marks the remote row a chip in the history named, and not its local twin', async () => {
    const store = renderLoaded(TWINS, []);

    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/remotes/origin/main',
      });
    });

    expect(screen.getByRole('button', { name: 'origin/main' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('marks the local row when that is the one named', async () => {
    const store = renderLoaded(TWINS, []);

    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/heads/main',
      });
    });

    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'origin/main' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('marks nothing when the named branch is gone', async () => {
    // Deleting or renaming the selected branch leaves a name nothing answers
    // to. Falling back to the commit would light up every branch on it, which
    // is the question nobody asked; nothing highlighted is the truth.
    const store = renderLoaded(TWINS, []);
    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/heads/gone/for-good',
      });
    });

    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'origin/main' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('leaves the branch rows alone when a tag on the same commit is selected', async () => {
    // The case the ref path exists for: a tag names a ref no branch answers
    // to, and the branch list must not answer for it.
    const store = renderLoaded(TWINS, []);
    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/tags/v1.0',
      });
    });

    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'origin/main' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('still marks every row on the commit when the selection named no ref', async () => {
    // A click on a commit row in the history names nothing, so the oid is all
    // there is to go on and both twins are honest answers.
    const store = renderLoaded(TWINS, []);
    await act(async () => {
      store.dispatch({ type: 'selection/commit', oid: 'a'.repeat(40) });
    });

    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'origin/main' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('scrolls the named row into view, and only that one', async () => {
    // Several rows are marked at once in the oid fallback, and dragging the
    // sidebar to whichever of them rendered is not something a click on a
    // commit row asked for.
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    try {
      const store = renderLoaded(TWINS, []);
      await act(async () => {
        store.dispatch({ type: 'selection/commit', oid: 'a'.repeat(40) });
      });
      expect(scroll).not.toHaveBeenCalled();

      await act(async () => {
        store.dispatch({
          type: 'selection/commit',
          oid: 'a'.repeat(40),
          ref: 'refs/remotes/origin/main',
        });
      });

      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('reads a remote-tracking branch without creating anything', async () => {
    const store = renderLoaded();

    await click(screen.getByRole('button', { name: 'origin/main' }));

    expect(selectCommitMock).toHaveBeenCalledWith(
      store,
      'a'.repeat(40),
      'refs/remotes/origin/main',
    );
    expect(createMock).not.toHaveBeenCalled();
    expect(switchToMock).not.toHaveBeenCalled();
  });
});

describe('the branch tree', () => {
  afterEach(resetStoreRegistry);

  const NESTED: Branch[] = [
    branch({ name: 'main', current: true }),
    branch({ name: 'feat/ui/tabs', oid: 'f'.repeat(40) }),
    branch({ name: 'feat/parser', oid: 'e'.repeat(40) }),
    branch({ name: 'origin/feat/parser', remote: true, oid: 'e'.repeat(40) }),
  ];

  function inTree(branches: Branch[] = NESTED): Store {
    const store = renderRefs((prepared) => {
      registerStore(prepared);
      openRepo(prepared);
      prepared.dispatch({ type: 'branches/loaded', branches });
    });
    fireEvent.click(within(region('Branches')).getByRole('button', { name: 'Tree' }));
    return store;
  }

  it('is a flat list until asked, and then remembers the choice', () => {
    const store = inTree();

    expect(within(region('Local branches')).getByRole('tree')).toBeInTheDocument();
    expect(store.getState().config.branchList).toBe('tree');
    const switches = within(region('Branches'));
    expect(switches.getByRole('button', { name: 'Tree' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(switches.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('takes the switch away with the section it redraws', async () => {
    inTree();

    await click(screen.getByRole('button', { name: 'Branches, 4' }));

    expect(within(region('Branches')).queryByRole('button', { name: 'Tree' })).toBeNull();
  });

  it('groups the names by their slashes, printing one segment per row', () => {
    inTree();

    const local = within(region('Local branches')).getByRole('tree');
    // `feat` holds two things, so it is a row of its own; `feat/ui` holds one
    // branch and is collapsed into a single row the way a path is.
    expect(within(local).getByRole('button', { name: 'feat' })).toBeInTheDocument();
    expect(within(local).getByRole('button', { name: 'ui' })).toBeInTheDocument();
    expect(
      within(local).getByRole('button', { name: /^tabs\s*in feat\/ui\/tabs$/ }),
    ).toBeInTheDocument();
  });

  it('switches both halves at once, and files a remote under its remote', () => {
    inTree();

    // The remote is the first segment of the name git prints, so it becomes
    // the outermost row without this knowing what a remote is — and with one
    // branch under it the two levels collapse into a single row.
    const remote = within(region('Remote branches')).getByRole('tree');
    expect(within(remote).getByRole('button', { name: 'origin/feat' })).toBeTruthy();
  });

  it('keeps a row acting on the whole branch name, not the segment it shows', async () => {
    const store = inTree();
    const row = screen.getByRole('button', { name: /^parser\s*in feat\/parser$/ })
      .parentElement as HTMLElement;

    await click(within(row).getByRole('button', { name: 'Switch' }));

    expect(switchToMock).toHaveBeenCalledWith(store, 'feat/parser');
    expect(within(row).getByTitle('Delete feat/parser')).toBeInTheDocument();
  });

  it('folds a group away and brings it back', async () => {
    inTree();
    const group = screen.getByRole('button', { name: 'feat' });

    await click(group);

    expect(
      screen.queryByRole('button', { name: /^parser\s*in feat\/parser$/ }),
    ).toBeNull();

    await click(screen.getByRole('button', { name: 'feat' }));

    expect(
      screen.getByRole('button', { name: /^parser\s*in feat\/parser$/ }),
    ).toBeInTheDocument();
  });

  it('leaves the groups that hide nothing folded', async () => {
    const store = inTree([
      ...NESTED,
      branch({ name: 'chore/logs', oid: 'c'.repeat(40) }),
    ]);
    await click(screen.getByRole('button', { name: 'feat' }));
    await click(screen.getByRole('button', { name: 'chore' }));

    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'f'.repeat(40),
        ref: 'refs/heads/feat/ui/tabs',
      });
    });

    // `feat` had to open for the row to exist; `chore` hides nothing the
    // selection named, and a selection is not a reason to undo somebody's
    // folding elsewhere in the list.
    expect(
      screen.getByRole('button', { name: /^tabs\s*in feat\/ui\/tabs$/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^logs\s*in chore\/logs$/ })).toBeNull();
  });

  it('lets the user fold the same selection away again', async () => {
    // The unfolding happens when the selection *changes*. Re-opening a group
    // the user has just closed, over a selection they already saw, would make
    // the fold un-closeable.
    const store = inTree();
    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'f'.repeat(40),
        ref: 'refs/heads/feat/ui/tabs',
      });
    });

    await click(screen.getByRole('button', { name: 'feat' }));

    expect(
      screen.queryByRole('button', { name: /^tabs\s*in feat\/ui\/tabs$/ }),
    ).toBeNull();
  });

  // Without this the highlight a chip sets is drawn inside a folded group,
  // which from the user's side looks exactly like nothing having happened.
  it('unfolds what hides the branch a selection names', async () => {
    const store = inTree();
    await click(screen.getByRole('button', { name: 'feat' }));

    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'f'.repeat(40),
        ref: 'refs/heads/feat/ui/tabs',
      });
    });

    expect(
      screen.getByRole('button', { name: /^tabs\s*in feat\/ui\/tabs$/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the tag list', () => {
  const V1: Tag = {
    name: 'v1.0',
    oid: 'a'.repeat(40),
    object: 'a'.repeat(40),
    annotated: false,
    date: '2026-09-18T10:00:00Z',
    subject: '',
  };
  const V2: Tag = {
    name: 'v2.0',
    oid: 'f'.repeat(40),
    object: 'b'.repeat(40),
    annotated: true,
    date: '2026-09-19T10:00:00Z',
    subject: 'ship it',
  };

  function renderTags(tags: Tag[] = [V2, V1], remotes = [{ name: 'origin' }]): Store {
    return renderRefs((store) => {
      openRepo(store);
      store.dispatch({ type: 'branches/loaded', branches: BRANCHES });
      store.dispatch({ type: 'tags/loaded', tags });
      store.dispatch({
        type: 'remotes/loaded',
        remotes: remotes.map((one) => ({
          name: one.name,
          fetchUrl: `git@example.com:o/${one.name}.git`,
          pushUrl: `git@example.com:o/${one.name}.git`,
        })),
      });
    });
  }

  /**
   * A tag's row, found by the tag's whole name.
   *
   * Grouped, a row prints the segment below its group and keeps the full name
   * for a screen reader (`2.0 in v2.0`); flat, it prints the name itself. The
   * helper accepts either, so a test says which tag it means and not how the
   * list happens to be drawn.
   */
  function tagRow(name: string): HTMLElement {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return within(region('Tags')).getByRole('button', {
      // No space before `in`: the accessible name runs the row's text and its
      // screen-reader suffix together as `2.0in v2.0`.
      name: new RegExp(`(^|in )${escaped}$`),
    });
  }

  it('lists the tags in a section of their own, in the order git gave them', () => {
    renderTags();
    // git sorts by version, newest first, and the panel keeps that order —
    // inside the group these two now share as well as outside it.
    const names = within(region('Tags'))
      .getAllByRole('treeitem')
      // A group is a treeitem too, and its text is every row under it; only
      // the leaves are being ordered here.
      .filter((row) => !row.hasAttribute('aria-expanded'))
      .map((row) => row.textContent ?? '');
    expect(names[0]).toContain('2.0');
    expect(names[1]).toContain('1.0');
  });

  it('says how many there are, and says so when there are none', () => {
    renderTags([]);
    expect(screen.getByRole('button', { name: 'Tags, 0' })).toBeInTheDocument();
    expect(screen.getByText('No tags.')).toBeInTheDocument();
  });

  it('tells an annotated tag from a lightweight one, with its message', () => {
    renderTags();
    expect(tagRow('v2.0')).toHaveAttribute(
      'title',
      expect.stringContaining('Annotated tag v2.0 — ship it'),
    );
    expect(tagRow('v1.0')).toHaveAttribute(
      'title',
      expect.stringContaining('Lightweight tag v1.0'),
    );
  });

  it('selects the commit an annotated tag points into, not the tag object', async () => {
    const store = renderTags();

    await click(tagRow('v2.0'));

    // The oid, not the object: the tag object has no row in the history, so
    // selecting it would show nothing at all.
    expect(selectCommitMock).toHaveBeenCalledWith(
      store,
      'f'.repeat(40),
      'refs/tags/v2.0',
    );
  });

  it('marks the tag a chip in the history named, and not a branch of the same name', async () => {
    const store = renderTags([{ ...V1, name: 'release' }]);
    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/heads/release',
      });
    });
    expect(tagRow('release')).toHaveAttribute('aria-pressed', 'false');

    await act(async () => {
      store.dispatch({
        type: 'selection/commit',
        oid: 'a'.repeat(40),
        ref: 'refs/tags/release',
      });
    });
    expect(tagRow('release')).toHaveAttribute('aria-pressed', 'true');
  });

  it('asks before deleting, and deletes nothing until the question is answered', async () => {
    renderTags();

    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v1.0' }));

    expect(removeTagMock).not.toHaveBeenCalled();
    const question = dialog();
    expect(question).toHaveTextContent('Delete tag "v1.0"?');
    // Cancel holds the focus, so a stray Enter deletes nothing.
    expect(within(question).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('deletes with the question as the confirmation, and offers the way back', async () => {
    removeTagMock.mockResolvedValue(true);
    const store = renderTags();
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v2.0' }));

    await click(screen.getByRole('button', { name: 'Delete Tag' }));

    // `update-ref` on the tag *object*: `git tag v2.0 <commit>` would recreate
    // it as a lightweight tag and quietly drop the annotation.
    expect(removeTagMock).toHaveBeenCalledWith(
      store,
      'v2.0',
      'Delete tag "v2.0"?',
      `git update-ref refs/tags/v2.0 ${'b'.repeat(40)}`,
    );
  });

  it('after a local delete, asks about the copy origin still has', async () => {
    removeTagMock.mockResolvedValue(true);
    tagStillOnRemoteMock.mockResolvedValue(true);
    const store = renderTags();
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v2.0' }));

    await click(screen.getByRole('button', { name: 'Delete Tag' }));

    expect(tagStillOnRemoteMock).toHaveBeenCalledWith(
      store,
      'origin',
      'v2.0',
      'b'.repeat(40),
    );
    // Asked, never done: the remote delete waits for its own answer.
    expect(removeRemoteTagMock).not.toHaveBeenCalled();
    const question = dialog();
    expect(question).toHaveTextContent('origin still has it');
    expect(question).toHaveTextContent('for everyone who uses that remote');

    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(removeRemoteTagMock).toHaveBeenCalledWith(
      store,
      { remote: 'origin', tag: 'v2.0' },
      'Delete tag "v2.0" from origin — for everyone who uses that remote?',
      `git push origin ${'b'.repeat(40)}:refs/tags/v2.0`,
    );
  });

  it('asks nothing more when origin does not have the tag', async () => {
    removeTagMock.mockResolvedValue(true);
    tagStillOnRemoteMock.mockResolvedValue(false);
    renderTags();
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v2.0' }));

    await click(screen.getByRole('button', { name: 'Delete Tag' }));

    expect(tagStillOnRemoteMock).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('does not ask a remote when the local delete failed', async () => {
    removeTagMock.mockResolvedValue(false);
    renderTags();
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v2.0' }));
    await click(screen.getByRole('button', { name: 'Delete Tag' }));
    expect(tagStillOnRemoteMock).not.toHaveBeenCalled();
  });

  it('does not look for a remote copy in a repository with no remote', async () => {
    removeTagMock.mockResolvedValue(true);
    renderTags([V2, V1], []);
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v2.0' }));
    await click(screen.getByRole('button', { name: 'Delete Tag' }));
    expect(tagStillOnRemoteMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('cancels without deleting anything', async () => {
    renderTags();
    await click(within(region('Tags')).getByRole('button', { name: 'Delete tag v1.0' }));

    await click(screen.getByRole('button', { name: 'Cancel' }));

    expect(removeTagMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('offers the remote delete on the row menu, and says it goes for everyone', async () => {
    removeRemoteTagMock.mockResolvedValue('deleted');
    const store = renderTags();
    await act(async () => {
      fireEvent.contextMenu(tagRow('v2.0'));
    });

    await click(screen.getByRole('menuitem', { name: 'Delete tag on origin' }));

    const question = dialog();
    expect(question).toHaveTextContent('for everyone who uses that remote');
    await click(screen.getByRole('button', { name: 'Delete on origin' }));

    expect(removeRemoteTagMock).toHaveBeenCalledWith(
      store,
      { remote: 'origin', tag: 'v2.0' },
      'Delete tag "v2.0" from origin — for everyone who uses that remote?',
      `git push origin ${'b'.repeat(40)}:refs/tags/v2.0`,
    );
  });

  it('pushes a tag from the row menu', async () => {
    const store = renderTags();
    await act(async () => {
      fireEvent.contextMenu(tagRow('v1.0'));
    });

    await click(screen.getByRole('menuitem', { name: 'Push tag to origin' }));

    expect(pushTagToMock).toHaveBeenCalledWith(store, 'origin', 'v1.0');
  });

  it('cannot reach a remote the repository does not have', async () => {
    renderTags([V1], []);
    await act(async () => {
      fireEvent.contextMenu(tagRow('v1.0'));
    });

    expect(screen.getByRole('menuitem', { name: 'Push tag' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(
      screen.getByRole('menuitem', { name: 'Delete tag on remote' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('refuses to act while a git command is running', async () => {
    const store = renderTags();
    act(() => store.dispatch({ type: 'busy', busy: true }));

    expect(
      within(region('Tags')).getByRole('button', { name: 'Delete tag v1.0' }),
    ).toBeDisabled();
  });

  it('reports a failure to read the tags rather than showing an empty list', () => {
    renderRefs((store) => {
      openRepo(store);
      store.dispatch({ type: 'tags/failed', message: 'fatal: not a git repository' });
    });
    expect(within(region('Tags')).getByRole('alert')).toHaveTextContent(
      'Could not read the tags',
    );
  });
});

describe('folding the tag list', () => {
  afterEach(resetStoreRegistry);

  function tags(...names: string[]): Tag[] {
    return names.map((name) => ({
      name,
      oid: 'a'.repeat(40),
      object: 'a'.repeat(40),
      annotated: false,
      date: '2026-09-19T10:00:00Z',
      subject: '',
    }));
  }

  const RELEASES = tags('release-1.0.4', 'release-1.0.3', 'v2.0.0', 'v1.9.0', 'nightly');

  function renderTags(list: Tag[] = RELEASES): Store {
    return renderRefs((store) => {
      registerStore(store);
      openRepo(store);
      store.dispatch({ type: 'tags/loaded', tags: list });
    });
  }

  function inTags() {
    return within(region('Tags'));
  }

  function group(name: string): HTMLElement {
    return inTags().getByRole('button', { name });
  }

  function rowNames(): string[] {
    return inTags()
      .getAllByRole('treeitem')
      .filter((row) => !row.hasAttribute('aria-expanded'))
      .map((row) => row.textContent ?? '');
  }

  it('groups the tags by the prefix they share, hyphen included', () => {
    renderTags();

    // The half of every row that says nothing is said once, on the group.
    expect(group('release')).toBeInTheDocument();
    expect(group('v')).toBeInTheDocument();
    expect(inTags().getByRole('button', { name: /^nightly$/ })).toBeInTheDocument();
    expect(rowNames().some((text) => text.includes('1.0.4'))).toBe(true);
  });

  it('folds one group and leaves the others alone', async () => {
    renderTags();

    await click(group('release'));

    expect(rowNames().some((text) => text.includes('1.0.4'))).toBe(false);
    expect(rowNames().some((text) => text.includes('2.0.0'))).toBe(true);
  });

  it('folds every group at once when Shift is held', async () => {
    // The shortcut the list exists for: ten years of `release-…` tags are not
    // folded one at a time.
    renderTags();

    await act(async () => {
      fireEvent.click(group('release'), { shiftKey: true });
    });

    expect(group('release')).toHaveAttribute('aria-expanded', 'false');
    expect(group('v')).toHaveAttribute('aria-expanded', 'false');
    // A tag in no group has nothing to fold it away, and stays a row.
    expect(rowNames()).toEqual(['◇nightlyDelete']);
  });

  it('opens every group at once from a folded one', async () => {
    renderTags();
    await act(async () => {
      fireEvent.click(group('release'), { shiftKey: true });
    });

    await act(async () => {
      fireEvent.click(group('v'), { shiftKey: true });
    });

    expect(group('release')).toHaveAttribute('aria-expanded', 'true');
    expect(rowNames().some((text) => text.includes('1.0.4'))).toBe(true);
  });

  it('folds the groups with the section when Shift is held on its header', async () => {
    renderTags();
    const header = screen.getByRole('button', { name: 'Tags, 5' });
    expect(header).toHaveAttribute(
      'title',
      expect.stringContaining('Hold Shift to do the same to every group'),
    );

    await act(async () => {
      fireEvent.click(header, { shiftKey: true });
    });
    // Reopened plainly: the section is back, and its groups stayed folded.
    await click(screen.getByRole('button', { name: 'Tags, 5' }));

    expect(rowNames()).toEqual(['◇nightlyDelete']);
    expect(group('release')).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaves a plain click on the header alone', async () => {
    // Shift is the shortcut; without it the header does what it always did.
    renderTags();
    await click(screen.getByRole('button', { name: 'Tags, 5' }));
    await click(screen.getByRole('button', { name: 'Tags, 5' }));

    expect(rowNames().some((text) => text.includes('1.0.4'))).toBe(true);
  });

  it('can be switched back to plain names, and remembers that', async () => {
    const store = renderTags();

    await click(inTags().getByRole('button', { name: 'List' }));

    expect(inTags().queryByRole('tree')).toBeNull();
    expect(inTags().getByRole('button', { name: /^release-1\.0\.4$/ })).toBeTruthy();
    expect(store.getState().config.tagList).toBe('flat');
  });
});

describe('folding the branch tree', () => {
  afterEach(resetStoreRegistry);

  const NESTED: Branch[] = [
    branch({ name: 'main', current: true }),
    branch({ name: 'feat/ui', oid: 'f'.repeat(40) }),
    branch({ name: 'feat/parser', oid: 'e'.repeat(40) }),
    branch({ name: 'fix/crash', oid: 'd'.repeat(40) }),
    branch({ name: 'fix/leak', oid: 'c'.repeat(40) }),
  ];

  function inTree(): Store {
    const store = renderRefs((prepared) => {
      registerStore(prepared);
      openRepo(prepared);
      prepared.dispatch({ type: 'branches/loaded', branches: NESTED });
    });
    fireEvent.click(within(region('Branches')).getByRole('button', { name: 'Tree' }));
    return store;
  }

  it('folds every group in the list when Shift is held', async () => {
    inTree();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'feat' }), { shiftKey: true });
    });

    expect(screen.getByRole('button', { name: 'feat' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.getByRole('button', { name: 'fix' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    // `main` has no group to hide it, so it is still a row.
    expect(
      screen.getByRole('button', { name: /main\s*\(current branch\)/ }),
    ).toBeInTheDocument();
  });

  it('does not reach the other half of the panel', async () => {
    // "Everything" means this list. Local and Remote are two sections, and a
    // shortcut that folded both would be one the user cannot aim.
    inTree();
    const local = within(region('Local branches'));

    await act(async () => {
      fireEvent.click(local.getByRole('button', { name: 'feat' }), { shiftKey: true });
    });

    expect(
      within(region('Remote branches')).getByRole('button', { name: 'Remote, 0' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });
});
