mod commands;

use tauri::Manager;

use commands::fs_cmd::{
    delete_project_draft, export_blueprints_zip, list_project_drafts, open_output_folder,
    reveal_in_explorer, save_all_blueprints, save_project_draft,
};
use commands::gemini_cmd::{
    enhance_stitch_prompts, expand_field, generate_blueprints, list_ollama_models,
    sync_blueprints_with_design, sync_design_markdown, validate_blueprints_for_export,
};
use commands::keyring_cmd::{delete_api_key, has_api_key, set_api_key};
use commands::stitch_zip_cmd::parse_stitch_zip;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            set_api_key,
            has_api_key,
            delete_api_key,
            expand_field,
            generate_blueprints,
            list_ollama_models,
            enhance_stitch_prompts,
            sync_blueprints_with_design,
            sync_design_markdown,
            validate_blueprints_for_export,
            save_all_blueprints,
            export_blueprints_zip,
            open_output_folder,
            reveal_in_explorer,
            parse_stitch_zip,
            list_project_drafts,
            save_project_draft,
            delete_project_draft,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PromptForge");
}
