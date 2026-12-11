/**
 * The commit context menu, and the questions its items ask.
 *
 * This component outlives the menu on purpose. Choosing "Reset main to this
 * commit — hard" closes the menu and opens a question; if the menu owned the
 * question, dismissing one would dismiss the other. So the host stays mounted
 * from the right-click until either the menu is dismissed with nothing chosen
 * or a question has been answered.
 *
 * Every destructive item is two steps and never one, the same rule the refs
 * panel follows: the string the user reads in the question is the string handed
 * to the action layer as the confirmation reason, so the token the git layer
 * validates is literally what they agreed to. And the branch named in that
 * string is re-checked against HEAD inside the git layer before anything runs
 * (see `src/git/commits.ts`) — the question and the command are separated by a
 * dialog, and HEAD can move in between.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { hasTrackedChanges } from '../../git/status';
import type { Commit, StashEntry, Tag } from '../../git/types';
import {
  checkoutCommit,
  cherryPickCommit,
  createBranchAt,
  createTagAt,
  pushCurrent,
  pushTagTo,
  rebaseBranchOnto,
  removeRemoteBranch,
  removeRemoteTag,
  removeStash,
  removeTag,
  tagStillOnRemote,
  resetBranchTo,
  restoreStash,
  revertCommitOnHead,
} from '../../state/actions';
import { useAppState, useStore } from '../../state/hooks';
import { isBusy } from '../../state/store';
import { ContextMenu, type MenuSection } from '../shell/ContextMenu';
import { copyText } from '../shell/clipboard';
import { BRANCH_NOUN, TAG_NOUN, refNameError, type RefNoun } from '../shell/refName';
import { trapTab } from '../shell/trapTab';
import {
  candidateRemotes,
  preferredRemote,
  pushIntent,
  readUpstream,
  type Gate,
  type PushIntent,
} from '../remote/remotes';
import {
  applyStashQuestion,
  deleteRemoteBranchQuestion,
  dropRecoveryCommand,
  dropStashQuestion,
  deleteRemoteTagDetail,
  deleteRemoteTagQuestion,
  deleteTagDetail,
  deleteTagQuestion,
  popStashQuestion,
  remoteDeleteRecovery,
  remoteTagDeleteRecovery,
  tagRestoreCommand,
} from '../refs/labels';
import {
  buildCommitMenu,
  buildStashMenu,
  commitLabel,
  rebaseQuestion,
  resetQuestion,
  type CommitAction,
  type CommitMenuItem,
} from './commitMenu';
import { deleteBranchDialog, localBranchAfterRemoteDelete } from './branchDialog';
import { mergeDialog } from './mergeDialog';
import styles from './CommitActions.module.css';

/** Where the menu was opened, and on what. */
export interface CommitMenuTarget {
  commit: Commit;
  /**
   * Set when the row is a stash rather than a commit. It comes from the stash
   * list, not from the commit, and it carries the oid the row was drawn from —
   * which is what lets the git layer refuse a `stash@{n}` that has shifted
   * since (any stash push renumbers them, including this app's own discard).
   */
  stash?: StashEntry;
  /** Viewport coordinates of the right-click. */
  x: number;
  y: number;
}

/** A question that needs a name (and sometimes a message) before it can run. */
interface NameDialog {
  kind: 'name';
  title: string;
  /** Which ref rules the field is checked against. */
  noun: RefNoun;
  /** Present for an annotated tag, which git will not create without one. */
  needsMessage: boolean;
  /** Present for a branch, which may or may not be switched to. */
  offersCheckout: boolean;
  /**
   * The remote a new tag can be published to as it is created, or `null` when
   * there is none to offer. A tag that is not pushed exists on this machine
   * only, and the moment somebody wants it pushed is usually the moment they
   * made it — but not always, which is why this is a choice and not a rule.
   */
  pushTo: string | null;
  /**
   * The branch that goes to the remote together with the tag, or `null` when
   * none can. Shown in the checkbox's label: the box publishes two refs, and a
   * label naming only one of them would be a lie about what the click does.
   */
  pushBranch: string | null;
  run: (values: {
    name: string;
    message: string;
    checkout: boolean;
    push: boolean;
  }) => Promise<unknown>;
}

/** A question that only needs a yes. */
export interface ConfirmDialog {
  kind: 'confirm';
  title: string;
  /** The consequence, in the words that become the confirmation reason. */
  question: string;
  /**
   * What the user needs to know that is not part of the reason they agree to —
   * git's own warning, usually. Kept out of `question` so the token the git
   * layer validates stays the one sentence the app minted for it.
   */
  detail?: string;
  confirmLabel: string;
  danger: boolean;
  /**
   * Label of a checkbox the confirming button waits for.
   *
   * Only for a question that arrives *in place of* another one: the dangerous
   * button appears where the harmless one just was, and a click already on its
   * way must not land on it. The refs panel arms its forced delete the same
   * way.
   */
  arm?: string;
  run: (reason: string) => Promise<unknown>;
  /**
   * The question that replaces this one, given what `run` returned, or `null`
   * when the interaction is over.
   *
   * A safe branch delete that git refuses is not a failure, it is a second
   * question — with git's warning in view and a different reason attached, so
   * the token the forced delete records is the one the user gave *after*
   * reading it.
   */
  escalate?: (result: unknown) => ConfirmDialog | null;
}

/**
 * A question whose answer is a commit message: the text arrives filled in and
 * the user edits it. Used to reword HEAD (see `rewordDialog.ts`).
 */
export interface MessageDialog {
  kind: 'message';
  title: string;
  /** What will happen, in the words that become the confirmation reason. */
  question: string;
  /** Shown as a danger notice when the rewrite is one others may notice. */
  warning?: string;
  /** The message as it stands, exactly as git has it. */
  initial: string;
  confirmLabel: string;
  run: (message: string, reason: string) => Promise<unknown>;
}

type Dialog = NameDialog | ConfirmDialog | MessageDialog;

export function CommitActions({
  target,
  onDismiss,
  onEditMessage,
}: {
  target: CommitMenuTarget;
  onDismiss: () => void;
  /**
   * Opens HEAD's message for editing. The history list owns that dialog,
   * because the message has to be read from git first and this host closes
   * with the menu when no question is set by then.
   */
  onEditMessage: (commit: Commit) => void;
}): ReactNode {
  const store = useStore();
  const busy = useAppState(isBusy);
  const status = useAppState((state) => state.status);
  const remotes = useAppState((state) => state.remotes);
  const repo = useAppState((state) => state.repo);
  const branches = useAppState((state) => state.branches);
  const tags = useAppState((state) => state.tags);
  const operation = useAppState((state) => state.operation);
  const worktrees = useAppState((state) => state.worktrees);
  const [menuOpen, setMenuOpen] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const commit = target.commit;
  // Three answers, not two: a name, `null` for a detached HEAD, `undefined`
  // while the status is unread. The menu says something different for each.
  const branch =
    status.state === 'ready'
      ? status.value.detached
        ? null
        : (status.value.branch ?? undefined)
      : undefined;

  /**
   * The tag this row names, as the tag list read it, or `null`.
   *
   * A chip says a tag is on this commit; it does not say whether it is
   * annotated or what object it points at, and both of those decide how the
   * tag is put back after a delete. Looked up rather than carried on the
   * action, because the menu is built from the commit and the list is read
   * from git.
   */
  const tagNamed = (name: string): Tag | null =>
    tags.state === 'ready' ? (tags.value.find((one) => one.name === name) ?? null) : null;

  // The remote a new tag would be published to — `origin` when there is one,
  // else the first — the same rule the refs panel's tag menu follows, so the
  // two cannot offer different answers to "which remote".
  const tagRemote = preferredRemote(remotes);

  /*
    The branch the tag's push carries with it, or `null`.

    A tag pushed on its own can land on a remote that has never seen the commit
    under any branch: the ref is there, nothing else points into that history,
    and everyone who fetches gets a tag hanging off commits their branches do
    not contain. So the box publishes both, and the branch goes through the
    same gate the remote toolbar's Push button uses — same refusals for a
    detached HEAD, a branch that is behind, an upstream under another name.
    Only to the remote the tag itself goes to: pushing the branch somewhere the
    checkbox did not name is not what was ticked.

    Read in this render and captured by the dialog's `run`, like every other
    decision this menu makes between a question and its command. It is a plain
    push, so a branch that moved underneath it is git's to refuse.
  */
  const branchIntent = pushIntent({
    repoOpen: repo.state === 'ready',
    busy,
    statusState: status.state,
    hasConflicts: status.state === 'ready' && status.value.hasConflicts,
    upstream: readUpstream(status),
    branchesState: branches.state,
    publishRemote: candidateRemotes(branches, remotes)[0] ?? null,
    // Only a force push leases, and this one never forces.
    lease: null,
  } satisfies Gate);
  const branchPush: PushIntent | null =
    branchIntent !== null && branchIntent.remote === tagRemote ? branchIntent : null;

  const notify = (tone: 'info' | 'warning', message: string): void => {
    store.dispatch({ type: 'notice', notice: { tone, message } });
  };

  const copy = (text: string, what: string): void => {
    void copyText(text).then((copied) => {
      notify(
        copied ? 'info' : 'warning',
        copied
          ? `${what} was copied to the clipboard.`
          : `${what} could not be copied — this window has no clipboard access.`,
      );
    });
  };

  const perform = (action: CommitAction): void => {
    switch (action.kind) {
      case 'copy':
        copy(action.text, action.what);
        return;
      case 'checkout':
        void checkoutCommit(store, commit.oid);
        return;
      case 'cherry-pick':
        void cherryPickCommit(store, commit.oid);
        return;
      case 'revert':
        void revertCommitOnHead(store, commit.oid);
        return;
      case 'reword':
        onEditMessage(commit);
        return;
      case 'branch':
        setDialog({
          kind: 'name',
          title: `Create a branch at ${commitLabel(commit)}`,
          noun: BRANCH_NOUN,
          needsMessage: false,
          offersCheckout: true,
          pushTo: null,
          pushBranch: null,
          run: ({ name, checkout }) =>
            createBranchAt(store, name, commit.oid, { checkout }),
        });
        return;
      case 'tag':
        setDialog({
          kind: 'name',
          title: `${action.annotated ? 'Create an annotated tag' : 'Create a tag'} at ${commitLabel(commit)}`,
          noun: TAG_NOUN,
          needsMessage: action.annotated,
          offersCheckout: false,
          pushTo: tagRemote,
          pushBranch: branchPush?.branch ?? null,
          run: async ({ name, message, push }) => {
            const created = await createTagAt(
              store,
              name,
              commit.oid,
              action.annotated ? { message } : {},
            );
            // Only if the tag exists: pushing a name git refused to create
            // would report a second failure about the first one.
            if (!created || !push || tagRemote === null) return created;
            // The branch first, so the remote has the history the tag points
            // into before the tag names it. A push git refuses reports itself
            // and does not cancel the tag: `push refs/tags/x` carries every
            // object the tag needs on its own.
            if (branchPush !== null) await pushCurrent(store, branchPush);
            await pushTagTo(store, tagRemote, name);
            return created;
          },
        });
        return;
      case 'push-tag':
        void pushTagTo(store, action.remote, action.tag);
        return;
      case 'merge':
        setDialog(mergeDialog(store, action.branch, action.ref, action.label));
        return;
      case 'rebase':
        setDialog({
          kind: 'confirm',
          title: `Rebase ${action.branch} onto this commit?`,
          question: rebaseQuestion(action.branch, commit, {
            autostash: action.autostash,
          }),
          confirmLabel: 'Rebase',
          danger: true,
          run: (reason) => rebaseBranchOnto(store, action.branch, commit.oid, reason),
        });
        return;
      case 'reset':
        setDialog({
          kind: 'confirm',
          title: `Reset ${action.branch} to this commit?`,
          question: resetQuestion(action.branch, action.mode, commit),
          confirmLabel: `Reset (${action.mode})`,
          // Only the hard reset takes uncommitted work off disk; the other two
          // move a branch, which the reflog can undo.
          danger: action.mode === 'hard',
          run: (reason) =>
            resetBranchTo(store, action.branch, commit.oid, action.mode, reason),
        });
        return;
      case 'delete-branch':
        setDialog(deleteBranchDialog(store, action.name));
        return;
      case 'delete-tag': {
        // The object is read from the tag list rather than from the row: a chip
        // says a tag is here, not what kind it is, and an annotated tag is put
        // back by naming its tag object. `null` when the list has not been read
        // — the delete still happens, without a way back being promised.
        const known = tagNamed(action.name);
        // Decided now, like the local branch after a remote delete: the remote
        // list could change while the question is up.
        const remote = tagRemote;
        setDialog({
          kind: 'confirm',
          title: `Delete tag "${action.name}"?`,
          question: deleteTagQuestion(action.name),
          detail: deleteTagDetail(known === null ? null : tagRestoreCommand(known)),
          confirmLabel: 'Delete Tag',
          danger: true,
          // After the local delete, ask the remote whether it still has the
          // same tag — git keeps no remote-tracking tags to read that from —
          // and hand the answer to `escalate` as the remote's name. With the
          // tag list unread there is no object to compare, so nothing is
          // offered: a same-named tag elsewhere may be somebody else's.
          run: async (reason) => {
            const deleted = await removeTag(
              store,
              action.name,
              reason,
              known === null ? null : tagRestoreCommand(known),
            );
            if (!deleted || remote === null || known === null) return null;
            return (await tagStillOnRemote(store, remote, action.name, known.object))
              ? remote
              : null;
          },
          escalate: (result) =>
            typeof result === 'string'
              ? remoteTagDialog(
                  action.name,
                  result,
                  known,
                  `Also delete tag "${action.name}" on ${result}?`,
                )
              : null,
        });
        return;
      }
      case 'delete-remote-tag':
        setDialog(remoteTagDialog(action.tag, action.remote, tagNamed(action.tag)));
        return;
      case 'delete-remote-branch': {
        const ref = { remote: action.remote, branch: action.branch };
        const local = localBranchAfterRemoteDelete(
          `${action.remote}/${action.branch}`,
          branches,
          worktrees,
        );
        setDialog({
          kind: 'confirm',
          title: `Delete "${action.branch}" on ${action.remote}?`,
          question: deleteRemoteBranchQuestion(ref),
          detail:
            'The name disappears from the next fetch of everyone who uses that remote. The commits stay on the server until it collects them, which is what the recovery command below the notice pushes back.',
          confirmLabel: `Delete on ${action.remote}`,
          danger: true,
          // The oid is the one this row was drawn at, captured before the
          // delete: the refresh that follows prunes the ref it came from.
          run: (reason) =>
            removeRemoteBranch(store, ref, reason, remoteDeleteRecovery(ref, action.oid)),
          // The local branch is decided now, for the same reason: the push
          // takes the remote-tracking ref the rule reads (ADR-0066).
          escalate: (deleted) =>
            deleted === true && local !== null
              ? deleteBranchDialog(
                  store,
                  local,
                  `Also delete the local branch "${local}"?`,
                )
              : null,
        });
        return;
      }
      case 'stash':
        setDialog(stashDialog(action.entry, action.op));
        return;
    }
  };

  /**
   * The question a remote tag delete asks, and what it runs. Asked from the
   * menu, or after a local delete when the remote still has the tag.
   */
  function remoteTagDialog(
    tag: string,
    remote: string,
    known: Tag | null,
    title = `Delete tag "${tag}" on ${remote}?`,
  ): ConfirmDialog {
    const ref = { remote, tag };
    return {
      kind: 'confirm',
      title,
      question: deleteRemoteTagQuestion(ref),
      detail: deleteRemoteTagDetail(remote),
      confirmLabel: `Delete on ${remote}`,
      danger: true,
      run: (reason) =>
        removeRemoteTag(
          store,
          ref,
          reason,
          known === null ? null : remoteTagDeleteRecovery(ref, known.object),
        ),
    };
  }

  /**
   * The question a stash action asks, and what it runs.
   *
   * The question strings are the refs panel's own — the same words, so the two
   * places that can pop a stash cannot drift into describing it differently,
   * and so the confirmation reason the git layer records is the same either
   * way.
   */
  function stashDialog(entry: StashEntry, op: 'apply' | 'pop' | 'drop'): ConfirmDialog {
    if (op === 'drop') {
      const question = dropStashQuestion(entry);
      return {
        kind: 'confirm',
        title: 'Delete this stash?',
        question,
        confirmLabel: 'Delete Stash',
        danger: true,
        run: async () => {
          const dropped = await removeStash(store, entry, question);
          // `stash drop` only deletes the ref; the commit survives until git
          // collects it, and the oid is the only way to name it afterwards.
          // Saying so is the whole reason this is allowed to be one click.
          const recovery = dropRecoveryCommand(entry.oid);
          if (dropped && recovery !== null) {
            store.dispatch({
              type: 'notice',
              notice: {
                tone: 'info',
                message: `Dropped ${entry.ref}.`,
                undoHint: recovery,
              },
            });
          }
          return dropped;
        },
      };
    }

    const pop = op === 'pop';
    const question = pop ? popStashQuestion(entry) : applyStashQuestion(entry);
    return {
      kind: 'confirm',
      title: pop ? 'Pop this stash?' : 'Apply this stash?',
      question,
      confirmLabel: pop ? 'Pop Stash' : 'Apply Stash',
      // Applying writes over the working tree, but only where the stash
      // touched it, and git refuses outright rather than clobbering an edit.
      danger: false,
      run: (reason) => restoreStash(store, entry, { pop }, reason),
    };
  }

  const stash = target.stash;
  const sections: MenuSection[] = (
    stash === undefined
      ? buildCommitMenu({
          commit,
          branch,
          busy,
          hasConflicts: status.state === 'ready' && status.value.hasConflicts,
          hasLocalChanges: status.state === 'ready' && hasTrackedChanges(status.value),
          remotes,
          operation: operation.kind,
        })
      : buildStashMenu(stash, {
          busy,
          hasConflicts: status.state === 'ready' && status.value.hasConflicts,
        })
  ).map((section) => section.map(toMenuItem));

  function toMenuItem(item: CommitMenuItem): MenuSection[number] {
    const action = item.action;
    return {
      id: item.id,
      label: item.label,
      disabled: item.disabled,
      ...(action === undefined ? {} : { onSelect: () => perform(action) }),
      ...(item.submenu === undefined ? {} : { submenu: item.submenu.map(toMenuItem) }),
    };
  }

  return (
    <>
      {menuOpen && (
        <ContextMenu
          sections={sections}
          x={target.x}
          y={target.y}
          label={
            stash === undefined
              ? `Actions for commit ${commit.shortOid}`
              : `Actions for stash ${stash.ref}`
          }
          onClose={() => {
            setMenuOpen(false);
            // A menu closed without choosing anything is the end of the
            // interaction; one closed *by* a choice has a dialog behind it,
            // and `perform` has already set it by the time this runs.
            setDialog((current) => {
              if (current === null) onDismiss();
              return current;
            });
          }}
        />
      )}
      {dialog !== null && (
        <DialogHost
          dialog={dialog}
          onClose={onDismiss}
          busy={busy}
          onReplace={setDialog}
        />
      )}
    </>
  );
}

export function DialogHost({
  dialog,
  onClose,
  busy,
  onReplace,
}: {
  dialog: Dialog;
  onClose: () => void;
  busy: boolean;
  /**
   * Where a question that escalates into another one puts the second one. Hosts
   * that have no escalating questions leave it out, and `escalate` is then not
   * consulted at all.
   */
  onReplace?: (dialog: ConfirmDialog) => void;
}): ReactNode {
  /**
   * True from the moment the answer is given until the command has resolved.
   *
   * `state.busy` alone is not enough: the action layer clears it *before*
   * awaiting the refreshes that follow, so a second click in that window would
   * run the command twice against one answer. The refs panel guards the same
   * gap the same way.
   */
  const [running, setRunning] = useState(false);
  const locked = busy || running;

  const finish = (result: Promise<unknown>): void => {
    setRunning(true);
    void result
      .then((value) => {
        // A question that turns into another question: git refused the safe
        // form and said why, so the second one is asked with that in view
        // rather than reported as a failure the user has to start over from.
        const next =
          dialog.kind === 'confirm' && onReplace !== undefined
            ? (dialog.escalate?.(value) ?? null)
            : null;
        if (next !== null) {
          onReplace?.(next);
          return true;
        }
        return false;
      })
      .catch(() => false)
      .then((replaced) => {
        setRunning(false);
        // Whether it worked or not, the question has been answered. Failures
        // arrive in the notice bar, which outlives this dialog.
        if (!replaced) onClose();
      });
  };

  return (
    <div className={styles.backdrop} role="presentation">
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={dialog.title}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !locked) {
            event.stopPropagation();
            onClose();
            return;
          }
          trapTab(event);
        }}
      >
        <h2 className={styles.title}>{dialog.title}</h2>
        {dialog.kind === 'confirm' ? (
          // Keyed on the question: a question replaced by another one is a
          // fresh mount, so focus lands on Cancel again and an arming checkbox
          // starts unticked.
          <ConfirmBody
            key={dialog.question}
            dialog={dialog}
            locked={locked}
            onClose={onClose}
            onRun={finish}
          />
        ) : dialog.kind === 'message' ? (
          <MessageBody dialog={dialog} locked={locked} onClose={onClose} onRun={finish} />
        ) : (
          <NameBody dialog={dialog} locked={locked} onClose={onClose} onRun={finish} />
        )}
      </div>
    </div>
  );
}

function ConfirmBody({
  dialog,
  locked,
  onClose,
  onRun,
}: {
  dialog: ConfirmDialog;
  locked: boolean;
  onClose: () => void;
  onRun: (result: Promise<unknown>) => void;
}): ReactNode {
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const armId = useId();
  /** False until the user ticks the box, for a question that asks for one. */
  const [armed, setArmed] = useState(false);

  // Focus lands on Cancel, never on the button that does the thing: a stray
  // Enter after a right-click must not run a rebase.
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <>
      <p className={dialog.danger ? styles.questionDanger : styles.question}>
        {dialog.question}
      </p>
      {dialog.detail !== undefined && <p className={styles.detail}>{dialog.detail}</p>}
      {dialog.arm !== undefined && (
        <label className={styles.arm} htmlFor={armId}>
          <input
            id={armId}
            type="checkbox"
            checked={armed}
            disabled={locked}
            onChange={(event) => setArmed(event.target.checked)}
          />
          {dialog.arm}
        </label>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          ref={cancelRef}
          disabled={locked}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          className={dialog.danger ? styles.danger : styles.primary}
          ref={confirmRef}
          disabled={locked || (dialog.arm !== undefined && !armed)}
          // The question is the reason: what the user read is what the git
          // layer receives as the token's justification.
          onClick={() => onRun(dialog.run(dialog.question))}
        >
          {dialog.confirmLabel}
        </button>
      </div>
    </>
  );
}

function NameBody({
  dialog,
  locked,
  onClose,
  onRun,
}: {
  dialog: NameDialog;
  locked: boolean;
  onClose: () => void;
  onRun: (result: Promise<unknown>) => void;
}): ReactNode {
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [checkout, setCheckout] = useState(true);
  // Off by default: a tag is often made to mark something here long before
  // anyone else should see it, and publishing one is not undoable from this app.
  const [push, setPush] = useState(false);
  const [touched, setTouched] = useState(false);
  const nameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const nameError = refNameError(name, dialog.noun);
  const messageError =
    dialog.needsMessage && message.trim().length === 0
      ? 'An annotated tag needs a message — git has nothing to store without one.'
      : null;
  const error = nameError ?? messageError;

  const submit = (): void => {
    setTouched(true);
    if (error !== null || locked) return;
    onRun(dialog.run({ name, message, checkout, push }));
  };

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Name</span>
        <input
          className={styles.input}
          ref={nameRef}
          value={name}
          disabled={locked}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={touched && nameError !== null ? true : undefined}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => setTouched(true)}
        />
      </label>

      {dialog.needsMessage && (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Message</span>
          <textarea
            className={styles.textarea}
            value={message}
            disabled={locked}
            rows={3}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
      )}

      {dialog.offersCheckout && (
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={checkout}
            disabled={locked}
            onChange={(event) => setCheckout(event.target.checked)}
          />
          <span>Switch to the new branch</span>
        </label>
      )}

      {dialog.pushTo !== null && (
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={push}
            disabled={locked}
            onChange={(event) => setPush(event.target.checked)}
          />
          <span>
            {dialog.pushBranch === null
              ? `Push it to ${dialog.pushTo}`
              : `Push it and ${dialog.pushBranch} to ${dialog.pushTo}`}
          </span>
        </label>
      )}

      {touched && error !== null && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          disabled={locked}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={styles.primary}
          // Disabled only once the user has been told why, so an untouched
          // form does not present a dead button with no explanation.
          disabled={locked || (touched && error !== null)}
        >
          Create
        </button>
      </div>
    </form>
  );
}

function MessageBody({
  dialog,
  locked,
  onClose,
  onRun,
}: {
  dialog: MessageDialog;
  locked: boolean;
  onClose: () => void;
  onRun: (result: Promise<unknown>) => void;
}): ReactNode {
  const [message, setMessage] = useState(dialog.initial);
  const textRef = useRef<HTMLTextAreaElement | null>(null);

  // The caret goes to the end of the subject, where a typo is usually fixed
  // from, and nothing is selected: a stray keystroke must not replace it all.
  useEffect(() => {
    const text = textRef.current;
    if (text === null) return;
    text.focus();
    const subjectEnd = dialog.initial.indexOf('\n');
    const at = subjectEnd === -1 ? dialog.initial.length : subjectEnd;
    text.setSelectionRange(at, at);
  }, [dialog.initial]);

  const empty = message.trim().length === 0;
  // Saving an unchanged message would still give the commit a new hash (a new
  // committer date) for nothing, so it is not offered.
  const unchanged = message === dialog.initial;
  const disabled = locked || empty || unchanged;

  const submit = (): void => {
    if (disabled) return;
    onRun(dialog.run(message, dialog.question));
  };

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className={styles.question}>{dialog.question}</p>
      {dialog.warning !== undefined && (
        <p className={styles.questionDanger} role="status">
          {dialog.warning}
        </p>
      )}
      <label className={styles.field}>
        <span className={styles.fieldLabel}>Message</span>
        <textarea
          className={`${styles.textarea} ${styles.message}`}
          ref={textRef}
          value={message}
          disabled={locked}
          rows={6}
          spellCheck
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            // Enter is a newline in a message, so saving from the keyboard
            // takes Ctrl+Enter.
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              submit();
            }
          }}
        />
      </label>
      {empty && (
        <p className={styles.fieldError} role="alert">
          A commit needs a message.
        </p>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          disabled={locked}
          onClick={onClose}
        >
          Cancel
        </button>
        <button type="submit" className={styles.primary} disabled={disabled}>
          {dialog.confirmLabel}
        </button>
      </div>
    </form>
  );
}
