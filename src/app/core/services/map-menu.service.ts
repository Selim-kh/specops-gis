import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { DrawingToolType } from '../models/military.model';

/** A right-click on either map: where on screen, where on the ground, and on what. */
export interface MapMenuRequest {
  /** Window pixels. */
  x: number;
  y: number;
  lat: number;
  lon: number;
  markerId: string | null;
}

/** Connects the maps (which know what was right-clicked) to the circular menu in the shell. */
@Injectable({ providedIn: 'root' })
export class MapMenuService {
  readonly request = signal<MapMenuRequest | null>(null);
  /** True while the 2D map shows a finished measurement. */
  readonly hasMeasurement = signal(false);
  readonly clearMeasurements$ = new Subject<void>();

  private pendingStart: { tool: DrawingToolType; at: [number, number] } | null = null;

  open(request: MapMenuRequest): void {
    this.request.set(request);
  }

  close(): void {
    this.request.set(null);
  }

  /** The next time `tool` becomes active on the 2D map, it starts at this [lon, lat]. */
  startAt(tool: DrawingToolType, at: [number, number]): void {
    this.pendingStart = { tool, at };
  }

  takeStart(tool: DrawingToolType): [number, number] | null {
    const start = this.pendingStart;
    this.pendingStart = null;
    return start?.tool === tool ? start.at : null;
  }
}
