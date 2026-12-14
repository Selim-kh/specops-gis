import { Injectable } from '@angular/core';
import {
  FactionStatus,
  VerificationStatus,
  FACTION_CONFIG,
  VERIFICATION_CONFIG,
  MarkerCategory,
} from '../models/military.model';

@Injectable({
  providedIn: 'root',
})
export class TacticalIconService {
  private cache = new Map<string, string>();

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
    switch (iconKey) {
      // ── Units & Personnel ──
      case 'squad':
        return `
          <circle cx="16" cy="16" r="3" fill="${accentColor}" />
          <circle cx="24" cy="16" r="3" fill="${accentColor}" />
          <circle cx="20" cy="24" r="3.5" fill="${accentColor}" />
        `;
      case 'team':
        return `
          <circle cx="17" cy="18" r="3" fill="${accentColor}" />
          <circle cx="23" cy="18" r="3" fill="${accentColor}" />
          <path d="M 14 26 C 14 22 26 22 26 26" stroke="${accentColor}" stroke-width="1.5" fill="none" />
        `;
      case 'operator':
        return `
          <circle cx="20" cy="16" r="3.5" fill="${accentColor}" />
          <path d="M 15 26 C 15 22 25 22 25 26" stroke="${accentColor}" stroke-width="2" fill="none" />
        `;
      case 'patrol':
        return `
          <path d="M 15 27 L 17 20 L 19 22 L 21 16 L 24 20" stroke="${accentColor}" stroke-width="2" fill="none" stroke-linecap="round" />
          <circle cx="21" cy="13" r="2.5" fill="${accentColor}" />
        `;
      case 'specialist':
        return `
          <circle cx="20" cy="16" r="3" fill="${accentColor}" />
          <polygon points="20,21 22,25 25,25 23,28 24,31 20,29 16,31 17,28 15,25 18,25" fill="${accentColor}" />
        `;
      case 'reinforcement':
        return `
          <path d="M 12 20 L 28 20 M 20 12 L 20 28" stroke="${accentColor}" stroke-width="2.5" stroke-linecap="round" />
        `;
      case 'unknown_person':
        return `
          <text x="20" y="26" font-family="'Inter', sans-serif" font-weight="900" font-size="18" fill="${accentColor}" text-anchor="middle">?</text>
        `;

      // ── Vehicles & Transport ──
      case 'transport':
      case 'utility_veh':
        return `
          <rect x="12" y="16" width="16" height="8" rx="1.5" fill="none" stroke="${accentColor}" stroke-width="2" />
          <circle cx="16" cy="25" r="2" fill="${accentColor}" />
          <circle cx="24" cy="25" r="2" fill="${accentColor}" />
          <path d="M 18 16 L 21 13 L 26 13 L 28 16" fill="none" stroke="${accentColor}" stroke-width="1.5" />
        `;
      case 'apc_tank':
        return `
          <rect x="12" y="18" width="16" height="6" rx="3" fill="none" stroke="${accentColor}" stroke-width="2" />
          <circle cx="20" cy="16" r="3" fill="${accentColor}" />
          <line x1="20" y1="16" x2="28" y2="14" stroke="${accentColor}" stroke-width="2" stroke-linecap="round" />
        `;
      case 'civilian_car':
        return `
          <path d="M 12 23 L 14 18 L 26 18 L 28 23 Z" fill="none" stroke="${accentColor}" stroke-width="1.8" />
          <circle cx="15" cy="24" r="1.8" fill="${accentColor}" />
          <circle cx="25" cy="24" r="1.8" fill="${accentColor}" />
        `;
      case 'ambulance':
        return `
          <rect x="12" y="16" width="16" height="9" rx="1" fill="none" stroke="${accentColor}" stroke-width="1.8" />
          <path d="M 20 18 L 20 23 M 17.5 20.5 L 22.5 20.5" stroke="${accentColor}" stroke-width="2" stroke-linecap="round" />
        `;
      case 'wreck_veh':
        return `
          <line x1="14" y1="14" x2="26" y2="26" stroke="${accentColor}" stroke-width="2.5" />
          <line x1="26" y1="14" x2="14" y2="26" stroke="${accentColor}" stroke-width="2.5" />
        `;

      // ── Positions & Infrastructure ──
      case 'checkpoint':
        return `
          <line x1="12" y1="26" x2="12" y2="15" stroke="${accentColor}" stroke-width="2.5" />
          <line x1="12" y1="17" x2="28" y2="17" stroke="${accentColor}" stroke-width="2.5" stroke-dasharray="3 2" />
          <circle cx="20" cy="17" r="3" fill="${accentColor}" />
        `;
      case 'roadblock':
        return `
          <rect x="12" y="16" width="16" height="8" fill="none" stroke="${accentColor}" stroke-width="2" stroke-dasharray="4 2" />
          <line x1="12" y1="16" x2="28" y2="24" stroke="${accentColor}" stroke-width="1.5" />
        `;
      case 'compound':
        return `
          <rect x="13" y="13" width="14" height="14" fill="none" stroke="${accentColor}" stroke-width="2" />
          <rect x="17" y="17" width="6" height="6" fill="${accentColor}" />
        `;
      case 'obs_point':
        return `
          <circle cx="16" cy="20" r="4" fill="none" stroke="${accentColor}" stroke-width="2" />
          <circle cx="24" cy="20" r="4" fill="none" stroke="${accentColor}" stroke-width="2" />
          <line x1="20" y1="20" x2="20" y2="20" stroke="${accentColor}" stroke-width="2" />
        `;
      case 'antenna_tower':
        return `
          <line x1="20" y1="14" x2="20" y2="28" stroke="${accentColor}" stroke-width="2" />
          <line x1="16" y1="28" x2="24" y2="28" stroke="${accentColor}" stroke-width="2" />
          <path d="M 16 16 A 5 5 0 0 1 24 16" fill="none" stroke="${accentColor}" stroke-width="1.5" />
          <path d="M 13 13 A 9 9 0 0 1 27 13" fill="none" stroke="${accentColor}" stroke-width="1.5" />
        `;

      // ── Hazards & Incidents ──
      case 'bomb_suspected':
      case 'bomb_confirmed':
      case 'bomb':
        return `
          <circle cx="19" cy="22" r="6" fill="${accentColor}" />
          <path d="M 22 17 Q 25 14 27 10" fill="none" stroke="${accentColor}" stroke-width="1.8" stroke-linecap="round" />
          <path d="M 26 8 L 29 11 M 29 8 L 26 11" stroke="#facc15" stroke-width="1.5" stroke-linecap="round" />
        `;
      case 'uxo':
        return `
          <rect x="17" y="15" width="6" height="10" rx="3" fill="${accentColor}" />
          <polygon points="17,25 20,28 23,25" fill="${accentColor}" />
        `;
      case 'cbrn':
        return `
          <circle cx="20" cy="20" r="2.5" fill="${accentColor}" />
          <circle cx="20" cy="15" r="3.5" fill="none" stroke="${accentColor}" stroke-width="1.5" />
          <circle cx="16" cy="23" r="3.5" fill="none" stroke="${accentColor}" stroke-width="1.5" />
          <circle cx="24" cy="23" r="3.5" fill="none" stroke="${accentColor}" stroke-width="1.5" />
        `;
      case 'fire':
        return `
          <path d="M 20 12 C 16 17 14 20 14 24 C 14 28 17 30 20 30 C 23 30 26 28 26 24 C 26 20 22 17 20 12 Z" fill="${accentColor}" />
        `;
      case 'road_blocked':
      case 'broken_bridge':
        return `
          <line x1="12" y1="20" x2="28" y2="20" stroke="${accentColor}" stroke-width="2" stroke-dasharray="2 2" />
          <text x="20" y="24" font-family="'Inter', sans-serif" font-weight="900" font-size="12" fill="${accentColor}" text-anchor="middle">✕</text>
        `;

      // ── Objectives & Areas ──
      case 'primary_obj':
        return `
          <circle cx="20" cy="20" r="7" fill="none" stroke="${accentColor}" stroke-width="2" />
          <circle cx="20" cy="20" r="2.5" fill="${accentColor}" />
          <line x1="20" y1="10" x2="20" y2="30" stroke="${accentColor}" stroke-width="1.5" />
          <line x1="10" y1="20" x2="30" y2="20" stroke="${accentColor}" stroke-width="1.5" />
        `;
      case 'secondary_obj':
        return `
          <circle cx="20" cy="20" r="6" fill="none" stroke="${accentColor}" stroke-width="1.8" stroke-dasharray="3 2" />
          <circle cx="20" cy="20" r="2" fill="${accentColor}" />
        `;
      case 'poi':
        return `
          <path d="M 20 12 C 16.5 12 14 14.5 14 18 C 14 23 20 29 20 29 C 20 29 26 23 26 18 C 26 14.5 23.5 12 20 12 Z" fill="${accentColor}" />
          <circle cx="20" cy="18" r="2" fill="#161b22" />
        `;
      case 'entry_exit':
        return `
          <path d="M 13 20 L 27 20 M 23 15 L 28 20 L 23 25" stroke="${accentColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        `;
      case 'rv_point':
        return `
          <polygon points="20,13 25,24 20,21 15,24" fill="${accentColor}" />
        `;

      // ── Medical & Civilian ──
      case 'aid_station':
      case 'hospital':
        return `
          <rect x="17.5" y="13" width="5" height="14" fill="${accentColor}" rx="1" />
          <rect x="13" y="17.5" width="14" height="5" fill="${accentColor}" rx="1" />
        `;
      case 'civilian_group':
        return `
          <circle cx="16" cy="16" r="2.5" fill="${accentColor}" />
          <circle cx="24" cy="16" r="2.5" fill="${accentColor}" />
          <circle cx="20" cy="22" r="2.5" fill="${accentColor}" />
        `;
      case 'shelter':
        return `
          <path d="M 13 19 L 20 13 L 27 19 L 27 27 L 13 27 Z" fill="none" stroke="${accentColor}" stroke-width="2" />
        `;

      // ── Logistics & Support ──
      case 'fuel_can':
        return `
          <rect x="14" y="15" width="12" height="13" rx="1.5" fill="none" stroke="${accentColor}" stroke-width="2" />
          <path d="M 16 15 L 16 12 L 20 12" stroke="${accentColor}" stroke-width="1.8" />
          <line x1="16" y1="18" x2="24" y2="25" stroke="${accentColor}" stroke-width="1.5" />
        `;
      case 'wrench':
        return `
          <path d="M 15 15 L 25 25 M 25 15 L 15 25" stroke="${accentColor}" stroke-width="2.5" stroke-linecap="round" />
        `;
      case 'lightning':
        return `
          <polygon points="21,12 14,21 19,21 17,28 26,18 21,18" fill="${accentColor}" />
        `;
      case 'radio_set':
        return `
          <rect x="14" y="17" width="12" height="11" rx="1" fill="none" stroke="${accentColor}" stroke-width="2" />
          <line x1="16" y1="17" x2="16" y2="10" stroke="${accentColor}" stroke-width="2" />
          <circle cx="20" cy="22" r="2" fill="${accentColor}" />
        `;

      // Default fallback
      default:
        return `
          <circle cx="20" cy="20" r="4" fill="${accentColor}" />
        `;
    }
  }
}
