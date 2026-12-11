import { assertOid, assertRefName } from '../argsafety';
import type { GitCommand } from '../types';

/**
 * Builders for network operations.
 *
 * Network commands get a much longer timeout than local ones: a fetch over a
 * slow link is not a hung process, and killing it at the default 30s would look
 * like a failure the user cannot explain.
 */
const NETWORK_TIMEOUT_MS = 300_000;

/**
 * The tag lookup's own, much shorter limit. It only decides whether to *offer*
 * a follow-up question after a delete that already succeeded, and a dialog
 * held busy for five minutes on a network that drops packets is worse than
 * the question not being asked.
 */
const TAG_LOOKUP_TIMEOUT_MS = 15_000;

/** Lists remotes with both URLs, one line per direction. */
export function buildRemoteListCommand(): GitCommand {
  return { args: ['remote', '--verbose'] };
}

export interface FetchOptions {
  remote?: string;
  /** Removes local refs whose remote branch is gone. */
  prune?: boolean;
}

/**
 * Fetches, following the tags that point into the history being fetched.
 *
 * No `--no-tags`, which is what this used to pass and what made a tag somebody
 * else pushed invisible here forever: the release the whole team is talking
 * about simply did not exist in this app. Git's default is the honest middle —
 * a tag arrives when the commit it names does, and a tag on a branch nobody
 * fetched stays where it is. `--tags` is deliberately not passed either: it
 * pulls down every tag the remote has ever had, which on an old repository is
 * thousands of refs nobody asked for.
 *
 * `--prune` is paired with an explicit `--no-prune-tags`, and that pairing is
 * not decoration. `fetch.pruneTags=true` in the user's own config — a line
 * plenty of dotfiles carry — makes a plain `--prune` delete `refs/tags/*` that
 * the remote does not have, and a tag created here and never pushed is exactly
 * that. On a five-minute background timer that is silent data loss: the tag is
 * often the only name on a commit, and an unreferenced commit is eventually
 * collected. A tag that vanished upstream is not evidence it should vanish
 * here, and nothing in this app deletes a ref without being asked.
 */
export function buildFetchCommand(options: FetchOptions = {}): GitCommand {
  const args = ['fetch', '--progress'];
  if (options.prune === true) args.push('--prune', '--no-prune-tags');
  args.push(options.remote === undefined ? '--all' : assertRefName(options.remote));
  return { args, timeoutMs: NETWORK_TIMEOUT_MS };
}

/**
 * Pulls with `--ff-only`.
 *
 * A pull that can only fast-forward either succeeds cleanly or stops and says
 * why. The alternative — an implicit merge or rebase — makes a decision on the
 * user's behalf that can leave the repository mid-operation with conflicts they
 * did not ask for. Divergence is surfaced as an error and handled explicitly.
 *
 * `--autostash` for the reason the rebase carries it (ADR-0042): git refuses
 * to pull over a working tree whose files the pull would touch, and relaying
 * that refusal sends the user to a terminal to stash by hand. Git's own answer
 * is to stash before and restore after, and on a clean tree it costs nothing.
 * When the restore conflicts git says so and exits 0 — `pull` reads for it.
 */
export function buildPullCommand(): GitCommand {
  return {
    args: ['pull', '--ff-only', '--autostash', '--progress'],
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

/**
 * Pulls with an explicit merge — the escape hatch for a diverged branch.
 *
 * This is the operation `buildPullCommand` deliberately refuses to do
 * implicitly. It exists so divergence has an in-app resolution instead of a
 * dead end: fast-forward when possible, a merge commit when not. `--no-rebase`
 * pins the strategy against a `pull.rebase` config, because the confirmation
 * the user answered described a merge, not a rebase that rewrites their
 * commits. `--ff` pins it against `pull.ff=only` — without it, the very
 * config that surfaced the divergence would make the escape hatch refuse
 * too, and confirming would loop back to the same error forever. `--no-edit`
 * for the same reason merge has it: there is no terminal to host an editor.
 *
 * Not marked destructive for the reason merge is not: it only adds commits,
 * `ORIG_HEAD` names where the branch was, and a conflicted stop is undone by
 * `git merge --abort`. The confirmation this operation gets is the UI's.
 */
export function buildPullMergeCommand(): GitCommand {
  return {
    args: ['pull', '--no-rebase', '--ff', '--no-edit', '--autostash', '--progress'],
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

export interface PushOptions {
  remote: string;
  branch: string;
  /** Publishes a branch that has no upstream yet. */
  setUpstream?: boolean;
  /**
   * Force with lease, against the oid the user was shown.
   *
   * `expect` is the remote-tracking oid the UI had on screen when it asked the
   * question. Git's bare `--force-with-lease` leases against the local
   * remote-tracking ref, which is only as fresh as the last fetch *and* is
   * updated by any background fetch — including this app's own five-minute
   * one, which would quietly renew the lease on work the user never saw. The
   * explicit form leases against a value that came from the same read that
   * drew the counts, so a remote that moved since is a refusal rather than an
   * overwrite. Plain `--force` is not offered anywhere in this app.
   */
  forceWithLease?: { expect: string };
}

/**
 * Pushes one branch to its own name on a remote.
 *
 * The lease, when there is one, names the *remote* ref and the oid it must
 * still be at: `--force-with-lease=refs/heads/<branch>:<oid>`. Fully qualified
 * on that side too, for the reason the refspec is — a branch named `main` and
 * a tag named `main` are different refs, and the lease has to be about the one
 * being written.
 */
export function buildPushCommand(options: PushOptions): GitCommand {
  const args = ['push', '--progress'];
  if (options.setUpstream === true) args.push('--set-upstream');

  const branch = assertRefName(options.branch);
  if (options.forceWithLease !== undefined) {
    const expect = assertOid(options.forceWithLease.expect);
    args.push(`--force-with-lease=refs/heads/${branch}:${expect}`);
  }

  args.push(assertRefName(options.remote));
  // An explicit, fully-qualified refspec. A bare branch token would let a name
  // like `+main` be read as a force refspec, and a name like `refs/heads/x`
  // resolve somewhere unintended.
  args.push(`refs/heads/${branch}:refs/heads/${branch}`);
  return {
    args,
    destructive: options.forceWithLease !== undefined,
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

/**
 * Deletes one branch on a remote.
 *
 * The ref is fully qualified for the same reason the push refspec is, and here
 * it matters more: `git push origin --delete release` with both a branch and a
 * tag called `release` is ambiguous, and git either refuses or — with only one
 * of them present — deletes whichever it found. A delete that hits a tag
 * because a branch of that name was already gone is exactly the surprise this
 * app must not produce.
 *
 * Destructive, and not in the recoverable-by-git sense: the ref is gone from
 * the server for everyone the moment this returns. Its confirmation is
 * required by {@link deleteRemoteBranch}, and the way back — a push of the oid
 * the panel had on screen — is offered in the notice afterwards.
 */
export function buildDeleteRemoteBranchCommand(
  remote: string,
  branch: string,
): GitCommand {
  const name = assertRefName(branch);
  return {
    args: ['push', '--progress', assertRefName(remote), '--delete', `refs/heads/${name}`],
    destructive: true,
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

/**
 * Publishes one tag to a remote.
 *
 * A tag is created locally and then exists nowhere else: `git push` does not
 * carry tags along with commits, which is why a release tag so often lives on
 * one laptop until somebody notices.
 *
 * Fully qualified on both sides, for the reason the branch push is: a tag named
 * `+v1.0` would otherwise be read as a force refspec, and one named
 * `refs/tags/x` would resolve somewhere nobody meant. Never `--force`: a tag
 * that already exists on the remote is a name other people have already
 * fetched, and moving it is the kind of edit that shows up in no diff. Git's
 * refusal is reported instead.
 */
export function buildPushTagCommand(remote: string, tag: string): GitCommand {
  const name = assertRefName(tag);
  return {
    args: [
      'push',
      '--progress',
      assertRefName(remote),
      `refs/tags/${name}:refs/tags/${name}`,
    ],
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

/**
 * Deletes a tag on a remote.
 *
 * Fully qualified for the reason the branch delete is, and here the example is
 * not hypothetical: `git push origin --delete release` in a repository with
 * both a branch and a tag called `release` is ambiguous, and git will either
 * refuse or delete whichever one it happens to find. Naming `refs/tags/` says
 * which of the two the user answered a question about.
 *
 * Destructive, and irreversible from the server's side the moment it returns:
 * anyone who already fetched the tag keeps it, and everyone who has not stops
 * being able to. The way back — a push of the object the panel had on screen —
 * is offered in the notice afterwards, and it only works while this repository
 * still holds that object.
 */
export function buildDeleteRemoteTagCommand(remote: string, tag: string): GitCommand {
  const name = assertRefName(tag);
  return {
    args: ['push', '--progress', assertRefName(remote), '--delete', `refs/tags/${name}`],
    destructive: true,
    timeoutMs: NETWORK_TIMEOUT_MS,
  };
}

/**
 * Asks a remote whether it has one tag, without fetching anything.
 *
 * Read-only: `ls-remote` lists what the server advertises and writes nothing
 * here. `--refs` leaves out the peeled `^{}` line an annotated tag adds, and
 * the pattern is fully qualified, but `ls-remote` matches patterns by their
 * *tail* — `refs/tags/v1.0` also matches `refs/tags/old/refs/tags/v1.0` — so
 * the parser keeps only the exact ref. The `--` ends the options before the
 * remote, so the remote can never be read as a flag even if a check upstream
 * ever let one through.
 */
export function buildRemoteTagLookupCommand(remote: string, tag: string): GitCommand {
  const name = assertRefName(tag);
  return {
    args: [
      'ls-remote',
      '--tags',
      '--refs',
      '--',
      assertRefName(remote),
      `refs/tags/${name}`,
    ],
    timeoutMs: TAG_LOOKUP_TIMEOUT_MS,
  };
}

/** Aborts an in-progress merge, returning the tree to its pre-merge state. */
export function buildMergeAbortCommand(): GitCommand {
  return { args: ['merge', '--abort'], destructive: true };
}
