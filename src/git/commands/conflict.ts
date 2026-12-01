/**
 * Builders for reading and resolving a conflicted path.
 *
 * The read side takes its content from the index rather than from the working
 * tree: the marked-up file on disk is ambiguous — a file may legitimately
 * contain a line of seven angle brackets — while the index stages are exactly
 * what each side had.
 */

import { assertPath, pathspec } from '../argsafety';
import type { GitCommand } from '../types';

/**
 * Reads one stage of a conflicted path: 1 is the ancestor, 2 ours, 3 theirs.
 *
 * `--textconv` is deliberately absent. A filter that turns a binary into
 * readable text is a display convenience, and a resolution built out of its
 * output would be written back as the file itself.
 */
export function buildShowStageCommand(stage: 1 | 2 | 3, path: string): GitCommand {
  // `:N:path` is the index-stage syntax, and it is a *revision*, not a
  // pathspec: it travels as one argument with no `--` in front of it, so the
  // path inside it is checked before it is spliced in.
  return { args: ['show', `:${String(stage)}:${assertPath(path)}`] };
}

/** One side of a two-way conflict, as git's checkout flags name it. */
export type ConflictSideName = 'ours' | 'theirs';

/**
 * Puts one side's whole version of a conflicted path in the working tree.
 *
 * Byte for byte from the index stage, which is what makes it the way out for a
 * binary, a file that is not UTF-8, or one too large to compare: nothing passes
 * through a decoder on the way. It overwrites the marked-up file on disk, so it
 * is destructive and confirmed — the other side stays in the index until the
 * path is staged, and in its commit after that.
 */
export function buildCheckoutSideCommand(
  side: ConflictSideName,
  path: string,
): GitCommand {
  return {
    args: ['checkout', side === 'ours' ? '--ours' : '--theirs', ...pathspec([path])],
    destructive: true,
  };
}

/**
 * Resolves a conflicted path as deleted — the answer when the side the user
 * keeps is the one that deleted it. Removes the file from disk as well as the
 * index, which is what "deleted" means, and is confirmed for that reason.
 */
export function buildRemoveConflictedCommand(path: string): GitCommand {
  return { args: ['rm', '--quiet', ...pathspec([path])], destructive: true };
}
