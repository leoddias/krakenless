/**
 * The way through a stash that came back conflicted — usually a pull's
 * autostash.
 *
 * Git keeps no state for this: no `MERGE_HEAD`, nothing to continue or abort.
 * The index has conflicts, the stash is still in the list, and what applied
 * cleanly is *staged*. Without this panel the screen said "the way to carry
 * on is under the commit box" and showed nothing there, and once the files were
 * resolved the user's own work sat staged next to a stash nobody explained.
 *
 * Two moments, one panel:
 *
 * - while files are conflicted, it says what happened and that nothing is lost;
 * - once none are, and the app knows which stash git kept (`keptAutostash`),
 *   it offers the last step a clean pop would have taken itself: unstage the
 *   changes and drop that entry — asked first, since dropping is a removal,
 *   and found by oid, so a stash made since is never the one dropped.
 */

import { useState, type ReactNode } from 'react';
import { finishKeptAutostash } from '../../state/actions';
import { useAppState, useStore } from '../../state/hooks';
import { isBusy } from '../../state/store';
import { dropAutostashQuestion } from './stashConflict';
import styles from './OperationPanel.module.css';

export function StashConflictPanel(): ReactNode {
  const store = useStore();
  const status = useAppState((state) => state.status);
  const kept = useAppState((state) => state.keptAutostash);
  const busy = useAppState(isBusy);
  const [asking, setAsking] = useState(false);

  const conflicted =
    status.state === 'ready'
      ? status.value.entries.filter((entry) => entry.conflicted).length
      : 0;

  if (conflicted === 0 && kept === null) return null;

  if (conflicted > 0) {
    return (
      <section className={styles.panel} aria-label="Stashed changes conflicted">
        <p className={styles.progress}>Your stashed changes conflicted.</p>
        <p className={styles.hint}>
          {conflicted === 1
            ? 'Resolve the conflicted file above'
            : `Resolve the ${String(conflicted)} conflicted files above`}{' '}
          — click one to compare &quot;Committed (HEAD)&quot; with &quot;Your uncommitted
          changes&quot; side by side. No merge is in progress, so there is nothing to
          continue or abort, and your changes are safe in the stash
          {kept === null ? '' : ` (autostash ${kept.slice(0, 10)})`} until you drop it.
        </p>
      </section>
    );
  }

  if (kept === null) return null;
  // Every file is resolved and the app knows which stash git kept.
  const oid = kept;
  return (
    <section className={styles.panel} aria-label="Stashed changes resolved">
      <p className={styles.progress}>Every conflict is resolved.</p>
      <p className={styles.hint}>
        Git staged your changes while it brought them back, and kept the autostash (
        {oid.slice(0, 10)}) because they conflicted. Finishing puts them back as
        uncommitted work and drops that stash — what a clean pull would have done.
      </p>
      {asking ? (
        <div className={styles.question} role="alertdialog" aria-label="Are you sure?">
          <p className={styles.questionText}>{dropAutostashQuestion(oid)}</p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setAsking(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => {
                setAsking(false);
                void finishKeptAutostash(store, dropAutostashQuestion(oid));
              }}
            >
              Unstage and drop the autostash
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => setAsking(true)}
          >
            Finish…
          </button>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy}
            title="Leave the changes staged and the stash in the list"
            onClick={() => store.dispatch({ type: 'autostash/cleared' })}
          >
            Keep the stash
          </button>
        </div>
      )}
    </section>
  );
}
