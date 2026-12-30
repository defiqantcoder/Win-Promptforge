use std::sync::OnceLock;
use std::time::Duration;

use reqwest::{Client, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::commands::keyring_cmd::load_api_key_internal;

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
const CLIENT_TIMEOUT_SECS: u64 = 75;
const EXPAND_REQUEST_TIMEOUT_SECS: u64 = 35;
const BLUEPRINTS_REQUEST_TIMEOUT_SECS: u64 = 65;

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlueprintBundle {
    pub spec_md: String,
    pub plan_md: String,
    pub tasks_md: String,
    pub agents_md: String,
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

fn blueprints_response_schema() -> Value {
    json!({
        "type": "OBJECT",
        "properties": {
            "specMd": {
                "type": "STRING",
                "description": "Complete spec.md technical specification adapted to targetPlatform and complexityTier."
            },
            "planMd": {
                "type": "STRING",
                "description": "Complete plan.md implementation plan including a Markdown stack Pros/Cons trade-off table."
            },
            "tasksMd": {
                "type": "STRING",
                "description": "Complete tasks.md phased execution checklist using Markdown checkboxes."
            },
            "agentsMd": {
                "type": "STRING",
                "description": "Complete AGENTS.md coding-agent rules, security boundaries, and verification commands."
            },
            "stitchGlobalPrompt": {
                "type": "STRING",
                "description": "Comprehensive Global Aesthetic Token Prompt for Google Stitch specifying exact hex palette, surface glass/elevation, borders, typography scale, spacing/radius rules, iconography, and platform chrome."
            },
            "stitchScreenPrompts": {
                "type": "ARRAY",
                "items": { "type": "STRING" },
                "description": "Thorough sequential per-screen and per-menu UI prompts for Google Stitch — one detailed prompt for EACH screen, view, navigation menu, modal, drawer, and dialog needed for the app, formatted as 'Screen or Menu Title — Detailed layout, hierarchy, interactive controls, and states'."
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

async fn call_gemini_structured(
    prompt: String,
    temperature: f32,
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
            "temperature": temperature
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
                response_schema,
                ollama_timeout,
                cfg.ollama_base_url.as_deref(),
                cfg.ollama_model.as_deref(),
            )
            .await?;
            return Ok((text, "Ollama"));
        }
    }
    let text = call_gemini_structured(prompt, temperature, response_schema, gemini_timeout).await?;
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
    } else {
        ""
    };

    let prompt = format!(
        "You are PromptForge, a concise software architecture assistant.\n\
         Given the full project context below, expand or improve ONLY the requested field.\n\
         Adapt your suggestion specifically to targetPlatform, primaryLanguage, secondaryLanguage, and complexityTier.{extra_instruction}\n\n\
         {context}\n\n\
         Target Field: {field_name}\n\
         Current Value: {current}\n\n\
         Return strict JSON with:\n\
         - expanded_text: concrete improved text for this field\n\
         - context_used: short labels of the project context applied\n\
         - trade_offs: 1 to 3 concise trade-off notes for this recommendation",
        extra_instruction = extra_instruction,
        context = format_context_block(&request.context),
        field_name = field_name,
        current = request.current_value.trim(),
    );

    let (raw_json, provider_label) = call_ai_structured(
        prompt,
        0.35,
        expand_field_response_schema(),
        Duration::from_secs(EXPAND_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_EXPAND_TIMEOUT_SECS),
        request.ai_config.as_ref(),
    )
    .await?;

    let parsed: ExpandSchemaPayload = serde_json::from_str(&raw_json).map_err(|_| {
        format!("{provider_label} returned malformed JSON for field expansion. Please try again.")
    })?;

    let expanded_text = parsed.expanded_text.trim().to_string();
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

#[tauri::command]
pub async fn generate_blueprints(
    context: ProjectContext,
    #[allow(non_snake_case)] ai_config: Option<AiProviderConfig>,
) -> Result<BlueprintBundle, String> {
    if context.app_name.trim().is_empty() {
        return Err("Please enter an Application Name before generating blueprints.".to_string());
    }

    let prompt = format!(
        "You are PromptForge, a principal software architect and UI systems designer.\n\
         Generate a complete, cohesive AI-ready blueprint suite tailored strictly to \
         targetPlatform, primaryLanguage, secondaryLanguage, and complexityTier.\n\
         Include a concise stack Pros/Cons trade-off table inside planMd, platform-adapted \
         storage/auth/IPC/packaging rules in specMd and AGENTS.md, and actionable phases in tasksMd.\n\
         For stitchGlobalPrompt, write a detailed Global Aesthetic Token Prompt (palette hexes, surfaces, blur/borders, typography, radii/spacing, and platform chrome).\n\
         For stitchScreenPrompts, generate a thorough list of detailed Google Stitch UI prompts — ONE for EACH screen, view, navigation menu, context/action menu, modal, and settings/onboarding dialog needed to build this specific app (typically 6 to 12 items depending on complexityTier). Format each item as 'Screen or Menu Title — Detailed layout regions, visual hierarchy, controls, and interactive states'.\n\n\
         {context}",
        context = format_context_block(&context),
    );

    let (raw_json, provider_label) = call_ai_structured(
        prompt,
        0.3,
        blueprints_response_schema(),
        Duration::from_secs(BLUEPRINTS_REQUEST_TIMEOUT_SECS),
        Duration::from_secs(OLLAMA_BLUEPRINTS_TIMEOUT_SECS),
        ai_config.as_ref(),
    )
    .await?;

    let bundle: BlueprintBundle = serde_json::from_str(&raw_json).map_err(|_| {
        format!(
            "{provider_label} returned malformed blueprint JSON. Try regenerating with a clearer prompt."
        )
    })?;

    if bundle.spec_md.trim().is_empty()
        || bundle.plan_md.trim().is_empty()
        || bundle.tasks_md.trim().is_empty()
        || bundle.agents_md.trim().is_empty()
    {
        return Err(format!(
            "{provider_label} returned an incomplete blueprint suite. Please try again."
        ));
    }

    Ok(bundle)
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
         Project Context:\n{context}\n\n\
         User's Custom Stitch Direction (honor and weave in every detail if provided):\n{custom_desc}\n\n\
         Current Global Token Prompt:\n{current_global}\n\n\
         Current Screen Prompts:\n{existing_screens}\n\n\
         Requirements:\n\
         1. Return a rich, production-grade stitchGlobalPrompt covering exact color tokens, surface glass/elevation, border treatments, typography scale, radii/spacing, status pills, and platform chrome.\n\
         2. Return stitchScreenPrompts as a complete, sequential list with ONE detailed prompt for EACH screen, primary view, navigation menu/bar/drawer, dropdown/context menu, modal, and onboarding/settings dialog needed for this app (typically 6 to 12+ items matching the app's scope and complexityTier).\n\
         3. Format every entry strictly as 'Screen or Menu Title — <detailed description of layout regions, visual hierarchy, specific interactive controls, labels, and empty/loading/active states>'.",
        context = format_context_block(&request.context),
        custom_desc = custom_desc,
        current_global = request.current_global_prompt.trim(),
        existing_screens = existing_screens,
    );

    let raw_json = call_gemini_structured(
        prompt,
        0.35,
        enhance_stitch_response_schema(),
        Duration::from_secs(BLUEPRINTS_REQUEST_TIMEOUT_SECS),
    )
    .await?;

    let parsed: EnhanceStitchPromptsResponse = serde_json::from_str(&raw_json).map_err(|_| {
        "Gemini returned malformed JSON for Stitch prompt enhancement. Please try again."
            .to_string()
    })?;

    let stitch_global_prompt = parsed.stitch_global_prompt.trim().to_string();
    let stitch_screen_prompts: Vec<String> = parsed
        .stitch_screen_prompts
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    if stitch_global_prompt.is_empty() || stitch_screen_prompts.is_empty() {
        return Err("Gemini returned an incomplete Stitch prompt suite. Please try again.".to_string());
    }

    Ok(EnhanceStitchPromptsResponse {
        stitch_global_prompt,
        stitch_screen_prompts,
    })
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
}
