import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildCheckoutSideCommand,
  buildRemoveConflictedCommand,
} from './commands/conflict';
import { takeConflictSide } from './conflict';
import { userConfirmed } from './confirm';
import { GitError } from './errors';
import { isDestructive } from './destructive';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

function ok() {
  return { stdout: '', stderr: '', code: 0, timed_out: false, stdout_lossy: false };
}

/** Still conflicted unless told otherwise; `fail` answers the checkout. */
function answer(options: { unmerged?: boolean; checkoutFails?: boolean } = {}) {
  invoke.mockImplementation((_command: string, payload: { args: string[] }) => {
    if (payload.args[0] === 'ls-files') {
      return Promise.resolve({
        ...ok(),
        stdout: options.unmerged === false ? '' : '100644 abc 2\timg.png\0',
      });
    }
    if (payload.args[0] === 'checkout' && options.checkoutFails === true) {
      return Promise.resolve({
        ...ok(),
        code: 1,
        stderr: 'error: path does not have their version',
      });
    }
    return Promise.resolve(ok());
  });
}

beforeEach(() => {
  invoke.mockReset();
  answer();
});

const yes = userConfirmed('Keep theirs whole');

/** The argument lists `git_run` was called with, in order. */
/** The commands that change something, in order — the unmerged check aside. */
function calls(): string[][] {
  return invoke.mock.calls
    .map((call) => (call[1] as { args: string[] }).args)
    .filter((args) => args[0] !== 'ls-files');
}

describe('buildCheckoutSideCommand', () => {
  it('names the side with git’s own flag and keeps the path behind --', () => {
    expect(buildCheckoutSideCommand('ours', 'img.png').args).toEqual([
      'checkout',
      '--ours',
      '--',
      'img.png',
    ]);
    expect(buildCheckoutSideCommand('theirs', '-rf').args).toEqual([
      'checkout',
      '--theirs',
      '--',
      '-rf',
    ]);
  });

  it('is destructive by flag and by arguments, since it overwrites the file', () => {
    const command = buildCheckoutSideCommand('ours', 'a.txt');
    expect(command.destructive).toBe(true);
    expect(isDestructive(command.args)).toBe(true);
  });

  it('refuses a path that leaves the repository', () => {
    expect(() => buildCheckoutSideCommand('ours', '../x')).toThrow(GitError);
    expect(() => buildCheckoutSideCommand('ours', '')).toThrow(GitError);
  });
});

describe('buildRemoveConflictedCommand', () => {
  it('removes from disk and index, quietly, behind --', () => {
    const command = buildRemoveConflictedCommand('gone.txt');
    expect(command.args).toEqual(['rm', '--quiet', '--', 'gone.txt']);
    expect(command.destructive).toBe(true);
    expect(isDestructive(command.args)).toBe(true);
  });
});

describe('takeConflictSide', () => {
  it('checks the side out whole, then stages it', async () => {
    await takeConflictSide('C:/repo', 'img.png', 'theirs', true, yes);

    expect(calls()).toEqual([
      ['checkout', '--theirs', '--', 'img.png'],
      ['add', '--', 'img.png'],
    ]);
  });

  it('resolves as deleted when the side kept is the one that deleted it', async () => {
    await takeConflictSide('C:/repo', 'gone.txt', 'ours', false, yes);

    expect(calls()).toEqual([['rm', '--quiet', '--', 'gone.txt']]);
  });

  it('does not stage when the checkout failed', async () => {
    answer({ checkoutFails: true });

    await expect(
      takeConflictSide('C:/repo', 'a.txt', 'theirs', true, yes),
    ).rejects.toBeInstanceOf(GitError);
    expect(calls()).toHaveLength(1);
  });

  it('checks the path is still unmerged first, and refuses if it is not', async () => {
    answer({ unmerged: false });

    await expect(
      takeConflictSide('C:/repo', 'img.png', 'ours', true, yes),
    ).rejects.toThrow(/no longer conflicted/);
    expect(calls()).toEqual([]);
    expect((invoke.mock.calls[0]?.[1] as { args: string[] }).args).toEqual([
      'ls-files',
      '--unmerged',
      '-z',
      '--',
      'img.png',
    ]);
  });

  it('will not run without a confirmation', async () => {
    await expect(
      takeConflictSide('C:/repo', 'a.txt', 'ours', true, {} as never),
    ).rejects.toBeInstanceOf(GitError);
    expect(invoke).not.toHaveBeenCalled();
  });
});
