import { testMarker } from '../../../testing/marker-factory';
import { csvToCollection, flattenFeatures, formatFromName, kmzToKml, markersToKml, parseCsv, readFeatureCollection } from './geo-formats';

const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Recon Overlay</name>
<Placemark><name>OP North</name><description><![CDATA[<b>Observation</b> post<br>two pax]]></description>
<ExtendedData><Data name="faction"><value>FRIENDLY</value></Data></ExtendedData>
<Point><coordinates>24.120,56.960,12</coordinates></Point></Placemark>
<Placemark><name>Exfil corridor</name><LineString><coordinates>24.10,56.95,0 24.13,56.955,0</coordinates></LineString></Placemark>
<Placemark><name>Twin compounds</name><MultiGeometry>
<Polygon><outerBoundaryIs><LinearRing><coordinates>24.14,56.965 24.145,56.965 24.145,56.968 24.14,56.965</coordinates></LinearRing></outerBoundaryIs></Polygon>
<Polygon><outerBoundaryIs><LinearRing><coordinates>24.15,56.965 24.155,56.965 24.155,56.968 24.15,56.965</coordinates></LinearRing></outerBoundaryIs></Polygon>
</MultiGeometry></Placemark></Document></kml>`;

/** A KMZ (zip, deflate) holding doc.kml with two placemarks, made with Python's zipfile. */
const KMZ_BASE64 =
  'UEsDBBQAAAAIAKKpjl1PMrKX0gEAAHwEAAAHAAAAZG9jLmttbJ2UUW+bMBSF3/MrPJ4znLAQdZPjqlvohJSRKEkfqqqqDDipVbCRbUL49zMhtNCgSu0L0rHP8f18rwW6PqYJOFCpmOAza2yPLEB5JGLG9zPrbnv7/cq6xgP0YlzGydXMetY6+wVhURS2yCjfM2VzqqFxQMd2LIzmIspTyjVGnKQUr2kkOFiaGgkpETytDdAqIRFNiXw5u5YrEAipn88GFFMVSZZpg4XRt4c/85vtzQMK8TJUVB5ItY5giEEmlEahxLoQICPHx0eMYDs7QN5RUx7TeE40MXDmC6oSM2tHospiiA8kySm+XfteMF/cI1hrBC8iusyoH78mdkIWRMZP4gRF5QdJVaahSPyoVe8T6YhouheyfM3eBf5287Ty1ptlEHiL91HYubTptmDVPCIhpJmsOUxhZ2KPndHQndo/p6Ph2EGwvYvgOQLfBnU5NO+4YwmIhJQsFrIZ3YJxutHSvKDLinVBdzgClfpRq0ZOm833LO0TPwTaFowbnjQTOY9VA/QvTzT7S0VKtSxP3UjKffWuRK6p/F15iSx9VaMTue5Fn9S9ck+oE7dPXYGWsSPcvis1leAFB2wQvwrbwXN7Vc3XJ74OC7ut7g4Lvv0Yqr8F/g9QSwMEFAAAAAgAoqmOXYMW3IwDAAAAAQAAABAAAABmaWxlcy9yZWFkbWUudHh0qwAAUEsBAhQAFAAAAAgAoqmOXU8yspfSAQAAfAQAAAcAAAAAAAAAAAAAAIABAAAAAGRvYy5rbWxQSwECFAAUAAAACACiqY5dgxbcjAMAAAABAAAAEAAAAAAAAAAAAAAAgAH3AQAAZmlsZXMvcmVhZG1lLnR4dFBLBQYAAAAAAgACAHMAAAAoAgAAAAA=';

const GPX = `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
<wpt lat="56.97" lon="24.11"><ele>15</ele><name>RV Alpha</name><desc>Rally point</desc></wpt>
<trk><name>Patrol track</name><trkseg><trkpt lat="56.97" lon="24.11"/><trkpt lat="56.972" lon="24.12"/><trkpt lat="56.975" lon="24.13"/></trkseg></trk>
</gpx>`;

function bytes(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

describe('import formats', () => {
  it('detects the format from the file name', () => {
    expect(formatFromName('a.KML')).toBe('kml');
    expect(formatFromName('a.kmz')).toBe('kmz');
    expect(formatFromName('track.gpx')).toBe('gpx');
    expect(formatFromName('points.txt')).toBe('csv');
    expect(formatFromName('scenario.geojson')).toBe('geojson');
  });

  it('reads KML, splitting multi-geometry and keeping names and notes', async () => {
    const fc = await readFeatureCollection('overlay.kml', KML);
    const names = fc.features.map((f) => f.properties.name);
    expect(names).toEqual(['OP North', 'Exfil corridor', 'Twin compounds (1)', 'Twin compounds (2)']);
    expect(fc.features[0].geometry.coordinates).toEqual([24.12, 56.96]); // altitude dropped
    expect(fc.features[0].properties.description).toBe('Observation post\ntwo pax');
    expect(fc.features[0].properties.faction).toBe('FRIENDLY');
    expect(fc.features[2].geometry.type).toBe('Polygon');
  });

  it('unpacks a deflated KMZ', async () => {
    const kml = await kmzToKml(bytes(KMZ_BASE64));
    expect(kml).toContain('<name>Recon Overlay</name>');
    const fc = await readFeatureCollection('overlay.kmz', bytes(KMZ_BASE64));
    expect(fc.features.length).toBe(4);
  });

  it('reads GPX waypoints and tracks', async () => {
    const fc = await readFeatureCollection('patrol.gpx', GPX);
    expect(fc.features.map((f) => [f.properties.name, f.geometry.type])).toEqual([
      ['RV Alpha', 'Point'],
      ['Patrol track', 'LineString'],
    ]);
    expect(fc.features[0].properties.description).toBe('Rally point');
  });

  it('parses CSV with quotes and ; or tab separators', () => {
    expect(parseCsv('a;b\n"x ""y""";2')).toEqual([['a', 'b'], ['x "y"', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a,b\n"1,5",2')).toEqual([['a', 'b'], ['1,5', '2']]);
  });

  it('reads CSV points from lat/lon or MGRS columns', () => {
    const latlon = csvToCollection('Name,Latitude,Longitude,Notes\nBridge east,56.958,24.135,"load class 30"\n');
    expect(latlon.features[0].geometry.coordinates).toEqual([24.135, 56.958]);
    expect(latlon.features[0].properties.name).toBe('Bridge east');
    expect(latlon.features[0].properties.description).toBe('load class 30');

    const mgrs = csvToCollection('name;mgrs;faction\nWell;35V LD 23625 15562;NEUTRAL\n');
    const [lon, lat] = mgrs.features[0].geometry.coordinates as number[];
    expect(lat).toBeCloseTo(56.95, 4);
    expect(lon).toBeCloseTo(24.1, 4);
    expect(mgrs.features[0].properties.faction).toBe('NEUTRAL');
  });

  it('flattens multi-part GeoJSON', () => {
    const flat = flattenFeatures([
      { type: 'Feature', properties: { name: 'Pts' }, geometry: { type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] } },
    ]);
    expect(flat.map((f) => f.geometry.type)).toEqual(['Point', 'Point']);
    expect(flat.map((f) => f.properties.name)).toEqual(['Pts (1)', 'Pts (2)']);
  });
});

describe('KML export', () => {
  it('round-trips markers through KML', async () => {
    const markers = [
      testMarker({ id: 'a', name: 'Alpha <1> & Co', faction: 'FRIENDLY', sidc: 'SFGPUCI----D---' }),
      testMarker({ id: 'b', name: 'Red OP', faction: 'HOSTILE', typeId: 'observation_post', symbolIcon: 'obs_point' }),
      testMarker({ id: 'c', name: 'Danger area', category: 'HAZARDS_INCIDENTS', geometry: { type: 'Circle', coordinates: [24.1, 56.95], radiusMeters: 500 } }),
    ];
    const kml = markersToKml(markers, 'Test Doc');
    expect(kml).toContain('Alpha &lt;1&gt; &amp; Co');
    const fc = await readFeatureCollection('x.kml', kml);
    expect(fc.features.map((f) => f.properties.name)).toEqual(['Alpha <1> & Co', 'Red OP', 'Danger area']);
    expect(fc.features[1].properties.faction).toBe('HOSTILE');
    expect(fc.features[1].properties.symbolIcon).toBe('obs_point');
    expect(fc.features[0].properties.sidc).toBe('SFGPUCI----D---');
    // Circles become 72-sided polygons.
    expect(fc.features[2].geometry.type).toBe('Polygon');
    expect((fc.features[2].geometry.coordinates as number[][][])[0].length).toBeGreaterThanOrEqual(72);
  });
});
