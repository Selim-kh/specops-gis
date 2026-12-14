import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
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
    center: { lat: 51.505, lon: -0.09 }, // Default: London
    zoom: 10,
    altitude: zoomToAltitude(10),
    heading: 0,
    pitch: 0,
    roll: 0,
  },
  activeEngine: '2d',
  splitView: false,
};

@Injectable({ providedIn: 'root' })
export class ViewportSyncService {
  private state$ = new BehaviorSubject<ViewportState>(DEFAULT_STATE);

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

    // Keep zoom in sync with altitude
    if (camera.altitude !== undefined) {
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

  setCenter(lat: number, lon: number): void {
    this.updateFrom2D({ center: { lat, lon } });
  }

  setZoom(zoom: number): void {
    this.updateFrom2D({ zoom });
  }
}
