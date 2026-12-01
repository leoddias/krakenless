import { beforeEach, describe, expect, it, vi } from 'vitest';

import { carriesReplacement, getWorktreeDiff } from './diff';
import { serializeHunks } from './patch';
import { hunkActionBlocker, hunkActions } from '../views/diff/hunkActions';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

function raw(stdout: string, lossy: boolean) {
  return { stdout, stderr: '', code: 0, timed_out: false, stdout_lossy: lossy };
}

function patchOf(path: string, removed: string, added: string): string {
  return [
    `diff --git a/${path} b/${path}`,
    `index ${'1'.repeat(40)}..${'2'.repeat(40)} 100644`,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1 +1 @@',
    `-${removed}`,
    `+${added}`,
    '',
  ].join('\n');
}

beforeEach(() => {
  invoke.mockReset();
});

describe('a diff with a file that is not UTF-8', () => {
  it('opens anyway, and confines the damage to the file that had it', async () => {
    // The bug: one Latin-1 file refused the *whole* diff, so nothing opened.
    invoke.mockResolvedValue(
      raw(
        patchOf('latin1.txt', 'caf\uFFFD', 'caf\uFFFD!') + patchOf('clean.txt', 'a', 'b'),
        true,
      ),
    );

    const files = await getWorktreeDiff('C:/repo');

    expect(files.map((file) => file.newPath)).toEqual(['latin1.txt', 'clean.txt']);
    expect(files[0]?.undecodable).toBe(true);
    expect(files[1]?.undecodable).toBeUndefined();
  });

  it('marks nothing when the output decoded cleanly, even if a file has U+FFFD', async () => {
    invoke.mockResolvedValue(raw(patchOf('a.txt', 'x', 'real \uFFFD'), false));

    const [file] = await getWorktreeDiff('C:/repo');

    expect(file?.undecodable).toBeUndefined();
  });

  it('turns every hunk action off for the undecodable entry, and only for it', async () => {
    invoke.mockResolvedValue(
      raw(patchOf('latin1.txt', 'caf\uFFFD', 'x') + patchOf('clean.txt', 'a', 'b'), true),
    );
    const [bad, good] = await getWorktreeDiff('C:/repo');
    if (bad === undefined || good === undefined) throw new Error('two files expected');

    expect(hunkActions(bad)).toEqual([]);
    expect(hunkActionBlocker(bad)).toMatch(/not valid UTF-8/);
    expect(hunkActions(good).map((spec) => spec.action)).toEqual(['discard', 'stage']);
  });

  it('is refused by the patch serializer too, whatever a caller does', async () => {
    invoke.mockResolvedValue(raw(patchOf('latin1.txt', 'caf\uFFFD', 'x'), true));
    const [bad] = await getWorktreeDiff('C:/repo');
    if (bad === undefined) throw new Error('one file expected');

    expect(() => serializeHunks(bad, bad.hunks)).toThrow(/undecodable/);
  });

  it('asks the runner for lossy output, which it otherwise refuses', async () => {
    invoke.mockResolvedValue(raw('', true));
    await expect(getWorktreeDiff('C:/repo')).resolves.toEqual([]);
  });
});

describe('carriesReplacement', () => {
  it('looks at the paths, the header and every line', () => {
    const base = {
      oldPath: 'a',
      newPath: 'a',
      kind: 'modified' as const,
      binary: false,
      conflicted: false,
      headerLines: [],
      hunks: [],
    };
    expect(carriesReplacement(base)).toBe(false);
    expect(carriesReplacement({ ...base, newPath: 'caf\uFFFD' })).toBe(true);
    expect(carriesReplacement({ ...base, headerLines: ['x \uFFFD'] })).toBe(true);
    expect(
      carriesReplacement({
        ...base,
        hunks: [
          {
            header: '@@ -1 +1 @@',
            oldStart: 1,
            oldLines: 1,
            newStart: 1,
            newLines: 1,
            lines: [{ kind: 'context', text: '\uFFFD' }],
          },
        ],
      }),
    ).toBe(true);
  });
});
