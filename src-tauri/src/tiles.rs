//! Offline basemaps. Raster MBTiles files and XYZ tile folders are served to
//! the webview through the `tiles` URI scheme:
//!   Windows:       http://tiles.localhost/<source id>/<z>/<x>/<y>
//!   macOS / Linux: tiles://localhost/<source id>/<z>/<x>/<y>
//! with CORS allowed, so OpenLayers and Cesium can draw them and the map can
//! still be exported as an image.

use crate::library::Library;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use tauri::http::{header, Request, Response, StatusCode};
use tauri::State;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TileSourceInfo {
    id: String,
    name: String,
    path: String,
    /// "mbtiles" or "folder"
    kind: String,
    /// png, jpg or webp
    format: String,
    min_zoom: u8,
    max_zoom: u8,
    /// [west, south, east, north] in degrees, when the source says.
    bounds: Option<[f64; 4]>,
    attribution: Option<String>,
}

enum Backend {
    MbTiles(Mutex<Connection>),
    Folder(PathBuf),
}

struct TileSource {
    info: TileSourceInfo,
    backend: Backend,
}

#[derive(Default)]
pub struct TileRegistry {
    sources: RwLock<HashMap<String, Arc<TileSource>>>,
}

impl TileRegistry {
    /// Opens an MBTiles file or a tile folder and adds it under `id`.
    pub fn add(&self, id: &str, path: &Path) -> Result<TileSourceInfo, String> {
        let source = if path.is_dir() { open_folder(id, path)? } else { open_mbtiles(id, path)? };
        let info = source.info.clone();
        self.sources.write().map_err(|_| "tile registry unavailable")?.insert(id.to_string(), Arc::new(source));
        Ok(info)
    }

    fn remove(&self, id: &str) {
        if let Ok(mut map) = self.sources.write() {
            map.remove(id);
        }
    }

    fn list(&self) -> Vec<TileSourceInfo> {
        let mut list: Vec<TileSourceInfo> =
            self.sources.read().map(|m| m.values().map(|s| s.info.clone()).collect()).unwrap_or_default();
        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        list
    }

    /// Answers one tile request from the webview.
    pub fn respond(&self, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
        let parts: Vec<&str> = request.uri().path().trim_matches('/').split('/').collect();
        let parsed = match parts.as_slice() {
            [id, z, x, y] => {
                let y = y.split('.').next().unwrap_or(y);
                match (z.parse::<u8>(), x.parse::<u32>(), y.parse::<u32>()) {
                    (Ok(z), Ok(x), Ok(y)) => Some((id.to_string(), z, x, y)),
                    _ => None,
                }
            }
            _ => None,
        };
        let Some((id, z, x, y)) = parsed else {
            return reply(StatusCode::BAD_REQUEST, "text/plain", b"expected /<source>/<z>/<x>/<y>".to_vec());
        };
        let source = self.sources.read().ok().and_then(|m| m.get(&id).cloned());
        let Some(source) = source else {
            return reply(StatusCode::NOT_FOUND, "text/plain", b"unknown tile source".to_vec());
        };
        match source.tile(z, x, y) {
            Some((bytes, mime)) => reply(StatusCode::OK, mime, bytes),
            None => reply(StatusCode::NOT_FOUND, "text/plain", Vec::new()),
        }
    }
}

impl TileSource {
    fn tile(&self, z: u8, x: u32, y: u32) -> Option<(Vec<u8>, &'static str)> {
        if z > 30 || x >= (1u32 << z) || y >= (1u32 << z) {
            return None;
        }
        match &self.backend {
            Backend::MbTiles(conn) => {
                // MBTiles rows count from the south (TMS); web maps count from the north.
                let row = (1u32 << z) - 1 - y;
                let conn = conn.lock().ok()?;
                let mut stmt = conn
                    .prepare_cached("SELECT tile_data FROM tiles WHERE zoom_level = ?1 AND tile_column = ?2 AND tile_row = ?3")
                    .ok()?;
                let data: Option<Vec<u8>> = stmt.query_row(params![z, x, row], |r| r.get(0)).optional().ok()?;
                data.map(|d| {
                    let mime = sniff(&d).unwrap_or(mime_for(&self.info.format));
                    (d, mime)
                })
            }
            Backend::Folder(root) => {
                let dir = root.join(z.to_string()).join(x.to_string());
                let path = dir.join(format!("{y}.{}", self.info.format));
                let data = std::fs::read(path).ok()?;
                let mime = sniff(&data).unwrap_or(mime_for(&self.info.format));
                Some((data, mime))
            }
        }
    }
}

fn reply(status: StatusCode, mime: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "max-age=86400")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn mime_for(format: &str) -> &'static str {
    match format {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        _ => "image/png",
    }
}

/// Image type from the first bytes (some MBTiles mix PNG and JPEG).
fn sniff(data: &[u8]) -> Option<&'static str> {
    if data.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("image/png")
    } else if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if data.len() > 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn file_stem(path: &Path) -> String {
    path.file_stem().or_else(|| path.file_name()).map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "Offline map".into())
}

fn open_mbtiles(id: &str, path: &Path) -> Result<TileSource, String> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(|e| format!("cannot open {}: {e}", path.display()))?;
    let mut meta: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = conn.prepare("SELECT name, value FROM metadata").map_err(|_| "not an MBTiles file (no metadata table)")?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for (k, v) in rows.flatten() {
            meta.insert(k.to_lowercase(), v);
        }
    }
    let format = meta.get("format").map(|f| f.to_lowercase()).unwrap_or_else(|| "png".into());
    if format == "pbf" || format == "mvt" {
        return Err("this is a vector MBTiles file; only raster (PNG / JPEG / WebP) tiles are supported".into());
    }
    let (lo, hi): (Option<u8>, Option<u8>) = conn
        .query_row("SELECT MIN(zoom_level), MAX(zoom_level) FROM tiles", [], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| "not an MBTiles file (no tiles table)")?;
    let min_zoom = meta.get("minzoom").and_then(|v| v.parse().ok()).or(lo).unwrap_or(0);
    let max_zoom = meta.get("maxzoom").and_then(|v| v.parse().ok()).or(hi).unwrap_or(18);
    let bounds = meta.get("bounds").and_then(|b| {
        let v: Vec<f64> = b.split(',').filter_map(|s| s.trim().parse().ok()).collect();
        (v.len() == 4).then(|| [v[0], v[1], v[2], v[3]])
    });
    Ok(TileSource {
        info: TileSourceInfo {
            id: id.to_string(),
            name: meta.get("name").cloned().filter(|n| !n.is_empty()).unwrap_or_else(|| file_stem(path)),
            path: path.display().to_string(),
            kind: "mbtiles".into(),
            format: if format == "jpeg" { "jpg".into() } else { format },
            min_zoom,
            max_zoom,
            bounds,
            attribution: meta.get("attribution").cloned(),
        },
        backend: Backend::MbTiles(Mutex::new(conn)),
    })
}

/// A folder laid out as <z>/<x>/<y>.<png|jpg|webp> (the usual XYZ export).
fn open_folder(id: &str, path: &Path) -> Result<TileSource, String> {
    let mut zooms: Vec<u8> = std::fs::read_dir(path)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter(|e| e.path().is_dir())
        .filter_map(|e| e.file_name().to_string_lossy().parse::<u8>().ok())
        .collect();
    zooms.sort_unstable();
    let (Some(&min_zoom), Some(&max_zoom)) = (zooms.first(), zooms.last()) else {
        return Err("no zoom-level folders (0, 1, 2 …) found; expected <z>/<x>/<y>.png".into());
    };
    let format = find_extension(&path.join(min_zoom.to_string())).ok_or("no tile images found in the zoom folders")?;
    Ok(TileSource {
        info: TileSourceInfo {
            id: id.to_string(),
            name: file_stem(path),
            path: path.display().to_string(),
            kind: "folder".into(),
            format,
            min_zoom,
            max_zoom,
            bounds: None,
            attribution: None,
        },
        backend: Backend::Folder(path.to_path_buf()),
    })
}

fn find_extension(zoom_dir: &Path) -> Option<String> {
    for x in std::fs::read_dir(zoom_dir).ok()?.flatten().filter(|e| e.path().is_dir()) {
        for f in std::fs::read_dir(x.path()).ok()?.flatten() {
            if let Some(ext) = f.path().extension().map(|e| e.to_string_lossy().to_lowercase()) {
                if ["png", "jpg", "jpeg", "webp"].contains(&ext.as_str()) {
                    return Some(ext);
                }
            }
        }
    }
    None
}

/// Stable id from the file name, unique among the open sources.
fn make_id(registry: &TileRegistry, path: &Path) -> String {
    let base: String = file_stem(path)
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .chars()
        .take(32)
        .collect();
    let base = if base.is_empty() { "offline".to_string() } else { base };
    let taken = registry.sources.read().map(|m| m.keys().cloned().collect::<Vec<_>>()).unwrap_or_default();
    let mut id = base.clone();
    let mut n = 2;
    while taken.contains(&id) {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

/// Adds an offline map and remembers it for the next start.
#[tauri::command]
pub fn tiles_add(registry: State<'_, TileRegistry>, lib: State<'_, Library>, path: String) -> Result<TileSourceInfo, String> {
    let p = PathBuf::from(&path);
    if let Some(existing) = registry.list().into_iter().find(|s| s.path == p.display().to_string()) {
        return Ok(existing);
    }
    let id = make_id(&registry, &p);
    let info = registry.add(&id, &p)?;
    lib.add_tile_source(&id, &path)?;
    Ok(info)
}

#[tauri::command]
pub fn tiles_list(registry: State<'_, TileRegistry>) -> Vec<TileSourceInfo> {
    registry.list()
}

#[tauri::command]
pub fn tiles_remove(registry: State<'_, TileRegistry>, lib: State<'_, Library>, id: String) -> Result<(), String> {
    registry.remove(&id);
    lib.remove_tile_source(&id)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3];
    const JPG: &[u8] = &[0xFF, 0xD8, 0xFF, 0xE0, 9, 9];

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("specops-tiles-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn request(path: &str) -> Request<Vec<u8>> {
        Request::builder().uri(format!("http://tiles.localhost{path}")).body(Vec::new()).unwrap()
    }

    /// MBTiles with one PNG tile at z2/x1/y1 (XYZ), stored as TMS row 2.
    fn make_mbtiles(path: &Path) {
        let c = Connection::open(path).unwrap();
        c.execute_batch(
            "CREATE TABLE metadata (name TEXT, value TEXT);
             CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB);
             INSERT INTO metadata VALUES ('name', 'Test Area'), ('format', 'png'), ('minzoom', '0'), ('maxzoom', '5'),
               ('bounds', '24.0,56.9,24.2,57.0'), ('attribution', '© Test');",
        )
        .unwrap();
        c.execute("INSERT INTO tiles VALUES (2, 1, 2, ?1)", params![PNG]).unwrap();
    }

    #[test]
    fn sniffs_image_types() {
        assert_eq!(sniff(PNG), Some("image/png"));
        assert_eq!(sniff(JPG), Some("image/jpeg"));
        assert_eq!(sniff(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(sniff(b"nope"), None);
    }

    #[test]
    fn serves_mbtiles_with_the_tms_row_flipped() {
        let dir = temp_dir("mb");
        let file = dir.join("area.mbtiles");
        make_mbtiles(&file);
        let reg = TileRegistry::default();
        let info = reg.add("area", &file).unwrap();
        assert_eq!(info.name, "Test Area");
        assert_eq!((info.min_zoom, info.max_zoom), (0, 5));
        assert_eq!(info.bounds, Some([24.0, 56.9, 24.2, 57.0]));
        assert_eq!(info.kind, "mbtiles");

        let res = reg.respond(&request("/area/2/1/1"));
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.headers()[header::CONTENT_TYPE], "image/png");
        assert_eq!(res.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN], "*");
        assert_eq!(res.body().as_slice(), PNG);

        // Same column, unflipped row: no tile there.
        assert_eq!(reg.respond(&request("/area/2/1/2")).status(), StatusCode::NOT_FOUND);
        // Outside the tile grid, unknown source, malformed path.
        assert_eq!(reg.respond(&request("/area/2/9/1")).status(), StatusCode::NOT_FOUND);
        assert_eq!(reg.respond(&request("/other/2/1/1")).status(), StatusCode::NOT_FOUND);
        assert_eq!(reg.respond(&request("/area/2/1")).status(), StatusCode::BAD_REQUEST);
        drop(reg);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_vector_mbtiles() {
        let dir = temp_dir("vec");
        let file = dir.join("vector.mbtiles");
        make_mbtiles(&file);
        Connection::open(&file).unwrap().execute("UPDATE metadata SET value = 'pbf' WHERE name = 'format'", []).unwrap();
        let err = TileRegistry::default().add("v", &file).err().unwrap();
        assert!(err.contains("vector"), "{err}");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn serves_an_xyz_folder() {
        let dir = temp_dir("xyz");
        let root = dir.join("Riga tiles");
        for (z, x, y) in [(10u8, 580u32, 310u32), (12, 2321, 1241)] {
            let d = root.join(z.to_string()).join(x.to_string());
            std::fs::create_dir_all(&d).unwrap();
            std::fs::write(d.join(format!("{y}.jpg")), JPG).unwrap();
        }
        let reg = TileRegistry::default();
        let info = reg.add("riga", &root).unwrap();
        assert_eq!((info.min_zoom, info.max_zoom, info.format.as_str()), (10, 12, "jpg"));
        assert_eq!(info.name, "Riga tiles");
        let res = reg.respond(&request("/riga/12/2321/1241.jpg"));
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.headers()[header::CONTENT_TYPE], "image/jpeg");
        assert_eq!(reg.respond(&request("/riga/12/2321/1240")).status(), StatusCode::NOT_FOUND);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn ids_are_unique_and_url_safe() {
        let reg = TileRegistry::default();
        let dir = temp_dir("ids");
        let file = dir.join("My Area (2024).mbtiles");
        make_mbtiles(&file);
        let a = make_id(&reg, &file);
        assert_eq!(a, "my-area--2024");
        reg.add(&a, &file).unwrap();
        assert_eq!(make_id(&reg, &file), "my-area--2024-2");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
