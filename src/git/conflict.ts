/**
 * The three sides of a conflicted file, and the pieces a resolution is made of.
 *
 * A conflicted path is not one file, it is four: the common ancestor (stage 1),
 * ours (stage 2), theirs (stage 3), and the marked-up mess git left in the
 * working tree. The working-tree copy is the *worst* of those to build a
 * resolution UI on — the markers are ambiguous when the file legitimately
 * contains lines of angle brackets, and reading them back is guesswork. The
 * index stages are exact, so that is what this reads.
 *
 * A word on which side is which, because getting it backwards is a way to lose
 * somebody's work silently. During a **merge**, "ours" is the branch you are
 * on. During a **rebase**, git replays your commits onto the other branch, so
 * "ours" is the branch being rebased *onto* — the upstream — and "theirs" is
 * your own commit. This module does not paper over that: it reports both sides
 * with the labels the caller passes in, and the caller is responsible for
 * naming them from the operation in progress.
 */

import {
  buildCheckoutSideCommand,
  buildRemoveConflictedCommand,
  buildShowStageCommand,
  type ConflictSideName,
} from './commands/conflict';
import { buildListUnmergedCommand, buildStageCommand } from './commands/stage';
import { approve, type Confirmation } from './confirm';
import { GitError } from './errors';
import { runGit } from './runner';

/** One side of a conflict, as text plus whether the stage existed at all. */
export interface ConflictSide {
  /** The file's content on this side; empty when the side has no version. */
  text: string;
  /** False when the stage is absent — the side deleted or never added it. */
  present: boolean;
  /**
   * False when the stage is not text the resolver can rebuild byte for byte: a
   * binary (a NUL byte), or bytes that are not valid UTF-8 and were replaced
   * while decoding. Such a side may be *shown* by size, never merged by line —
   * writing the decoded text back would corrupt the file.
   */
  textual: boolean;
}

export interface ConflictSides {
  /** Stage 1: the common ancestor. Absent for an add/add conflict. */
  base: ConflictSide;
  /** Stage 2 — see the note above about what "ours" means in a rebase. */
  ours: ConflictSide;
  /** Stage 3. */
  theirs: ConflictSide;
}

/** Index stage numbers, in the order git assigns them. */
const STAGES = { base: 1, ours: 2, theirs: 3 } as const;

/**
 * What git says when the stage asked for is not in the index: the side
 * deleted the file, or never had it. Anything else is a real failure.
 */
const STAGE_ABSENT =
  /^fatal: path '.*' (?:is in the index, but not at stage \d|does not exist \(neither on disk nor in the index\)|exists on disk, but not in the index)$/m;

/**
 * True when git's answer to `show :N:path` means "this stage is not there" —
 * and only that. Anchored to git's whole sentence: a looser match took a
 * broken object store ("object directory … does not exist") for a missing
 * side and offered to resolve the file as deleted. Any `error:` line means
 * something else went wrong, whatever the last line says.
 */
export function stageAbsent(stderr: string): boolean {
  return STAGE_ABSENT.test(stderr) && !/^error: /m.test(stderr);
}

/**
 * Reads one stage. A missing stage is an answer — "this side has no version of
 * the file" is what a delete/modify conflict *is* — so it comes back as absent
 * rather than as a failure.
 *
 * **Only** a missing stage. This used to treat every failure as "absent",
 * and a binary is a failure to the strict decoder: all three sides of a
 * conflicted image came back absent, the resolver saw nothing to decide, and
 * Save wrote an empty file over it. The output is now read lossily so a binary
 * is reported as one (`textual: false`), git's own "not at stage" is the only
 * thing taken to mean absent, and anything else is thrown for the screen to
 * show.
 */
async function readStage(
  repo: string,
  stage: 1 | 2 | 3,
  path: string,
): Promise<ConflictSide> {
  const output = await runGit(repo, buildShowStageCommand(stage, path), {
    allowExitCodes: [128],
    // Displayed by size or merged only when it decoded cleanly — never parsed
    // into paths — which is the condition the runner asks for.
    allowLossyOutput: true,
  });
  if (output.code === 128) {
    if (stageAbsent(output.stderr)) return { text: '', present: false, textual: true };
    throw new GitError('command-failed', output.stderr.trim() || 'git show failed', {
      args: buildShowStageCommand(stage, path).args,
      code: output.code,
      stderr: output.stderr,
    });
  }
  const textual = !output.stdoutLossy && !output.stdout.includes('\0');
  return { text: output.stdout, present: true, textual };
}

/** Reads all three sides of a conflicted path out of the index. */
export async function readConflictSides(
  repo: string,
  path: string,
): Promise<ConflictSides> {
  const [base, ours, theirs] = await Promise.all([
    readStage(repo, STAGES.base, path),
    readStage(repo, STAGES.ours, path),
    readStage(repo, STAGES.theirs, path),
  ]);
  return { base, ours, theirs };
}

/** True when every side that exists can be merged line by line. */
export function sidesAreText(sides: ConflictSides): boolean {
  return [sides.base, sides.ours, sides.theirs].every(
    (side) => !side.present || side.textual,
  );
}

/**
 * Whether text still carries git's conflict markers.
 *
 * Used to refuse staging a "resolution" that is really the conflict with a save
 * on top of it — the single most common way to commit a broken file. Anchored
 * to the start of a line and to git's exact seven characters, so a file that
 * discusses markers in prose is not accused of having them.
 *
 * `legitimate` is the versions the text was merged from. A marker-shaped line
 * that one of them already has is content, and is not held against the result.
 */
export function hasConflictMarkers(text: string, legitimate: string[] = []): boolean {
  const markers = text.match(MARKER_LINES);
  if (markers === null) return false;
  if (legitimate.length === 0) return true;
  // A line that one of the versions being merged already contains is that
  // file's content, not git's: a Markdown heading underlined with exactly
  // seven `=` is the common one. Refusing it would block the save of a correct
  // resolution forever, with no way to make the refusal go away.
  const known = new Set(
    legitimate.flatMap((version) => version.match(MARKER_LINES) ?? []),
  );
  return markers.some((line) => !known.has(line));
}

/** Every line that looks like one of git's markers, whole. */
const MARKER_LINES = /^(?:<{7}|={7}|>{7})(?:[ \t][^\r\n]*)?\r?$/gm;

/**
 * Resolves a conflicted path by keeping one side whole.
 *
 * A side the index has is checked out byte for byte and staged; a side that
 * deleted the file resolves it as deleted. Either way the path stops being
 * conflicted, and nothing went through a text decoder — the only resolution
 * that is sound for a binary or a file that is not UTF-8.
 */
export async function takeConflictSide(
  repo: string,
  path: string,
  side: ConflictSideName,
  sidePresent: boolean,
  confirmation: Confirmation,
): Promise<void> {
  // Checked before anything runs, the read included: nobody was asked, so
  // nothing happens.
  const approved = approve(confirmation);
  await assertStillConflicted(repo, path);
  if (!sidePresent) {
    await runGit(repo, buildRemoveConflictedCommand(path), approved);
    return;
  }
  await runGit(repo, buildCheckoutSideCommand(side, path), approved);
  await runGit(repo, buildStageCommand([path]));
}

/**
 * Refuses unless the path is still unmerged.
 *
 * On a path that is no longer conflicted, `checkout --ours` exits 0 and
 * writes the *index* copy over the working tree — not the side the user
 * confirmed, and over any edits made since they resolved it elsewhere. The
 * same holds for writing a resolution: a file resolved outside the app while
 * the screen was open must not be overwritten with this one.
 */
export async function assertStillConflicted(repo: string, path: string): Promise<void> {
  const output = await runGit(repo, buildListUnmergedCommand([path]));
  if (output.stdout.length === 0) {
    throw new GitError(
      'command-failed',
      `${path} is no longer conflicted — it was resolved elsewhere. Nothing was changed.`,
      { args: buildListUnmergedCommand([path]).args },
    );
  }
}
