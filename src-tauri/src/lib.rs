use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[derive(Serialize, Deserialize, Clone)]
struct Entry {
    id: String,
    video: String,
    timestamp: String,
    category: String,
    summary: String,
    note: String,
    created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Default)]
struct Settings {
    #[serde(rename = "apiKey", default)]
    api_key: String,
    #[serde(default = "default_model")]
    model: String,
}
fn default_model() -> String {
    "claude-haiku-4-5-20251001".to_string()
}

#[derive(Serialize)]
struct Organized {
    category: String,
    summary: String,
    cleaned_note: String,
}

// --- File paths inside the OS app-data folder (clean, per-user, not "junk" in your project) ---
fn data_dir(app: &tauri::AppHandle) -> PathBuf {
    let dir = app.path().app_data_dir().expect("no app data dir");
    let _ = fs::create_dir_all(&dir);
    dir
}
fn entries_path(app: &tauri::AppHandle) -> PathBuf {
    data_dir(app).join("entries.json")
}
fn settings_path(app: &tauri::AppHandle) -> PathBuf {
    data_dir(app).join("settings.json")
}

#[tauri::command]
fn load_entries(app: tauri::AppHandle) -> Vec<Entry> {
    match fs::read_to_string(entries_path(&app)) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(_) => Vec::new(),
    }
}

#[tauri::command]
fn save_entries(app: tauri::AppHandle, entries: Vec<Entry>) -> Result<(), String> {
    let s = serde_json::to_string_pretty(&entries).map_err(|e| e.to_string())?;
    fs::write(entries_path(&app), s).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_settings(app: tauri::AppHandle) -> Settings {
    match fs::read_to_string(settings_path(&app)) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(_) => Settings {
            api_key: String::new(),
            model: default_model(),
        },
    }
}

#[tauri::command]
fn save_settings(app: tauri::AppHandle, settings: Settings) -> Result<(), String> {
    let s = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(settings_path(&app), s).map_err(|e| e.to_string())
}

// --- The AI call. Key stays in Rust; the frontend never talks to Anthropic directly. ---
#[tauri::command]
async fn organize_note(
    note: String,
    video: String,
    api_key: String,
    model: String,
) -> Result<Organized, String> {
    if api_key.trim().is_empty() {
        return Err("No API key set.".into());
    }
    let categories = "Editor & UI | GameObjects & Components | Scripting (C#) | Physics | UI System | Assets & Project Setup | Shortcuts & Productivity | Gotchas | Other";
    let prompt = format!(
        "You organize a Unity learner's rough tutorial notes.\nRaw note: \"{note}\"\nVideo: \"{video}\"\n\nReply with ONLY a JSON object, no markdown fences, no preamble, exactly:\n{{\"category\": \"<one of: {categories}>\", \"summary\": \"<one line, under 12 words, specific>\", \"cleaned_note\": \"<the note rewritten clearly in 1-2 short sentences, keeping all technical specifics like values and menu paths>\"}}"
    );

    let body = serde_json::json!({
        "model": model,
        "max_tokens": 1000,
        "messages": [{ "role": "user", "content": prompt }]
    });

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", api_key.trim())
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    let status = resp.status();
    let json: Value = resp.json().await.map_err(|e| format!("Bad response: {e}"))?;
    if !status.is_success() {
        let msg = json
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .unwrap_or("unknown API error");
        return Err(format!("API {}: {}", status.as_u16(), msg));
    }

    // Extract text from the first text content block
    let text = json
        .get("content")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.iter().find(|b| b.get("type").and_then(|t| t.as_str()) == Some("text")))
        .and_then(|b| b.get("text"))
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    let cleaned = text.replace("```json", "").replace("```", "");
    let parsed: Value = serde_json::from_str(cleaned.trim())
        .map_err(|_| "Claude did not return valid JSON.".to_string())?;

    Ok(Organized {
        category: parsed.get("category").and_then(|v| v.as_str()).unwrap_or("Other").to_string(),
        summary: parsed.get("summary").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        cleaned_note: parsed.get("cleaned_note").and_then(|v| v.as_str()).unwrap_or(&note).to_string(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            load_entries,
            save_entries,
            load_settings,
            save_settings,
            organize_note
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
