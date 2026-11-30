import { DestroyRef, Signal, inject, signal } from '@angular/core';

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy when clipboard API is blocked.
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
}

const COPIED_FLASH_MS = 1000;

export interface CopyFeedback {
  // true for a moment after a successful copy, for a "Copied!" label
  readonly copied: Signal<boolean>;
  copy(text: string): Promise<void>;
}

// copyToClipboard plus a self-resetting "copied" flag; call in an injection context
export function createCopyFeedback(): CopyFeedback {
  const copied = signal(false);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(resetTimer));

  return {
    copied: copied.asReadonly(),
    async copy(text: string) {
      if (!(await copyToClipboard(text))) {
        return;
      }
      copied.set(true);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => copied.set(false), COPIED_FLASH_MS);
    }
  };
}
