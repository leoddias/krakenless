import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepoStatus, StatusEntry } from '../../git/types';
import { finishKeptAutostash } from '../../state/actions';
import { StoreProvider } from '../../state/hooks';
import { createStore, type Store } from '../../state/store';
import { ConflictBanner } from '../conflicts/ConflictBanner';
import { dropAutostashQuestion } from './stashConflict';
import { StashConflictPanel } from './StashConflictPanel';

vi.mock('../../state/actions', () => ({
  finishKeptAutostash: vi.fn(),
  openInEditor: vi.fn(),
  openMergetool: vi.fn(),
  refreshStatus: vi.fn(),
}));

const finishMock = vi.mocked(finishKeptAutostash);
const HEAD = 'a'.repeat(40);
const STASH = 'c0ffee'.padEnd(40, '0');

function conflicted(path: string): StatusEntry {
  return {
    path,
    index: 'unmerged',
    worktree: 'unmerged',
    conflicted: true,
    conflictKind: 'UU',
  };
}

function status(entries: StatusEntry[]): RepoStatus {
  return {
    branch: null,
    head: HEAD,
    detached: false,
    entries,
    hasConflicts: entries.some((entry) => entry.conflicted),
  };
}

function renderPanel(entries: StatusEntry[], kept: string | null): Store {
  const store = createStore();
  store.dispatch({
    type: 'repo/opened',
    repo: { root: 'C:/repo', gitDir: 'C:/repo/.git', bare: false, empty: false },
  });
  store.dispatch({ type: 'status/loaded', status: status(entries) });
  if (kept !== null) store.dispatch({ type: 'autostash/kept', oid: kept });
  render(
    <StoreProvider store={store}>
      <ConflictBanner />
      <StashConflictPanel />
    </StoreProvider>,
  );
  return store;
}

beforeEach(() => {
  finishMock.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
});

describe('the banner with no operation in progress', () => {
  it('says what happened, and does not point at a button that is not there', () => {
    renderPanel([conflicted('docs/index.md')], STASH);

    const banner = screen.getByRole('alert', { name: 'Conflicts' });
    expect(banner).toHaveTextContent(/did not go back cleanly/);
    expect(banner).toHaveTextContent(/No merge is in progress/);
    expect(banner).not.toHaveTextContent(/under the commit box/);
  });
});

describe('StashConflictPanel', () => {
  it('shows nothing when there is nothing to say', () => {
    renderPanel([], null);
    expect(screen.queryByRole('region', { name: /Stashed changes/ })).toBeNull();
  });

  it('while files are conflicted, says nothing is lost and offers no drop', () => {
    renderPanel([conflicted('docs/index.md')], STASH);

    const panel = screen.getByRole('region', { name: 'Stashed changes conflicted' });
    expect(panel).toHaveTextContent('Resolve the conflicted file above');
    expect(panel).toHaveTextContent(`autostash ${STASH.slice(0, 10)}`);
    expect(screen.queryByRole('button', { name: /Finish/ })).toBeNull();
  });

  it('explains even when the app does not know which stash it was', () => {
    renderPanel([conflicted('a.txt'), conflicted('b.txt')], null);

    expect(
      screen.getByRole('region', { name: 'Stashed changes conflicted' }),
    ).toHaveTextContent('Resolve the 2 conflicted files above');
  });

  it('once resolved, asks before unstaging and dropping, then does exactly that', () => {
    const store = renderPanel([], STASH);

    fireEvent.click(screen.getByRole('button', { name: 'Finish…' }));
    expect(finishMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      dropAutostashQuestion(STASH),
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Unstage and drop the autostash' }),
    );
    expect(finishMock).toHaveBeenCalledWith(store, dropAutostashQuestion(STASH));
  });

  it('lets the user keep the stash, and then stops asking', () => {
    const store = renderPanel([], STASH);

    fireEvent.click(screen.getByRole('button', { name: 'Keep the stash' }));

    expect(store.getState().keptAutostash).toBeNull();
    expect(screen.queryByRole('region', { name: /Stashed changes/ })).toBeNull();
    expect(finishMock).not.toHaveBeenCalled();
  });
});
