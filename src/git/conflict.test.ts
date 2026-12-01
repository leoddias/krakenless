import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildShowStageCommand } from './commands/conflict';
import { hasConflictMarkers, readConflictSides, sidesAreText } from './conflict';
import { GitError } from './errors';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

function raw(overrides: Record<string, unknown> = {}) {
  return {
    stdout: '',
    stderr: '',
    code: 0,
    timed_out: false,
    stdout_lossy: false,
    ...overrides,
  };
}

beforeEach(() => {
  invoke.mockReset();
});

describe('buildShowStageCommand', () => {
  it('reads a stage out of the index, not off disk', () => {
    // The working copy is the marked-up mess; the stages are exactly what each
    // side had, which is the only sound thing to build a resolution on.
    expect(buildShowStageCommand(2, 'src/app.ts').args).toEqual([
      'show',
      ':2:src/app.ts',
    ]);
    expect(buildShowStageCommand(1, 'a.ts').args[1]).toBe(':1:a.ts');
    expect(buildShowStageCommand(3, 'a.ts').args[1]).toBe(':3:a.ts');
  });

  it('refuses a path that would change what the argument means', () => {
    expect(() => buildShowStageCommand(2, '/etc/passwd')).toThrow(GitError);
    expect(() => buildShowStageCommand(2, '../outside.ts')).toThrow(GitError);
    expect(() => buildShowStageCommand(2, '')).toThrow(GitError);
  });
});

describe('readConflictSides', () => {
  it('reads all three stages', async () => {
    invoke
      .mockResolvedValueOnce(raw({ stdout: 'base\n' }))
      .mockResolvedValueOnce(raw({ stdout: 'ours\n' }))
      .mockResolvedValueOnce(raw({ stdout: 'theirs\n' }));

    const sides = await readConflictSides('C:/repo', 'a.ts');

    expect(sides.base).toEqual({ text: 'base\n', present: true, textual: true });
    expect(sides.ours.text).toBe('ours\n');
    expect(sides.theirs.text).toBe('theirs\n');
    expect(sidesAreText(sides)).toBe(true);
  });

  it('reports a missing stage as absent, from what git says about it', async () => {
    // A delete/modify conflict *is* one side having no version of the file.
    invoke
      .mockResolvedValueOnce(
        raw({
          code: 128,
          stderr: "fatal: path 'a.ts' is in the index, but not at stage 1\n",
        }),
      )
      .mockResolvedValueOnce(raw({ stdout: 'ours\n' }))
      .mockResolvedValueOnce(
        raw({
          code: 128,
          stderr:
            "fatal: path 'a.ts' does not exist (neither on disk nor in the index)\n",
        }),
      );

    const sides = await readConflictSides('C:/repo', 'a.ts');

    expect(sides.base).toEqual({ text: '', present: false, textual: true });
    expect(sides.ours.present).toBe(true);
    expect(sides.theirs).toEqual({ text: '', present: false, textual: true });
  });

  it('reports a binary side as present and not text, never as absent', async () => {
    // The bug this guards: every failure used to mean "absent", a binary failed
    // the strict decoder, and the resolver wrote an empty file over an image.
    invoke
      .mockResolvedValueOnce(raw({ stdout: '\uFFFDPNG\0base', stdout_lossy: true }))
      .mockResolvedValueOnce(raw({ stdout: 'PNG\0ours' }))
      .mockResolvedValueOnce(raw({ stdout: 'caf\uFFFD\n', stdout_lossy: true }));

    const sides = await readConflictSides('C:/repo', 'img.png');

    expect(sides.base).toMatchObject({ present: true, textual: false });
    expect(sides.ours).toMatchObject({ present: true, textual: false });
    expect(sides.theirs).toMatchObject({ present: true, textual: false });
    expect(sidesAreText(sides)).toBe(false);
  });

  it('accepts lossy output for the read, and only for the read', async () => {
    invoke.mockResolvedValue(raw({ stdout: 'x', stdout_lossy: true }));
    await readConflictSides('C:/repo', 'a.bin');
    expect(invoke).toHaveBeenCalledWith(
      'git_run',
      expect.objectContaining({ args: ['show', ':1:a.bin'] }),
    );
  });

  it('throws any other failure instead of calling the side absent', async () => {
    invoke.mockResolvedValue(raw({ code: 128, stderr: 'fatal: not a git repository\n' }));
    await expect(readConflictSides('C:/repo', 'a.ts')).rejects.toBeInstanceOf(GitError);
  });
});

describe('hasConflictMarkers', () => {
  it('recognises every marker git writes', () => {
    expect(hasConflictMarkers('a\n<<<<<<< HEAD\nb\n')).toBe(true);
    expect(hasConflictMarkers('a\n=======\nb\n')).toBe(true);
    expect(hasConflictMarkers('a\n>>>>>>> theirs\nb\n')).toBe(true);
  });

  it('does not accuse a file that merely talks about them', () => {
    // Anchored to the start of a line and to git's exact seven characters:
    // prose about markers, and a line of six or eight, are not markers.
    expect(hasConflictMarkers('the marker is <<<<<<< in git\n')).toBe(false);
    expect(hasConflictMarkers('<<<<<< six\n')).toBe(false);
    expect(hasConflictMarkers('======== eight\n')).toBe(false);
  });

  it('does not hold a marker-shaped line against the result when a side has it', () => {
    // A Markdown heading underlined with exactly seven `=`: content, not git's.
    const ours = ['Title', '=======', 'ours', ''].join('\n');
    const theirs = ['Title', '=======', 'theirs', ''].join('\n');
    const result = ['Title', '=======', 'both', ''].join('\n');
    expect(hasConflictMarkers(result, [ours, theirs])).toBe(false);
  });

  it('still refuses a marker none of the sides had', () => {
    const ours = ['Title', '=======', 'ours', ''].join('\n');
    expect(
      hasConflictMarkers(['<<<<<<< HEAD', 'Title', '=======', ''].join('\n'), [ours]),
    ).toBe(true);
    expect(hasConflictMarkers(['a', '>>>>>>> theirs', ''].join('\n'), ['a'])).toBe(true);
  });

  it('is clean for an ordinary file', () => {
    expect(hasConflictMarkers('one\ntwo\n')).toBe(false);
    expect(hasConflictMarkers('')).toBe(false);
  });
});
