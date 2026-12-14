import { Injectable, signal } from '@angular/core';
import { ElevationService, LonLat, ProfilePoint } from './elevation.service';
import {
  LosResult,
  ViewshedResult,
  lineOfSight,
  offset,
  viewshed,
  viewshedPolygons,
  visibleFraction,
} from '../utils/terrain-analysis';

/** What the elevation profile panel shows. */
export interface ProfileView {
  title: string;
  loading: boolean;
  error?: string;
  points?: ProfilePoint[];
  /** Present for a line-of-sight check: the sight line is drawn on the chart. */
  los?: LosResult & { observerHeight: number; targetHeight: number };
}

export interface ViewshedOutcome {
  polygons: [number, number][][][];
  visibleFraction: number;
  result: ViewshedResult;
}

/**
 * Terrain tools shared by the maps and the shell: elevation profiles, line of
 * sight and viewsheds, plus their settings. Maps draw the results; the shell
 * hosts the profile panel.
 */
@Injectable({ providedIn: 'root' })
export class TerrainAnalysisService {
  readonly observerHeight = signal(2);
  readonly targetHeight = signal(2);
  readonly viewshedRadius = signal(3000);

  readonly profileView = signal<ProfileView | null>(null);
  /** Profile sample under the mouse on the chart; maps mark it. */
  readonly hover = signal<ProfilePoint | null>(null);

  private request = 0;

  constructor(private elevation: ElevationService) {}

  closeProfile(): void {
    this.request++;
    this.profileView.set(null);
    this.hover.set(null);
  }

  async showProfile(title: string, path: LonLat[]): Promise<void> {
    const id = ++this.request;
    this.profileView.set({ title, loading: true });
    const points = await this.elevation.profile(path, 320);
    if (id !== this.request) return;
    this.profileView.set(
      points ? { title, loading: false, points } : { title, loading: false, error: OFFLINE }
    );
  }

  /** Line of sight from `observer` to `target`; opens the profile panel with the result. */
  async lineOfSight(observer: LonLat, target: LonLat): Promise<(LosResult & { points: ProfilePoint[] }) | null> {
    const id = ++this.request;
    const title = 'Line of sight';
    this.profileView.set({ title, loading: true });
    const points = await this.elevation.profile([observer, target], 320);
    if (id !== this.request) return null;
    if (!points) {
      this.profileView.set({ title, loading: false, error: OFFLINE });
      return null;
    }
    const observerHeight = this.observerHeight();
    const targetHeight = this.targetHeight();
    const los = lineOfSight(points, observerHeight, targetHeight);
    this.profileView.set({
      title: los.targetVisible ? 'Line of sight · target VISIBLE' : 'Line of sight · target MASKED',
      loading: false,
      points,
      los: { ...los, observerHeight, targetHeight },
    });
    return { ...los, points };
  }

  async viewshed(observer: LonLat): Promise<ViewshedOutcome | { error: string }> {
    const radius = this.viewshedRadius();
    const [lon, lat] = observer;
    const [north] = offset(lat, lon, radius, 0);
    const [south] = offset(lat, lon, radius, Math.PI);
    const [, east] = offset(lat, lon, radius, Math.PI / 2);
    const [, west] = offset(lat, lon, radius, -Math.PI / 2);
    const z = this.elevation.zoomForArea(west, south, east, north, radius > 8000 ? 13 : 14);
    await this.elevation.ensureArea(west, south, east, north, z);
    // Sample spacing near the tile resolution, within sane limits.
    const steps = Math.max(60, Math.min(200, Math.round(radius / 25)));
    const result = viewshed(
      (la, lo) => this.elevation.sampleSync(la, lo, z),
      { lat, lon },
      radius,
      this.observerHeight(),
      this.targetHeight(),
      240,
      steps
    );
    if (!result) return { error: OFFLINE };
    if (result.missingRays.length > result.rays / 2) return { error: OFFLINE };
    return { polygons: viewshedPolygons(result, { lat, lon }), visibleFraction: visibleFraction(result), result };
  }
}

const OFFLINE = 'Elevation data could not be loaded (AWS Terrain Tiles). Check the internet connection.';
