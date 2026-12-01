import {
  buildCommitDiffCommand,
  buildStagedDiffCommand,
  buildWorktreeDiffCommand,
  type DiffOptions,
} from './commands/diff';
import { parseDiff } from './parsers/diff';
import { runGit } from './runner';
import type { DiffSide, FileDiff, GitCommand, ParsedFileDiff } from './types';

export type { DiffOptions } from './commands/diff';

/**
 * Thin async layer over the diff builders and the parser.
 *
 * A file whose bytes are not valid UTF-8 (a Latin-1 source file, say) comes
 * back with replacement characters, and a patch built from those characters
 * no longer matches the blob it claims to patch — staging it would rewrite the
 * file's contents. This used to be refused for the *whole* diff, so one such
 * file anywhere in the working tree meant no diff opened at all, for any file.
 *
 * Now the output is read lossily and the damage is confined to where it is:
 * decoding only replaces the invalid sequences, so an entry with no U+FFFD in
 * its path or lines is byte-exact and fully usable, and an entry that has one
 * is marked `undecodable` — shown, and refused by every hunk action and by
 * the patch serializer. (A file that really contains U+FFFD is marked too:
 * read-only by mistake, never corrupted by it.) Binary files are unaffected:
 * without `--binary` git only prints `Binary files … differ`.
 */
async function diff(
  repo: string,
  command: GitCommand,
  side: DiffSide,
): Promise<FileDiff[]> {
  const output = await runGit(repo, command, { allowLossyOutput: true });
  // Stamped here, at the only place that knows which command produced the
  // text: the patch itself reads the same whichever comparison it came from,
  // and the side is what later decides staging direction.
  return parseDiff(output.stdout).map((file) =>
    output.stdoutLossy && carriesReplacement(file)
      ? { ...file, side, undecodable: true as const }
      : { ...file, side },
  );
}

/** U+FFFD, which the decoder puts where a byte sequence was not UTF-8. */
const REPLACEMENT = '\uFFFD';

/** True when any part of the entry went through the replacement. */
export function carriesReplacement(file: ParsedFileDiff): boolean {
  return (
    file.oldPath.includes(REPLACEMENT) ||
    file.newPath.includes(REPLACEMENT) ||
    file.headerLines.some((line) => line.includes(REPLACEMENT)) ||
    file.hunks.some(
      (hunk) =>
        hunk.header.includes(REPLACEMENT) ||
        hunk.lines.some((line) => line.text.includes(REPLACEMENT)),
    )
  );
}

/** Unstaged changes: working tree against the index. */
export function getWorktreeDiff(
  repo: string,
  options: DiffOptions = {},
): Promise<FileDiff[]> {
  return diff(repo, buildWorktreeDiffCommand(options), 'unstaged');
}

/** Staged changes: index against HEAD. */
export function getStagedDiff(
  repo: string,
  options: DiffOptions = {},
): Promise<FileDiff[]> {
  return diff(repo, buildStagedDiffCommand(options), 'staged');
}

/** The patch a single commit introduced, against its first parent. */
export function getCommitDiff(
  repo: string,
  rev: string,
  options: DiffOptions = {},
): Promise<FileDiff[]> {
  return diff(repo, buildCommitDiffCommand(rev, options), 'commit');
}
