import { Injectable } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';

export interface FileFilter {
  name: string;
  extensions: string[];
}

/**
 * TauriBridgeService — native desktop features (file dialogs, file IO, window
 * events) behind one API. Every method checks `runningInTauri` so callers can
 * fall back to browser behaviour under `ng serve`.
 *
 * Plugin modules are imported lazily so the browser build never touches them
 * until a native call is actually made.
 */
@Injectable({ providedIn: 'root' })
export class TauriBridgeService {
  /** True inside the Tauri webview, false under a plain browser dev server. */
  readonly runningInTauri: boolean = isTauri();

  async invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    if (!this.runningInTauri) {
      throw new Error(`Tauri command "${command}" is only available in the desktop app`);
    }
    return invoke<T>(command, args);
  }

  /** Native "Open" dialog. Resolves to the chosen path, or null if cancelled. */
  async openFileDialog(filters: FileFilter[]): Promise<string | null> {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const result = await open({ multiple: false, directory: false, filters });
    return typeof result === 'string' ? result : null;
  }

  /** Native "Save As" dialog. Resolves to the chosen path, or null if cancelled. */
  async saveFileDialog(defaultPath: string, filters: FileFilter[]): Promise<string | null> {
    const { save } = await import('@tauri-apps/plugin-dialog');
    return save({ defaultPath, filters });
  }

  /** Reads a UTF-8 file through the `read_scenario_file` Rust command. */
  readTextFile(path: string): Promise<string> {
    return this.invoke<string>('read_scenario_file', { path });
  }

  /** Reads a file's raw bytes (KMZ and other binary formats). */
  async readBinaryFile(path: string): Promise<Uint8Array> {
    const data = await this.invoke<ArrayBuffer | number[]>('read_binary_file', { path });
    return data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data);
  }

  /** Writes a UTF-8 file through the `save_scenario_file` Rust command. */
  async writeTextFile(path: string, content: string): Promise<void> {
    await this.invoke<boolean>('save_scenario_file', { path, content });
  }

  /** Yes/No question: a native dialog in Tauri, window.confirm in a browser. */
  async confirm(message: string, title: string): Promise<boolean> {
    if (!this.runningInTauri) return window.confirm(message);
    const { ask } = await import('@tauri-apps/plugin-dialog');
    return ask(message, { title, kind: 'warning' });
  }

  /**
   * Runs `shouldClose` when the user closes the window (or the browser tab).
   * Returning false keeps the window open. Resolves to an unsubscribe function.
   */
  async onCloseRequested(shouldClose: () => Promise<boolean> | boolean): Promise<() => void> {
    if (this.runningInTauri) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      return getCurrentWindow().onCloseRequested(async (event) => {
        if (!(await shouldClose())) event.preventDefault();
      });
    }

    // Browser: beforeunload can only show the browser's own generic prompt.
    const handler = (e: BeforeUnloadEvent) => {
      const result = shouldClose();
      if (result === false) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }
}
