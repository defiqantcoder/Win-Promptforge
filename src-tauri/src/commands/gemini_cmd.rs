use std::collections::BTreeSet;
use std::sync::OnceLock;
use std::time::Duration;

use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::commands::keyring_cmd::load_api_key_internal;
use crate::commands::stitch_zip_cmd::{
    normalize_hex, StitchColorToken, StitchScreenManifestItem, StitchZipSummary,
};

const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_GEMINI_MODEL: &str = "gemini-3.5-flash-lite";
const DEFAULT_OLLAMA_BASE_URL: &str = "http://localhost:11434";
const DEFAULT_OLLAMA_MODEL: &str = "llama3.2";
const OLLAMA_EXPAND_TIMEOUT_SECS: u64 = 120;
const OLLAMA_BLUEPRINTS_TIMEOUT_SECS: u64 = 180;
const OLLAMA_TAGS_TIMEOUT_SECS: u64 = 10;

fn is_valid_model_id(model: &str) -> bool {
    !model.is_empty()
        && model.len() <= 80
        && model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_'))
}

fn is_valid_ollama_model(model: &str) -> bool {
    !model.is_empty()
        && model.len() <= 120
        && model
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b':' | b'/'))
}

fn normalize_ollama_base_url(raw: Option<&str>) -> Result<String, String> {
    let trimmed = raw.map(str::trim).unwrap_or("");
    let candidate = if trimmed.is_empty() {
        DEFAULT_OLLAMA_BASE_URL
    } else {
        trimmed
    };
    let parsed = reqwest::Url::parse(candidate).map_err(|_| {
        "Invalid Ollama Base URL. Use a valid URL such as http://localhost:11434.".to_string()
    })?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Ollama Base URL must start with http:// or https://.".to_string());
    }
    if parsed.host_str().is_none() {
        return Err("Ollama Base URL must include a hostname (e.g. localhost:11434).".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Ollama Base URL must not contain embedded credentials.".to_string());
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err("Ollama Base URL must not contain query parameters or fragments.".to_string());
    }
    Ok(candidate.trim_end_matches('/').to_string())
}

fn gemini_endpoint_for_model(override_model: Option<&str>) -> String {
    let model = override_model
        .map(str::trim)
        .filter(|m| is_valid_model_id(m))
        .unwrap_or(DEFAULT_GEMINI_MODEL);
    format!("{GEMINI_API_BASE}/{model}:generateContent")
}

fn gemini_endpoint() -> String {
    let env_model = std::env::var("PROMPTFORGE_GEMINI_MODEL").ok();
    gemini_endpoint_for_model(env_model.as_deref())
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AiProvider {
    #[default]
    Gemini,
    Ollama,
}

#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderConfig {
    #[serde(default)]
    pub provider: AiProvider,
    pub ollama_base_url: Option<String>,
    pub ollama_model: Option<String>,
}

const CONNECT_TIMEOUT_SECS: u64 = 15;
const CLIENT_TIMEOUT_SECS: u64 = 95;
const EXPAND_REQUEST_TIMEOUT_SECS: u64 = 40;
const ARTIFACT_REQUEST_TIMEOUT_SECS: u64 = 75;
const EXPAND_MAX_OUTPUT_TOKENS: u32 = 2048;
const ARTIFACT_MAX_OUTPUT_TOKENS: u32 = 8192;

const MAX_RETRIES: u32 = 3;
const BASE_BACKOFF_MS: u64 = 750;
const MAX_BACKOFF_MS: u64 = 8_000;

static HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

fn http_client() -> &'static Client {
    HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_secs(CLIENT_TIMEOUT_SECS))
            .connect_timeout(Duration::from_secs(CONNECT_TIMEOUT_SECS))
            .pool_max_idle_per_host(2)
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectContext {
    pub app_name: String,
    pub app_idea: String,
    pub target_platform: String,
    pub primary_language: String,
    pub secondary_language: Option<String>,
    pub complexity_tier: String,
    pub auth_security: String,
    pub extra_notes: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpandFieldRequest {
    pub field_name: String,
    pub current_value: String,
    pub context: ProjectContext,
    #[serde(default)]
    pub ai_config: Option<AiProviderConfig>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ExpandFieldResponse {
    pub field_name: String,
    pub expanded_text: String,
    pub context_used: Vec<String>,
    pub trade_offs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalDesignTokens {
    pub source_label: String,
    pub hex_colors: Vec<StitchColorToken>,
    pub fonts: Vec<String>,
    pub radii: Vec<String>,
    pub spacing: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreExportDiagnostic {
    pub severity: String,
    pub file: String,
    pub code: String,
    pub message: String,
    pub remediation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreExportValidationResult {
    pub passed: bool,
    pub blocking_count: usize,
    pub diagnostics: Vec<PreExportDiagnostic>,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueprintBundle {
    pub spec_md: String,
    pub plan_md: String,
    pub tasks_md: String,
    pub agents_md: String,
    #[serde(default)]
    pub prompts_md: String,
    #[serde(default)]
    pub design_md: Option<String>,
    pub stitch_global_prompt: String,
    pub stitch_screen_prompts: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnhanceStitchPromptsRequest {
    pub context: ProjectContext,
    pub current_global_prompt: String,
    pub current_screen_prompts: Vec<String>,
    pub custom_description: Option<String>,
    #[serde(default)]
    pub ai_config: Option<AiProviderConfig>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnhanceStitchPromptsResponse {
    pub stitch_global_prompt: String,
    pub stitch_screen_prompts: Vec<String>,
}

#[derive(Serialize)]
struct GeminiRequest {
    contents: Vec<GeminiContent>,
    generation_config: GeminiGenerationConfig,
}

#[derive(Serialize)]
struct GeminiContent {
    parts: Vec<GeminiPart>,
}

#[derive(Serialize)]
struct GeminiPart {
    text: String,
}

#[derive(Serialize)]
struct GeminiGenerationConfig {
    temperature: f32,
    max_output_tokens: u32,
    response_mime_type: &'static str,
    response_schema: Value,
}

#[derive(Deserialize)]
struct GeminiResponse {
    candidates: Option<Vec<GeminiCandidate>>,
}

#[derive(Deserialize)]
struct GeminiCandidate {
    content: Option<GeminiCandidateContent>,
}

#[derive(Deserialize)]
struct GeminiCandidateContent {
    parts: Option<Vec<GeminiResponsePart>>,
}

#[derive(Deserialize)]
struct GeminiResponsePart {
    text: Option<String>,
}

#[derive(Deserialize)]
struct ExpandSchemaPayload {
    expanded_text: String,
    #[serde(default)]
    context_used: Vec<String>,
    #[serde(default)]
    trade_offs: Vec<String>,
}

fn expand_field_response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "expanded_text": {
                "type": "STRING",
                "description": "Improved, concrete text for the requested field tailored to the project context."
            },
            "context_used": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Short tags listing the exact form context values used (targetPlatform, primaryLanguage, secondaryLanguage, complexityTier)."
            },
            "trade_offs": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Concise architectural trade-offs or notes relevant to the expanded text."
            }
        },
        "required": ["expanded_text", "context_used", "trade_offs"]
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpecArtifactPayload {
    overview: String,
    file_tree: String,
    interfaces: String,
    state_flow: String,
    permission_matrix: String,
    rollback_and_safe_mode: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlanArtifactPayload {
    architecture_summary: String,
    stack_trade_off_table: String,
    v1_vs_v2_cuts_table: String,
    implementation_phases: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskItemPayload {
    file_target: String,
    action: String,
    pass_fail_check: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TaskPhasePayload {
    phase_title: String,
    tasks: Vec<TaskItemPayload>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TasksArtifactPayload {
    phases: Vec<TaskPhasePayload>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentsArtifactPayload {
    owned_paths: Vec<String>,
    forbidden_paths: Vec<String>,
    secret_and_safety_rules: Vec<String>,
    mock_rules: Vec<String>,
    verification_commands: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PhasePromptPayload {
    phase_title: String,
    prompt: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PromptsArtifactPayload {
    kickoff_prompt: String,
    phase_prompts: Vec<PhasePromptPayload>,
    security_and_test_prompt: String,
    troubleshooting_and_rollback_prompt: String,
}

fn spec_artifact_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "overview": {
                "type": "STRING",
                "description": "Concise system architecture, runtime targets, and strict v1 boundaries."
            },
            "fileTree": {
                "type": "STRING",
                "description": "Complete ASCII/tree layout of concrete source, test, and config files for this app."
            },
            "interfaces": {
                "type": "STRING",
                "description": "Typed data models, IPC contracts, and module/service interfaces using only verified runtime APIs (flag unknowns as [UNVERIFIED])."
            },
            "stateFlow": {
                "type": "STRING",
                "description": "Explicit runtime state transitions, storage persistence, and error/recovery lifecycle."
            },
            "permissionMatrix": {
                "type": "STRING",
                "description": "Markdown table listing Actor/Component, Capability/API, OS/Runtime Permission Check, and Denied/Fallback State."
            },
            "rollbackAndSafeMode": {
                "type": "STRING",
                "description": "Atomic write strategy, backup/dry-run flow, undo/revert path, and degraded safe-mode recovery."
            }
        },
        "required": [
            "overview",
            "fileTree",
            "interfaces",
            "stateFlow",
            "permissionMatrix",
            "rollbackAndSafeMode"
        ]
    })
}

fn plan_artifact_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "architectureSummary": {
                "type": "STRING",
                "description": "Concrete implementation architecture aligned to spec.md and targetPlatform."
            },
            "stackTradeOffTable": {
                "type": "STRING",
                "description": "Markdown table comparing stack choices (Aspect, Pros, Cons, Mitigation)."
            },
            "v1VsV2CutsTable": {
                "type": "STRING",
                "description": "Markdown table explicitly separating v1 scope from deferred v2/Non-Goals (Feature, v1 Included, v2/Non-Goal Deferred, Rationale)."
            },
            "implementationPhases": {
                "type": "STRING",
                "description": "Ordered implementation milestones with concrete module targets and verification gates."
            }
        },
        "required": [
            "architectureSummary",
            "stackTradeOffTable",
            "v1VsV2CutsTable",
            "implementationPhases"
        ]
    })
}

fn tasks_artifact_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "phases": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "phaseTitle": {
                            "type": "STRING",
                            "description": "Short phase title (e.g. 'Phase 1: Core Runtime & Storage')."
                        },
                        "tasks": {
                            "type": "ARRAY",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "fileTarget": {
                                        "type": "STRING",
                                        "description": "Exact file or module path targeted by this task."
                                    },
                                    "action": {
                                        "type": "STRING",
                                        "description": "Concrete implementation or test action with mocks for external I/O."
                                    },
                                    "passFailCheck": {
                                        "type": "STRING",
                                        "description": "Exact objective pass/fail verification criterion (command, assertion, or test)."
                                    }
                                },
                                "required": ["fileTarget", "action", "passFailCheck"]
                            },
                            "description": "3 to 6 concrete file-targeted checkboxes for this phase."
                        }
                    },
                    "required": ["phaseTitle", "tasks"]
                },
                "description": "Ordered implementation phases, each containing 3 to 6 file-targeted tasks with pass/fail checks."
            }
        },
        "required": ["phases"]
    })
}

fn agents_artifact_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "ownedPaths": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Directories and files coding agents are allowed to create or modify."
            },
            "forbiddenPaths": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Read-only, generated, or forbidden paths agents must never edit or commit."
            },
            "secretAndSafetyRules": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Platform secret storage, zero-plaintext, atomic write, and API grounding guardrails."
            },
            "mockRules": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Mandatory mocking boundaries for network, filesystem, keyring, and OS binder/IPC I/O in tests."
            },
            "verificationCommands": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Exact build, typecheck, unit test, and lint commands to run before reporting completion."
            }
        },
        "required": [
            "ownedPaths",
            "forbiddenPaths",
            "secretAndSafetyRules",
            "mockRules",
            "verificationCommands"
        ]
    })
}

fn prompts_artifact_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "kickoffPrompt": {
                "type": "STRING",
                "description": "Ready-to-paste prompt instructing an AI coding agent to scaffold the repository, configs, and directory layout matching spec.md and AGENTS.md."
            },
            "phasePrompts": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "phaseTitle": {
                            "type": "STRING",
                            "description": "Phase title matching tasks.md (e.g. 'Phase 1: Core Runtime & Storage')."
                        },
                        "prompt": {
                            "type": "STRING",
                            "description": "Ready-to-paste implementation prompt referencing exact files, interfaces, mocks, and pass/fail checks from tasks.md and AGENTS.md."
                        }
                    },
                    "required": ["phaseTitle", "prompt"]
                },
                "description": "Per-phase implementation prompts mapping 1:1 to every phase in tasks.md."
            },
            "securityAndTestPrompt": {
                "type": "STRING",
                "description": "Ready-to-paste prompt to audit security guardrails, secret redaction, mocks, and run every exact build/test/lint command."
            },
            "troubleshootingAndRollbackPrompt": {
                "type": "STRING",
                "description": "Ready-to-paste prompt to diagnose failures, trigger safe-mode/fallbacks, and execute rollback/revert paths."
            }
        },
        "required": [
            "kickoffPrompt",
            "phasePrompts",
            "securityAndTestPrompt",
            "troubleshootingAndRollbackPrompt"
        ]
    })
}

#[cfg(test)]
fn blueprints_response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "specMd": { "type": "STRING" },
            "planMd": { "type": "STRING" },
            "tasksMd": { "type": "STRING" },
            "agentsMd": { "type": "STRING" },
            "stitchGlobalPrompt": { "type": "STRING" },
            "stitchScreenPrompts": {
                "type": "ARRAY",
                "items": { "type": "STRING" }
            }
        },
        "required": [
            "specMd",
            "planMd",
            "tasksMd",
            "agentsMd",
            "stitchGlobalPrompt",
            "stitchScreenPrompts"
        ]
    })
}

fn enhance_stitch_response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "stitchGlobalPrompt": {
                "type": "STRING",
                "description": "Rich Global Aesthetic Token Prompt for Google Stitch covering color palette, surface treatments, typography, spacing/radii, iconography, and platform chrome."
            },
            "stitchScreenPrompts": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Detailed sequential prompts for every screen, view, navigation menu, context/dropdown menu, modal, drawer, and settings/onboarding dialog needed for the app, each formatted as 'Screen or Menu Title — Detailed layout regions, controls, data states, and interactions'."
            }
        },
        "required": ["stitchGlobalPrompt", "stitchScreenPrompts"]
    })
}

/// Defense-in-depth sanitizer ensuring zero API key material or sensitive header fragments
/// can ever be returned to the frontend across Tauri IPC.
fn sanitize_error_text(raw: &str, api_key: &str) -> String {
    let mut sanitized = if !api_key.is_empty() {
        raw.replace(api_key, "[REDACTED]")
    } else {
        raw.to_string()
    };

    // Redact any Google AIza... API key patterns even if different from the stored key
    while let Some(pos) = sanitized.find("AIza") {
        let end = sanitized[pos..]
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_' || c == '-'))
            .map(|offset| pos + offset)
            .unwrap_or(sanitized.len());
        sanitized.replace_range(pos..end, "[REDACTED]");
    }

    // Redact any query-param key=... occurrences
    let lower = sanitized.to_ascii_lowercase();
    if let Some(pos) = lower.find("key=") {
        let start = pos + 4;
        let end = sanitized[start..]
            .find(|c: char| c == '&' || c.is_whitespace() || c == '"' || c == '\'')
            .map(|offset| start + offset)
            .unwrap_or(sanitized.len());
        sanitized.replace_range(start..end, "[REDACTED]");
    }

    let trimmed = sanitized.trim();
    if trimmed.chars().count() > 240 {
        format!("{}...", trimmed.chars().take(240).collect::<String>())
    } else {
        trimmed.to_string()
    }
}

fn map_reqwest_error(err: &reqwest::Error, api_key: &str) -> String {
    let message = if err.is_timeout() {
        "Gemini request timed out. Please check your connection and try again."
    } else if err.is_connect() {
        "Could not connect to the Gemini API. Verify your internet connection and retry."
    } else {
        "A network error occurred while contacting Gemini. Please try again."
    };
    sanitize_error_text(message, api_key)
}

fn map_http_status(status: StatusCode, api_key: &str) -> String {
    let message = match status {
        StatusCode::BAD_REQUEST => {
            "Gemini rejected the request payload. Check your inputs and try again.".to_string()
        }
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            "Gemini API key was rejected or lacks permission. Update it in Settings.".to_string()
        }
        StatusCode::NOT_FOUND => {
            "The configured Gemini model endpoint was not found.".to_string()
        }
        StatusCode::TOO_MANY_REQUESTS => {
            "Gemini rate limit reached after retries. Wait a moment and try again.".to_string()
        }
        s if s.is_server_error() => {
            "Gemini service is temporarily unavailable. Please try again shortly.".to_string()
        }
        _ => format!("Gemini returned an unexpected status ({}).", status.as_u16()),
    };
    sanitize_error_text(&message, api_key)
}

fn is_retryable_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::TOO_MANY_REQUESTS
            | StatusCode::REQUEST_TIMEOUT
            | StatusCode::BAD_GATEWAY
            | StatusCode::SERVICE_UNAVAILABLE
            | StatusCode::GATEWAY_TIMEOUT
    )
}

fn parse_retry_after_ms(retry_after_header: Option<&str>) -> Option<u64> {
    let secs = retry_after_header?.trim().parse::<u64>().ok()?;
    Some(secs.saturating_mul(1000).min(MAX_BACKOFF_MS))
}

fn compute_backoff_delay(attempt: u32, retry_after_header: Option<&str>) -> Duration {
    if let Some(ms) = parse_retry_after_ms(retry_after_header) {
        return Duration::from_millis(ms.max(250));
    }
    let exp = BASE_BACKOFF_MS.saturating_mul(1u64 << attempt.min(5));
    let jitter = ((attempt as u64 + 1) * 137) % 300;
    Duration::from_millis((exp + jitter).min(MAX_BACKOFF_MS))
}

fn strip_code_fences(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        let after_lang = after_open
            .find('\n')
            .map(|idx| &after_open[idx + 1..])
            .unwrap_or(after_open);
        after_lang
            .trim()
            .strip_suffix("```")
            .map(str::trim)
            .unwrap_or(after_lang.trim())
    } else {
        trimmed
    }
}

fn default_context_tags(ctx: &ProjectContext) -> Vec<String> {
    let mut tags = vec![
        format!("Target OS: {}", ctx.target_platform.trim()),
        format!("Primary: {}", ctx.primary_language.trim()),
    ];
    if let Some(sec) = ctx
        .secondary_language
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "None")
    {
        tags.push(format!("Secondary: {sec}"));
    }
    tags.push(format!("Tier: {}", ctx.complexity_tier.trim()));
    tags
}

fn format_context_block(ctx: &ProjectContext) -> String {
    let secondary = ctx
        .secondary_language
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("None");
    let extra = ctx
        .extra_notes
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("None");

    format!(
        "Application Name: {app_name}\n\
         App Idea: {app_idea}\n\
         targetPlatform: {platform}\n\
         primaryLanguage: {primary}\n\
         secondaryLanguage: {secondary}\n\
         complexityTier: {tier}\n\
         Authentication & Security: {auth}\n\
         Extra Notes: {extra}",
        app_name = ctx.app_name.trim(),
        app_idea = ctx.app_idea.trim(),
        platform = ctx.target_platform.trim(),
        primary = ctx.primary_language.trim(),
        secondary = secondary.trim(),
        tier = ctx.complexity_tier.trim(),
        auth = ctx.auth_security.trim(),
        extra = extra.trim(),
    )
}

const GROUNDING_GUARD_INSTRUCTIONS: &str = "\
GROUNDING GUARDS (MANDATORY):\n\
- Real APIs Only: Use only verified runtime APIs, flags, and storage mechanisms. Flag any uncertain symbol as [UNVERIFIED].\n\
- Shizuku Guard: NEVER invent or mention 'Shizuku authentication tokens', Shizuku API tokens, or storing Shizuku tokens in EncryptedSharedPreferences. Shizuku has NO authentication token. Always model Shizuku strictly around: (1) binder availability (Shizuku.pingBinder(), addBinderReceivedListener, addBinderDeadListener), (2) runtime permission checks (Shizuku.checkSelfPermission(), Shizuku.requestPermission(), OnRequestPermissionResultListener), and (3) explicit fallback states (Shizuku not installed, binder dead/service not running, permission denied -> rootless/disabled fallback).";

fn contains_shizuku_context(lower: &str) -> bool {
    lower.contains("shizuku")
}

fn contains_banned_shizuku_token_claim(line_lower: &str) -> bool {
    if !contains_shizuku_context(line_lower) {
        return false;
    }
    let mentions_token = line_lower.contains("authentication token")
        || line_lower.contains("auth token")
        || line_lower.contains("api token")
        || line_lower.contains("access token")
        || line_lower.contains("session token")
        || (line_lower.contains("token") && line_lower.contains("encryptedsharedpreferences"));
    mentions_token
}

/// Enforces grounding rules on generated Markdown/text, stripping hallucinated
/// "Shizuku authentication tokens" in EncryptedSharedPreferences and substituting
/// accurate Shizuku binder availability, permission checks, and fallback states.
pub(crate) fn apply_grounding_guards(raw: &str) -> String {
    if !contains_shizuku_context(&raw.to_ascii_lowercase()) {
        return raw.to_string();
    }

    let mut changed = false;
    let mut out_lines = Vec::new();
    for line in raw.lines() {
        let lower = line.to_ascii_lowercase();
        if contains_banned_shizuku_token_claim(&lower) {
            changed = true;
            let trimmed_start = line.trim_start();
            let indent_len = line.len() - trimmed_start.len();
            let indent = &line[..indent_len];
            let prefix = if trimmed_start.starts_with("- [ ] ") {
                "- [ ] "
            } else if trimmed_start.starts_with("- ") {
                "- "
            } else if trimmed_start.starts_with("* ") {
                "* "
            } else {
                ""
            };
            out_lines.push(format!(
                "{indent}{prefix}[GROUNDED] Shizuku uses binder availability (`Shizuku.pingBinder()` / `addBinderReceivedListener` / `addBinderDeadListener`) and runtime permission checks (`Shizuku.checkSelfPermission()` / `requestPermission()`) with explicit fallback states (not installed, binder dead, permission denied) — no Shizuku authentication token or EncryptedSharedPreferences token storage exists."
            ));
        } else {
            out_lines.push(line.to_string());
        }
    }

    if !changed {
        raw.to_string()
    } else {
        out_lines.join("\n")
    }
}

fn render_spec_md(app_name: &str, spec: &SpecArtifactPayload) -> String {
    format!(
        "# {app} — Technical Specification (`spec.md`)\n\n\
         ## 1. Overview & Strict v1 Boundaries\n\
         {overview}\n\n\
         ## 2. Project File Tree\n\
         ```text\n\
         {file_tree}\n\
         ```\n\n\
         ## 3. Typed Interfaces & Verified APIs\n\
         {interfaces}\n\n\
         ## 4. State Flow & Lifecycle\n\
         {state_flow}\n\n\
         ## 5. Permission Matrix\n\
         {permission_matrix}\n\n\
         ## 6. Rollback, Atomic Writes & Safe-Mode\n\
         {rollback}",
        app = app_name.trim(),
        overview = spec.overview.trim(),
        file_tree = strip_code_fences(&spec.file_tree).trim(),
        interfaces = spec.interfaces.trim(),
        state_flow = spec.state_flow.trim(),
        permission_matrix = spec.permission_matrix.trim(),
        rollback = spec.rollback_and_safe_mode.trim(),
    )
}

fn render_plan_md(app_name: &str, plan: &PlanArtifactPayload) -> String {
    format!(
        "# {app} — Implementation Plan (`plan.md`)\n\n\
         ## 1. Architecture Summary\n\
         {arch}\n\n\
         ## 2. Stack Pros/Cons Trade-Off Table\n\
         {tradeoffs}\n\n\
         ## 3. Strict v1 vs v2 Scope Cuts\n\
         {cuts}\n\n\
         ## 4. Phased Implementation Plan\n\
         {phases}",
        app = app_name.trim(),
        arch = plan.architecture_summary.trim(),
        tradeoffs = plan.stack_trade_off_table.trim(),
        cuts = plan.v1_vs_v2_cuts_table.trim(),
        phases = plan.implementation_phases.trim(),
    )
}

fn render_tasks_md(app_name: &str, tasks: &TasksArtifactPayload) -> String {
    let mut sections = vec![format!("# {app} — Execution Checklist (`tasks.md`)", app = app_name.trim())];
    for phase in &tasks.phases {
        let mut lines = vec![format!("## {}", phase.phase_title.trim())];
        for item in phase.tasks.iter().take(6) {
            lines.push(format!(
                "- [ ] `{target}` — {action} *(Pass/Fail: {check})*",
                target = item.file_target.trim(),
                action = item.action.trim(),
                check = item.pass_fail_check.trim(),
            ));
        }
        sections.push(lines.join("\n"));
    }
    sections.join("\n\n")
}

fn render_agents_md(app_name: &str, agents: &AgentsArtifactPayload) -> String {
    let bullets = |items: &[String]| -> String {
        if items.is_empty() {
            "- (none specified)".to_string()
        } else {
            items
                .iter()
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .map(|s| format!("- {s}"))
                .collect::<Vec<_>>()
                .join("\n")
        }
    };
    let cmds = if agents.verification_commands.is_empty() {
        "- (none specified)".to_string()
    } else {
        agents
            .verification_commands
            .iter()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|s| format!("- `{s}`"))
            .collect::<Vec<_>>()
            .join("\n")
    };

    format!(
        "# AGENTS.md — {app}\n\n\
         ## 1. Owned Paths (Read / Write)\n\
         {owned}\n\n\
         ## 2. Forbidden / Read-Only Paths\n\
         {forbidden}\n\n\
         ## 3. Secret & Safety Guardrails\n\
         {secrets}\n\n\
         ## 4. Test Mocking Rules (External I/O)\n\
         {mocks}\n\n\
         ## 5. Verification Commands (Build / Test / Lint)\n\
         {cmds}",
        app = app_name.trim(),
        owned = bullets(&agents.owned_paths),
        forbidden = bullets(&agents.forbidden_paths),
        secrets = bullets(&agents.secret_and_safety_rules),
        mocks = bullets(&agents.mock_rules),
        cmds = cmds,
    )
}

fn render_prompts_md(app_name: &str, prompts: &PromptsArtifactPayload) -> String {
    let mut phases_out = Vec::with_capacity(prompts.phase_prompts.len());
    for (idx, phase) in prompts.phase_prompts.iter().enumerate() {
        phases_out.push(format!(
            "### 2.{num} {title}\n````text\n{body}\n````",
            num = idx + 1,
            title = phase.phase_title.trim(),
            body = strip_code_fences(&phase.prompt).trim(),
        ));
    }
    let phases_section = if phases_out.is_empty() {
        "_(No phase prompts provided.)_".to_string()
    } else {
        phases_out.join("\n\n")
    };

    format!(
        "# {app} — AI Coding Agent Prompts (`prompts.md`)\n\n\
         ## 1. Kickoff / Repo Scaffold Prompt\n\
         ````text\n\
         {kickoff}\n\
         ````\n\n\
         ## 2. Per-Phase Implementation Prompts\n\n\
         {phases}\n\n\
         ## 3. Security & Test Verification Prompt\n\
         ````text\n\
         {security}\n\
         ````\n\n\
         ## 4. Troubleshooting / Rollback Prompt\n\
         ````text\n\
         {rollback}\n\
         ````",
        app = app_name.trim(),
        kickoff = strip_code_fences(&prompts.kickoff_prompt).trim(),
        phases = phases_section,
        security = strip_code_fences(&prompts.security_and_test_prompt).trim(),
        rollback = strip_code_fences(&prompts.troubleshooting_and_rollback_prompt).trim(),
    )
}

async fn call_gemini_structured(
    prompt: String,
    temperature: f32,
    max_output_tokens: u32,
    response_schema: Value,
    request_timeout: Duration,
) -> Result<String, String> {
    let api_key = load_api_key_internal()?;
    let payload = GeminiRequest {
        contents: vec![GeminiContent {
            parts: vec![GeminiPart { text: prompt }],
        }],
        generation_config: GeminiGenerationConfig {
            temperature,
            max_output_tokens,
            response_mime_type: "application/json",
            response_schema,
        },
    };

    let endpoint = gemini_endpoint();
    let client = http_client();

    for attempt in 0..=MAX_RETRIES {
        let send_result = client
            .post(&endpoint)
            .timeout(request_timeout)
            .header("x-goog-api-key", &api_key)
            .json(&payload)
            .send()
            .await;

        match send_result {
            Ok(response) => {
                let status = response.status();
                if status.is_success() {
                    let parsed: GeminiResponse = response.json().await.map_err(|_| {
                        sanitize_error_text(
                            "Gemini returned an unreadable response format.",
                            &api_key,
                        )
                    })?;

                    let text = parsed
                        .candidates
                        .and_then(|mut c| c.drain(..).next())
                        .and_then(|c| c.content)
                        .and_then(|content| content.parts)
                        .and_then(|parts| {
                            parts
                                .into_iter()
                                .find_map(|p| p.text.filter(|t| !t.trim().is_empty()))
                        })
                        .ok_or_else(|| {
                            sanitize_error_text(
                                "Gemini returned an empty response. Please try again.",
                                &api_key,
                            )
                        })?;

                    return Ok(strip_code_fences(&text).to_string());
                }

                if is_retryable_status(status) && attempt < MAX_RETRIES {
                    let retry_after = response
                        .headers()
                        .get(reqwest::header::RETRY_AFTER)
                        .and_then(|v| v.to_str().ok());
                    let delay = compute_backoff_delay(attempt, retry_after);
                    tokio::time::sleep(delay).await;
                    continue;
                }

                return Err(map_http_status(status, &api_key));
            }
            Err(err) => {
                let is_transient = err.is_timeout() || err.is_connect();
                if is_transient && attempt < MAX_RETRIES {
                    let delay = compute_backoff_delay(attempt, None);
                    tokio::time::sleep(delay).await;
                    continue;
                }
                return Err(map_reqwest_error(&err, &api_key));
            }
        }
    }

    Err(sanitize_error_text(
        "Gemini request failed after retries. Please try again.",
        &api_key,
    ))
}

#[derive(Deserialize)]
struct OllamaGenerateResponse {
    response: Option<String>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct OllamaTagsResponse {
    models: Option<Vec<OllamaTagEntry>>,
}

#[derive(Deserialize)]
struct OllamaTagEntry {
    name: String,
}

fn resolve_ollama_model(raw: Option<&str>) -> Result<String, String> {
    let trimmed = raw.map(str::trim).unwrap_or("");
    let model = if trimmed.is_empty() {
        DEFAULT_OLLAMA_MODEL
    } else {
        trimmed
    };
    if !is_valid_ollama_model(model) {
        return Err(
            "Invalid Ollama model name. Use letters, numbers, '-', '_', '.', ':', or '/'."
                .to_string(),
        );
    }
    Ok(model.to_string())
}

async fn call_ollama_structured(
    prompt: String,
    temperature: f32,
    max_output_tokens: u32,
    response_schema: Value,
    request_timeout: Duration,
    base_url: Option<&str>,
    model: Option<&str>,
) -> Result<String, String> {
    let normalized_base = normalize_ollama_base_url(base_url)?;
    let resolved_model = resolve_ollama_model(model)?;
    let endpoint = format!("{normalized_base}/api/generate");

    let payload = json!({
        "model": resolved_model,
        "prompt": prompt,
        "stream": false,
        "format": response_schema,
        "options": {
            "temperature": temperature,
            "num_predict": max_output_tokens
        }
    });

    let response = http_client()
        .post(&endpoint)
        .timeout(request_timeout)
        .json(&payload)
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                "Ollama request timed out. Larger local models may need more time or a smaller model."
                    .to_string()
            } else if err.is_connect() {
                format!(
                    "Could not reach Ollama at {normalized_base}. Make sure Ollama is running locally."
                )
            } else {
                "Could not complete the request to Ollama.".to_string()
            }
        })?;

    let status = response.status();
    if !status.is_success() {
        let body_err = response
            .json::<OllamaGenerateResponse>()
            .await
            .ok()
            .and_then(|b| b.error);
        if status == StatusCode::NOT_FOUND {
            return Err(format!(
                "Ollama model '{resolved_model}' was not found. Pull it with: ollama pull {resolved_model}"
            ));
        }
        return Err(match body_err {
            Some(msg) if !msg.trim().is_empty() => format!("Ollama error: {}", msg.trim()),
            _ => format!("Ollama returned HTTP {}.", status.as_u16()),
        });
    }

    let parsed: OllamaGenerateResponse = response
        .json()
        .await
        .map_err(|_| "Ollama returned an unreadable response format.".to_string())?;

    let text = parsed
        .response
        .filter(|t| !t.trim().is_empty())
        .ok_or_else(|| "Ollama returned an empty response. Please try again.".to_string())?;

    Ok(strip_code_fences(&text).to_string())
}

async fn call_ai_structured(
    prompt: String,
    temperature: f32,
    max_output_tokens: u32,
    response_schema: Value,
    gemini_timeout: Duration,
    ollama_timeout: Duration,
    ai_config: Option<&AiProviderConfig>,
) -> Result<(String, &'static str), String> {
    if let Some(cfg) = ai_config {
        if cfg.provider == AiProvider::Ollama {
            let text = call_ollama_structured(
                prompt,
                temperature,
                max_output_tokens,
                response_schema,
                ollama_timeout,
                cfg.ollama_base_url.as_deref(),
                cfg.ollama_model.as_deref(),
            )
            .await?;
            return Ok((text, "Ollama"));
        }
    }
    let text = call_gemini_structured(
        prompt,
        temperature,
        max_output_tokens,
        response_schema,
        gemini_timeout,
    )
    .await?;
    Ok((text, "Gemini"))
}

#[tauri::command]
pub async fn list_ollama_models(base_url: Option<String>) -> Result<Vec<String>, String> {
    let normalized_base = normalize_ollama_base_url(base_url.as_deref())?;
    let endpoint = format!("{normalized_base}/api/tags");

    let response = http_client()
        .get(&endpoint)
        .timeout(Duration::from_secs(OLLAMA_TAGS_TIMEOUT_SECS))
        .send()
        .await
        .map_err(|err| {
            if err.is_connect() {
                format!(
                    "Could not reach Ollama at {normalized_base}. Make sure Ollama is running locally."
                )
            } else {
                "Failed to fetch installed models from Ollama.".to_string()
            }
        })?;

    if !response.status().is_success() {
        return Err(format!(
            "Ollama returned HTTP {} when listing models.",
            response.status().as_u16()
        ));
    }

    let parsed: OllamaTagsResponse = response
        .json()
        .await
        .map_err(|_| "Ollama returned an unreadable model list.".to_string())?;

    let mut names: Vec<String> = parsed
        .models
        .unwrap_or_default()
        .into_iter()
        .map(|m| m.name.trim().to_string())
        .filter(|n| !n.is_empty())
        .collect();
    names.sort();
    names.dedup();
    Ok(names)
}

#[tauri::command]
pub async fn expand_field(request: ExpandFieldRequest) -> Result<ExpandFieldResponse, String> {
    let field_name = request.field_name.trim();
    if field_name.is_empty() {
        return Err("Target field name is required for AI expansion.".to_string());
    }

    let extra_instruction = if field_name == "stitchCustomDescription" {
        "\nSpecial instructions for stitchCustomDescription: Flesh out the user's brief UI notes (or draft a rich UI direction from scratch if Current Value is empty) into a cohesive Google Stitch design brief. Specify visual style, layout architecture, navigation/menu structure, key screens & modals needed for the app, and interactive density tailored to targetPlatform and complexityTier."
    } else if field_name.starts_with("prompts.md") {
        "\nSpecial instructions for prompts.md: Maintain the 4-section ready-to-paste coding-agent prompt structure: `1. Kickoff / Repo Scaffold Prompt`, `2. Per-Phase Implementation Prompts` (mapped to tasks.md phases), `3. Security & Test Verification Prompt`, and `4. Troubleshooting / Rollback Prompt`. Reference concrete file paths, mocks, secret-redaction rules, and exact verification commands."
    } else {
        ""
    };

    let prompt = format!(
        "You are PromptForge, a concise software architecture assistant.\n\
         Given the full project context below, expand or improve ONLY the requested field.\n\
         Adapt your suggestion specifically to targetPlatform, primaryLanguage, secondaryLanguage, and complexityTier.{extra_instruction}\n\n\
         {guards}\n\n\
         {context}\n\n\
         Target Field: {field_name}\n\
         Current Value: {current}\n\n\
         Return strict JSON with:\n\
         - expanded_text: concrete improved text for this field\n\
         - context_used: short labels of the project context applied\n\
         - trade_offs: 1 to 3 concise trade-off notes for this recommendation",
        extra_instruction = extra_instruction,
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        context = format_context_block(&request.context),
        field_name = field_name,
        current = request.current_value.trim(),
    );

    let (raw_json, provider_label) = call_ai_structured(
        prompt,
        0.35,
        EXPAND_MAX_OUTPUT_TOKENS,
        expand_field_response_schema(),
        Duration::from_secs(EXPAND_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_EXPAND_TIMEOUT_SECS),
        request.ai_config.as_ref(),
    )
    .await?;

    let parsed: ExpandSchemaPayload = serde_json::from_str(&raw_json).map_err(|_| {
        format!("{provider_label} returned malformed JSON for field expansion. Please try again.")
    })?;

    let expanded_text = apply_grounding_guards(parsed.expanded_text.trim());
    if expanded_text.is_empty() {
        return Err(format!("{provider_label} returned an empty field expansion."));
    }

    let context_used: Vec<String> = parsed
        .context_used
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let context_used = if context_used.is_empty() {
        default_context_tags(&request.context)
    } else {
        context_used
    };

    let trade_offs: Vec<String> = parsed
        .trade_offs
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    Ok(ExpandFieldResponse {
        field_name: field_name.to_string(),
        expanded_text,
        context_used,
        trade_offs,
    })
}

async fn generate_spec_artifact(
    context: &ProjectContext,
    ai_config: Option<&AiProviderConfig>,
) -> Result<String, String> {
    let prompt = format!(
        "You are PromptForge, a principal systems architect. Generate ONLY `spec.md` with ZERO fluff.\n\
         Tailor strictly to targetPlatform, primaryLanguage, secondaryLanguage, and complexityTier.\n\
         Required sections:\n\
         - overview: concise architecture, runtime target, and strict v1 boundaries (no background daemons/remote sync unless required).\n\
         - fileTree: concrete directory/file tree of source, test, and config paths.\n\
         - interfaces: typed structs/interfaces/IPC signatures using ONLY real verified runtime APIs (flag unknowns as [UNVERIFIED]).\n\
         - stateFlow: explicit state transitions, persistence paths, and error recovery.\n\
         - permissionMatrix: Markdown table (Actor/Component | Capability/API | Runtime Permission Check | Denied/Fallback State).\n\
         - rollbackAndSafeMode: atomic write path, backup/dry-run flow, undo/revert path, and safe-mode fallback.\n\n\
         {guards}\n\n\
         {ctx}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.25,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        spec_artifact_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let payload: SpecArtifactPayload = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for spec.md. Please try again."))?;

    if payload.overview.trim().is_empty()
        || payload.file_tree.trim().is_empty()
        || payload.interfaces.trim().is_empty()
    {
        return Err(format!("{provider} returned an incomplete spec.md."));
    }

    Ok(apply_grounding_guards(&render_spec_md(&context.app_name, &payload)))
}

async fn generate_plan_artifact(
    context: &ProjectContext,
    spec_md: &str,
    ai_config: Option<&AiProviderConfig>,
) -> Result<String, String> {
    let prompt = format!(
        "You are PromptForge, a principal software architect. Generate ONLY `plan.md` with ZERO fluff.\n\
         Align every module and milestone with the `spec.md` excerpt below.\n\
         Required sections:\n\
         - architectureSummary: concrete architecture aligned to targetPlatform and complexityTier.\n\
         - stackTradeOffTable: Markdown table (Aspect | Pros | Cons | Mitigation) for the chosen stack.\n\
         - v1VsV2CutsTable: Markdown table (Feature | v1 Included | v2 / Non-Goal Deferred | Rationale) enforcing strict v1 scope.\n\
         - implementationPhases: phased delivery milestones with atomic-write and verification gates.\n\n\
         {guards}\n\n\
         Project Context:\n{ctx}\n\n\
         Canonical spec.md Reference:\n{spec_ref}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
        spec_ref = spec_md.chars().take(3200).collect::<String>(),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.25,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        plan_artifact_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let payload: PlanArtifactPayload = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for plan.md. Please try again."))?;

    if payload.architecture_summary.trim().is_empty() || payload.v1_vs_v2_cuts_table.trim().is_empty() {
        return Err(format!("{provider} returned an incomplete plan.md."));
    }

    Ok(apply_grounding_guards(&render_plan_md(&context.app_name, &payload)))
}

async fn generate_tasks_artifact(
    context: &ProjectContext,
    spec_md: &str,
    ai_config: Option<&AiProviderConfig>,
) -> Result<String, String> {
    let prompt = format!(
        "You are PromptForge, a principal engineering lead. Generate ONLY `tasks.md` with ZERO fluff.\n\
         Requirements:\n\
         - Produce 3 to 5 ordered implementation phases aligned with `spec.md`.\n\
         - Each phase MUST have 3 to 6 concrete tasks.\n\
         - Every task MUST specify `fileTarget` (exact file/module path from spec.md), `action` (concrete code/test work using mocks for external I/O), and `passFailCheck` (exact test/lint/command pass/fail criterion).\n\n\
         {guards}\n\n\
         Project Context:\n{ctx}\n\n\
         Canonical spec.md Reference:\n{spec_ref}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
        spec_ref = spec_md.chars().take(3200).collect::<String>(),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.25,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        tasks_artifact_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let payload: TasksArtifactPayload = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for tasks.md. Please try again."))?;

    if payload.phases.is_empty() || payload.phases.iter().all(|p| p.tasks.is_empty()) {
        return Err(format!("{provider} returned an incomplete tasks.md."));
    }

    Ok(apply_grounding_guards(&render_tasks_md(&context.app_name, &payload)))
}

async fn generate_agents_artifact(
    context: &ProjectContext,
    spec_md: &str,
    ai_config: Option<&AiProviderConfig>,
) -> Result<String, String> {
    let prompt = format!(
        "You are PromptForge, a staff DevEx engineer. Generate ONLY `AGENTS.md` with ZERO fluff.\n\
         Requirements:\n\
         - ownedPaths: exact files/directories coding agents may create or modify.\n\
         - forbiddenPaths: read-only, generated, or forbidden paths agents must never edit or commit.\n\
         - secretAndSafetyRules: platform secret storage rules, zero-plaintext invariants, safe atomic writes, and grounding rules.\n\
         - mockRules: explicit rules for mocking external I/O (network, filesystem, keyring, OS binder/IPC) in unit tests.\n\
         - verificationCommands: exact build, typecheck, unit test, and lint commands for targetPlatform and primaryLanguage.\n\n\
         {guards}\n\n\
         Project Context:\n{ctx}\n\n\
         Canonical spec.md Reference:\n{spec_ref}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
        spec_ref = spec_md.chars().take(2800).collect::<String>(),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.25,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        agents_artifact_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let payload: AgentsArtifactPayload = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for AGENTS.md. Please try again."))?;

    if payload.owned_paths.is_empty() || payload.verification_commands.is_empty() {
        return Err(format!("{provider} returned an incomplete AGENTS.md."));
    }

    Ok(apply_grounding_guards(&render_agents_md(&context.app_name, &payload)))
}

async fn generate_stitch_artifact(
    context: &ProjectContext,
    spec_md: &str,
    ai_config: Option<&AiProviderConfig>,
) -> Result<EnhanceStitchPromptsResponse, String> {
    let prompt = format!(
        "You are PromptForge's Google Stitch UI Prompt Architect. Generate ONLY the Google Stitch prompt suite.\n\
         Requirements:\n\
         - Single Design Source: Keep stitchGlobalPrompt aligned with design.md tokens, exact hexes, fonts, radii/spacing, and targetPlatform chrome.\n\
         - Complete UI Coverage: Generate stitchScreenPrompts with ONE detailed prompt for EACH screen, primary view, navigation menu/bar/drawer, context/dropdown menu, modal, and onboarding/settings dialog needed for this app (typically 6 to 12 items matching complexityTier).\n\
         - Format every stitchScreenPrompts entry as 'Screen or Menu Title — Detailed layout regions, hierarchy, interactive controls, and states'.\n\n\
         {guards}\n\n\
         Project Context:\n{ctx}\n\n\
         spec.md Reference:\n{spec_ref}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
        spec_ref = spec_md.chars().take(2400).collect::<String>(),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.35,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        enhance_stitch_response_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let parsed: EnhanceStitchPromptsResponse = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for Stitch prompts. Please try again."))?;

    let stitch_global_prompt = apply_grounding_guards(parsed.stitch_global_prompt.trim());
    let stitch_screen_prompts: Vec<String> = parsed
        .stitch_screen_prompts
        .into_iter()
        .map(|s| apply_grounding_guards(s.trim()))
        .filter(|s| !s.is_empty())
        .collect();

    if stitch_global_prompt.is_empty() || stitch_screen_prompts.is_empty() {
        return Err(format!("{provider} returned an incomplete Stitch prompt suite."));
    }

    Ok(EnhanceStitchPromptsResponse {
        stitch_global_prompt,
        stitch_screen_prompts,
    })
}

async fn generate_prompts_artifact(
    context: &ProjectContext,
    spec_md: &str,
    plan_md: &str,
    tasks_md: &str,
    agents_md: &str,
    ai_config: Option<&AiProviderConfig>,
) -> Result<String, String> {
    let prompt = format!(
        "You are PromptForge, a staff software architect writing ready-to-paste prompts for AI coding agents.\n\
         Generate ONLY `prompts.md` with ZERO fluff, strictly aligned to `spec.md`, `plan.md`, `tasks.md`, and `AGENTS.md`.\n\
         Requirements:\n\
         - kickoffPrompt: ready-to-paste prompt to scaffold the repository, configs, and directory layout matching spec.md and AGENTS.md.\n\
         - phasePrompts: one prompt per phase mapping 1:1 to every phase in tasks.md; reference exact file targets, interfaces, external I/O mocks, and pass/fail checks from tasks.md and AGENTS.md.\n\
         - securityAndTestPrompt: ready-to-paste prompt to audit security boundaries (owned/forbidden paths, secret redaction, no plaintext secrets), mock rules, and run every exact build/test/lint command from AGENTS.md.\n\
         - troubleshootingAndRollbackPrompt: ready-to-paste prompt to diagnose failures, trigger safe-mode/fallback paths, and execute rollback/revert procedures from spec.md.\n\n\
         {guards}\n\n\
         Project Context:\n{ctx}\n\n\
         Canonical spec.md Reference:\n{spec_ref}\n\n\
         Canonical plan.md Reference:\n{plan_ref}\n\n\
         Canonical tasks.md Reference:\n{tasks_ref}\n\n\
         Canonical AGENTS.md Reference:\n{agents_ref}",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        ctx = format_context_block(context),
        spec_ref = spec_md.chars().take(2400).collect::<String>(),
        plan_ref = plan_md.chars().take(1800).collect::<String>(),
        tasks_ref = tasks_md.chars().take(2400).collect::<String>(),
        agents_ref = agents_md.chars().take(1800).collect::<String>(),
    );

    let (raw_json, provider) = call_ai_structured(
        prompt,
        0.25,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        prompts_artifact_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config,
    )
    .await?;

    let payload: PromptsArtifactPayload = serde_json::from_str(&raw_json)
        .map_err(|_| format!("{provider} returned malformed JSON for prompts.md. Please try again."))?;

    let has_phase_prompt = payload
        .phase_prompts
        .iter()
        .any(|p| !p.prompt.trim().is_empty());

    if payload.kickoff_prompt.trim().is_empty()
        || !has_phase_prompt
        || payload.security_and_test_prompt.trim().is_empty()
        || payload.troubleshooting_and_rollback_prompt.trim().is_empty()
    {
        return Err(format!("{provider} returned an incomplete prompts.md."));
    }

    Ok(apply_grounding_guards(&render_prompts_md(
        &context.app_name,
        &payload,
    )))
}

#[tauri::command]
pub async fn generate_blueprints(
    context: ProjectContext,
    #[allow(non_snake_case)] ai_config: Option<AiProviderConfig>,
) -> Result<BlueprintBundle, String> {
    if context.app_name.trim().is_empty() {
        return Err("Please enter an Application Name before generating blueprints.".to_string());
    }

    let is_ollama = ai_config
        .as_ref()
        .is_some_and(|cfg| cfg.provider == AiProvider::Ollama);

    // Stage 1: Generate canonical spec.md first with dedicated token budget.
    let spec_md = generate_spec_artifact(&context, ai_config.as_ref()).await?;

    // Stage 2: Generate plan.md, tasks.md, and AGENTS.md in dedicated calls
    // anchored to spec.md (parallel on Gemini, sequential on local Ollama to avoid GPU/RAM contention).
    let (plan_md, tasks_md, agents_md) = if is_ollama {
        let plan = generate_plan_artifact(&context, &spec_md, ai_config.as_ref()).await?;
        let tasks = generate_tasks_artifact(&context, &spec_md, ai_config.as_ref()).await?;
        let agents = generate_agents_artifact(&context, &spec_md, ai_config.as_ref()).await?;
        (plan, tasks, agents)
    } else {
        tokio::try_join!(
            generate_plan_artifact(&context, &spec_md, ai_config.as_ref()),
            generate_tasks_artifact(&context, &spec_md, ai_config.as_ref()),
            generate_agents_artifact(&context, &spec_md, ai_config.as_ref()),
        )?
    };

    // Stage 3: Generate prompts.md (anchored to all 4 core artifacts) and Stitch prompts
    // (parallel on Gemini, sequential on Ollama).
    let (prompts_md, stitch) = if is_ollama {
        let prompts = generate_prompts_artifact(
            &context,
            &spec_md,
            &plan_md,
            &tasks_md,
            &agents_md,
            ai_config.as_ref(),
        )
        .await?;
        let stitch = generate_stitch_artifact(&context, &spec_md, ai_config.as_ref()).await?;
        (prompts, stitch)
    } else {
        tokio::try_join!(
            generate_prompts_artifact(
                &context,
                &spec_md,
                &plan_md,
                &tasks_md,
                &agents_md,
                ai_config.as_ref(),
            ),
            generate_stitch_artifact(&context, &spec_md, ai_config.as_ref()),
        )?
    };

    Ok(BlueprintBundle {
        spec_md,
        plan_md,
        tasks_md,
        agents_md,
        prompts_md,
        design_md: None,
        stitch_global_prompt: stitch.stitch_global_prompt,
        stitch_screen_prompts: stitch.stitch_screen_prompts,
    })
}

const STALE_SYNC_HEADING: &str = "## [STALE DESIGN SYNC WARNING]";
const KNOWN_FONT_CANDIDATES: &[&str] = &[
    "Space Grotesk",
    "Geist",
    "Space Mono",
    "Inter",
    "Roboto",
    "JetBrains Mono",
    "Fira Code",
    "Poppins",
    "Plus Jakarta Sans",
    "IBM Plex Sans",
    "IBM Plex Mono",
    "Segoe UI",
    "SF Pro",
];

fn normalize_hex_token(raw: &str) -> Option<String> {
    normalize_hex(raw.trim().trim_start_matches('#'))
}

fn extract_hex_tokens(text: &str) -> BTreeSet<String> {
    let bytes = text.as_bytes();
    let mut found = BTreeSet::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'#' {
            let prev_ok = i == 0
                || !(bytes[i - 1].is_ascii_alphanumeric()
                    || bytes[i - 1] == b'_'
                    || bytes[i - 1] == b'-');
            let start = i + 1;
            let mut end = start;
            while end < bytes.len() && bytes[end].is_ascii_hexdigit() && (end - start) < 9 {
                end += 1;
            }
            let len = end - start;
            let next_ok = end == bytes.len() || !bytes[end].is_ascii_alphanumeric();
            if prev_ok && next_ok && (len == 3 || len == 6 || len == 8) {
                if let Some(norm) = normalize_hex(&text[start..end]) {
                    found.insert(norm);
                }
            }
            i = end.max(i + 1);
        } else {
            i += 1;
        }
    }
    found
}

fn strip_stale_sync_section(doc: &str) -> String {
    if let Some(idx) = doc.find(STALE_SYNC_HEADING) {
        doc[..idx].trim_end().to_string()
    } else {
        doc.trim_end().to_string()
    }
}

fn find_stale_design_references(
    doc: &str,
    valid_hexes: &BTreeSet<String>,
    valid_fonts_lower: &BTreeSet<String>,
    zip_name: &str,
) -> Vec<String> {
    let clean_doc = strip_stale_sync_section(doc);
    let mut warnings = Vec::new();

    if !valid_hexes.is_empty() {
        let doc_hexes = extract_hex_tokens(&clean_doc);
        let stale_hexes: Vec<String> = doc_hexes
            .into_iter()
            .filter(|hex| !valid_hexes.contains(hex))
            .collect();
        if !stale_hexes.is_empty() {
            warnings.push(format!(
                "Stale hex color(s) not present in updated `design.md` ({zip_name}): {}",
                stale_hexes.join(", ")
            ));
        }
    }

    if !valid_fonts_lower.is_empty() {
        let doc_lower = clean_doc.to_ascii_lowercase();
        let stale_fonts: Vec<&str> = KNOWN_FONT_CANDIDATES
            .iter()
            .copied()
            .filter(|font| {
                let fl = font.to_ascii_lowercase();
                doc_lower.contains(&fl) && !valid_fonts_lower.contains(&fl)
            })
            .collect();
        if !stale_fonts.is_empty() {
            warnings.push(format!(
                "Stale font family reference(s) not in `design.md` ({zip_name}): {}",
                stale_fonts.join(", ")
            ));
        }
    }

    if clean_doc.contains("Drop a completed Google Stitch") {
        warnings.push(
            "Placeholder `design.md` template reference should be updated to imported Stitch tokens."
                .to_string(),
        );
    }

    warnings
}

fn apply_stale_sync_warnings(
    doc: &str,
    valid_hexes: &BTreeSet<String>,
    valid_fonts_lower: &BTreeSet<String>,
    zip_name: &str,
) -> String {
    let base = strip_stale_sync_section(doc);
    let warnings = find_stale_design_references(&base, valid_hexes, valid_fonts_lower, zip_name);
    if warnings.is_empty() {
        base
    } else {
        let bullets = warnings
            .into_iter()
            .map(|w| format!("- [STALE] {w}"))
            .collect::<Vec<_>>()
            .join("\n");
        format!(
            "{base}\n\n{STALE_SYNC_HEADING}\n\
             > Auto-detected after importing `{zip_name}` into `design.md`. Review or AI-Enhance this file to align:\n\
             {bullets}"
        )
    }
}

fn extract_px_tokens_near_keywords(text: &str, keywords: &[&str]) -> Vec<String> {
    let mut found = Vec::new();
    for line in text.lines() {
        let lower = line.to_ascii_lowercase();
        if !keywords.iter().any(|kw| lower.contains(kw)) {
            continue;
        }
        for raw_token in line.split(|c: char| !(c.is_ascii_alphanumeric() || c == '.')) {
            let trimmed = raw_token.trim();
            if (trimmed.ends_with("px") || trimmed.ends_with("rem"))
                && trimmed.chars().next().is_some_and(|c| c.is_ascii_digit())
                && !found.iter().any(|x| x == trimmed)
            {
                found.push(trimmed.to_string());
            }
        }
    }
    found
}

/// Extracts hex swatches, typography stacks, radii, and spacing tokens from `design.md`
/// (or a `StitchZipSummary`) into a single canonical token struct.
pub(crate) fn extract_canonical_design_tokens(
    design_md: &str,
    summary: Option<&StitchZipSummary>,
) -> CanonicalDesignTokens {
    if let Some(s) = summary {
        let hex_colors = if s.hex_colors.is_empty() {
            extract_hex_tokens(design_md)
                .into_iter()
                .map(|hex| StitchColorToken {
                    hex,
                    token_name: None,
                    occurrences: 1,
                })
                .collect()
        } else {
            s.hex_colors.clone()
        };
        return CanonicalDesignTokens {
            source_label: s.zip_name.clone(),
            hex_colors,
            fonts: s.fonts.clone(),
            radii: s.radii.clone(),
            spacing: s.spacing.clone(),
        };
    }

    let mut hex_colors = Vec::new();
    let mut seen_hex = BTreeSet::new();
    for line in design_md.lines() {
        let line_hexes = extract_hex_tokens(line);
        let token_name = if line.trim_start().starts_with('|') {
            let cols: Vec<&str> = line.split('|').map(str::trim).collect();
            cols.get(2)
                .map(|c| {
                    c.split('/')
                        .next()
                        .unwrap_or("")
                        .trim()
                        .trim_matches('`')
                        .trim()
                        .to_string()
                })
                .filter(|n| !n.is_empty() && !n.starts_with("---") && n != "Token")
        } else {
            None
        };
        for hex in line_hexes {
            if seen_hex.insert(hex.clone()) {
                hex_colors.push(StitchColorToken {
                    hex,
                    token_name: token_name.clone(),
                    occurrences: 1,
                });
            }
        }
    }

    let lower = design_md.to_ascii_lowercase();
    let mut fonts: Vec<String> = KNOWN_FONT_CANDIDATES
        .iter()
        .copied()
        .filter(|f| lower.contains(&f.to_ascii_lowercase()))
        .map(ToString::to_string)
        .collect();
    if fonts.is_empty() && lower.contains("system ui") {
        fonts.push("System UI".to_string());
    }

    let radii = extract_px_tokens_near_keywords(design_md, &["radius", "radii", "rounded"]);
    let spacing = extract_px_tokens_near_keywords(design_md, &["spacing", "gap", "padding", "scale"]);

    CanonicalDesignTokens {
        source_label: "design.md".to_string(),
        hex_colors,
        fonts,
        radii,
        spacing,
    }
}

/// Regenerates `stitch-prompt.txt` (`stitchGlobalPrompt` + `stitchScreenPrompts`) directly from
/// `CanonicalDesignTokens` and flags stale cross-references in `spec.md`, `plan.md`, and `AGENTS.md`.
pub(crate) fn sync_bundle_with_canonical_tokens(
    bundle: BlueprintBundle,
    tokens: &CanonicalDesignTokens,
    screens: &[StitchScreenManifestItem],
    design_md_override: Option<String>,
) -> BlueprintBundle {
    let valid_hexes: BTreeSet<String> = tokens
        .hex_colors
        .iter()
        .filter_map(|c| normalize_hex_token(&c.hex))
        .collect();

    let valid_fonts_lower: BTreeSet<String> = tokens
        .fonts
        .iter()
        .map(|f| f.trim().to_ascii_lowercase())
        .filter(|f| !f.is_empty())
        .collect();

    let palette_desc = if tokens.hex_colors.is_empty() {
        "Use exact palette tokens defined in design.md".to_string()
    } else {
        tokens
            .hex_colors
            .iter()
            .take(10)
            .map(|c| match c.token_name.as_deref() {
                Some(name) if !name.trim().is_empty() => format!("{} ({})", c.hex, name.trim()),
                _ => c.hex.clone(),
            })
            .collect::<Vec<_>>()
            .join(", ")
    };

    let font_desc = if tokens.fonts.is_empty() {
        "System UI".to_string()
    } else {
        tokens.fonts.join(" / ")
    };
    let radii_desc = if tokens.radii.is_empty() {
        "8px–12px".to_string()
    } else {
        tokens.radii.join(", ")
    };
    let spacing_desc = if tokens.spacing.is_empty() {
        "8px / 12px / 16px".to_string()
    } else {
        tokens.spacing.join(", ")
    };

    let stitch_global_prompt = format!(
        "Design Source: design.md ({src}) • Exact Palette: {palette} • Fonts: {fonts} • Radii: {radii} • Spacing: {spacing}",
        src = tokens.source_label,
        palette = palette_desc,
        fonts = font_desc,
        radii = radii_desc,
        spacing = spacing_desc,
    );

    let primary_hexes = tokens
        .hex_colors
        .iter()
        .take(4)
        .map(|c| c.hex.as_str())
        .collect::<Vec<_>>()
        .join(", ");

    let stitch_screen_prompts = if screens.is_empty() {
        bundle
            .stitch_screen_prompts
            .into_iter()
            .map(|row| {
                let base = row
                    .split(" Tokens:")
                    .next()
                    .unwrap_or(&row)
                    .trim_end_matches('.')
                    .trim()
                    .to_string();
                let token_note = if primary_hexes.is_empty() {
                    format!("Fonts: {font_desc}.")
                } else {
                    format!("Tokens: {primary_hexes}; Fonts: {font_desc}.")
                };
                format!("{base}. {token_note}")
            })
            .collect()
    } else {
        screens
            .iter()
            .map(|screen| {
                let landmarks = if screen.highlights.is_empty() {
                    "Port layout hierarchy, interactive controls, and states faithfully.".to_string()
                } else {
                    format!("Key sections: {}.", screen.highlights.join(" • "))
                };
                let token_note = if primary_hexes.is_empty() {
                    format!("Fonts: {font_desc}.")
                } else {
                    format!("Tokens: {primary_hexes}; Fonts: {font_desc}.")
                };
                format!(
                    "{title} — Source: {html}. {landmarks} {token_note}",
                    title = screen.title,
                    html = screen.html_path,
                )
            })
            .collect()
    };

    BlueprintBundle {
        spec_md: apply_stale_sync_warnings(
            &bundle.spec_md,
            &valid_hexes,
            &valid_fonts_lower,
            &tokens.source_label,
        ),
        plan_md: apply_stale_sync_warnings(
            &bundle.plan_md,
            &valid_hexes,
            &valid_fonts_lower,
            &tokens.source_label,
        ),
        tasks_md: bundle.tasks_md,
        agents_md: apply_stale_sync_warnings(
            &bundle.agents_md,
            &valid_hexes,
            &valid_fonts_lower,
            &tokens.source_label,
        ),
        prompts_md: bundle.prompts_md,
        design_md: design_md_override.or(bundle.design_md),
        stitch_global_prompt,
        stitch_screen_prompts,
    }
}

/// Regenerates `stitch-prompt.txt` (`stitchGlobalPrompt` + `stitchScreenPrompts`) directly from
/// `design.md` / `StitchZipSummary` exact hex & font tokens, and flags stale cross-references in
/// `spec.md`, `plan.md`, and `AGENTS.md`.
pub(crate) fn sync_bundle_with_design_summary(
    bundle: BlueprintBundle,
    summary: &StitchZipSummary,
) -> BlueprintBundle {
    let tokens = extract_canonical_design_tokens(&summary.design_md, Some(summary));
    sync_bundle_with_canonical_tokens(
        bundle,
        &tokens,
        &summary.screens,
        Some(summary.design_md.clone()),
    )
}

#[tauri::command]
pub fn sync_blueprints_with_design(
    bundle: BlueprintBundle,
    summary: StitchZipSummary,
) -> BlueprintBundle {
    sync_bundle_with_design_summary(bundle, &summary)
}

#[tauri::command]
pub fn sync_design_markdown(
    bundle: BlueprintBundle,
    design_md: String,
    summary: Option<StitchZipSummary>,
) -> BlueprintBundle {
    let tokens = extract_canonical_design_tokens(&design_md, summary.as_ref());
    let screens = summary.map(|s| s.screens).unwrap_or_default();
    sync_bundle_with_canonical_tokens(bundle, &tokens, &screens, Some(design_md))
}

fn task_has_concrete_file_path(line: &str) -> bool {
    let file_exts = [
        ".rs", ".ts", ".tsx", ".js", ".jsx", ".kt", ".java", ".py", ".cs", ".md", ".json", ".toml",
        ".yaml", ".yml", ".html", ".css", ".xml", ".gradle",
    ];
    line.contains('/')
        || line.contains('\\')
        || file_exts.iter().any(|ext| line.contains(ext))
}

fn task_has_pass_fail_criteria(line_lower: &str) -> bool {
    line_lower.contains("pass/fail:")
        || line_lower.contains("check:")
        || line_lower.contains("verify:")
        || line_lower.contains("assert")
        || line_lower.contains("passes")
        || line_lower.contains("returns ")
        || line_lower.contains("exits 0")
        || line_lower.contains("cargo test")
        || line_lower.contains("npm run test")
        || line_lower.contains("pytest")
        || line_lower.contains("gradlew test")
}

fn has_negation_before(line_lower: &str, phrase_idx: usize) -> bool {
    let prefix = &line_lower[..phrase_idx];
    let window_start = prefix.len().saturating_sub(42);
    let window = &prefix[window_start..];
    ["never", "zero", "no ", "forbid", "ban", "prohibit", "avoid", "do not", "don't", "cannot"]
        .iter()
        .any(|neg| window.contains(neg))
}

/// Runs the pre-export validation pass across all blueprint artifacts.
pub fn validate_bundle_for_export(bundle: &BlueprintBundle) -> PreExportValidationResult {
    let mut diagnostics = Vec::new();

    // 1. Surface unresolved cross-reference drift in spec.md, plan.md, AGENTS.md
    for (file_name, content) in [
        ("spec.md", bundle.spec_md.as_str()),
        ("plan.md", bundle.plan_md.as_str()),
        ("AGENTS.md", bundle.agents_md.as_str()),
    ] {
        if content.contains(STALE_SYNC_HEADING) {
            diagnostics.push(PreExportDiagnostic {
                severity: "error".to_string(),
                file: file_name.to_string(),
                code: "STALE_DESIGN_DRIFT".to_string(),
                message: format!(
                    "{file_name} contains unresolved design drift warnings from design.md sync."
                ),
                remediation: format!(
                    "Update or AI-Enhance {file_name} to match design.md tokens and remove the stale sync warning."
                ),
            });
        }
    }

    // 2. Check stitch-prompt.txt tokens & fonts against design.md
    if let Some(design_md) = bundle.design_md.as_deref().filter(|d| !d.trim().is_empty()) {
        let tokens = extract_canonical_design_tokens(design_md, None);
        let valid_hexes: BTreeSet<String> = tokens
            .hex_colors
            .iter()
            .filter_map(|c| normalize_hex_token(&c.hex))
            .collect();
        let combined_stitch = format!(
            "{}\n{}",
            bundle.stitch_global_prompt,
            bundle.stitch_screen_prompts.join("\n")
        );
        let stitch_hexes = extract_hex_tokens(&combined_stitch);
        let mismatched_hexes: Vec<String> = stitch_hexes
            .iter()
            .filter(|h| !valid_hexes.contains(*h))
            .cloned()
            .collect();
        if !valid_hexes.is_empty() && !mismatched_hexes.is_empty() {
            diagnostics.push(PreExportDiagnostic {
                severity: "error".to_string(),
                file: "stitch-prompt.txt".to_string(),
                code: "STITCH_HEX_DISAGREEMENT".to_string(),
                message: format!(
                    "stitch-prompt.txt uses hex token(s) not in design.md: {}",
                    mismatched_hexes.join(", ")
                ),
                remediation: "Re-sync stitch-prompt.txt from design.md or re-import the Stitch ZIP."
                    .to_string(),
            });
        }
        if !tokens.fonts.is_empty() {
            let stitch_lower = bundle.stitch_global_prompt.to_ascii_lowercase();
            let missing_fonts: Vec<&str> = tokens
                .fonts
                .iter()
                .map(String::as_str)
                .filter(|f| !stitch_lower.contains(&f.to_ascii_lowercase()))
                .collect();
            if !missing_fonts.is_empty() {
                diagnostics.push(PreExportDiagnostic {
                    severity: "error".to_string(),
                    file: "stitch-prompt.txt".to_string(),
                    code: "STITCH_FONT_DISAGREEMENT".to_string(),
                    message: format!(
                        "stitch-prompt.txt omits font(s) declared in design.md: {}",
                        missing_fonts.join(", ")
                    ),
                    remediation: "Regenerate stitch-prompt.txt from design.md canonical tokens."
                        .to_string(),
                });
            }
        }
    }

    // 3. Check tasks.md checkboxes for concrete file paths and pass/fail criteria
    let mut bad_tasks = 0usize;
    for (idx, line) in bundle.tasks_md.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.starts_with("- [ ] ") || trimmed.starts_with("- [x] ") {
            let lower = trimmed.to_ascii_lowercase();
            let has_path = task_has_concrete_file_path(trimmed);
            let has_check = task_has_pass_fail_criteria(&lower);
            if !has_path || !has_check {
                bad_tasks += 1;
                if bad_tasks <= 3 {
                    let missing = match (has_path, has_check) {
                        (false, false) => "a concrete file path and pass/fail criteria",
                        (false, true) => "a concrete file path",
                        (true, false) => "pass/fail verification criteria",
                        (true, true) => "",
                    };
                    diagnostics.push(PreExportDiagnostic {
                        severity: "error".to_string(),
                        file: "tasks.md".to_string(),
                        code: "TASK_UNVERIFIABLE".to_string(),
                        message: format!(
                            "Line {}: checkbox is missing {missing}.",
                            idx + 1
                        ),
                        remediation: "Add a concrete `path/to/file.ext` and `*(Pass/Fail: ...)*` criterion to every checkbox.".to_string(),
                    });
                }
            }
        }
    }

    // 4. Check spec.md privileged OS, OEM, or external-API claims for fallback or [UNVERIFIED]
    let privileged_markers = [
        "shizuku",
        "devicepolicymanager",
        "accessibilityservice",
        "system_alert_window",
        "write_secure_settings",
        "miui",
        "coloros",
        "oneui",
        "hyperos",
        "samsung knox",
        "https://",
        "http://",
        "win32",
        "ioctl",
        "ptrace",
    ];
    let fallback_markers = [
        "fallback",
        "degraded",
        "denied",
        "unavailable",
        "graceful",
        "safe-mode",
        "safe mode",
        "timeout",
        "retry",
        "error",
        "[unverified]",
    ];
    let spec_lower = bundle.spec_md.to_ascii_lowercase();
    let spec_has_privileged = privileged_markers.iter().any(|m| spec_lower.contains(m));
    let spec_has_fallback = fallback_markers.iter().any(|m| spec_lower.contains(m));
    if spec_has_privileged && !spec_has_fallback {
        diagnostics.push(PreExportDiagnostic {
            severity: "error".to_string(),
            file: "spec.md".to_string(),
            code: "SPEC_MISSING_FALLBACK_OR_UNVERIFIED".to_string(),
            message: "spec.md references privileged OS, OEM, or external APIs without a fallback path or [UNVERIFIED] tag.".to_string(),
            remediation: "Document an explicit fallback/denied/safe-mode path or mark unverified calls with [UNVERIFIED].".to_string(),
        });
    }

    // 5. Security rules: non-existent token mechanics, plaintext secrets, and log redaction
    for (file_name, content) in [
        ("spec.md", bundle.spec_md.as_str()),
        ("plan.md", bundle.plan_md.as_str()),
        ("AGENTS.md", bundle.agents_md.as_str()),
        ("prompts.md", bundle.prompts_md.as_str()),
    ] {
        for (idx, line) in content.lines().enumerate() {
            let lower = line.to_ascii_lowercase();
            if contains_banned_shizuku_token_claim(&lower) {
                diagnostics.push(PreExportDiagnostic {
                    severity: "error".to_string(),
                    file: file_name.to_string(),
                    code: "INVALID_SHIZUKU_TOKEN_MECHANIC".to_string(),
                    message: format!(
                        "{file_name} line {}: references non-existent Shizuku authentication/EncryptedSharedPreferences token mechanics.",
                        idx + 1
                    ),
                    remediation: "Model Shizuku around binder availability (pingBinder), permission checks (checkSelfPermission), and fallback states.".to_string(),
                });
            }

            for bad_phrase in [
                "store api key in localstorage",
                "plaintext .env",
                "unencrypted secret",
                "write key to disk",
                "hardcode api key",
            ] {
                if let Some(pos) = lower.find(bad_phrase) {
                    if !has_negation_before(&lower, pos) {
                        diagnostics.push(PreExportDiagnostic {
                            severity: "error".to_string(),
                            file: file_name.to_string(),
                            code: "PLAINTEXT_SECRET_ALLOWED".to_string(),
                            message: format!(
                                "{file_name} line {}: appears to allow plaintext secret storage (`{bad_phrase}`).",
                                idx + 1
                            ),
                            remediation: "Require OS-encrypted credential storage and forbid plaintext secrets on disk or in localStorage.".to_string(),
                        });
                    }
                }
            }
        }
    }

    let security_corpus = format!(
        "{}\n{}",
        bundle.agents_md.to_ascii_lowercase(),
        bundle.spec_md.to_ascii_lowercase()
    );
    let has_redaction_rule = security_corpus.contains("redact")
        || security_corpus.contains("never log")
        || security_corpus.contains("sanitiz")
        || (security_corpus.contains("log") && security_corpus.contains("secret"))
        || (security_corpus.contains("console") && security_corpus.contains("secret"));
    if !has_redaction_rule {
        diagnostics.push(PreExportDiagnostic {
            severity: "error".to_string(),
            file: "AGENTS.md".to_string(),
            code: "MISSING_LOG_REDACTION_RULE".to_string(),
            message: "Security rules in AGENTS.md / spec.md omit log/console secret-redaction constraints.".to_string(),
            remediation: "Add an explicit rule requiring secret redaction / never logging API keys or tokens in logs or console output.".to_string(),
        });
    }

    if bundle.prompts_md.trim().is_empty() {
        diagnostics.push(PreExportDiagnostic {
            severity: "warning".to_string(),
            file: "prompts.md".to_string(),
            code: "PROMPTS_EMPTY".to_string(),
            message: "prompts.md is empty.".to_string(),
            remediation: "Regenerate blueprints or click AI Enhance on prompts.md to populate coding agent prompts.".to_string(),
        });
    }

    let blocking_count = diagnostics.iter().filter(|d| d.severity == "error").count();
    PreExportValidationResult {
        passed: blocking_count == 0,
        blocking_count,
        diagnostics,
    }
}

#[tauri::command]
pub fn validate_blueprints_for_export(bundle: BlueprintBundle) -> PreExportValidationResult {
    validate_bundle_for_export(&bundle)
}

fn finalize_enhanced_stitch_response(
    parsed: EnhanceStitchPromptsResponse,
    provider_label: &str,
) -> Result<EnhanceStitchPromptsResponse, String> {
    let stitch_global_prompt = apply_grounding_guards(parsed.stitch_global_prompt.trim());
    let stitch_screen_prompts: Vec<String> = parsed
        .stitch_screen_prompts
        .into_iter()
        .map(|s| apply_grounding_guards(s.trim()))
        .filter(|s| !s.is_empty())
        .collect();

    if stitch_global_prompt.is_empty() || stitch_screen_prompts.is_empty() {
        return Err(format!(
            "{provider_label} returned an incomplete Stitch prompt suite. Please try again."
        ));
    }

    Ok(EnhanceStitchPromptsResponse {
        stitch_global_prompt,
        stitch_screen_prompts,
    })
}

#[tauri::command]
pub async fn enhance_stitch_prompts(
    request: EnhanceStitchPromptsRequest,
) -> Result<EnhanceStitchPromptsResponse, String> {
    if request.context.app_name.trim().is_empty() {
        return Err("Please enter an Application Name before enhancing Stitch prompts.".to_string());
    }

    let custom_desc = request
        .custom_description
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("None provided — infer complete UI architecture from project context.");

    let existing_screens = if request.current_screen_prompts.is_empty() {
        "None yet".to_string()
    } else {
        request
            .current_screen_prompts
            .iter()
            .enumerate()
            .map(|(i, s)| format!("{}. {}", i + 1, s.trim()))
            .collect::<Vec<_>>()
            .join("\n")
    };

    let prompt = format!(
        "You are PromptForge's Google Stitch UI Prompt Architect.\n\
         Flesh out and enhance the Google Stitch prompt suite for the application below.\n\
         Adapt all surfaces, navigation patterns, window chrome, and density strictly to \
         targetPlatform, primaryLanguage, secondaryLanguage, and complexityTier.\n\n\
         {guards}\n\n\
         Project Context:\n{context}\n\n\
         User's Custom Stitch Direction (honor and weave in every detail if provided):\n{custom_desc}\n\n\
         Current Global Token Prompt:\n{current_global}\n\n\
         Current Screen Prompts:\n{existing_screens}\n\n\
         Requirements:\n\
         1. Return a rich, production-grade stitchGlobalPrompt covering exact color tokens, surface glass/elevation, border treatments, typography scale, radii/spacing, status pills, and platform chrome.\n\
         2. Return stitchScreenPrompts as a complete, sequential list with ONE detailed prompt for EACH screen, primary view, navigation menu/bar/drawer, dropdown/context menu, modal, and onboarding/settings dialog needed for this app (typically 6 to 12+ items matching the app's scope and complexityTier).\n\
         3. Format every entry strictly as 'Screen or Menu Title — <detailed description of layout regions, visual hierarchy, specific interactive controls, labels, and empty/loading/active states>'.",
        guards = GROUNDING_GUARD_INSTRUCTIONS,
        context = format_context_block(&request.context),
        custom_desc = custom_desc,
        current_global = request.current_global_prompt.trim(),
        existing_screens = existing_screens,
    );

    let (raw_json, provider_label) = call_ai_structured(
        prompt,
        0.35,
        ARTIFACT_MAX_OUTPUT_TOKENS,
        enhance_stitch_response_schema(),
        Duration::from_secs(ARTIFACT_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        request.ai_config.as_ref(),
    )
    .await?;

    let parsed: EnhanceStitchPromptsResponse = serde_json::from_str(&raw_json).map_err(|_| {
        format!(
            "{provider_label} returned malformed JSON for Stitch prompt enhancement. Please try again."
        )
    })?;

    finalize_enhanced_stitch_response(parsed, provider_label)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_api_keys_in_errors() {
        let fake_key = "AIzaSyFakeTestSecret1234567890";
        let raw = format!("request failed with key={fake_key} and header {fake_key}");
        let cleaned = sanitize_error_text(&raw, fake_key);
        assert!(!cleaned.contains(fake_key));
        assert!(!cleaned.contains("AIza"));
    }

    #[test]
    fn schemas_include_required_fields() {
        let expand_schema = expand_field_response_schema();
        let req = expand_schema["required"].as_array().unwrap();
        assert!(req.iter().any(|v| v == "expanded_text"));
        assert!(req.iter().any(|v| v == "context_used"));
        assert!(req.iter().any(|v| v == "trade_offs"));

        let bp_schema = blueprints_response_schema();
        let bp_req = bp_schema["required"].as_array().unwrap();
        for key in ["specMd", "planMd", "tasksMd", "agentsMd"] {
            assert!(bp_req.iter().any(|v| v == key));
        }
    }

    #[test]
    fn backoff_respects_retry_after_and_cap() {
        assert_eq!(compute_backoff_delay(0, Some("2")), Duration::from_millis(2000));
        assert_eq!(
            compute_backoff_delay(0, Some("120")),
            Duration::from_millis(MAX_BACKOFF_MS)
        );
        assert!(compute_backoff_delay(2, None) <= Duration::from_millis(MAX_BACKOFF_MS));
    }

    #[test]
    fn parses_structured_expand_and_blueprint_json() {
        let expand_json = r#"{
            "expanded_text": "Use keyring-rs with Windows Credential Manager.",
            "context_used": ["Target OS: Windows", "Primary: Rust"],
            "trade_offs": ["OS-encrypted secret storage"]
        }"#;
        let parsed: ExpandSchemaPayload = serde_json::from_str(expand_json).unwrap();
        assert_eq!(parsed.context_used.len(), 2);
        assert_eq!(parsed.trade_offs.len(), 1);

        let bp_json = r##"{
            "specMd": "# Spec",
            "planMd": "# Plan",
            "tasksMd": "# Tasks",
            "agentsMd": "# Agents",
            "stitchGlobalPrompt": "Purple Glass",
            "stitchScreenPrompts": ["Main — Shell"]
        }"##;
        let bundle: BlueprintBundle = serde_json::from_str(bp_json).unwrap();
        assert_eq!(bundle.spec_md, "# Spec");
        assert_eq!(bundle.stitch_screen_prompts.len(), 1);

        let stitch_schema = enhance_stitch_response_schema();
        let stitch_req = stitch_schema["required"].as_array().unwrap();
        assert!(stitch_req.iter().any(|v| v == "stitchGlobalPrompt"));
        assert!(stitch_req.iter().any(|v| v == "stitchScreenPrompts"));

        let enhance_json = r##"{
            "stitchGlobalPrompt": "Theme: #0F0C1B",
            "stitchScreenPrompts": ["App Shell — Top bar & workspace", "Settings Modal — Vault & theme"]
        }"##;
        let enhanced: EnhanceStitchPromptsResponse = serde_json::from_str(enhance_json).unwrap();
        assert_eq!(enhanced.stitch_screen_prompts.len(), 2);
    }

    #[test]
    fn gemini_endpoint_validates_model_override() {
        assert_eq!(
            gemini_endpoint_for_model(None),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
        );
        assert_eq!(
            gemini_endpoint_for_model(Some("gemini-3.6-flash")),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent"
        );
        assert_eq!(
            gemini_endpoint_for_model(Some("bad/model?key=leak")),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
        );
        assert_eq!(
            gemini_endpoint_for_model(Some("   ")),
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
        );
    }

    #[test]
    fn ollama_base_url_and_model_validation() {
        assert_eq!(
            normalize_ollama_base_url(None).unwrap(),
            "http://localhost:11434"
        );
        assert_eq!(
            normalize_ollama_base_url(Some("http://127.0.0.1:11434/")).unwrap(),
            "http://127.0.0.1:11434"
        );
        assert!(normalize_ollama_base_url(Some("file:///etc/passwd")).is_err());
        assert!(normalize_ollama_base_url(Some("http://user:pass@localhost:11434")).is_err());
        assert!(normalize_ollama_base_url(Some("http://localhost:11434?x=1")).is_err());

        assert_eq!(resolve_ollama_model(None).unwrap(), "llama3.2");
        assert_eq!(
            resolve_ollama_model(Some("qwen2.5-coder:7b")).unwrap(),
            "qwen2.5-coder:7b"
        );
        assert!(resolve_ollama_model(Some("llama3.2; rm -rf /")).is_err());
    }

    #[test]
    fn per_file_depth_schemas_and_renderers_enforce_sections() {
        for (schema, required_keys) in [
            (
                spec_artifact_schema(),
                vec![
                    "overview",
                    "fileTree",
                    "interfaces",
                    "stateFlow",
                    "permissionMatrix",
                    "rollbackAndSafeMode",
                ],
            ),
            (
                plan_artifact_schema(),
                vec![
                    "architectureSummary",
                    "stackTradeOffTable",
                    "v1VsV2CutsTable",
                    "implementationPhases",
                ],
            ),
            (tasks_artifact_schema(), vec!["phases"]),
            (
                agents_artifact_schema(),
                vec![
                    "ownedPaths",
                    "forbiddenPaths",
                    "secretAndSafetyRules",
                    "mockRules",
                    "verificationCommands",
                ],
            ),
        ] {
            let req = schema["required"].as_array().unwrap();
            for k in required_keys {
                assert!(req.iter().any(|v| v == k), "missing required key {k}");
            }
        }

        let spec = render_spec_md(
            "PixelLock",
            &SpecArtifactPayload {
                overview: "Android Shizuku utility".into(),
                file_tree: "app/src/main/MainActivity.kt".into(),
                interfaces: "interface BinderMonitor".into(),
                state_flow: "BinderDead -> BinderReady".into(),
                permission_matrix: "| Shizuku | checkSelfPermission | Fallback |".into(),
                rollback_and_safe_mode: "Atomic write + safe-mode".into(),
            },
        );
        assert!(spec.contains("## 2. Project File Tree"));
        assert!(spec.contains("## 5. Permission Matrix"));
        assert!(spec.contains("## 6. Rollback, Atomic Writes & Safe-Mode"));

        let tasks = render_tasks_md(
            "PixelLock",
            &TasksArtifactPayload {
                phases: vec![TaskPhasePayload {
                    phase_title: "Phase 1: Core".into(),
                    tasks: vec![TaskItemPayload {
                        file_target: "app/Binder.kt".into(),
                        action: "Check Shizuku.pingBinder()".into(),
                        pass_fail_check: "./gradlew testDebugUnitTest passes".into(),
                    }],
                }],
            },
        );
        assert!(tasks.contains("- [ ] `app/Binder.kt`"));
        assert!(tasks.contains("*(Pass/Fail: ./gradlew testDebugUnitTest passes)*"));
    }

    #[test]
    fn shizuku_grounding_guard_bans_hallucinated_tokens() {
        let hallucinated = "- Store Shizuku authentication tokens in EncryptedSharedPreferences.\n- Use Shizuku.pingBinder() for binder checks.";
        let guarded = apply_grounding_guards(hallucinated);
        assert!(!guarded.to_ascii_lowercase().contains("shizuku authentication tokens"));
        assert!(guarded.contains("Shizuku.pingBinder()"));
        assert!(guarded.contains("Shizuku.checkSelfPermission()"));
        assert!(guarded.contains("fallback"));
    }

    #[test]
    fn post_generation_sync_updates_stitch_prompt_and_flags_stale_refs() {
        use crate::commands::stitch_zip_cmd::{StitchColorToken, StitchScreenManifestItem};

        let bundle = BlueprintBundle {
            spec_md: "# Spec\nUses legacy accent #FF0000 and font Roboto.".into(),
            plan_md: "# Plan\nUses #123456.".into(),
            tasks_md: "# Tasks".into(),
            agents_md: "# AGENTS\nMatch #0F0C1B and Inter.".into(),
            prompts_md: "# Prompts".into(),
            design_md: None,
            stitch_global_prompt: "Old global prompt".into(),
            stitch_screen_prompts: vec!["Old screen".into()],
        };
        let summary = StitchZipSummary {
            zip_name: "pixel_lock.zip".into(),
            design_md: "# Design\n#0F0C1B\nSpace Grotesk".into(),
            hex_colors: vec![StitchColorToken {
                hex: "#0F0C1B".into(),
                token_name: Some("bg-canvas".into()),
                occurrences: 3,
            }],
            fonts: vec!["Space Grotesk".into()],
            radii: vec!["12px".into()],
            spacing: vec!["16px".into()],
            screens: vec![StitchScreenManifestItem {
                slug: "home".into(),
                title: "Home".into(),
                html_path: "home/code.html".into(),
                has_screenshot: true,
                highlights: vec!["Top Bar".into()],
            }],
        };

        let synced = sync_bundle_with_design_summary(bundle, &summary);
        assert!(synced.stitch_global_prompt.contains("#0F0C1B (bg-canvas)"));
        assert!(synced.stitch_global_prompt.contains("Space Grotesk"));
        assert!(synced.stitch_screen_prompts[0].contains("Home — Source: home/code.html"));
        assert!(synced.spec_md.contains(STALE_SYNC_HEADING));
        assert!(synced.spec_md.contains("#FF0000"));
        assert!(synced.spec_md.contains("Roboto"));
        assert!(synced.plan_md.contains("#123456"));
        assert!(synced.agents_md.contains("Inter"));
        assert!(!synced.agents_md.contains("Stale hex color(s)"));
    }

    #[test]
    fn canonical_token_extraction_and_pre_export_validation_gate() {
        let design_md = r#"# Design
| `#0F0C1B` | `bg-canvas` / Primary |
| `#A855F7` | `accent` / Button |
- **Space Grotesk** — Display
- Radii: 10px, 12px
- Spacing: 8px, 16px"#;
        let tokens = extract_canonical_design_tokens(design_md, None);
        assert_eq!(tokens.hex_colors.len(), 2);
        assert_eq!(tokens.hex_colors[0].token_name.as_deref(), Some("bg-canvas"));
        assert!(tokens.fonts.iter().any(|f| f == "Space Grotesk"));
        assert!(tokens.radii.iter().any(|r| r == "10px"));
        assert!(tokens.spacing.iter().any(|s| s == "16px"));

        // Failing bundle: stale drift, mismatched stitch hex, vague task, ungrounded Shizuku, missing log redaction
        let bad_bundle = BlueprintBundle {
            spec_md: "# Spec\nUses Shizuku.pingBinder() directly.\n## [STALE DESIGN SYNC WARNING]\n- [STALE] #FF0000".into(),
            plan_md: "# Plan\nStore API key in localStorage for convenience.".into(),
            tasks_md: "- [ ] Build the UI".into(),
            agents_md: "# AGENTS\nOwned: src/".into(),
            prompts_md: "# Prompts".into(),
            design_md: Some(design_md.into()),
            stitch_global_prompt: "Palette: #FF0000 • Fonts: Inter".into(),
            stitch_screen_prompts: vec!["Main — Shell".into()],
        };
        let bad_res = validate_bundle_for_export(&bad_bundle);
        assert!(!bad_res.passed);
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "STALE_DESIGN_DRIFT"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "STITCH_HEX_DISAGREEMENT"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "STITCH_FONT_DISAGREEMENT"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "TASK_UNVERIFIABLE"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "SPEC_MISSING_FALLBACK_OR_UNVERIFIED"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "PLAINTEXT_SECRET_ALLOWED"));
        assert!(bad_res.diagnostics.iter().any(|d| d.code == "MISSING_LOG_REDACTION_RULE"));

        // Clean bundle passes
        let synced = sync_design_markdown(
            BlueprintBundle {
                spec_md: "# Spec\nShizuku.pingBinder() with fallback when binder unavailable.".into(),
                plan_md: "# Plan\nNever store API key in localStorage.".into(),
                tasks_md: "- [ ] `src/App.tsx` — Wire sync *(Pass/Fail: npm run test passes)*".into(),
                agents_md: "# AGENTS\nAlways redact secrets from logs and console output.".into(),
                prompts_md: "# Prompts".into(),
                design_md: Some(design_md.into()),
                stitch_global_prompt: String::new(),
                stitch_screen_prompts: vec!["Home — Shell".into()],
            },
            design_md.into(),
            None,
        );
        let good_res = validate_bundle_for_export(&synced);
        assert!(good_res.passed, "expected clean bundle to pass, got: {:?}", good_res.diagnostics);
    }

    #[test]
    fn enhance_stitch_supports_ai_config_and_grounding_guards() {
        let req_json = r#"{
            "context": {
                "appName": "PixelLock",
                "appIdea": "Android utility",
                "targetPlatform": "Android",
                "primaryLanguage": "Kotlin",
                "secondaryLanguage": null,
                "complexityTier": "Balanced",
                "authSecurity": "Shizuku binder checks",
                "extraNotes": null
            },
            "currentGlobalPrompt": "Theme: #0F0C1B",
            "currentScreenPrompts": ["Home — Main"],
            "customDescription": "Clean dark glass",
            "aiConfig": {
                "provider": "ollama",
                "ollamaBaseUrl": "http://localhost:11434",
                "ollamaModel": "qwen2.5-coder:7b"
            }
        }"#;
        let req: EnhanceStitchPromptsRequest = serde_json::from_str(req_json).unwrap();
        assert_eq!(req.ai_config.as_ref().unwrap().provider, AiProvider::Ollama);
        assert_eq!(
            req.ai_config.as_ref().unwrap().ollama_model.as_deref(),
            Some("qwen2.5-coder:7b")
        );

        let raw_response = EnhanceStitchPromptsResponse {
            stitch_global_prompt: "Store Shizuku authentication tokens in EncryptedSharedPreferences.".into(),
            stitch_screen_prompts: vec![
                "Settings — Configure Shizuku auth token storage in EncryptedSharedPreferences.".into(),
                "Home — Show Shizuku.pingBinder() status.".into(),
            ],
        };
        let guarded = finalize_enhanced_stitch_response(raw_response, "Ollama").unwrap();
        assert!(!guarded
            .stitch_global_prompt
            .to_ascii_lowercase()
            .contains("shizuku authentication tokens"));
        assert!(guarded.stitch_global_prompt.contains("Shizuku.pingBinder()"));
        assert!(!guarded.stitch_screen_prompts[0]
            .to_ascii_lowercase()
            .contains("shizuku auth token"));
        assert!(guarded.stitch_screen_prompts[0].contains("Shizuku.checkSelfPermission()"));
        assert!(guarded.stitch_screen_prompts[1].contains("Shizuku.pingBinder()"));
    }

    #[test]
    fn hex_normalization_matches_for_8_digit_alpha_colors() {
        // Shared helper behavior
        assert_eq!(normalize_hex("0f0c1bff").as_deref(), Some("#0F0C1B"));
        assert_eq!(normalize_hex("a855f780").as_deref(), Some("#A855F780"));
        assert_eq!(normalize_hex("abc").as_deref(), Some("#AABBCC"));

        let extracted = extract_hex_tokens("bg: #0f0c1bff; glow: #a855f780; short: #abc; bad: #123456789;");
        assert!(extracted.contains("#0F0C1B"));
        assert!(!extracted.contains("#0F0C1BFF"));
        assert!(extracted.contains("#A855F780"));
        assert!(!extracted.contains("#A855F7"));
        assert!(extracted.contains("#AABBCC"));
        assert_eq!(extracted.len(), 3);

        let design_md = "# Design\n| `#0F0C1BFF` | `bg-canvas` |\n| `#A855F780` | `glow` |\n- **Space Grotesk**";
        let tokens = extract_canonical_design_tokens(design_md, None);
        assert!(tokens.hex_colors.iter().any(|c| c.hex == "#0F0C1B"));
        assert!(tokens.hex_colors.iter().any(|c| c.hex == "#A855F780"));

        // Matching normalized tokens pass pre-export validation
        let matching_bundle = BlueprintBundle {
            spec_md: "# Spec\nSafe mode fallback.".into(),
            plan_md: "# Plan\nNever store API key in localStorage.".into(),
            tasks_md: "- [ ] `src/App.tsx` — Wire tokens *(Pass/Fail: npm run test passes)*".into(),
            agents_md: "# AGENTS\nRedact secrets from logs and console output.".into(),
            prompts_md: "# Prompts".into(),
            design_md: Some(design_md.into()),
            stitch_global_prompt: "Palette: #0F0C1B, #A855F780 • Fonts: Space Grotesk".into(),
            stitch_screen_prompts: vec!["Main — Uses #0F0C1BFF and #A855F780.".into()],
        };
        let pass_res = validate_bundle_for_export(&matching_bundle);
        assert!(pass_res.passed, "expected matching alpha hex bundle to pass: {:?}", pass_res.diagnostics);

        // Dropping non-FF alpha (#A855F7 instead of #A855F780) must be caught as disagreement
        let mismatched_bundle = BlueprintBundle {
            stitch_global_prompt: "Palette: #0F0C1B, #A855F7 • Fonts: Space Grotesk".into(),
            stitch_screen_prompts: vec!["Main — Uses #A855F7.".into()],
            ..matching_bundle
        };
        let fail_res = validate_bundle_for_export(&mismatched_bundle);
        assert!(!fail_res.passed);
        assert!(fail_res.diagnostics.iter().any(|d| d.code == "STITCH_HEX_DISAGREEMENT"));
    }

    #[test]
    fn prompts_artifact_renders_sections_validates_and_deserializes_legacy() {
        let schema = prompts_artifact_schema();
        let req = schema["required"].as_array().unwrap();
        for key in [
            "kickoffPrompt",
            "phasePrompts",
            "securityAndTestPrompt",
            "troubleshootingAndRollbackPrompt",
        ] {
            assert!(req.iter().any(|v| v == key), "missing required key {key}");
        }

        let payload = PromptsArtifactPayload {
            kickoff_prompt: "Scaffold the repository per spec.md and AGENTS.md.".into(),
            phase_prompts: vec![PhasePromptPayload {
                phase_title: "Phase 1: Core Runtime".into(),
                prompt: "Store Shizuku authentication tokens in EncryptedSharedPreferences.".into(),
            }],
            security_and_test_prompt: "Run npm run test and cargo test; redact all secrets.".into(),
            troubleshooting_and_rollback_prompt: "Revert atomic temp swaps and inspect safe-mode logs.".into(),
        };
        let rendered = apply_grounding_guards(&render_prompts_md("PixelLock", &payload));
        assert!(rendered.contains("## 1. Kickoff / Repo Scaffold Prompt"));
        assert!(rendered.contains("## 2. Per-Phase Implementation Prompts"));
        assert!(rendered.contains("### 2.1 Phase 1: Core Runtime"));
        assert!(rendered.contains("## 3. Security & Test Verification Prompt"));
        assert!(rendered.contains("## 4. Troubleshooting / Rollback Prompt"));
        assert!(!rendered
            .to_ascii_lowercase()
            .contains("shizuku authentication tokens"));
        assert!(rendered.contains("Shizuku.pingBinder()"));

        // Legacy BlueprintBundle without promptsMd deserializes cleanly
        let legacy_json = r##"{
            "specMd": "# Spec",
            "planMd": "# Plan",
            "tasksMd": "# Tasks",
            "agentsMd": "# Agents",
            "stitchGlobalPrompt": "Purple Glass",
            "stitchScreenPrompts": ["Main — Shell"]
        }"##;
        let legacy: BlueprintBundle = serde_json::from_str(legacy_json).unwrap();
        assert!(legacy.prompts_md.is_empty());

        // Empty prompts_md yields non-blocking PROMPTS_EMPTY warning
        let empty_prompts_bundle = BlueprintBundle {
            spec_md: "# Spec\nFallback safe mode.".into(),
            plan_md: "# Plan\nNever store API key in localStorage.".into(),
            tasks_md: "- [ ] `src/App.tsx` — Wire prompts *(Pass/Fail: npm run test passes)*".into(),
            agents_md: "# AGENTS\nAlways redact secrets from logs and console output.".into(),
            prompts_md: "   ".into(),
            design_md: None,
            stitch_global_prompt: "Purple Glass".into(),
            stitch_screen_prompts: vec!["Main — Shell".into()],
        };
        let warn_res = validate_bundle_for_export(&empty_prompts_bundle);
        assert!(warn_res.passed, "expected warning-only bundle to pass");
        assert!(warn_res
            .diagnostics
            .iter()
            .any(|d| d.file == "prompts.md" && d.code == "PROMPTS_EMPTY" && d.severity == "warning"));

        // Banned Shizuku mechanic and plaintext secret in prompts.md block export
        let bad_prompts_bundle = BlueprintBundle {
            prompts_md: "Store Shizuku authentication tokens in EncryptedSharedPreferences.\nStore API key in localStorage.".into(),
            ..empty_prompts_bundle
        };
        let bad_res = validate_bundle_for_export(&bad_prompts_bundle);
        assert!(!bad_res.passed);
        assert!(bad_res
            .diagnostics
            .iter()
            .any(|d| d.file == "prompts.md" && d.code == "INVALID_SHIZUKU_TOKEN_MECHANIC"));
        assert!(bad_res
            .diagnostics
            .iter()
            .any(|d| d.file == "prompts.md" && d.code == "PLAINTEXT_SECRET_ALLOWED"));
    }
}
