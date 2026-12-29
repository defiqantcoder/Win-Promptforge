use keyring::{Entry, Error as KeyringError};

const SERVICE_NAME: &str = "PromptForge";
const ACCOUNT_NAME: &str = "gemini_api_key";
const MISSING_KEY_MSG: &str =
    "Gemini API key is not configured. Open Settings to save your key in Windows Credential Manager.";

fn credential_entry() -> Result<Entry, String> {
    Entry::new(SERVICE_NAME, ACCOUNT_NAME)
        .map_err(|_| "Could not access Windows Credential Manager.".to_string())
}

/// Crate-private helper used strictly inside Rust IPC handlers.
/// Never expose this value across Tauri IPC or write it to logs.
pub(crate) fn load_api_key_internal() -> Result<String, String> {
    let entry = credential_entry()?;
    match entry.get_password() {
        Ok(value) => {
            let trimmed = value.trim();
            if trimmed.is_empty() {
                Err(MISSING_KEY_MSG.to_string())
            } else {
                Ok(trimmed.to_string())
            }
        }
        Err(KeyringError::NoEntry) => Err(MISSING_KEY_MSG.to_string()),
        Err(_) => Err(
            "Unable to read the Gemini API key from Windows Credential Manager.".to_string(),
        ),
    }
}

#[tauri::command]
pub fn set_api_key(api_key: String) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty.".to_string());
    }
    if trimmed.len() < 12 {
        return Err("API key looks too short. Please paste a valid Gemini API key.".to_string());
    }

    let entry = credential_entry()?;
    entry
        .set_password(trimmed)
        .map_err(|_| "Failed to save API key to Windows Credential Manager.".to_string())
}

#[tauri::command]
pub fn has_api_key() -> Result<bool, String> {
    let entry = credential_entry()?;
    match entry.get_password() {
        Ok(value) => Ok(!value.trim().is_empty()),
        Err(KeyringError::NoEntry) => Ok(false),
        Err(_) => Err(
            "Unable to check Windows Credential Manager for a saved API key.".to_string(),
        ),
    }
}

#[tauri::command]
pub fn delete_api_key() -> Result<(), String> {
    let entry = credential_entry()?;
    match entry.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(_) => Err(
            "Failed to remove the API key from Windows Credential Manager.".to_string(),
        ),
    }
}
