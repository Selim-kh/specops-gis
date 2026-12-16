import { Injectable, signal } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';
import {
  ViewportState,
  CameraState,
  ActiveEngine,
  zoomToAltitude,
  altitudeToZoom,
} from '../models/viewport-state.model';

const DEFAULT_STATE: ViewportState = {
  camera: {
    center: { lat: 56.95, lon: 24.21 }, // Default: Operation Northern Sentinel AO
    zoom: 13,
    altitude: zoomToAltitude(13, 56.95),
    heading: 0,
    pitch: 0,
    roll: 0,
  },
  activeEngine: '2d',
  splitView: false,
};

/** A request for whichever map is open to move its camera. */
export interface FlyToRequest {
  lat: number;
  lon: number;
  zoom?: number;
  /** Degrees; left as they are when absent. */
  heading?: number;
  pitch?: number;
}

@Injectable({ providedIn: 'root' })
export class ViewportSyncService {
  private state$ = new BehaviorSubject<ViewportState>(DEFAULT_STATE);
  private flyToSubject = new Subject<FlyToRequest>();

  /**
   * Camera move requests (e.g. the inspector's Center button). The open map
   * animates there, then reports its new camera back via updateFrom2D/3D.
   */
  readonly flyTo$: Observable<FlyToRequest> = this.flyToSubject.asObservable();

  /** Full viewport state stream */
  readonly viewport$: Observable<ViewportState> = this.state$.asObservable();

  /** Active engine stream */
  readonly activeEngine$: Observable<ActiveEngine> = this.state$.pipe(
    map((s) => s.activeEngine),
    distinctUntilChanged()
  );

  /** Camera state stream (throttled updates from map engines) */
  readonly camera$: Observable<CameraState> = this.state$.pipe(
    map((s) => s.camera),
    distinctUntilChanged((a, b) =>
      a.center.lat === b.center.lat &&
      a.center.lon === b.center.lon &&
      a.zoom === b.zoom
    )
  );

  get snapshot(): ViewportState {
    return this.state$.getValue();
  }

  /** Called by the 2D OpenLayers engine when the view changes */
  updateFrom2D(camera: Partial<CameraState>): void {
    const current = this.state$.getValue();
    const merged: CameraState = { ...current.camera, ...camera };

    // Keep altitude in sync with zoom
    if (camera.zoom !== undefined) {
      merged.altitude = zoomToAltitude(camera.zoom, merged.center.lat);
    }

    this.state$.next({ ...current, camera: merged });
  }

  /** Called by the 3D CesiumJS engine when the camera moves */
  updateFrom3D(camera: Partial<CameraState>): void {
    const current = this.state$.getValue();
    const merged: CameraState = { ...current.camera, ...camera };

    // Keep zoom in sync with altitude (unless the engine computed it exactly)
    if (camera.altitude !== undefined && camera.zoom === undefined) {
      merged.zoom = altitudeToZoom(camera.altitude, merged.center.lat);
    }

    this.state$.next({ ...current, camera: merged });
  }

  switchEngine(engine: ActiveEngine): void {
    const current = this.state$.getValue();
    this.state$.next({ ...current, activeEngine: engine });
  }

  toggleSplitView(): void {
    const current = this.state$.getValue();
    this.state$.next({ ...current, splitView: !current.splitView });
  }

  /** Map position under the mouse pointer, or null when it is off the map. */
  readonly cursor = signal<{ lat: number; lon: number } | null>(null);

  setCursor(position: { lat: number; lon: number } | null): void {
    this.cursor.set(position);
  }

  /** Ask the open map to fly to a position (and optionally a zoom level). */
  requestFlyTo(lat: number, lon: number, zoom?: number, heading?: number, pitch?: number): void {
    this.flyToSubject.next({ lat, lon, zoom, heading, pitch });
  }

  setCenter(lat: number, lon: number): void {
    this.updateFrom2D({ center: { lat, lon } });
  }

  setZoom(zoom: number): void {
    this.updateFrom2D({ zoom });
  }
}
