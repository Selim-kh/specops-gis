//! Local scenario library and crash recovery, in one SQLite file in the app
//! data folder:
//!   scenarios     saved scenarios (GeoJSON text), listed by name and date
//!   autosave      a single slot with the latest unsaved work
//!   tile_sources  offline map files the user added, so they come back on restart

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

pub struct Library {
    conn: Mutex<Connection>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScenarioSummary {
    id: String,
    name: String,
    updated_at: i64,
    marker_count: i64,
    size_bytes: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveEntry {
    name: String,
    saved_at: i64,
    marker_count: i64,
    content: String,
}

/// A stored offline tile source: enough to open it again at startup.
pub struct StoredTileSource {
    pub id: String,
    pub path: String,
}

impl Library {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS scenarios (
               id           TEXT PRIMARY KEY,
               name         TEXT NOT NULL,
               updated_at   INTEGER NOT NULL,
               marker_count INTEGER NOT NULL DEFAULT 0,
               content      TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS autosave (
               slot         INTEGER PRIMARY KEY CHECK (slot = 1),
               name         TEXT NOT NULL,
               saved_at     INTEGER NOT NULL,
               marker_count INTEGER NOT NULL,
               content      TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS tile_sources (
               id       TEXT PRIMARY KEY,
               path     TEXT NOT NULL,
               added_at INTEGER NOT NULL
             );",
        )?;
        Ok(Self { conn: Mutex::new(conn) })
    }

    fn with<T>(&self, f: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T, String> {
        let conn = self.conn.lock().map_err(|_| "library is unavailable".to_string())?;
        f(&conn).map_err(|e| e.to_string())
    }

    pub fn tile_sources(&self) -> Result<Vec<StoredTileSource>, String> {
        self.with(|c| {
            let mut stmt = c.prepare("SELECT id, path FROM tile_sources ORDER BY added_at")?;
            let rows = stmt.query_map([], |r| Ok(StoredTileSource { id: r.get(0)?, path: r.get(1)? }))?;
            rows.collect()
        })
    }

    pub fn add_tile_source(&self, id: &str, path: &str) -> Result<(), String> {
        self.with(|c| {
            c.execute(
                "INSERT INTO tile_sources (id, path, added_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT(id) DO UPDATE SET path = excluded.path",
                params![id, path, now_ms()],
            )
            .map(|_| ())
        })
    }

    pub fn remove_tile_source(&self, id: &str) -> Result<(), String> {
        self.with(|c| c.execute("DELETE FROM tile_sources WHERE id = ?1", params![id]).map(|_| ()))
    }
}

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn new_id() -> String {
    // The clock alone can repeat (100 ns steps on Windows), so add a counter.
    static COUNTER: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    format!("sc-{:x}-{:x}", nanos, n)
}

const SUMMARY_COLUMNS: &str = "id, name, updated_at, marker_count, length(content)";

fn summary(r: &rusqlite::Row<'_>) -> rusqlite::Result<ScenarioSummary> {
    Ok(ScenarioSummary {
        id: r.get(0)?,
        name: r.get(1)?,
        updated_at: r.get(2)?,
        marker_count: r.get(3)?,
        size_bytes: r.get(4)?,
    })
}

#[tauri::command]
pub fn library_list(lib: State<'_, Library>) -> Result<Vec<ScenarioSummary>, String> {
    lib.with(|c| {
        let mut stmt = c.prepare(&format!("SELECT {SUMMARY_COLUMNS} FROM scenarios ORDER BY updated_at DESC"))?;
        let rows = stmt.query_map([], summary)?;
        rows.collect()
    })
}

/// Saves a scenario. With an id it replaces that entry; without one it adds a new entry.
#[tauri::command]
pub fn library_save(
    lib: State<'_, Library>,
    id: Option<String>,
    name: String,
    content: String,
    marker_count: i64,
) -> Result<ScenarioSummary, String> {
    let id = id.filter(|s| !s.is_empty()).unwrap_or_else(new_id);
    lib.with(|c| {
        c.execute(
            "INSERT INTO scenarios (id, name, updated_at, marker_count, content) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at,
               marker_count = excluded.marker_count, content = excluded.content",
            params![id, name, now_ms(), marker_count, content],
        )?;
        c.query_row(&format!("SELECT {SUMMARY_COLUMNS} FROM scenarios WHERE id = ?1"), params![id], summary)
    })
}

#[tauri::command]
pub fn library_load(lib: State<'_, Library>, id: String) -> Result<String, String> {
    lib.with(|c| c.query_row("SELECT content FROM scenarios WHERE id = ?1", params![id], |r| r.get(0)))
}

#[tauri::command]
pub fn library_delete(lib: State<'_, Library>, id: String) -> Result<(), String> {
    lib.with(|c| c.execute("DELETE FROM scenarios WHERE id = ?1", params![id]).map(|_| ()))
}

#[tauri::command]
pub fn autosave_write(lib: State<'_, Library>, name: String, content: String, marker_count: i64) -> Result<i64, String> {
    let at = now_ms();
    lib.with(|c| {
        c.execute(
            "INSERT INTO autosave (slot, name, saved_at, marker_count, content) VALUES (1, ?1, ?2, ?3, ?4)
             ON CONFLICT(slot) DO UPDATE SET name = excluded.name, saved_at = excluded.saved_at,
               marker_count = excluded.marker_count, content = excluded.content",
            params![name, at, marker_count, content],
        )
        .map(|_| at)
    })
}

#[tauri::command]
pub fn autosave_read(lib: State<'_, Library>) -> Result<Option<AutosaveEntry>, String> {
    lib.with(|c| {
        c.query_row("SELECT name, saved_at, marker_count, content FROM autosave WHERE slot = 1", [], |r| {
            Ok(AutosaveEntry { name: r.get(0)?, saved_at: r.get(1)?, marker_count: r.get(2)?, content: r.get(3)? })
        })
        .optional()
    })
}

#[tauri::command]
pub fn autosave_clear(lib: State<'_, Library>) -> Result<(), String> {
    lib.with(|c| c.execute("DELETE FROM autosave", []).map(|_| ()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn open_temp(name: &str) -> (Library, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("specops-lib-{name}-{}.sqlite3", std::process::id()));
        let _ = std::fs::remove_file(&path);
        (Library::open(&path).unwrap(), path)
    }

    #[test]
    fn remembers_offline_tile_sources() {
        let (lib, path) = open_temp("tiles");
        lib.add_tile_source("a", "C:/maps/a.mbtiles").unwrap();
        lib.add_tile_source("b", "C:/maps/b").unwrap();
        lib.add_tile_source("a", "D:/moved/a.mbtiles").unwrap();
        let list = lib.tile_sources().unwrap();
        assert_eq!(list.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), ["a", "b"]);
        assert_eq!(list[0].path, "D:/moved/a.mbtiles");
        lib.remove_tile_source("a").unwrap();
        assert_eq!(lib.tile_sources().unwrap().len(), 1);
        drop(lib);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn stores_scenarios_and_the_autosave_slot() {
        let (lib, path) = open_temp("sc");
        lib.with(|c| {
            c.execute(
                "INSERT INTO scenarios (id, name, updated_at, marker_count, content) VALUES ('x', 'Op X', 1, 3, '{}')",
                [],
            )
        })
        .unwrap();
        let n: i64 = lib.with(|c| c.query_row("SELECT COUNT(*) FROM scenarios", [], |r| r.get(0))).unwrap();
        assert_eq!(n, 1);
        // The autosave table holds a single row.
        for i in 0..3 {
            lib.with(|c| {
                c.execute(
                    "INSERT INTO autosave (slot, name, saved_at, marker_count, content) VALUES (1, 'w', ?1, 0, '{}')
                     ON CONFLICT(slot) DO UPDATE SET saved_at = excluded.saved_at",
                    params![i],
                )
            })
            .unwrap();
        }
        let rows: i64 = lib.with(|c| c.query_row("SELECT COUNT(*) FROM autosave", [], |r| r.get(0))).unwrap();
        assert_eq!(rows, 1);
        drop(lib);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn new_ids_differ() {
        assert_ne!(new_id(), new_id());
    }
}
