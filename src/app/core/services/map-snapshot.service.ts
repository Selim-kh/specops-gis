import { Injectable } from '@angular/core';

export interface MapSnapshot {
  /** PNG data URL. */
  image: string;
  engine: '2d' | '3d';
}

/**
 * Lets the open map provide a picture of itself (for the briefing export)
 * without the caller knowing which engine is showing.
 */
@Injectable({ providedIn: 'root' })
export class MapSnapshotService {
  private provider: (() => Promise<MapSnapshot | null>) | null = null;

  register(provider: () => Promise<MapSnapshot | null>): () => void {
    this.provider = provider;
    return () => {
      if (this.provider === provider) this.provider = null;
    };
  }

  async capture(): Promise<MapSnapshot | null> {
    try {
      return (await this.provider?.()) ?? null;
    } catch {
      // A tile without CORS headers taints the canvas: export without a map.
      return null;
    }
  }
}
