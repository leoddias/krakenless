/**
 * A pull whose autostash comes back conflicted, against the real git binary.
 *
 * The state the app has to get the user out of: git exits 0, writes no
 * `MERGE_HEAD` (so no operation is in progress), leaves paths unmerged, stages
 * what applied cleanly, and keeps the stash.
 *
 * The app's own functions run here, not just their argument arrays: `invoke`
 * is answered by spawning git exactly as `git_runner.rs` does — the same
 * global flags, `LC_ALL=C`, stdout decoded strictly with the lossy flag set on
 * failure. So `readConflictSides`, `takeConflictSide` and `finishAutostash`
 * are exercised end to end, and git's real stderr is what `stageAbsent` reads.
 */

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { autostashConflicted } from './autostash';
import { buildPullCommand } from './commands/remote';
import {
  readConflictSides,
  sidesAreText,
  stageAbsent,
  takeConflictSide,
} from './conflict';
import { userConfirmed } from './confirm';
import { GitError } from './errors';
import { finishAutostash, newestStashOid } from './refs';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** `git_runner.rs`'s GIT_GLOBAL_ARGS. */
const GLOBAL = [
  '--no-pager',
  '--literal-pathspecs',
  '-c',
  'core.quotePath=false',
  '-c',
  'i18n.logOutputEncoding=UTF-8',
];
const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };

/** Answers `git_run` the way the Rust command does. */
function realGit(
  _command: string,
  payload: { repo: string; args: string[]; stdin: string | null },
) {
  const result = spawnSync('git', [...GLOBAL, ...payload.args], {
    cwd: payload.repo,
    env: ENV,
    input: payload.stdin ?? undefined,
  });
  let stdout: string;
  let lossy = false;
  try {
    stdout = new TextDecoder('utf-8', { fatal: true }).decode(result.stdout);
  } catch {
    stdout = new TextDecoder('utf-8').decode(result.stdout);
    lossy = true;
  }
  return Promise.resolve({
    stdout,
    stderr: result.stderr.toString('utf8'),
    code: result.status,
    timed_out: false,
    stdout_lossy: lossy,
  });
}

let workspace: string;
let up: string;
let down: string;

function run(cwd: string, args: string[]): { output: string; code: number } {
  const result = spawnSync('git', [...GLOBAL, ...args], { cwd, env: ENV });
  return {
    output: `${result.stdout.toString('utf8')}\n${result.stderr.toString('utf8')}`,
    code: result.status ?? -1,
  };
}

function git(cwd: string, args: string[]): string {
  const { output, code } = run(cwd, args);
  if (code !== 0) throw new Error(`git ${args.join(' ')} failed: ${output}`);
  return output.trim();
}

/** Porcelain status, untrimmed: the first column is meaningful. */
function status(): string {
  return run(down, ['status', '--porcelain']).output;
}

const PNG_BASE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x62]);
const PNG_UP = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x02, 0x75]);
const PNG_LOCAL = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x03, 0x6c]);
const RESOLVED = 'a\nLOCAL and UPSTREAM\nc\n';
const yes = userConfirmed('The user agreed in the test');

beforeEach(() => {
  invoke.mockReset();
  invoke.mockImplementation(realGit);
  workspace = realpathSync(mkdtempSync(join(tmpdir(), 'krakenless-stashconflict-')));
  up = join(workspace, 'up');
  down = join(workspace, 'down');
  git(workspace, ['init', '--quiet', '--initial-branch', 'main', 'up']);
  // Pinned (CONVENTIONS): Git for Windows ships autocrlf=true system-wide, and
  // the byte-for-byte assertions below would read CRLF on a stock install.
  git(up, ['config', 'core.autocrlf', 'false']);
  git(up, ['config', 'user.email', 'test@example.com']);
  git(up, ['config', 'user.name', 'Test']);
  writeFileSync(join(up, 'index.md'), 'a\nb\nc\n');
  writeFileSync(join(up, 'img.png'), PNG_BASE);
  writeFileSync(join(up, 'clean.txt'), 'x\n');
  writeFileSync(join(up, 'gone.txt'), 'will be deleted upstream\n');
  git(up, ['add', '.']);
  git(up, ['commit', '--quiet', '--message', 'base']);
  git(workspace, ['-c', 'core.autocrlf=false', 'clone', '--quiet', 'up', 'down']);
  git(down, ['config', 'core.autocrlf', 'false']);
  git(down, ['config', 'user.email', 'test@example.com']);
  git(down, ['config', 'user.name', 'Test']);

  writeFileSync(join(up, 'index.md'), 'a\nUPSTREAM\nc\n');
  writeFileSync(join(up, 'img.png'), PNG_UP);
  git(up, ['rm', '--quiet', 'gone.txt']);
  git(up, ['commit', '--quiet', '--all', '--message', 'upstream']);

  // Uncommitted work in the clone, touching the same lines, the same image, a
  // file upstream deleted, plus a clean change and a brand-new file.
  writeFileSync(join(down, 'index.md'), 'a\nLOCAL\nc\n');
  writeFileSync(join(down, 'img.png'), PNG_LOCAL);
  writeFileSync(join(down, 'gone.txt'), 'edited here\n');
  writeFileSync(join(down, 'clean.txt'), 'x\nlocal\n');
  writeFileSync(join(down, 'new.txt'), 'brand new\n');
  git(down, ['add', 'new.txt']);
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

function pull(): { output: string; code: number } {
  return run(down, buildPullCommand().args);
}

function unmerged(): string {
  return git(down, ['ls-files', '--unmerged']);
}

/** Resolves every conflicted path, by each of the routes the app offers. */
async function resolveAll(): Promise<void> {
  await takeConflictSide(down, 'img.png', 'theirs', true, yes);
  await takeConflictSide(down, 'gone.txt', 'theirs', true, yes);
  writeFileSync(join(down, 'index.md'), RESOLVED);
  git(down, ['add', 'index.md']);
}

describe('a pull whose autostash conflicts', () => {
  it('succeeds, says so in words, and leaves no operation behind', () => {
    const result = pull();

    expect(result.code).toBe(0);
    expect(autostashConflicted(result.output)).toBe(true);
    expect(existsSync(join(down, '.git', 'MERGE_HEAD'))).toBe(false);
    expect(unmerged()).toContain('index.md');
    expect(git(down, ['stash', 'list'])).toContain('autostash');
    // What applied cleanly comes back staged, not as it was.
    expect(status()).toMatch(/^M {2}clean\.txt$/m);
  });

  it('reads a binary side as present and not text — never as absent', async () => {
    pull();

    const sides = await readConflictSides(down, 'img.png');

    expect(sides.ours).toMatchObject({ present: true, textual: false });
    expect(sides.theirs).toMatchObject({ present: true, textual: false });
    expect(sidesAreText(sides)).toBe(false);
  });

  it('reads the side that deleted a file as absent, from git’s own words', async () => {
    pull();

    const sides = await readConflictSides(down, 'gone.txt');

    expect(sides.ours.present).toBe(false);
    expect(sides.theirs).toMatchObject({
      present: true,
      text: 'edited here\n',
      textual: true,
    });
  });

  it('tells a missing stage from a broken read by git’s whole sentence', () => {
    pull();
    // Ours deleted gone.txt: git's real answer for a stage that is not there.
    expect(stageAbsent(run(down, ['show', ':2:gone.txt']).output)).toBe(true);
    expect(stageAbsent(run(down, ['show', ':1:nowhere.txt']).output)).toBe(true);
    // A broken object store also says "does not exist" — and is not absent.
    expect(
      stageAbsent(
        'error: object directory /x/objects does not exist; check .git/objects/info/alternates\nfatal: bad object :2:f\n',
      ),
    ).toBe(false);
    expect(stageAbsent('fatal: bad object :2:docs/does not exist.md\n')).toBe(false);
  });

  it('keeps a side whole, byte for byte; the other stays in the stash', async () => {
    pull();
    const autostash = (await newestStashOid(down)) as string;

    await takeConflictSide(down, 'img.png', 'ours', true, yes);

    expect(readFileSync(join(down, 'img.png')).equals(PNG_UP)).toBe(true);
    expect(unmerged()).not.toContain('img.png');
    // The side not kept is not lost: it is in the stash's tree.
    const kept = spawnSync('git', ['show', `${autostash}:img.png`], { cwd: down }).stdout;
    expect(kept.equals(PNG_LOCAL)).toBe(true);
  });

  it('resolves as deleted when the side kept is the one that deleted it', async () => {
    pull();

    await takeConflictSide(down, 'gone.txt', 'ours', false, yes);

    expect(unmerged()).not.toContain('gone.txt');
    expect(existsSync(join(down, 'gone.txt'))).toBe(false);
  });

  it('refuses a path that is no longer conflicted, leaving its edits alone', async () => {
    pull();
    await takeConflictSide(down, 'img.png', 'theirs', true, yes);
    // Resolved, then edited again: `checkout --ours` would write the index
    // copy over this and exit 0.
    writeFileSync(join(down, 'img.png'), 'edited after resolving');

    await expect(
      takeConflictSide(down, 'img.png', 'ours', true, yes),
    ).rejects.toBeInstanceOf(GitError);
    expect(readFileSync(join(down, 'img.png'), 'utf8')).toBe('edited after resolving');
  });
});

describe('finishing a conflicted autostash', () => {
  it('names the autostash as the newest stash', async () => {
    pull();
    const oid = await newestStashOid(down);
    expect(git(down, ['stash', 'list', '--format=%H %gs'])).toContain(
      `${oid ?? 'none'} autostash`,
    );
  });

  it('refuses while anything is unmerged, and changes nothing', async () => {
    pull();
    const oid = (await newestStashOid(down)) as string;

    await expect(finishAutostash(down, oid, yes)).rejects.toThrow(/still conflicted/);
    expect(git(down, ['stash', 'list'])).toContain('autostash');
  });

  it('puts the work back unstaged, keeps new files added, and drops that stash', async () => {
    pull();
    const oid = (await newestStashOid(down)) as string;
    await resolveAll();

    expect(await finishAutostash(down, oid, yes)).toEqual({ dropped: true });

    const now = status();
    expect(now).toMatch(/^ M clean\.txt$/m);
    expect(now).toMatch(/^ M index\.md$/m);
    expect(now).toMatch(/^ M img\.png$/m);
    // A new file comes back added, as a clean `stash apply` leaves it — not
    // untracked, where an ignore rule could hide it and a clean delete it.
    expect(now).toMatch(/^A {2}new\.txt$/m);
    expect(readFileSync(join(down, 'index.md'), 'utf8')).toBe(RESOLVED);
    expect(git(down, ['stash', 'list', '--format=%H'])).not.toContain(oid);
    // And the way back the notice names still works.
    git(down, ['stash', 'store', '--message', 'restored', oid]);
    expect(git(down, ['stash', 'list'])).toContain('restored');
  });

  it('refuses to drop the only copy after the work was reset away', async () => {
    pull();
    const oid = (await newestStashOid(down)) as string;
    // The common advice for getting out: throw the working tree away.
    git(down, ['reset', '--hard', '--quiet']);
    expect(unmerged()).toBe('');

    await expect(finishAutostash(down, oid, yes)).rejects.toThrow(/only copy/);
    expect(git(down, ['stash', 'list', '--format=%H'])).toContain(oid);
  });
});
