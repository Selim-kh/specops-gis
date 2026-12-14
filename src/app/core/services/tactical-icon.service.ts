import { Injectable } from '@angular/core';
import ms from 'milsymbol';
import { glyphSvg } from '../icons/glyphs';
import {
  FactionStatus,
  VerificationStatus,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  MarkerCategory,
  TacticalMarker,
  STANDARD_SIDC_BY_TYPE,
  buildSidc,
  echelonForUnit,
  factionToAffiliation,
} from '../models/military.model';

export type SymbologyMode = 'tactical' | 'standard';

/** A rendered marker icon and where its geographic point sits inside it. */
export interface MarkerSymbol {
  url: string;
  width: number;
  height: number;
  /** Pixel offset of the map position from the icon's top-left corner. */
  anchorX: number;
  anchorY: number;
  /** True when drawn as a MIL-STD-2525C symbol, false for the custom icon. */
  isStandard: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class TacticalIconService {
  private cache = new Map<string, string>();
  private standardCache = new Map<string, MarkerSymbol | null>();

  /**
   * Icon for a marker in the chosen symbology. Standard (MIL-STD-2525C) mode
   * falls back to the custom tactical icon for markers with no valid standard
   * symbol (hazards, objectives, areas) or with HAZARD/OBJECTIVE factions.
   */
  getMarkerSymbol(
    marker: TacticalMarker,
    size: number,
    isSelected: boolean,
    mode: SymbologyMode
  ): MarkerSymbol {
    if (mode === 'standard') {
      const standard = this.getStandardSymbol(marker, size);
      if (standard) return standard;
    }
    return {
      url: this.generateMarkerDataUrl({
        symbolIcon: marker.symbolIcon,
        faction: marker.faction,
        verification: marker.verification,
        size,
        isSelected,
      }),
      width: size,
      height: size,
      anchorX: size / 2,
      anchorY: size / 2,
      isStandard: false,
    };
  }

  /** The full 15-char SIDC a marker would be drawn with, or null if none applies. */
  standardSidcFor(marker: TacticalMarker): string | null {
    const affiliation = factionToAffiliation(marker.faction);
    const base = marker.sidc || STANDARD_SIDC_BY_TYPE[marker.typeId];
    if (!affiliation || !base) return null;

    const isUnit = base[4] === 'U';
    const echelon = isUnit ? marker.echelon ?? echelonForUnit(marker.unitComposition?.unitType) : undefined;
    const chars = buildSidc(base, affiliation, echelon).split('');
    // Unconfirmed reports get the dashed "anticipated / planned" frame, so
    // certainty is still readable without the custom verification badge.
    chars[3] = marker.verification === 'unverified' || marker.verification === 'reported' ? 'A' : 'P';
    return chars.join('');
  }

  private getStandardSymbol(marker: TacticalMarker, size: number): MarkerSymbol | null {
    const sidc = this.standardSidcFor(marker);
    if (!sidc) return null;

    const key = `${sidc}-${size}`;
    if (this.standardCache.has(key)) return this.standardCache.get(key)!;

    // milsymbol's `size` is the frame height; scale so the overall footprint
    // roughly matches the custom icons at the same size setting.
    const symbol = new ms.Symbol(sidc, { size: Math.round(size * 0.62) });
    let result: MarkerSymbol | null = null;
    if (symbol.isValid()) {
      const { width, height } = symbol.getSize();
      const anchor = symbol.getAnchor();
      result = {
        url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(symbol.asSVG()),
        width,
        height,
        anchorX: anchor.x,
        anchorY: anchor.y,
        isStandard: true,
      };
    }
    this.standardCache.set(key, result);
    return result;
  }

  /**
   * Generates a complete SVG Data URL for any tactical marker.
   * Complies with the rule: status is NEVER communicated through color alone.
   * Combines:
   * 1. Faction outer shape (Shield, Diamond, Square, Circle, Triangle, Star, Cross)
   * 2. Distinct inner icon glyph (30+ tactical categories)
   * 3. Faction color accent
   * 4. Verification indicator badge (?, !, ✓, ✕)
   * 5. Selection highlight aura
   */
  generateMarkerDataUrl(options: {
    symbolIcon: string;
    faction: FactionStatus;
    verification?: VerificationStatus;
    size?: number; // default 36
    isSelected?: boolean;
  }): string {
    const size = options.size || 36;
    const isSelected = !!options.isSelected;
    const verification = options.verification || 'confirmed';
    const cacheKey = `${options.symbolIcon}-${options.faction}-${verification}-${size}-${isSelected}`;

    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    const config = FACTION_CONFIG[options.faction] || FACTION_CONFIG.FRIENDLY;
    const strokeColor = isSelected ? '#ffffff' : config.borderColor;
    const fillColor = config.bgColor;
    const strokeWidth = isSelected ? 3.5 : 2;

    // Outer shape SVG markup based on faction/status
    let shapeSvg = '';
    switch (config.shape) {
      case 'shield': // Friendly
        shapeSvg = `
          <path d="M 20 4 C 30 4 34 6 34 16 C 34 27 25 34 20 37 C 15 34 6 27 6 16 C 6 6 10 4 20 4 Z"
                fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        `;
        break;

      case 'diamond': // Hostile
        shapeSvg = `
          <polygon points="20,3 37,20 20,37 3,20"
                   fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        `;
        break;

      case 'triangle': // Hazard / Warning
        shapeSvg = `
          <polygon points="20,4 37,35 3,35"
                   fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
        `;
        break;

      case 'square': // Unknown / Unverified
        shapeSvg = `
          <rect x="5" y="5" width="30" height="30" rx="3"
                fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        `;
        break;

      case 'star': // Objective
        shapeSvg = `
          <polygon points="20,3 24,14 36,14 26,21 30,33 20,25 10,33 14,21 4,14 16,14"
                   fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
        `;
        break;

      case 'cross': // Medical / Safety
        shapeSvg = `
          <path d="M 14 5 L 26 5 L 26 14 L 35 14 L 35 26 L 26 26 L 26 35 L 14 35 L 14 26 L 5 26 L 5 14 L 14 14 Z"
                fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" />
        `;
        break;

      case 'circle': // Neutral
      default:
        shapeSvg = `
          <circle cx="20" cy="20" r="16"
                  fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />
        `;
        break;
    }

    // Inner icon glyph markup
    const innerGlyph = this.getInnerGlyph(options.symbolIcon, config.color);

    // Verification status badge in top-right corner
    let verBadge = '';
    if (verification !== 'confirmed') {
      const vConf = VERIFICATION_CONFIG[verification] || VERIFICATION_CONFIG.unverified;
      verBadge = `
        <circle cx="33" cy="7" r="6" fill="#161b22" stroke="${vConf.textColor}" stroke-width="1.5" />
        <text x="33" y="10" font-family="'Inter', sans-serif" font-weight="900" font-size="8" fill="${vConf.textColor}" text-anchor="middle">${vConf.icon}</text>
      `;
    }

    // Selected white glow filter
    let filterDefs = '';
    if (isSelected) {
      filterDefs = `
        <defs>
          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#ffffff" flood-opacity="0.8"/>
          </filter>
        </defs>
      `;
    }

    const fullSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" ${isSelected ? 'filter="url(#glow)"' : ''}>
        ${filterDefs}
        <!-- Faction Outer Base -->
        <g id="base-shape">
          ${shapeSvg}
        </g>
        <!-- Inner Category Icon -->
        <g id="inner-icon">
          ${innerGlyph}
        </g>
        <!-- Verification Indicator Badge -->
        ${verBadge}
      </svg>
    `;

    const dataUrl = 'data:image/svg+xml;utf8,' + encodeURIComponent(fullSvg.trim());
    this.cache.set(cacheKey, dataUrl);
    return dataUrl;
  }

  private getInnerGlyph(iconKey: string, accentColor: string): string {
    return glyphSvg(iconKey, accentColor);
  }
}
