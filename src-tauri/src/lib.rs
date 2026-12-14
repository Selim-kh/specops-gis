mod library;
mod tiles;

use tauri::Manager;

#[tauri::command]
fn save_scenario_file(path: String, content: String) -> Result<bool, String> {
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn read_scenario_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

/// Raw bytes of a file (KMZ archives and other binary imports), sent to the
/// webview as an ArrayBuffer rather than a JSON number array.
#[tauri::command]
fn read_binary_file(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(&path).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())
    // Native Open / Save As dialogs; the chosen path goes to the commands above.
    .plugin(tauri_plugin_dialog::init())
    // Offline map tiles (MBTiles / XYZ folders), read off the UI thread.
    .register_asynchronous_uri_scheme_protocol("tiles", |ctx, request, responder| {
      let app = ctx.app_handle().clone();
      tauri::async_runtime::spawn_blocking(move || {
        let registry = app.state::<tiles::TileRegistry>();
        responder.respond(registry.respond(&request));
      });
    })
    .invoke_handler(tauri::generate_handler![
      save_scenario_file,
      read_scenario_file,
      read_binary_file,
      library::library_list,
      library::library_save,
      library::library_load,
      library::library_delete,
      library::autosave_write,
      library::autosave_read,
      library::autosave_clear,
      tiles::tiles_add,
      tiles::tiles_list,
      tiles::tiles_remove
    ])
    .setup(|app| {
      let dir = app.path().app_data_dir()?;
      std::fs::create_dir_all(&dir)?;
      let lib = library::Library::open(&dir.join("library.sqlite3"))?;

      // Re-open the offline maps added in earlier sessions; skip any that moved.
      let registry = tiles::TileRegistry::default();
      for source in lib.tile_sources().unwrap_or_default() {
        if let Err(e) = registry.add(&source.id, std::path::Path::new(&source.path)) {
          log::warn!("offline map {} unavailable: {e}", source.path);
        }
      }

      app.manage(lib);
      app.manage(registry);
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
