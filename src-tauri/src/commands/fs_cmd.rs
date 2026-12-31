use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;
use tokio::sync::Mutex;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::commands::gemini_cmd::{validate_bundle_for_export, BlueprintBundle, ProjectContext};
use crate::commands::stitch_zip_cmd::StitchZipSummary;

/// Maximum number of local drafts persisted under `app_data_dir`.
const MAX_SAVED_DRAFTS: usize = 20;
/// Safety cap on `drafts_v1.json` size read into memory (16 MB).
const MAX_DRAFT_STORE_BYTES: u64 = 16 * 1024 * 1024;
const DRAFTS_FILE_NAME: &str = "drafts_v1.json";
const DRAFTS_BACKUP_NAME: &str = "drafts_v1.json.bak";
const DRAFTS_CORRUPT_NAME: &str = "drafts_v1.corrupt.json";

static TEMP_SEQ: AtomicU64 = AtomicU64::new(1);
static DRAFTS_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

fn drafts_mutex() -> &'static Mutex<()> {
    DRAFTS_LOCK.get_or_init(|| Mutex::new(()))
}

fn default_true() -> bool {
    true
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_windows_reserved_device(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name);
    matches!(
        stem.to_ascii_uppercase().as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub fn sanitize_folder_name(app_name: &str) -> String {
    let slug: String = app_name
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else if c.is_whitespace() {
                '-'
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = slug
        .trim_matches(|c: char| c == '-' || c == '_' || c == '.' || c.is_whitespace());
    if trimmed.is_empty() {
        "promptforge-project".to_string()
    } else if is_windows_reserved_device(trimmed) {
        format!("pf-{trimmed}")
    } else {
        trimmed.chars().take(64).collect()
    }
}

/// Performs a crash-safe atomic write on Windows 11:
/// 1. Writes all bytes to a sibling `.tmp` file in the same directory (same NTFS volume).
/// 2. Flushes OS buffers with `sync_all()` and closes the file handle before renaming.
/// 3. Atomically replaces `dest` via `std::fs::rename` (`MoveFileExW` with `MOVEFILE_REPLACE_EXISTING`).
/// 4. Cleans up the `.tmp` file on any failure so zero temp clutter remains.
pub fn atomic_write_bytes(
    dest: &Path,
    contents: &[u8],
    allow_overwrite: bool,
) -> Result<(), String> {
    let file_label = dest
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".to_string());

    if !allow_overwrite && dest.exists() {
        return Err(format!(
            "`{file_label}` already exists in the destination folder. Enable 'Overwrite existing files' to replace it."
        ));
    }

    let parent = dest.parent().ok_or_else(|| {
        format!("Destination path for `{file_label}` does not have a valid parent folder.")
    })?;
    if !parent.exists() {
        fs::create_dir_all(parent)
            .map_err(|_| "Could not create the destination folder on disk.".to_string())?;
    }

    let pid = std::process::id();
    let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_path = parent.join(format!(".{file_label}.pf-{pid}-{seq}.tmp"));

    let write_res = (|| -> Result<(), String> {
        let mut tmp_file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)
            .map_err(|_| {
                format!("Could not create temporary staging file for `{file_label}`.")
            })?;
        tmp_file
            .write_all(contents)
            .map_err(|_| format!("Failed writing bytes for `{file_label}`."))?;
        tmp_file
            .sync_all()
            .map_err(|_| format!("Failed flushing `{file_label}` to disk."))?;
        // Close the Win32 file handle explicitly before MoveFileExW / rename
        drop(tmp_file);

        if !allow_overwrite && dest.exists() {
            return Err(format!(
                "`{file_label}` already exists in the destination folder. Enable 'Overwrite existing files' to replace it."
            ));
        }

        fs::rename(&tmp_path, dest).map_err(|_| {
            format!(
                "Failed to atomically replace `{file_label}`. Check that the file is not locked or read-only."
            )
        })?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }

    write_res
}

fn format_stitch_prompt_file(bundle: &BlueprintBundle) -> String {
    let mut out = String::new();
    out.push_str("# Global Aesthetic Token Prompt\n\n");
    out.push_str(bundle.stitch_global_prompt.trim());
    out.push('\n');

    if !bundle.stitch_screen_prompts.is_empty() {
        out.push_str("\n# Per-Screen Prompts\n");
        for (idx, prompt) in bundle.stitch_screen_prompts.iter().enumerate() {
            out.push_str(&format!("\n## Screen {}\n{}\n", idx + 1, prompt.trim()));
        }
    }
    out
}

fn build_exportable_entries(
    bundle: &BlueprintBundle,
    selected_files: Option<&[String]>,
) -> Result<Vec<(String, String)>, String> {
    let stitch_txt = format_stitch_prompt_file(bundle);
    let mut all_available: Vec<(&'static str, String)> = vec![
        ("spec.md", bundle.spec_md.clone()),
        ("plan.md", bundle.plan_md.clone()),
        ("tasks.md", bundle.tasks_md.clone()),
        ("AGENTS.md", bundle.agents_md.clone()),
        ("prompts.md", bundle.prompts_md.clone()),
    ];
    if let Some(design) = bundle.design_md.as_deref().filter(|d| !d.trim().is_empty()) {
        all_available.push(("design.md", design.to_string()));
    }
    all_available.push(("stitch-prompt.txt", stitch_txt));

    let Some(requested) = selected_files else {
        return Ok(all_available
            .into_iter()
            .map(|(k, v)| (k.to_string(), v))
            .collect());
    };

    let allowed: HashSet<&'static str> = [
        "spec.md",
        "plan.md",
        "tasks.md",
        "AGENTS.md",
        "prompts.md",
        "design.md",
        "stitch-prompt.txt",
    ]
    .into_iter()
    .collect();

    let mut chosen_set = HashSet::new();
    for raw in requested {
        let trimmed = raw.trim();
        if !allowed.contains(trimmed) {
            return Err(format!("Unsupported export filename `{trimmed}`."));
        }
        chosen_set.insert(trimmed.to_string());
    }

    let filtered: Vec<(String, String)> = all_available
        .into_iter()
        .filter(|(name, _)| chosen_set.contains(*name))
        .map(|(name, content)| (name.to_string(), content))
        .collect();

    if filtered.is_empty() {
        return Err("Select at least one blueprint file to export.".to_string());
    }

    Ok(filtered)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBlueprintsRequest {
    pub dir_path: String,
    pub app_name: String,
    pub bundle: BlueprintBundle,
    #[serde(default)]
    pub selected_files: Option<Vec<String>>,
    #[serde(default = "default_true")]
    pub create_subfolder: bool,
    #[serde(default = "default_true")]
    pub overwrite_existing: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveBlueprintsResult {
    pub folder_path: String,
    pub files: Vec<String>,
    pub first_file_path: Option<String>,
}

fn enforce_pre_export_gate(bundle: &BlueprintBundle) -> Result<(), String> {
    let validation = validate_bundle_for_export(bundle);
    if validation.passed {
        return Ok(());
    }
    let summary = validation
        .diagnostics
        .iter()
        .take(3)
        .map(|d| format!("[{}] {}", d.file, d.message))
        .collect::<Vec<_>>()
        .join(" | ");
    Err(format!(
        "Pre-export validation blocked export ({} issue(s)): {summary}",
        validation.blocking_count
    ))
}

#[tauri::command]
pub async fn save_all_blueprints(
    request: SaveBlueprintsRequest,
) -> Result<SaveBlueprintsResult, String> {
    let base = request.dir_path.trim().to_string();
    if base.is_empty() || base.bytes().any(|b| b == 0) {
        return Err("Please choose a valid output folder before saving blueprints.".to_string());
    }

    enforce_pre_export_gate(&request.bundle)?;

    let entries =
        build_exportable_entries(&request.bundle, request.selected_files.as_deref())?;
    let target_dir = if request.create_subfolder {
        PathBuf::from(&base).join(sanitize_folder_name(&request.app_name))
    } else {
        PathBuf::from(&base)
    };
    let overwrite = request.overwrite_existing;

    tokio::task::spawn_blocking(move || -> Result<SaveBlueprintsResult, String> {
        fs::create_dir_all(&target_dir)
            .map_err(|_| "Could not create the output project directory.".to_string())?;

        // Pre-flight overwrite check so we never partially write half a batch when overwrite=false
        if !overwrite {
            for (file_name, _) in &entries {
                let dest = target_dir.join(file_name);
                if dest.exists() {
                    return Err(format!(
                        "`{file_name}` already exists in `{}`. Enable 'Overwrite existing files' to replace it.",
                        target_dir.to_string_lossy()
                    ));
                }
            }
        }

        let mut written_files = Vec::with_capacity(entries.len());
        let mut first_file_path: Option<String> = None;

        for (file_name, content) in &entries {
            let dest = target_dir.join(file_name);
            atomic_write_bytes(&dest, content.as_bytes(), overwrite)?;
            if first_file_path.is_none() {
                first_file_path = Some(dest.to_string_lossy().into_owned());
            }
            written_files.push(file_name.clone());
        }

        Ok(SaveBlueprintsResult {
            folder_path: target_dir.to_string_lossy().into_owned(),
            files: written_files,
            first_file_path,
        })
    })
    .await
    .map_err(|_| "Save task was interrupted.".to_string())?
}

#[tauri::command]
pub async fn export_blueprints_zip(
    zip_path: String,
    bundle: BlueprintBundle,
    selected_files: Option<Vec<String>>,
) -> Result<String, String> {
    let trimmed = zip_path.trim().to_string();
    if trimmed.is_empty() || trimmed.bytes().any(|b| b == 0) {
        return Err("Please select a valid destination .zip file path.".to_string());
    }

    let final_path = if trimmed.to_ascii_lowercase().ends_with(".zip") {
        trimmed
    } else {
        format!("{trimmed}.zip")
    };
    enforce_pre_export_gate(&bundle)?;
    let entries = build_exportable_entries(&bundle, selected_files.as_deref())?;
    let out_path = PathBuf::from(&final_path);

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let parent = out_path
            .parent()
            .ok_or_else(|| "Invalid destination folder for .zip export.".to_string())?;
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|_| "Could not create destination folder for .zip export.".to_string())?;
        }

        let file_label = out_path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "blueprints.zip".to_string());
        let pid = std::process::id();
        let seq = TEMP_SEQ.fetch_add(1, Ordering::Relaxed);
        let tmp_path = parent.join(format!(".{file_label}.pf-{pid}-{seq}.tmp"));

        let zip_res = (|| -> Result<(), String> {
            let tmp_file = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&tmp_path)
                .map_err(|_| "Could not create temporary .zip archive file.".to_string())?;
            let mut writer = ZipWriter::new(tmp_file);
            let options =
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

            for (name, content) in &entries {
                writer
                    .start_file(name, options)
                    .map_err(|_| format!("Failed to add {name} to the ZIP archive."))?;
                writer
                    .write_all(content.as_bytes())
                    .map_err(|_| format!("Failed to write {name} into the ZIP archive."))?;
            }

            let inner_file = writer
                .finish()
                .map_err(|_| "Failed to finalize the ZIP archive.".to_string())?;
            inner_file
                .sync_all()
                .map_err(|_| "Failed flushing the ZIP archive to disk.".to_string())?;
            drop(inner_file);

            fs::rename(&tmp_path, &out_path).map_err(|_| {
                "Failed to atomically save the ZIP archive. Ensure the target file is not open in another program."
                    .to_string()
            })?;
            Ok(())
        })();

        if zip_res.is_err() {
            let _ = fs::remove_file(&tmp_path);
        }

        zip_res
    })
    .await
    .map_err(|_| "ZIP export task was interrupted.".to_string())??;

    Ok(final_path)
}

#[tauri::command]
pub fn open_output_folder(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.bytes().any(|b| b == 0) || !Path::new(trimmed).exists() {
        return Err("Output folder does not exist yet. Save your blueprints first.".to_string());
    }
    app.opener()
        .open_path(trimmed, None::<&str>)
        .map_err(|_| "Could not open the output folder in File Explorer.".to_string())
}

#[tauri::command]
pub fn reveal_in_explorer(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.bytes().any(|b| b == 0) {
        return Err(
            "This file has not been saved to disk yet. Press Ctrl+S to save blueprints first."
                .to_string(),
        );
    }
    let target = Path::new(trimmed);
    if !target.exists() {
        return Err(
            "This file has not been saved to disk yet. Press Ctrl+S to save blueprints first."
                .to_string(),
        );
    }
    if target.is_dir() {
        app.opener()
            .open_path(trimmed, None::<&str>)
            .map_err(|_| "Could not open the folder in File Explorer.".to_string())
    } else {
        app.opener()
            .reveal_item_in_dir(trimmed)
            .map_err(|_| "Could not reveal the file in File Explorer.".to_string())
    }
}

// ============================================================================
// Local Offline Drafts Store (`app_data_dir/drafts_v1.json`, capped at 20)
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedProjectDraft {
    pub id: String,
    pub name: String,
    pub updated_at_ms: u64,
    #[serde(default)]
    pub output_folder: Option<String>,
    pub context: ProjectContext,
    pub blueprints: BlueprintBundle,
    #[serde(default)]
    pub stitch_summary: Option<StitchZipSummary>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDraftInput {
    pub id: Option<String>,
    pub output_folder: Option<String>,
    pub context: ProjectContext,
    pub blueprints: BlueprintBundle,
    #[serde(default)]
    pub stitch_summary: Option<StitchZipSummary>,
}

#[derive(Debug, Serialize, Deserialize)]
struct DraftStoreEnvelope {
    version: u32,
    drafts: Vec<SavedProjectDraft>,
}

fn read_bounded_json_drafts(file_path: &Path) -> Result<Vec<SavedProjectDraft>, String> {
    let meta = fs::metadata(file_path).map_err(|_| "Draft store metadata unreadable.".to_string())?;
    if meta.len() > MAX_DRAFT_STORE_BYTES {
        return Err("Draft store exceeded 16 MB safety cap.".to_string());
    }
    let mut f = OpenOptions::new()
        .read(true)
        .open(file_path)
        .map_err(|_| "Could not open draft store.".to_string())?;
    let mut buf = Vec::with_capacity(meta.len() as usize);
    std::io::Read::by_ref(&mut f)
        .take(MAX_DRAFT_STORE_BYTES + 1)
        .read_to_end(&mut buf)
        .map_err(|_| "Could not read draft store.".to_string())?;
    if (buf.len() as u64) > MAX_DRAFT_STORE_BYTES {
        return Err("Draft store exceeded 16 MB safety cap.".to_string());
    }

    if let Ok(env) = serde_json::from_slice::<DraftStoreEnvelope>(&buf) {
        return Ok(env.drafts);
    }
    serde_json::from_slice::<Vec<SavedProjectDraft>>(&buf)
        .map_err(|_| "Malformed draft store JSON.".to_string())
}

fn normalize_and_cap_drafts(mut drafts: Vec<SavedProjectDraft>) -> Vec<SavedProjectDraft> {
    drafts.retain(|d| !d.id.trim().is_empty());
    drafts.sort_by(|a, b| b.updated_at_ms.cmp(&a.updated_at_ms));
    let mut seen_ids = HashSet::with_capacity(drafts.len());
    drafts.retain(|d| seen_ids.insert(d.id.clone()));
    drafts.truncate(MAX_SAVED_DRAFTS);
    drafts
}

/// Safely loads up to 20 persisted drafts from `store_dir`, automatically falling back
/// to `.bak` and quarantining corrupt JSON so offline startup never fails.
pub fn load_drafts_in_dir(store_dir: &Path) -> Vec<SavedProjectDraft> {
    let primary = store_dir.join(DRAFTS_FILE_NAME);
    let backup = store_dir.join(DRAFTS_BACKUP_NAME);

    if primary.exists() {
        match read_bounded_json_drafts(&primary) {
            Ok(list) => return normalize_and_cap_drafts(list),
            Err(_) => {
                // Quarantine corrupt primary file without panicking
                let corrupt = store_dir.join(DRAFTS_CORRUPT_NAME);
                let _ = fs::rename(&primary, corrupt);
            }
        }
    }

    if backup.exists() {
        if let Ok(list) = read_bounded_json_drafts(&backup) {
            let normalized = normalize_and_cap_drafts(list);
            let _ = write_drafts_in_dir(store_dir, &normalized);
            return normalized;
        }
    }

    Vec::new()
}

pub fn write_drafts_in_dir(
    store_dir: &Path,
    drafts: &[SavedProjectDraft],
) -> Result<(), String> {
    if !store_dir.exists() {
        fs::create_dir_all(store_dir)
            .map_err(|_| "Could not initialize local PromptForge app_data_dir.".to_string())?;
    }
    let primary = store_dir.join(DRAFTS_FILE_NAME);
    let backup = store_dir.join(DRAFTS_BACKUP_NAME);

    let envelope = DraftStoreEnvelope {
        version: 1,
        drafts: drafts.iter().take(MAX_SAVED_DRAFTS).cloned().collect(),
    };
    let serialized = serde_json::to_vec_pretty(&envelope)
        .map_err(|_| "Failed to serialize project draft store.".to_string())?;

    // Preserve previous valid primary file as .bak before atomic replacement
    if primary.exists() && read_bounded_json_drafts(&primary).is_ok() {
        let _ = fs::copy(&primary, &backup);
    }

    atomic_write_bytes(&primary, &serialized, true)
}

pub fn upsert_draft_in_dir(
    store_dir: &Path,
    input: SaveDraftInput,
) -> Result<Vec<SavedProjectDraft>, String> {
    let mut drafts = load_drafts_in_dir(store_dir);
    let clean_name = if input.context.app_name.trim().is_empty() {
        "Untitled Blueprint".to_string()
    } else {
        input.context.app_name.trim().chars().take(80).collect()
    };
    let slug_id = sanitize_folder_name(&clean_name);
    let draft_id = input
        .id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| sanitize_folder_name(s))
        .unwrap_or(slug_id);

    let entry = SavedProjectDraft {
        id: draft_id.clone(),
        name: clean_name,
        updated_at_ms: now_epoch_ms(),
        output_folder: input
            .output_folder
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty()),
        context: input.context,
        blueprints: input.blueprints,
        stitch_summary: input.stitch_summary,
    };

    drafts.retain(|d| d.id != draft_id);
    drafts.insert(0, entry);
    let capped = normalize_and_cap_drafts(drafts);
    write_drafts_in_dir(store_dir, &capped)?;
    Ok(capped)
}

pub fn delete_draft_in_dir(
    store_dir: &Path,
    draft_id: &str,
) -> Result<Vec<SavedProjectDraft>, String> {
    let target_id = draft_id.trim();
    let mut drafts = load_drafts_in_dir(store_dir);
    drafts.retain(|d| d.id != target_id);
    write_drafts_in_dir(store_dir, &drafts)?;
    Ok(drafts)
}

fn resolve_app_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|_| "Could not resolve Windows app_data_dir for local drafts.".to_string())
}

#[tauri::command]
pub async fn list_project_drafts(
    app: tauri::AppHandle,
) -> Result<Vec<SavedProjectDraft>, String> {
    let dir = resolve_app_data_dir(&app)?;
    let _guard = drafts_mutex().lock().await;
    tokio::task::spawn_blocking(move || load_drafts_in_dir(&dir))
        .await
        .map_err(|_| "Failed loading local project drafts.".to_string())
}

#[tauri::command]
pub async fn save_project_draft(
    app: tauri::AppHandle,
    draft: SaveDraftInput,
) -> Result<Vec<SavedProjectDraft>, String> {
    let dir = resolve_app_data_dir(&app)?;
    let _guard = drafts_mutex().lock().await;
    tokio::task::spawn_blocking(move || upsert_draft_in_dir(&dir, draft))
        .await
        .map_err(|_| "Failed saving project draft locally.".to_string())?
}

#[tauri::command]
pub async fn delete_project_draft(
    app: tauri::AppHandle,
    draft_id: String,
) -> Result<Vec<SavedProjectDraft>, String> {
    let dir = resolve_app_data_dir(&app)?;
    let _guard = drafts_mutex().lock().await;
    tokio::task::spawn_blocking(move || delete_draft_in_dir(&dir, &draft_id))
        .await
        .map_err(|_| "Failed deleting local project draft.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_context(name: &str) -> ProjectContext {
        ProjectContext {
            app_name: name.to_string(),
            app_idea: "Offline-capable blueprint studio".to_string(),
            target_platform: "Windows".to_string(),
            primary_language: "Rust".to_string(),
            secondary_language: Some("TypeScript / React".to_string()),
            complexity_tier: "Balanced".to_string(),
            auth_security: "keyring-rs".to_string(),
            extra_notes: None,
        }
    }

    fn sample_bundle() -> BlueprintBundle {
        BlueprintBundle {
            spec_md: "# Spec".to_string(),
            plan_md: "# Plan".to_string(),
            tasks_md: "# Tasks".to_string(),
            agents_md: "# Agents".to_string(),
            prompts_md: "# Prompts".to_string(),
            design_md: Some("# Design".to_string()),
            stitch_global_prompt: "Purple Glass".to_string(),
            stitch_screen_prompts: vec!["Main — Shell".to_string()],
        }
    }

    #[test]
    fn atomic_write_respects_overwrite_and_leaves_no_tmp() {
        let dir = std::env::temp_dir().join(format!(
            "pf_atomic_test_{}_{}",
            std::process::id(),
            now_epoch_ms()
        ));
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("spec.md");

        atomic_write_bytes(&target, b"v1", false).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "v1");
        assert!(atomic_write_bytes(&target, b"v2", false).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "v1");

        atomic_write_bytes(&target, b"v2", true).unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "v2");

        let leftovers: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(leftovers.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn draft_store_caps_at_20_and_recovers_from_corrupt_primary() {
        let dir = std::env::temp_dir().join(format!(
            "pf_drafts_test_{}_{}",
            std::process::id(),
            now_epoch_ms()
        ));
        fs::create_dir_all(&dir).unwrap();

        for i in 0..25 {
            let input = SaveDraftInput {
                id: Some(format!("proj-{i}")),
                output_folder: None,
                context: sample_context(&format!("Project {i}")),
                blueprints: sample_bundle(),
                stitch_summary: None,
            };
            let list = upsert_draft_in_dir(&dir, input).unwrap();
            assert!(list.len() <= MAX_SAVED_DRAFTS);
        }

        let loaded = load_drafts_in_dir(&dir);
        assert_eq!(loaded.len(), MAX_SAVED_DRAFTS);

        // Corrupt primary file and verify .bak offline recovery
        fs::write(dir.join(DRAFTS_FILE_NAME), b"{corrupt-json").unwrap();
        let recovered = load_drafts_in_dir(&dir);
        assert_eq!(recovered.len(), MAX_SAVED_DRAFTS);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_drafts_without_prompts_md_load_and_prompts_md_exports() {
        let dir = std::env::temp_dir().join(format!(
            "pf_legacy_prompts_test_{}_{}",
            std::process::id(),
            now_epoch_ms()
        ));
        fs::create_dir_all(&dir).unwrap();

        let legacy_store = serde_json::json!({
            "version": 1,
            "drafts": [{
                "id": "legacy-1",
                "name": "Legacy App",
                "updatedAtMs": 1_700_000_000_000u64,
                "outputFolder": null,
                "context": sample_context("Legacy App"),
                "blueprints": {
                    "specMd": "# Spec",
                    "planMd": "# Plan",
                    "tasksMd": "# Tasks",
                    "agentsMd": "# Agents",
                    "designMd": "# Design",
                    "stitchGlobalPrompt": "Purple Glass",
                    "stitchScreenPrompts": ["Main — Shell"]
                },
                "stitchSummary": null
            }]
        });
        fs::write(
            dir.join(DRAFTS_FILE_NAME),
            serde_json::to_vec_pretty(&legacy_store).unwrap(),
        )
        .unwrap();

        let loaded = load_drafts_in_dir(&dir);
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].blueprints.prompts_md, "");

        let _ = fs::remove_dir_all(&dir);

        let bundle = sample_bundle();
        let all_entries = build_exportable_entries(&bundle, None).unwrap();
        assert!(all_entries.iter().any(|(name, _)| name == "prompts.md"));

        let selected = build_exportable_entries(&bundle, Some(&["prompts.md".to_string()])).unwrap();
        assert_eq!(selected, vec![("prompts.md".to_string(), "# Prompts".to_string())]);
    }
}
