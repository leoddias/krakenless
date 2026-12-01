/**
 * Reads one version of an image for the diff panel's preview.
 *
 * Read only, both ways: a blob from the object store through `preview_blob`,
 * or a working-tree file through `preview_worktree`, which applies the
 * editor's path guard. The bytes come back as base64 and leave here as a data
 * URL — nothing is written to disk and nothing leaves the machine.
 */

import { invoke } from '@tauri-apps/api/core';
import { buildBlobSpec } from '../git/commands/blob';
import type { ImageSource } from '../views/diff/imageSides';

export interface LoadedImage {
  /** `data:<mime>;base64,…`, ready for an `<img src>`. */
  url: string;
  bytes: number;
}

interface RawPreview {
  base64: string;
  bytes: number;
}

/** Why a version could not be shown, in words the panel can print as is. */
export class PreviewError extends Error {
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.name = 'PreviewError';
    this.kind = kind;
  }
}

function toPreviewError(raw: unknown): PreviewError {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'kind' in raw &&
    'message' in raw &&
    typeof (raw as { kind: unknown }).kind === 'string'
  ) {
    const { kind, message } = raw as { kind: string; message: unknown };
    return new PreviewError(kind, String(message));
  }
  return new PreviewError('ReadFailed', raw instanceof Error ? raw.message : String(raw));
}

export async function loadImage(
  repo: string,
  source: ImageSource,
  mime: string,
): Promise<LoadedImage> {
  let raw: RawPreview;
  try {
    raw =
      source.from === 'worktree'
        ? await invoke<RawPreview>('preview_worktree', { repo, path: source.path })
        : await invoke<RawPreview>('preview_blob', {
            repo,
            spec: buildBlobSpec(source.source, source.path),
          });
  } catch (error) {
    throw toPreviewError(error);
  }
  return { url: `data:${mime};base64,${raw.base64}`, bytes: raw.bytes };
}

/** A working-tree file read for *showing*, never for editing or staging. */
export interface ViewedText {
  /** The text, decoded; U+FFFD where a byte sequence was not UTF-8. */
  text: string;
  /** A NUL byte: shown as a binary, not as text. */
  binary: boolean;
  /** Some bytes were not UTF-8 and were replaced. */
  lossy: boolean;
}

/**
 * Reads a working-tree file to show it, through the image preview's door:
 * read-only, the editor's path guard, 16 MB. The editor's own reader refuses a
 * file over 2 MB, one with mixed line endings, or one that is not UTF-8 —
 * fair for a text box that will write the file back, and a dead end for a
 * panel that only has to show what is there.
 */
export async function readWorktreeText(repo: string, path: string): Promise<ViewedText> {
  let raw: RawPreview;
  try {
    raw = await invoke<RawPreview>('preview_worktree', { repo, path });
  } catch (error) {
    throw toPreviewError(error);
  }
  const binary = atob(raw.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  if (bytes.includes(0)) return { text: '', binary: true, lossy: false };
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      binary: false,
      lossy: false,
    };
  } catch {
    return { text: new TextDecoder('utf-8').decode(bytes), binary: false, lossy: true };
  }
}
