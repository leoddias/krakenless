import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Branch, RepoStatus } from '../../git/types';
import {
  fetchRemote,
  forcePushCurrent,
  pullCurrent,
  pullMergeCurrent,
  pushCurrent,
  refreshBranches,
} from '../../state/actions';
import { StoreProvider } from '../../state/hooks';
import { createStore, type Store } from '../../state/store';
import { RemoteBar } from './RemoteBar';

vi.mock('../../state/actions', () => ({
  fetchRemote: vi.fn(),
  forcePushCurrent: vi.fn(),
  pullCurrent: vi.fn(),
  pullMergeCurrent: vi.fn(),
  pushCurrent: vi.fn(),
  refreshBranches: vi.fn(),
}));

const fetchMock = vi.mocked(fetchRemote);
const pullMock = vi.mocked(pullCurrent);
const pullMergeMock = vi.mocked(pullMergeCurrent);
const pushMock = vi.mocked(pushCurrent);
const forcePushMock = vi.mocked(forcePushCurrent);
const refreshBranchesMock = vi.mocked(refreshBranches);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue(true);
  pullMock.mockResolvedValue('pulled');
  pullMergeMock.mockResolvedValue('pulled');
  pushMock.mockResolvedValue(true);
  forcePushMock.mockResolvedValue(true);
  refreshBranchesMock.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

function statusOf(overrides: Partial<RepoStatus> = {}): RepoStatus {
  return {
    branch: 'main',
    head: 'a'.repeat(40),
    detached: false,
    ahead: 0,
    behind: 0,
    entries: [],
    hasConflicts: false,
    ...overrides,
  };
}

function remoteBranch(name: string): Branch {
  return { name, current: false, oid: 'b'.repeat(40), ahead: 0, behind: 0, remote: true };
}

/**
 * The checked-out branch as the branch list reports it.
 *
 * Its counts matter: the force push takes the oid *and* the count it names
 * from this one read, and refuses when they disagree with the status.
 */
function localBranch(ahead: number, behind: number, name = 'main'): Branch {
  return {
    name,
    current: true,
    oid: 'a'.repeat(40),
    ahead,
    behind,
    remote: false,
    upstream: `origin/${name}`,
  };
}

function openRepo(store: Store): void {
  store.dispatch({
    type: 'repo/opened',
    repo: { root: '/repo', gitDir: '/repo/.git', bare: false, empty: false },
  });
}

function renderBar(prepare: (store: Store) => void = () => {}): Store {
  const store = createStore();
  prepare(store);
  render(
    <StoreProvider store={store}>
      <RemoteBar />
    </StoreProvider>,
  );
  return store;
}

/** Repository open, status read, branch list read — the ordinary case. */
function renderReady(
  status: Partial<RepoStatus> = { upstream: 'origin/main' },
  branches: Branch[] = [remoteBranch('origin/main')],
): Store {
  return renderBar((store) => {
    // `repo/opened` resets derived state, so it has to come first.
    openRepo(store);
    store.dispatch({ type: 'status/loaded', status: statusOf(status) });
    store.dispatch({ type: 'branches/loaded', branches });
  });
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name });
}

describe('RemoteBar — panel states', () => {
  it('says no repository is open and disables every action', () => {
    renderBar();
    expect(screen.getByText('No repository open')).toBeInTheDocument();
    expect(button('Fetch')).toBeDisabled();
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    // One line, not one per button: the three actions are refused for the same
    // reason, and three copies of it is what the strip used to print.
    expect(screen.getAllByText('No repository is open.')).toHaveLength(1);
  });

  it('shows a loading state without inventing counts', () => {
    renderBar((store) => {
      openRepo(store);
      store.dispatch({ type: 'status/loading' });
    });
    expect(screen.getByText('Reading branch status…')).toBeInTheDocument();
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getAllByText(/Waiting for the branch status/)).toHaveLength(1);
    expect(screen.queryByText(/ahead/)).not.toBeInTheDocument();
  });

  it('shows a failed status read and refuses to act on it', () => {
    renderBar((store) => {
      openRepo(store);
      store.dispatch({ type: 'status/failed', message: 'git exploded', kind: 'timeout' });
    });
    expect(screen.getByText('Branch status unavailable')).toBeInTheDocument();
    expect(screen.getByText(/git exploded/)).toBeInTheDocument();
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getAllByText(/status could not be read/)).toHaveLength(1);
    // Fetch is read-only, so a failed status read does not block it.
    expect(button('Fetch')).toBeEnabled();
  });

  it('renders the ahead and behind counts of the current branch', () => {
    renderReady({ upstream: 'origin/main', ahead: 2, behind: 3 });
    expect(screen.getByText('main → origin/main')).toBeInTheDocument();
    expect(screen.getByText(/2 ahead, 3 behind/)).toBeInTheDocument();
  });

  it('says what git reported rather than showing two zeroes', () => {
    renderReady({ upstream: 'origin/main' });
    expect(
      screen.getByText(/Git reported no commits on either side/),
    ).toBeInTheDocument();
  });
});

describe('RemoteBar — actions', () => {
  it('fetches through the action layer', async () => {
    const store = renderReady();
    await act(async () => {
      fireEvent.click(button('Fetch'));
    });
    expect(fetchMock).toHaveBeenCalledWith(store);
    expect(screen.getByText(/Fetch finished/)).toBeInTheDocument();
  });

  it('pulls through the action layer', async () => {
    const store = renderReady();
    await act(async () => {
      fireEvent.click(button('Pull'));
    });
    expect(pullMock).toHaveBeenCalledWith(store);
    expect(screen.getByText(/Pull finished/)).toBeInTheDocument();
  });

  it('pushes to the upstream remote without setting it again', async () => {
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(pushMock).toHaveBeenCalledWith(store, { remote: 'origin', branch: 'main' });
    expect(screen.getByText('Push finished.')).toBeInTheDocument();
  });

  it('keeps Push itself free of any force, on a diverged branch', () => {
    renderReady({ upstream: 'origin/main', ahead: 1, behind: 1 });

    // Push is blocked outright and says why; overwriting the remote is a
    // separate control with its own question, never something Push does.
    expect(button('Push')).toBeDisabled();
    expect(screen.getByText(/Pull first, then push/)).toBeInTheDocument();
    expect(button('Pull (merge)')).toBeEnabled();
  });

  it('promises that an ordinary push never overwrites', () => {
    renderReady({ upstream: 'origin/main', ahead: 1 });
    expect(button('Push')).toBeEnabled();
    expect(screen.getByText(/never overwrites/)).toBeInTheDocument();
  });
});

describe('RemoteBar — publishing a branch with no upstream', () => {
  it('offers publish and sets the upstream', async () => {
    const store = renderReady({ upstream: undefined }, [remoteBranch('origin/main')]);
    expect(screen.getByText('main — no upstream')).toBeInTheDocument();
    expect(
      screen.getByText(/Pushes main to origin and sets origin\/main/),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(button('Publish branch'));
    });
    expect(pushMock).toHaveBeenCalledWith(store, {
      remote: 'origin',
      branch: 'main',
      setUpstream: true,
    });
    expect(
      screen.getByText(/Branch published and set as the upstream/),
    ).toBeInTheDocument();
  });

  it('lets the user choose between several known remotes', async () => {
    const store = renderReady({ branch: 'topic', upstream: undefined }, [
      remoteBranch('origin/main'),
      remoteBranch('fork/main'),
    ]);
    const select = screen.getByLabelText('Publish to');
    fireEvent.change(select, { target: { value: 'fork' } });

    await act(async () => {
      fireEvent.click(button('Publish branch'));
    });
    expect(pushMock).toHaveBeenCalledWith(store, {
      remote: 'fork',
      branch: 'topic',
      setUpstream: true,
    });
  });

  it('always offers the remote choice, even when it knows only one', () => {
    // The remote set is reconstructed from the branch list, so a silent default
    // could publish to a remote the user was never shown.
    renderReady({ upstream: undefined }, [remoteBranch('internal/main')]);
    const select = screen.getByLabelText('Publish to');
    expect(select).toHaveValue('internal');
  });

  it('does not blame a missing remote while the branch list is still unread', () => {
    renderBar((store) => {
      openRepo(store);
      store.dispatch({ type: 'status/loaded', status: statusOf() });
    });
    expect(button('Publish branch')).toBeDisabled();
    expect(screen.getByText(/Reading the list of remotes/)).toBeInTheDocument();
    expect(screen.queryByText(/git remote add/)).not.toBeInTheDocument();
  });

  it('says the branch list failed instead of claiming there is no remote', () => {
    renderBar((store) => {
      openRepo(store);
      store.dispatch({ type: 'status/loaded', status: statusOf() });
      store.dispatch({ type: 'branches/failed', message: 'no branches for you' });
    });
    expect(button('Publish branch')).toBeDisabled();
    expect(screen.getByText(/does not know which remotes exist/)).toBeInTheDocument();
    expect(screen.queryByText(/git remote add/)).not.toBeInTheDocument();
  });

  it('refuses to publish when it knows of no remote', () => {
    renderReady({ upstream: undefined }, []);
    expect(button('Publish branch')).toBeDisabled();
    expect(screen.getByText(/knows of no remote to publish to/)).toBeInTheDocument();
  });

  it('blocks pull on a branch that tracks nothing', () => {
    renderReady({ upstream: undefined });
    expect(button('Pull')).toBeDisabled();
    expect(screen.getByText(/no upstream\. Publish it first/)).toBeInTheDocument();
  });

  it('reads the branch list when it has not been loaded yet', async () => {
    const store = renderBar((prepared) => {
      openRepo(prepared);
      prepared.dispatch({ type: 'status/loaded', status: statusOf() });
    });
    await waitFor(() => expect(refreshBranchesMock).toHaveBeenCalledWith(store));
  });
});

describe('RemoteBar — refusals', () => {
  it('disables pull and push on a detached HEAD, with the reason in text', () => {
    renderReady({ branch: null, detached: true, upstream: undefined });
    expect(screen.getByText('Detached HEAD')).toBeInTheDocument();
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getAllByText(/HEAD is detached/).length).toBe(2);
    expect(button('Fetch')).toBeEnabled();
  });

  it('disables pull and push while a merge has unresolved conflicts', () => {
    renderReady({ upstream: 'origin/main', hasConflicts: true });
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getAllByText(/Some files have unresolved conflicts/)).toHaveLength(1);
    expect(button('Fetch')).toBeEnabled();
  });

  it('disables everything while the store is busy', () => {
    renderBar((store) => {
      openRepo(store);
      store.dispatch({
        type: 'status/loaded',
        status: statusOf({ upstream: 'origin/main' }),
      });
      store.dispatch({
        type: 'branches/loaded',
        branches: [remoteBranch('origin/main')],
      });
      store.dispatch({ type: 'busy', busy: true });
    });
    expect(button('Fetch')).toBeDisabled();
    expect(button('Pull')).toBeDisabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getAllByText(/Another git operation is already running/)).toHaveLength(
      1,
    );
  });

  it('points every button it refuses at the one line that explains them', () => {
    renderBar();
    const line = screen.getByText('No repository is open.');
    for (const label of ['Fetch', 'Pull', 'Push']) {
      // A shared sentence is drawn once, so the buttons sharing it have to
      // share its id — a disabled control whose description points at nothing
      // is announced as a button with no reason at all.
      expect(button(label)).toHaveAttribute('aria-describedby', line.id);
    }
  });

  it('does not repeat "something else is running" over its own progress line', async () => {
    let finish = (): void => {};
    pushMock.mockImplementation(
      async () =>
        await new Promise<boolean>((resolve) => {
          finish = () => resolve(true);
        }),
    );
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
      store.dispatch({ type: 'busy', busy: true });
    });

    // "Pushing…" already says why nothing else can run, and it says it better.
    expect(screen.queryByText(/Another git operation is already running/)).toBeNull();
    expect(screen.getByText('Pushing…')).toBeInTheDocument();
    expect(button('Fetch')).toHaveAttribute(
      'aria-describedby',
      screen.getByText('Pushing…').id,
    );

    await act(async () => {
      store.dispatch({ type: 'busy', busy: false });
      finish();
    });
  });

  it('draws a wait in a different colour from a refusal', () => {
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    act(() => store.dispatch({ type: 'busy', busy: true }));
    // Not the danger class the real refusals use: this one clears itself in a
    // moment, and red that means "wait" is red the user learns to ignore.
    const waiting = screen.getByText(/Another git operation is already running/);
    expect(waiting.className).toMatch(/waiting/);
    expect(waiting.className).not.toMatch(/reason/);
  });

  it('refuses to push a branch whose upstream has a different name', () => {
    renderReady({ upstream: 'origin/trunk', ahead: 1 });
    expect(button('Push')).toBeDisabled();
    expect(screen.getByText(/git push origin main:trunk/)).toBeInTheDocument();
  });
});

describe('RemoteBar — honesty about failure', () => {
  it('marks the running action on the button, not by reloading the window', () => {
    // A pull re-reads several panels. Blanking them all is how a two-second
    // fetch turns into the whole window reloading; the answer to "is it doing
    // anything?" belongs on the control that was pressed.
    let finish = (): void => {};
    pullMock.mockImplementation(
      () =>
        new Promise<'pulled'>((resolve) => {
          finish = () => resolve('pulled');
        }),
    );
    renderReady();

    fireEvent.click(button('Pull'));

    const spinner = button('Pull').querySelector('svg');
    expect(spinner?.getAttribute('class')).toMatch(/spinner/);

    act(() => finish());
  });

  it('does not report success when the action layer returns false', async () => {
    pushMock.mockResolvedValue(false);
    renderReady({ upstream: 'origin/main', ahead: 1 });

    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(screen.queryByText('Push finished.')).not.toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Push did not complete. Nothing was published.');
  });

  it('does not say "Pull finished" when the autostash came back conflicted', async () => {
    // The bug report: a green "Pull finished" beside a working tree full of
    // conflict markers. The warning notice and the conflict panel say it.
    pullMock.mockResolvedValue('autostash-conflicted');
    renderReady({ upstream: 'origin/main', behind: 2 });

    await act(async () => {
      fireEvent.click(button('Pull'));
    });
    expect(screen.queryByText(/Pull finished/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pull did not complete/)).not.toBeInTheDocument();
  });

  it('does not report a fast-forward that never happened', async () => {
    pullMock.mockResolvedValue(null);
    renderReady({ upstream: 'origin/main', behind: 2 });

    await act(async () => {
      fireEvent.click(button('Pull'));
    });
    expect(screen.queryByText(/Pull finished/)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Pull did not complete, and your branch was left as it was.',
    );
  });

  it('treats a thrown action as a failure too', async () => {
    fetchMock.mockRejectedValue(new Error('unexpected'));
    renderReady();

    await act(async () => {
      fireEvent.click(button('Fetch'));
    });
    expect(screen.queryByText(/Fetch finished/)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Fetch did not complete.');
    // The error text itself stays in the shell's notice, not duplicated here.
    expect(screen.queryByText(/unexpected/)).not.toBeInTheDocument();
  });

  it('drops the outcome when another repository is opened', async () => {
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(screen.getByText('Push finished.')).toBeInTheDocument();

    act(() => {
      store.dispatch({
        type: 'repo/opened',
        repo: { root: '/other', gitDir: '/other/.git', bare: false, empty: false },
      });
    });
    expect(screen.queryByText('Push finished.')).not.toBeInTheDocument();
  });

  it('drops the outcome once the panel describes a different branch', async () => {
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(screen.getByText('Push finished.')).toBeInTheDocument();

    act(() => {
      store.dispatch({
        type: 'status/loaded',
        status: statusOf({ branch: 'topic', upstream: 'origin/topic' }),
      });
    });
    expect(screen.queryByText('Push finished.')).not.toBeInTheDocument();
  });

  it('clears the previous outcome when a new operation starts', async () => {
    fetchMock.mockResolvedValue(false);
    renderReady();
    await act(async () => {
      fireEvent.click(button('Fetch'));
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fetchMock.mockResolvedValue(true);
    await act(async () => {
      fireEvent.click(button('Fetch'));
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/Fetch finished/)).toBeInTheDocument();
  });
});

describe('RemoteBar — a diverged branch', () => {
  const diverged = { upstream: 'origin/main', ahead: 2, behind: 3 };

  it('turns Pull into the merge-pull and blocks Push with the way out', () => {
    renderReady(diverged);
    expect(button('Pull (merge)')).toBeEnabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getByText(/Pull first, then push/)).toBeInTheDocument();
  });

  it('asks before merging, and runs nothing until the user agrees', async () => {
    renderReady(diverged);
    fireEvent.click(button('Pull (merge)'));

    // The question names both refs and both counts; nothing has run yet.
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/origin\/main/);
    expect(dialog).toHaveTextContent(/2 commits/);
    expect(pullMergeMock).not.toHaveBeenCalled();
    expect(pullMock).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(button('Pull and merge'));
    });
    expect(pullMergeMock).toHaveBeenCalledTimes(1);
    // The confirmation reason is the sentence the user read.
    expect(pullMergeMock.mock.calls[0]?.[1]).toMatch(/merge origin\/main into main/i);
    expect(screen.getByText(/The upstream was merged/)).toBeInTheDocument();
  });

  it('runs nothing when the question is cancelled', () => {
    renderReady(diverged);
    fireEvent.click(button('Pull (merge)'));
    fireEvent.click(button('Cancel'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(pullMergeMock).not.toHaveBeenCalled();
  });

  it('adds no outcome line for a conflicted stop — the notice and banner narrate it', async () => {
    pullMergeMock.mockResolvedValue('conflicted');
    renderReady(diverged);
    fireEvent.click(button('Pull (merge)'));
    await act(async () => {
      fireEvent.click(button('Pull and merge'));
    });
    expect(screen.queryByText(/Pull finished/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('adds no "Pull finished" when the merge landed but the autostash conflicted', async () => {
    pullMergeMock.mockResolvedValue('autostash-conflicted');
    renderReady(diverged);
    fireEvent.click(button('Pull (merge)'));
    await act(async () => {
      fireEvent.click(button('Pull and merge'));
    });
    expect(screen.queryByText(/Pull finished/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pull did not complete/)).not.toBeInTheDocument();
  });

  it('reports a failed merge-pull as one', async () => {
    pullMergeMock.mockResolvedValue(null);
    renderReady(diverged);
    fireEvent.click(button('Pull (merge)'));
    await act(async () => {
      fireEvent.click(button('Pull and merge'));
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Pull did not complete/);
  });
});

describe('RemoteBar — a branch merely behind', () => {
  it('keeps the fast-forward pull and blocks only the push', () => {
    renderReady({ upstream: 'origin/main', ahead: 0, behind: 2 });
    expect(button('Pull')).toBeEnabled();
    expect(button('Push')).toBeDisabled();
    expect(screen.getByText(/2 commits this branch does not/)).toBeInTheDocument();
  });
});

describe('RemoteBar — the button that just succeeded', () => {
  it('turns the push button green with a check, and says so to assistive technology', async () => {
    // A push that worked used to be one grey line under the toolbar — the
    // same weight the app gives "nothing happened".
    renderReady({ upstream: 'origin/main', ahead: 1 });
    expect(button('Push')).not.toHaveAttribute('data-done');

    await act(async () => {
      fireEvent.click(button('Push'));
    });

    expect(button('Push')).toHaveAttribute('data-done', 'true');
    expect(button('Push').querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Push finished.');
    // Only the button that ran: the others stay as they were.
    expect(button('Fetch')).not.toHaveAttribute('data-done');
    expect(button('Pull')).not.toHaveAttribute('data-done');
  });

  it('marks the pull the same way', async () => {
    renderReady();
    await act(async () => {
      fireEvent.click(button('Pull'));
    });
    expect(button('Pull')).toHaveAttribute('data-done', 'true');
  });

  it('does not mark a push that failed', async () => {
    pushMock.mockResolvedValue(false);
    renderReady({ upstream: 'origin/main', ahead: 1 });

    await act(async () => {
      fireEvent.click(button('Push'));
    });

    expect(button('Push')).not.toHaveAttribute('data-done');
    expect(screen.getByRole('alert')).toHaveTextContent('Push did not complete');
  });

  it('drops the mark when the branch changes underneath it', async () => {
    const store = renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(button('Push')).toHaveAttribute('data-done', 'true');

    act(() => {
      store.dispatch({
        type: 'status/loaded',
        status: statusOf({ branch: 'release', upstream: 'origin/release' }),
      });
    });

    expect(button('Push')).not.toHaveAttribute('data-done');
  });
});

describe('RemoteBar — the green fades, the sentence stays', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the mark off the button after a few seconds and keeps the outcome', async () => {
    // A control that stays highlighted stops reading as "this just happened"
    // and starts reading as a state the button is in.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    expect(button('Push')).toHaveAttribute('data-done', 'true');

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(button('Push')).not.toHaveAttribute('data-done');
    // The answer to "did it work?" outlives the moment of feedback.
    expect(screen.getByRole('status')).toHaveTextContent('Push finished.');
  });

  it('keeps the mark for the whole five seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });

    act(() => {
      vi.advanceTimersByTime(4_900);
    });

    expect(button('Push')).toHaveAttribute('data-done', 'true');
  });

  it('gives a second action its own five seconds', async () => {
    // The first countdown must not fire into the second action and take the
    // green off a button that had only just earned it.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderReady({ upstream: 'origin/main', ahead: 1 });
    await act(async () => {
      fireEvent.click(button('Push'));
    });
    act(() => {
      vi.advanceTimersByTime(4_000);
    });

    await act(async () => {
      fireEvent.click(button('Fetch'));
    });
    // The push's countdown had 1s left; the fetch's has just started.
    act(() => {
      vi.advanceTimersByTime(2_000);
    });

    expect(button('Fetch')).toHaveAttribute('data-done', 'true');
    expect(button('Push')).not.toHaveAttribute('data-done');
  });
});

describe('RemoteBar — force push', () => {
  /** Diverged: one commit each way, agreed on by both reads. */
  function diverged(
    branches: Branch[] = [localBranch(1, 1), remoteBranch('origin/main')],
  ): Store {
    return renderReady({ upstream: 'origin/main', ahead: 1, behind: 1 }, branches);
  }

  it('is absent until the upstream has something this branch does not', () => {
    renderReady({ upstream: 'origin/main', ahead: 2 });

    expect(screen.queryByRole('button', { name: 'Force push' })).toBeNull();
    expect(button('Push')).toBeEnabled();
  });

  it('appears exactly where the ordinary push is refused for divergence', () => {
    diverged();

    expect(button('Force push')).toBeEnabled();
    expect(button('Push')).toBeDisabled();
    // The merge is still the first offer: the force is the other way out, not
    // the only one.
    expect(button('Pull (merge)')).toBeEnabled();
  });

  it('asks first, naming what comes off the remote branch', () => {
    diverged();

    fireEvent.click(button('Force push'));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Force push main over origin/main?');
    expect(dialog).toHaveTextContent('dropping 1 commit');
    // The oid the lease is taken against is in the sentence the user agrees
    // to: it is what finds those commits again afterwards.
    expect(dialog).toHaveTextContent('bbbbbbbbbb');
    expect(forcePushMock).not.toHaveBeenCalled();
  });

  it('pushes with the lease once confirmed, and reports it', async () => {
    const store = diverged();
    fireEvent.click(button('Force push'));

    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Force push',
        }),
      );
    });

    expect(forcePushMock).toHaveBeenCalledTimes(1);
    const [passedStore, intent, reason] = forcePushMock.mock.calls[0] ?? [];
    expect(passedStore).toBe(store);
    expect(intent).toEqual({
      remote: 'origin',
      branch: 'main',
      expect: 'b'.repeat(40),
    });
    // The reason is the dialog's own sentence, which is what the confirmation
    // token records the user as having agreed to.
    expect(reason).toContain('dropping 1 commit');
    expect(
      screen.getByText('Force push finished. The remote branch now matches yours.'),
    ).toBeInTheDocument();
  });

  it('does nothing when the question is dismissed', () => {
    diverged();
    fireEvent.click(button('Force push'));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(forcePushMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('refuses while the two reads of the counts disagree', () => {
    // What a background fetch landing between the two reads looks like: the
    // status still says 1 behind, the branch list (and the oid with it) knows
    // about four. Pushing here would drop three commits the panel said did not
    // exist.
    renderReady({ upstream: 'origin/main', ahead: 1, behind: 1 }, [
      localBranch(1, 4),
      remoteBranch('origin/main'),
    ]);

    expect(button('Force push')).toBeDisabled();
    expect(screen.getByText(/two different answers/)).toBeInTheDocument();
  });

  it('pushes nothing when the branch moved while the question was open', async () => {
    // Nothing locks the repository while a dialog is on screen, and the
    // refspec sends whatever the branch points at when it runs. The
    // confirmation was about one set of commits and one remote oid.
    const store = diverged();
    fireEvent.click(button('Force push'));

    act(() => {
      store.dispatch({
        type: 'branches/loaded',
        branches: [
          localBranch(1, 3),
          { ...remoteBranch('origin/main'), oid: 'f'.repeat(40) },
        ],
      });
      store.dispatch({
        type: 'status/loaded',
        status: statusOf({ upstream: 'origin/main', ahead: 1, behind: 3 }),
      });
    });
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Force push' }),
      );
    });

    expect(forcePushMock).not.toHaveBeenCalled();
    expect(
      screen.getByText(/moved while the question was on screen/),
    ).toBeInTheDocument();
  });

  it('refuses without the oid it would lease against', () => {
    // The branch list has no `origin/main` — an unfetched remote, a pruned
    // ref. A bare `--force-with-lease` would push anyway, leasing against
    // whatever the last background fetch happened to write.
    diverged([localBranch(1, 1), remoteBranch('origin/other')]);

    expect(button('Force push')).toBeDisabled();
    expect(screen.getByText(/cannot lease the push against it/)).toBeInTheDocument();
  });

  it('refuses when this branch has nothing of its own to put there', () => {
    // Behind only: the force push would delete commits and add nothing.
    renderReady({ upstream: 'origin/main', ahead: 0, behind: 2 }, [
      localBranch(0, 2),
      remoteBranch('origin/main'),
    ]);

    expect(button('Force push')).toBeDisabled();
    expect(screen.getByText(/would only delete work/)).toBeInTheDocument();
  });

  it('reports a refused lease as a failure that changed nothing', async () => {
    forcePushMock.mockResolvedValue(false);
    diverged();
    fireEvent.click(button('Force push'));

    await act(async () => {
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'Force push',
        }),
      );
    });

    expect(
      screen.getByText(
        /Force push did not complete\. The remote branch was left as it was\./,
      ),
    ).toBeInTheDocument();
  });
});
