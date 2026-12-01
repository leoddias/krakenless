import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildChangedFromHeadCommand,
  buildListUnmergedCommand,
  buildStagedPathsCommand,
  buildStashPathsCommand,
  buildUnstagePathsCommand,
} from './commands/stage';
import { userConfirmed } from './confirm';
import { isDestructive } from './destructive';
import { GitError } from './errors';
import { finishAutostash, newestStashOid } from './refs';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const OID = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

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

/** A stash list as `buildStashListCommand` formats it. */
function stashList(...entries: [string, string, string][]): string {
  return entries
    .map(([ref, oid, message]) =>
      [ref, oid, '2026-12-01T10:00:00-03:00', message].join('\0'),
    )
    .join('\0');
}

interface Answers {
  unmerged?: string;
  stashes?: string;
  held?: string;
  changed?: string;
  stagedOther?: string;
}

/** Answers each command by its arguments, the way git would. */
function gitAnswers(answers: Answers) {
  invoke.mockImplementation((_command: string, payload: { args: string[] }) => {
    const args = payload.args.join(' ');
    const out = (stdout: string | undefined) =>
      Promise.resolve(raw({ stdout: stdout ?? '' }));
    if (args.startsWith('ls-files --unmerged')) return out(answers.unmerged);
    if (args.startsWith('stash list')) return out(answers.stashes);
    if (args.startsWith('diff --name-only -z --no-renames HEAD'))
      return out(answers.changed);
    if (args.startsWith('diff --name-only -z --no-renames')) return out(answers.held);
    if (args.includes('--diff-filter=a')) return out(answers.stagedOther);
    if (args.startsWith('rev-parse --verify --quiet stash@{')) {
      const index = Number(/stash@\{(\d+)\}/.exec(args)?.[1]);
      return out(`${index === 0 ? OTHER : OID}\n`);
    }
    return out('');
  });
}

function calls(): string[] {
  return invoke.mock.calls.map((call) => (call[1] as { args: string[] }).args.join(' '));
}

beforeEach(() => {
  invoke.mockReset();
});

describe('the commands', () => {
  it('lists unmerged paths read-only, optionally for one path behind --', () => {
    expect(buildListUnmergedCommand().args).toEqual(['ls-files', '--unmerged', '-z']);
    expect(buildListUnmergedCommand(['-x']).args).toEqual([
      'ls-files',
      '--unmerged',
      '-z',
      '--',
      '-x',
    ]);
    expect(isDestructive(buildListUnmergedCommand().args)).toBe(false);
  });

  it('splits what is staged into new files and the rest, renames split too', () => {
    expect(buildStagedPathsCommand('added').args).toEqual([
      'diff',
      '--cached',
      '--name-only',
      '-z',
      '--no-renames',
      '--diff-filter=A',
    ]);
    expect(buildStagedPathsCommand('other').args.at(-1)).toBe('--diff-filter=a');
  });

  it('reads what a stash holds against the commit it was made on', () => {
    expect(buildStashPathsCommand(OID).args).toEqual([
      'diff',
      '--name-only',
      '-z',
      '--no-renames',
      `${OID}^1`,
      OID,
      '--',
    ]);
    expect(() => buildStashPathsCommand('stash@{0}')).toThrow(GitError);
    expect(buildChangedFromHeadCommand().args).toEqual([
      'diff',
      '--name-only',
      '-z',
      '--no-renames',
      'HEAD',
      '--',
    ]);
  });

  it('unstages with a mixed reset on paths, which never touches the working tree', () => {
    const command = buildUnstagePathsCommand(['a.txt']);
    expect(command.args).toEqual(['reset', '--quiet', '--', 'a.txt']);
    expect(isDestructive(command.args)).toBe(false);
  });
});

describe('newestStashOid', () => {
  it('is the newest entry when git named it autostash', async () => {
    gitAnswers({ stashes: stashList(['stash@{0}', OID, 'autostash']) });
    expect(await newestStashOid('C:/repo')).toBe(OID);
  });

  it('is null when the newest entry is a stash the user made', async () => {
    gitAnswers({ stashes: stashList(['stash@{0}', OID, 'WIP on main: abc fix']) });
    expect(await newestStashOid('C:/repo')).toBeNull();
  });

  it('is null when there is no stash at all', async () => {
    gitAnswers({ stashes: '' });
    expect(await newestStashOid('C:/repo')).toBeNull();
  });
});

describe('finishAutostash', () => {
  const yes = userConfirmed('Drop the autostash');

  it('unstages all but new files, then drops exactly that entry, found by oid', async () => {
    // Another stash was made since: the autostash is now stash@{1}.
    gitAnswers({
      stashes: stashList(['stash@{0}', OTHER, 'mine'], ['stash@{1}', OID, 'autostash']),
      held: 'a.txt\0new.txt\0',
      changed: 'a.txt\0new.txt\0',
      stagedOther: 'a.txt\0',
    });

    expect(await finishAutostash('C:/repo', OID, yes)).toEqual({ dropped: true });

    const ran = calls();
    expect(ran[0]).toBe('ls-files --unmerged -z');
    expect(ran).toContain('reset --quiet -- a.txt');
    expect(ran.at(-1)).toBe('stash drop stash@{1}');
    expect(ran.indexOf('reset --quiet -- a.txt')).toBeLessThan(
      ran.indexOf('stash drop stash@{1}'),
    );
  });

  it('refuses while a file is still unmerged, and changes nothing', async () => {
    gitAnswers({
      unmerged: '100644 abc 1\tindex.md\0',
      stashes: stashList(['stash@{0}', OID, 'autostash']),
    });

    await expect(finishAutostash('C:/repo', OID, yes)).rejects.toBeInstanceOf(GitError);
    expect(calls()).toEqual(['ls-files --unmerged -z']);
  });

  it('refuses to drop the only copy when none of its changes are on disk', async () => {
    gitAnswers({
      stashes: stashList(['stash@{0}', OID, 'autostash']),
      held: 'a.txt\0b.txt\0',
      changed: 'unrelated.txt\0',
    });

    await expect(finishAutostash('C:/repo', OID, yes)).rejects.toThrow(/only copy/);
    expect(calls().some((call) => call.startsWith('reset'))).toBe(false);
    expect(calls().some((call) => call.startsWith('stash drop'))).toBe(false);
  });

  it('skips the reset when nothing but new files is staged', async () => {
    gitAnswers({
      stashes: stashList(['stash@{0}', OTHER, 'mine'], ['stash@{1}', OID, 'autostash']),
      held: 'new.txt\0',
      changed: 'new.txt\0',
      stagedOther: '',
    });

    await finishAutostash('C:/repo', OID, yes);
    expect(calls().some((call) => call.startsWith('reset'))).toBe(false);
  });

  it('still unstages when the entry is already gone, and says nothing was dropped', async () => {
    gitAnswers({
      stashes: stashList(['stash@{0}', OTHER, 'mine']),
      stagedOther: 'a.txt\0',
    });

    expect(await finishAutostash('C:/repo', OID, yes)).toEqual({ dropped: false });
    expect(calls()).toContain('reset --quiet -- a.txt');
    expect(calls().some((call) => call.startsWith('stash drop'))).toBe(false);
  });
});
