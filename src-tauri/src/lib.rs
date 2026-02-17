use std::fs;
use std::path::PathBuf;
use tauri::Manager;
use base64::Engine as _;

fn sanitize_filename(input: &str) -> String {
  let mut out = String::new();
  for ch in input.chars() {
    if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' || ch == '.' {
      out.push(ch);
    } else {
      out.push('_');
    }
  }
  let trimmed = out.trim_matches('_').trim();
  if trimmed.is_empty() {
    "beatmap.bbpack".to_string()
  } else {
    trimmed.to_string()
  }
}

fn unique_path(path: PathBuf) -> PathBuf {
  if !path.exists() {
    return path;
  }

  let parent = path.parent().map(PathBuf::from).unwrap_or_else(|| PathBuf::from("."));
  let stem = path
    .file_stem()
    .and_then(|s| s.to_str())
    .unwrap_or("beatmap")
    .to_string();
  let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_string();

  for i in 1..1000 {
    let candidate_name = if ext.is_empty() {
      format!("{stem}_{i}")
    } else {
      format!("{stem}_{i}.{ext}")
    };
    let candidate = parent.join(candidate_name);
    if !candidate.exists() {
      return candidate;
    }
  }

  path
}

#[tauri::command]
fn save_beatmap_bundle(
  app: tauri::AppHandle,
  filename: String,
  content: String,
) -> Result<String, String> {
  let safe_name = sanitize_filename(&filename);
  let export_dir = if let Ok(home) = app.path().home_dir() {
    home.join("beat-buffer-exports")
  } else if let Ok(app_data) = app.path().app_data_dir() {
    app_data.join("exports")
  } else {
    std::env::temp_dir().join("beat-buffer-exports")
  };

  fs::create_dir_all(&export_dir).map_err(|e| format!("failed to create export dir: {e}"))?;
  let path = unique_path(export_dir.join(&safe_name));
  fs::write(&path, content.as_bytes()).map_err(|e| format!("failed to write file: {e}"))?;
  Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn save_beatmap_file_base64(
  app: tauri::AppHandle,
  filename: String,
  content_base64: String,
) -> Result<String, String> {
  let safe_name = sanitize_filename(&filename);
  let bytes = base64::engine::general_purpose::STANDARD
    .decode(content_base64.as_bytes())
    .map_err(|e| format!("failed to decode base64 content: {e}"))?;

  let export_dir = if let Ok(home) = app.path().home_dir() {
    home.join("beat-buffer-exports")
  } else if let Ok(app_data) = app.path().app_data_dir() {
    app_data.join("exports")
  } else {
    std::env::temp_dir().join("beat-buffer-exports")
  };

  fs::create_dir_all(&export_dir).map_err(|e| format!("failed to create export dir: {e}"))?;
  let path = unique_path(export_dir.join(&safe_name));
  fs::write(&path, &bytes).map_err(|e| format!("failed to write file: {e}"))?;
  Ok(path.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![save_beatmap_bundle, save_beatmap_file_base64])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
