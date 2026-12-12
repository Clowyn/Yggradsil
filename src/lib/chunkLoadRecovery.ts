import { lazy, type LazyExoticComponent } from 'react';

export const CHUNK_RELOAD_STORAGE_KEY = 'yggdrasil_chunk_reload_ts';
export const RELOAD_COOLDOWN_MS = 15_000;

const RECOVERY_SYMBOL = Symbol.for('yggdrasil.chunkLoadRecoveryInstalled');

interface RecoveryGlobal {
  [RECOVERY_SYMBOL]?: boolean;
}

const CHUNK_ERROR_SIGNATURES = [
  "'text/html' is not a valid javascript mime type",
  'is not a valid javascript mime type',
  'mime type of "text/html"',
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'loading chunk',
  'chunkloaderror',
  'unable to preload css',
] as const;

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;

  let text = '';
  if (typeof err === 'string') {
    text = err;
  } else if (err instanceof Error) {
    text = `${err.name} ${err.message}`;
  } else if (typeof err === 'object') {
    const maybeErr = err as { name?: unknown; message?: unknown };
    text = `${String(maybeErr.name ?? '')} ${String(maybeErr.message ?? '')}`;
  }

  const normalized = text.toLowerCase();
  return CHUNK_ERROR_SIGNATURES.some((sig) => normalized.includes(sig));
}

export function triggerStaleChunkReload(): boolean {
  if (typeof window === 'undefined') return false;

  const now = Date.now();
  try {
    const lastRaw = sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (lastRaw) {
      const lastTs = Number(lastRaw);
      if (Number.isFinite(lastTs) && now - lastTs < RELOAD_COOLDOWN_MS) {
        return false;
      }
    }
    sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Proceed with reload if sessionStorage is restricted
  }

  window.location.reload();
  return true;
}

export function clearStaleChunkCooldown(): void {
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function installChunkLoadRecovery(): void {
  if (typeof window === 'undefined') return;

  const globalObj = window as unknown as RecoveryGlobal;
  if (globalObj[RECOVERY_SYMBOL]) return;
  globalObj[RECOVERY_SYMBOL] = true;

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    triggerStaleChunkReload();
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason) && triggerStaleChunkReload()) {
      event.preventDefault();
    }
  });
}

type LazyDefaultComponent = Awaited<ReturnType<Parameters<typeof lazy>[0]>>['default'];

export function lazyWithRetry<T extends LazyDefaultComponent>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      if (isChunkLoadError(err) && triggerStaleChunkReload()) {
        // Keep <Suspense> fallback rendered while the browser reloads fresh assets
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}
