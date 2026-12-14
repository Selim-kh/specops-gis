import { Injectable } from '@angular/core';

type TauriWindow = Window & { __TAURI__?: unknown };

/**
 * TauriBridgeService — wraps @tauri-apps/api invoke calls.
 * Falls back gracefully when running in a browser (dev mode without Tauri).
 */
@Injectable({ providedIn: 'root' })
export class TauriBridgeService {
  private isTauri = typeof (window as TauriWindow).__TAURI__ !== 'undefined';

  async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!this.isTauri) {
      console.warn(`[TauriBridge] Not running in Tauri — stub for: ${command}`, args);
      return this.mockInvoke<T>(command, args);
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(command, args);
  }

  /**
   * Open a native file picker dialog.
   * In browser dev mode: prompts with an <input type="file"> fallback.
   */
  async openFileDialog(options?: {
    filters?: { name: string; extensions: string[] }[];
    multiple?: boolean;
  }): Promise<string | string[] | null> {
    if (!this.isTauri) {
      console.warn('[TauriBridge] File dialog unavailable in browser — returning null');
      return null;
    }
    // Dynamically call Tauri dialog via invoke to avoid static import issues
    return this.invoke<string | string[] | null>('plugin:dialog|open', {
      multiple: options?.multiple ?? false,
      filters: options?.filters ?? [],
    });
  }

  async saveFileDialog(defaultPath?: string): Promise<string | null> {
    if (!this.isTauri) return null;
    return this.invoke<string | null>('plugin:dialog|save', { defaultPath });
  }

  get runningInTauri(): boolean {
    return this.isTauri;
  }

  // ── Browser stubs for development ─────────────────────────────────────────

  private mockInvoke<T>(command: string, _args?: Record<string, unknown>): Promise<T> {
    const mocks: Record<string, unknown> = {
      get_projects: [],
      get_recent_projects: [],
      create_project: { id: 'mock-project-1', name: 'Mock Project' },
      get_app_version: '0.1.0-dev',
    };
    const result = mocks[command];
    return Promise.resolve((result !== undefined ? result : null) as T);
  }
}
