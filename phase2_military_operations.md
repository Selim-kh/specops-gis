# Special Operations Mission Planning Platform (SPECOPS GIS — Direct Action)

![SPECOPS GIS Direct Action Interface](file:///C:/Users/khald/.gemini/antigravity-ide/brain/011bcf8e-73e4-41e7-8de4-e571e1c252c8/specops_gis_interface_1792077507044.jpg)

## Mission Planning Overview

The platform has been customized for **Special Operations Forces (SOF)** and **Direct Action** mission planning. It allows planning covert operations from initial infiltration, through target breach and threat suppression, to emergency exfiltration.

---

## Special Operations Tooling & Symbology

### 1. Extraction & Infiltration Points (LZ / PZ / DZ)
- **Primary EXFIL (Helicopter LZ)**: Glowing neon green landing circle with standard `[H]` helipad badge and extraction chevrons. Displays callsign (e.g., `LZ HAWK`), extraction asset (`2x MH-60M Blackhawk - Night Stalkers`), signal smoke (`Violet Smoke & IR Strobe`), time window (`H+45 min`), and radio frequency (`34.80 MHz VHF`).
- **Secondary EXFIL (PZ)**: Alternate riverine/water extraction point (`PZ RIVER`) with SOC-R combat boat assets.
- **Infiltration Point (DZ)**: Covert HALO/HAHO parachute insertion point (`DZ FALCON`) with parachute vector icon.
- **Objective Rally Point (ORP)**: Pre-assault tactical staging flag (`ORP SHADOW`) for equipment checks and final comms confirmation.
- **Casualty Collection Point (CCP)**: Tactical combat casualty triage point (`CCP HOPE`) with red cross badge.

### 2. Escape Routes & Infil Paths
- **Primary Escape Route (Egress Corridor)**: Bold neon amber dashed line with directional arrows (`>>> PRIMARY ESCAPE ROUTE GOLD >>>`). Designed for rapid tactical disengagement leading to primary LZ.
- **Emergency E&E Corridor**: Orange tactical escape path (`EMERGENCY E&E PHOENIX`) leading to secondary extraction point.
- **Stealth Infiltration Route**: Cyan dotted covert approach path (`INFIL VIPER`) routed through terrain depressions to evade thermal and radar detection.

### 3. Bombs, IEDs & Demolitions
- **Roadside IED Hazard**: High-threat red explosive icon with burning fuse and spark. Tracks explosive type (`Command-detonated 152mm HE Artillery Shell IED`), lethal blast radius (`50m`), and active hazard status.
- **Disarm Toggle**: Operators can click on any bomb/hazard in the Inspector to toggle between `ACTIVE HAZARD` and `DISARMED & SECURED`.
- **Demolition Target**: Designated breaching charge locations (`Dual C4 M112 Block`) for sabotaging ammo caches or breaching compound gates.

### 4. Hot Enemy Zones & Sentries
- **Hot Enemy Threat Zone**: Translucent glowing red hazard polygon with warning perimeter, indicating enemy overwatch, overlapping fields of fire, and extreme threat status.
- **Hostile Sentries & Patrols**: Red NATO sentry icons with weapon loadout (e.g., `DShK Heavy Machine Gun Tower`, `AK-103 Sentry Post`).
- **Hostile Sniper Nest**: Designated Dragunov marksman nest overlooking approach avenues.

### 5. High-Value Targets (HVT) & Compounds
- **HVT Target Compound**: Fortified target compound marked with red tactical bullseye crosshair reticle. Displays HVT codename, priority, and intelligence confidence.
- **Hostage / VIP Location**: Amber shield with person icon marking captive location for personnel recovery operations.

---

## Pre-Loaded Special Operation: "Operation Nightfall"

The application opens with a pre-configured scenario:

| Codename | Category | Type | Location |
|---|---|---|---|
| **DZ FALCON** | Infiltration | Parachute DZ (HALO) | Point (South-West) |
| **INFIL PATH "VIPER"** | Maneuver | Covert Infil Route | Line (DZ to ORP) |
| **ORP SHADOW** | Control Point | Objective Rally Point | Point (Hold position) |
| **ODA 542 / Team Spearhead** | Friendly SOF | Direct Action Assault | Point (Assault line) |
| **Sniper "Ghost 1-1"** | Friendly SOF | .338 Lapua Marksman | Point (Overwatch hill) |
| **HVT COMPOUND "OMEGA"** | Target | High-Value Target | Point (Fortified site) |
| **HOT ENEMY OVERWATCH** | Threat Area | Extreme Danger Zone | Red Polygon |
| **ROADSIDE IED HAZARD** | Hazard | 152mm HE Shell IED | Point (Paved road) |
| **PRIMARY ESCAPE ROUTE** | Egress | Amber E&E Corridor | Line (Target to LZ) |
| **PRIMARY EXFIL (LZ HAWK)** | Extraction | Helicopter Landing Pad | Point (North-East) |

---

## How To Use The SpecOps Tools

1. **Deploy Bombs / IEDs**:
   - Click the red **`+ Bomb / IED`** button in the top toolbar or bottom dock, then click anywhere on the map to place an explosive hazard.
   - Click the bomb icon on the map to view its blast radius in the Inspector, or click **Disarm** to mark it neutralized.
2. **Deploy Extraction Points (LZ)**:
   - Click the green **`+ Exfil (LZ)`** button, then click on a clear field or flat terrain to place an extraction helipad.
3. **Draw an Escape Route**:
   - Click **`Escape Route`** (amber button), then click waypoints along a valley or low ground leading to your LZ. Double-click to complete.
4. **Draw a Hot Enemy Danger Zone**:
   - Click **`Hot Zone`** (red hazard button), click boundary points around the enemy compound or patrol zone, and double-click to enclose the danger area.
5. **Draw a Stealth Infiltration Path**:
   - Click **`Infil Path`** (cyan button) and plot the covert entry route from insertion to ORP.
6. **Deploy SOF Operators or Sentries**:
   - Open the **SYMBOLS** tab in the sidebar, select **Special Operations** or **Hostile Threats**, click **Deploy**, and place them on the map.
