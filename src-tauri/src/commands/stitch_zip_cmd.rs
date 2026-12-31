use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::io::{Cursor, Read};
use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use zip::ZipArchive;

/// Maximum compressed ZIP archive size read into memory (48 MB) for 8GB RAM laptops.
const MAX_ZIP_BYTES: u64 = 48 * 1024 * 1024;
/// Maximum base64 payload length accepted over IPC before decoding (~64 MB text).
const MAX_BASE64_LEN: usize = ((MAX_ZIP_BYTES as usize) / 3) * 4 + 4096;
/// Maximum total entries permitted in a Stitch ZIP directory table.
const MAX_ARCHIVE_ENTRIES: usize = 512;
/// Maximum uncompressed size of any single text entry (2 MB).
const MAX_TEXT_ENTRY_BYTES: u64 = 2 * 1024 * 1024;
/// Maximum cumulative uncompressed text read into memory across all entries (16 MB).
const MAX_TOTAL_UNCOMPRESSED_TEXT_BYTES: u64 = 16 * 1024 * 1024;
/// Maximum cumulative declared uncompressed size across all archive entries (128 MB).
const MAX_TOTAL_DECLARED_ARCHIVE_BYTES: u64 = 128 * 1024 * 1024;
/// Maximum compression ratio permitted for non-trivial entries (> 64 KB uncompressed) to block ZIP bombs.
const MAX_COMPRESSION_RATIO: u64 = 120;
/// Maximum folder nesting depth inside an archive.
const MAX_ENTRY_PATH_DEPTH: usize = 12;
/// Maximum entry path length.
const MAX_ENTRY_PATH_LEN: usize = 240;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParseStitchZipRequest {
    pub zip_path: Option<String>,
    pub zip_base64: Option<String>,
    pub file_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchColorToken {
    pub hex: String,
    pub token_name: Option<String>,
    pub occurrences: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchScreenManifestItem {
    pub slug: String,
    pub title: String,
    pub html_path: String,
    pub has_screenshot: bool,
    pub highlights: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StitchZipSummary {
    pub zip_name: String,
    pub design_md: String,
    pub hex_colors: Vec<StitchColorToken>,
    pub fonts: Vec<String>,
    pub radii: Vec<String>,
    pub spacing: Vec<String>,
    pub screens: Vec<StitchScreenManifestItem>,
}

fn is_windows_reserved_device(stem: &str) -> bool {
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

/// Validates and normalizes an archive entry path, rejecting path traversal (`..`),
/// rooted/UNC paths, Windows drive letters, NTFS alternate data streams (`:`),
/// control characters, excessive depth, and reserved Windows device names.
fn sanitize_zip_entry_path(raw: &str) -> Result<String, String> {
    if raw.is_empty() || raw.len() > MAX_ENTRY_PATH_LEN {
        return Err(
            "Rejected Stitch .zip archive: an entry path is empty or exceeds 240 characters."
                .to_string(),
        );
    }
    if raw.bytes().any(|b| b == 0 || b < 0x20) {
        return Err(
            "Rejected Stitch .zip archive: an entry path contains control or NUL characters."
                .to_string(),
        );
    }
    if raw.starts_with('/') || raw.starts_with('\\') || raw.contains(':') {
        return Err(
            "Rejected Stitch .zip archive: absolute, drive-prefixed, or stream paths are not allowed."
                .to_string(),
        );
    }

    let unified = raw.replace('\\', "/");
    for comp in Path::new(&unified).components() {
        match comp {
            Component::Normal(_) => {}
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(
                    "Rejected Stitch .zip archive: unsafe path-traversal entry (`..`) detected."
                        .to_string(),
                );
            }
        }
    }

    let mut clean_segments: Vec<&str> = Vec::new();
    for seg in unified.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return Err(
                "Rejected Stitch .zip archive: unsafe path-traversal entry (`..`) detected."
                    .to_string(),
            );
        }
        let stem = seg.split('.').next().unwrap_or(seg);
        if is_windows_reserved_device(stem) {
            return Err(
                "Rejected Stitch .zip archive: entry uses a reserved Windows device name."
                    .to_string(),
            );
        }
        clean_segments.push(seg);
    }

    if clean_segments.is_empty() {
        return Err("Rejected Stitch .zip archive: malformed empty entry path.".to_string());
    }
    if clean_segments.len() > MAX_ENTRY_PATH_DEPTH {
        return Err(
            "Rejected Stitch .zip archive: folder nesting exceeds safety limit.".to_string(),
        );
    }

    Ok(clean_segments.join("/"))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    if input.len() > MAX_BASE64_LEN {
        return Err("Stitch .zip archive exceeds the 48 MB in-memory safety limit.".to_string());
    }

    fn val(b: u8) -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' | b'-' => Some(62),
            b'/' | b'_' => Some(63),
            _ => None,
        }
    }

    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.is_empty() {
        return Err("Dropped ZIP file payload was empty.".to_string());
    }

    let estimated = (cleaned.len() / 4) * 3 + 3;
    if (estimated as u64) > MAX_ZIP_BYTES + 16 {
        return Err("Stitch .zip archive exceeds the 48 MB in-memory safety limit.".to_string());
    }

    let mut out = Vec::with_capacity(estimated);
    let mut chunk = [0u8; 4];
    let mut pad = 0usize;
    let mut idx = 0usize;

    for &byte in &cleaned {
        if byte == b'=' {
            chunk[idx] = 0;
            pad += 1;
        } else if let Some(v) = val(byte) {
            if pad > 0 {
                return Err("Invalid base64 padding in dropped ZIP payload.".to_string());
            }
            chunk[idx] = v;
        } else {
            return Err("Invalid base64 encoding in dropped ZIP payload.".to_string());
        }

        idx += 1;
        if idx == 4 {
            out.push((chunk[0] << 2) | (chunk[1] >> 4));
            if pad < 2 {
                out.push((chunk[1] << 4) | (chunk[2] >> 2));
            }
            if pad < 1 {
                out.push((chunk[2] << 6) | chunk[3]);
            }
            idx = 0;
            pad = 0;
        }
    }

    if idx != 0 {
        if idx == 1 {
            return Err("Truncated base64 ZIP payload.".to_string());
        }
        for slot in chunk.iter_mut().skip(idx) {
            *slot = 0;
        }
        out.push((chunk[0] << 2) | (chunk[1] >> 4));
        if idx >= 3 {
            out.push((chunk[1] << 4) | (chunk[2] >> 2));
        }
    }

    Ok(out)
}

fn is_hex_digit(c: u8) -> bool {
    c.is_ascii_hexdigit()
}

pub(crate) fn normalize_hex(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    match bytes.len() {
        6 if bytes.iter().all(|&b| is_hex_digit(b)) => {
            Some(format!("#{}", raw.to_ascii_uppercase()))
        }
        8 if bytes.iter().all(|&b| is_hex_digit(b)) => {
            let upper = raw.to_ascii_uppercase();
            if upper.ends_with("FF") {
                Some(format!("#{}", &upper[..6]))
            } else {
                Some(format!("#{upper}"))
            }
        }
        3 if bytes.iter().all(|&b| is_hex_digit(b)) => {
            let mut s = String::with_capacity(7);
            s.push('#');
            for &b in bytes {
                let ch = (b as char).to_ascii_uppercase();
                s.push(ch);
                s.push(ch);
            }
            Some(s)
        }
        _ => None,
    }
}

fn collect_hex_colors(
    text: &str,
    counts: &mut HashMap<String, usize>,
    names: &mut HashMap<String, String>,
) {
    for line in text.lines() {
        let maybe_token_name = extract_line_token_name(line);
        let bytes = line.as_bytes();
        let mut i = 0usize;
        while i < bytes.len() {
            if bytes[i] == b'#' {
                let prev_ok = i == 0
                    || !(bytes[i - 1].is_ascii_alphanumeric()
                        || bytes[i - 1] == b'_'
                        || bytes[i - 1] == b'-');
                let start = i + 1;
                let mut end = start;
                while end < bytes.len() && is_hex_digit(bytes[end]) && (end - start) < 9 {
                    end += 1;
                }
                let len = end - start;
                let next_ok = end == bytes.len() || !bytes[end].is_ascii_alphanumeric();
                if prev_ok && next_ok && (len == 3 || len == 6 || len == 8) {
                    if let Some(norm) = normalize_hex(&line[start..end]) {
                        *counts.entry(norm.clone()).or_insert(0) += 1;
                        if let Some(ref tok) = maybe_token_name {
                            names.entry(norm).or_insert_with(|| tok.clone());
                        }
                    }
                }
                i = end.max(i + 1);
            } else {
                i += 1;
            }
        }
    }
}

fn extract_line_token_name(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let colon_idx = trimmed.find(':')?;
    let left = trimmed[..colon_idx]
        .trim()
        .trim_matches(|c| c == '\'' || c == '"' || c == ',');
    if left.is_empty() || left.len() > 42 {
        return None;
    }
    let clean = left.strip_prefix("--").unwrap_or(left);
    if clean.is_empty()
        || matches!(
            clean.to_ascii_lowercase().as_str(),
            "color"
                | "background"
                | "background-color"
                | "border"
                | "border-color"
                | "fill"
                | "stroke"
                | "stop-color"
                | "outline"
        )
    {
        return None;
    }
    if clean
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        Some(clean.to_string())
    } else {
        None
    }
}

fn is_generic_font(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "sans-serif"
            | "serif"
            | "monospace"
            | "system-ui"
            | "ui-sans-serif"
            | "ui-monospace"
            | "ui-serif"
            | "inherit"
            | "initial"
            | "unset"
            | "-apple-system"
            | "blinkmacsystemfont"
            | "cursive"
            | "fantasy"
            | "emoji"
            | "math"
            | "fangsong"
            | "material symbols outlined"
            | "material symbols rounded"
            | "material symbols sharp"
            | "material icons"
    )
}

fn push_clean_font(raw: &str, seen: &mut BTreeSet<String>, ordered: &mut Vec<String>) {
    let cleaned = raw
        .trim()
        .trim_matches(|c| c == '"' || c == '\'' || c == '[' || c == ']' || c == ';')
        .trim();
    if cleaned.len() < 2 || cleaned.len() > 40 {
        return;
    }
    if cleaned.starts_with("var(")
        || cleaned.contains('{')
        || cleaned.contains('}')
        || cleaned.contains(':')
        || cleaned.contains('/')
    {
        return;
    }
    if !cleaned
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '-' || c == '_')
    {
        return;
    }
    if is_generic_font(cleaned) {
        return;
    }
    let key = cleaned.to_ascii_lowercase();
    if seen.insert(key) {
        ordered.push(cleaned.to_string());
    }
}

fn collect_fonts(text: &str, seen: &mut BTreeSet<String>, ordered: &mut Vec<String>) {
    let mut search_slice = text;
    while let Some(pos) = search_slice.find("family=") {
        let after = &search_slice[pos + 7..];
        let end = after
            .find(|c: char| c == ':' || c == '&' || c == '"' || c == '\'' || c.is_whitespace())
            .unwrap_or(after.len());
        let fam = after[..end].replace('+', " ").replace("%20", " ");
        push_clean_font(&fam, seen, ordered);
        search_slice = &after[end..];
    }

    // Inline CSS declarations, e.g. `:root { ...; font-family: "Space Grotesk", sans-serif; }`
    let lower_text = text.to_ascii_lowercase();
    let mut offset = 0;
    while let Some(pos) = lower_text[offset..].find("font-family:") {
        let start = offset + pos + "font-family:".len();
        let rest = &text[start..];
        let end = rest
            .find(|c: char| c == ';' || c == '}' || c == '\n' || c == '<')
            .unwrap_or(rest.len());
        for part in rest[..end].split(',') {
            push_clean_font(part, seen, ordered);
        }
        offset = start + end;
    }

    for line in text.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        let is_font_decl = lower.starts_with("font-family:")
            || lower.starts_with("--font-")
            || lower.starts_with("fontfamily:")
            || (lower.contains("fontfamily") && trimmed.contains(':'))
            || ((lower.starts_with("'headline'")
                || lower.starts_with("'body'")
                || lower.starts_with("'mono'")
                || lower.starts_with("'title'")
                || lower.starts_with("\"headline\"")
                || lower.starts_with("\"body\"")
                || lower.starts_with("\"mono\""))
                && trimmed.contains('['));

        if !is_font_decl {
            continue;
        }
        if let Some(colon) = trimmed.find(':') {
            let rhs = trimmed[colon + 1..]
                .trim()
                .trim_end_matches(';')
                .trim_end_matches(',');
            for part in rhs.split(',') {
                push_clean_font(part, seen, ordered);
            }
        }
    }
}

fn is_valid_dimension_token(val: &str) -> bool {
    let v = val.trim();
    if v.is_empty() || v.len() > 16 || v == "0" || v == "0px" {
        return false;
    }
    for suffix in ["px", "rem", "em", "%"] {
        if let Some(num) = v.strip_suffix(suffix) {
            return !num.is_empty() && num.chars().all(|c| c.is_ascii_digit() || c == '.');
        }
    }
    false
}

fn dimension_sort_key(val: &str) -> i64 {
    let numeric: String = val
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let parsed = numeric.parse::<f64>().unwrap_or(99999.0);
    if val.ends_with("rem") || val.ends_with("em") {
        (parsed * 1600.0) as i64
    } else if val.ends_with('%') {
        (parsed * 10000.0) as i64
    } else {
        (parsed * 100.0) as i64
    }
}

fn collect_radii_and_spacing(
    text: &str,
    radii: &mut BTreeMap<(i64, String), String>,
    spacing: &mut BTreeMap<(i64, String), String>,
) {
    #[derive(Copy, Clone, PartialEq)]
    enum BlockMode {
        None,
        Radius,
        Spacing,
    }
    let mut mode = BlockMode::None;

    for line in text.lines() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();

        if lower.starts_with("rounded:")
            || lower.starts_with("borderradius:")
            || lower.starts_with("borderradius :")
        {
            mode = BlockMode::Radius;
            continue;
        } else if lower.starts_with("spacing:") {
            mode = BlockMode::Spacing;
            continue;
        } else if trimmed.ends_with('}')
            || (mode != BlockMode::None
                && !line.starts_with(' ')
                && !line.starts_with('\t')
                && !trimmed.is_empty())
        {
            mode = BlockMode::None;
        }

        let target_is_radius = mode == BlockMode::Radius
            || lower.starts_with("border-radius:")
            || lower.starts_with("--radius-");
        let target_is_spacing = mode == BlockMode::Spacing
            || lower.starts_with("--spacing-")
            || lower.starts_with("--gutter-")
            || lower.starts_with("gap:")
            || lower.starts_with("padding:");

        if !target_is_radius && !target_is_spacing {
            continue;
        }

        if let Some(colon) = trimmed.find(':') {
            let rhs = trimmed[colon + 1..]
                .trim()
                .trim_end_matches(';')
                .trim_end_matches(',')
                .trim_matches(|c| c == '\'' || c == '"');

            for token in rhs.split_whitespace() {
                let clean = token.trim_matches(|c| c == '\'' || c == '"' || c == ',');
                if is_valid_dimension_token(clean) {
                    let key = (dimension_sort_key(clean), clean.to_string());
                    if target_is_radius {
                        radii.entry(key).or_insert_with(|| clean.to_string());
                    } else {
                        spacing.entry(key).or_insert_with(|| clean.to_string());
                    }
                }
            }
        }
    }
}

fn humanize_slug(slug: &str) -> String {
    slug.split(|c| c == '_' || c == '-' || c == '.')
        .filter(|s| !s.is_empty())
        .map(|word| {
            let lower = word.to_ascii_lowercase();
            match lower.as_str() {
                "ui" => "UI".to_string(),
                "ai" => "AI".to_string(),
                "api" => "API".to_string(),
                "zip" => "ZIP".to_string(),
                "md" => "MD".to_string(),
                "os" => "OS".to_string(),
                "ipc" => "IPC".to_string(),
                _ => {
                    let mut chars = word.chars();
                    match chars.next() {
                        Some(first) => {
                            format!("{}{}", first.to_ascii_uppercase(), chars.as_str())
                        }
                        None => String::new(),
                    }
                }
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn decode_basic_entities(raw: &str) -> String {
    raw.replace("&amp;", "&")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–")
        .replace("&rarr;", "→")
        .replace("&bull;", "•")
        .replace("&#39;", "'")
        .replace("&quot;", "\"")
}

fn extract_tag_inner(html: &str, tag: &str) -> Option<String> {
    let open_pat = format!("<{tag}");
    let close_pat = format!("</{tag}>");
    let lower = html.to_ascii_lowercase();
    let start_tag = lower.find(&open_pat)?;
    let after_open = html[start_tag..].find('>')? + start_tag + 1;
    let close_pos = lower[after_open..].find(&close_pat)? + after_open;
    let text = strip_html_tags(&html[after_open..close_pos]);
    let decoded = decode_basic_entities(text.trim());
    if decoded.is_empty() {
        None
    } else {
        Some(decoded)
    }
}

fn strip_html_tags(fragment: &str) -> String {
    let mut out = String::with_capacity(fragment.len());
    let mut in_tag = false;
    for ch in fragment.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_screen_title(html: &str, fallback_slug: &str) -> String {
    if let Some(raw_title) = extract_tag_inner(html, "title") {
        if let Some((_prefix, rest)) = raw_title.split_once('—') {
            let trimmed = rest.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        if let Some((_prefix, rest)) = raw_title.split_once(" - ") {
            let trimmed = rest.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
        return raw_title;
    }
    if let Some(h1) = extract_tag_inner(html, "h1") {
        return h1;
    }
    humanize_slug(fallback_slug)
}

fn extract_screen_highlights(html: &str) -> Vec<String> {
    let mut seen = BTreeSet::new();
    let mut items = Vec::new();

    let mut rest = html;
    while let Some(pos) = rest.find("aria-label=\"") {
        let after = &rest[pos + 12..];
        if let Some(end) = after.find('"') {
            let label = decode_basic_entities(after[..end].trim());
            if label.len() >= 3 && label.len() <= 64 && seen.insert(label.to_ascii_lowercase()) {
                items.push(label);
                if items.len() >= 5 {
                    return items;
                }
            }
            rest = &after[end + 1..];
        } else {
            break;
        }
    }

    for tag in ["h1", "h2", "h3"] {
        let open_pat = format!("<{tag}");
        let close_pat = format!("</{tag}>");
        let lower = html.to_ascii_lowercase();
        let mut cursor = 0usize;
        while let Some(rel_start) = lower[cursor..].find(&open_pat) {
            let abs_start = cursor + rel_start;
            let Some(gt_rel) = html[abs_start..].find('>') else {
                break;
            };
            let content_start = abs_start + gt_rel + 1;
            let Some(close_rel) = lower[content_start..].find(&close_pat) else {
                break;
            };
            let content_end = content_start + close_rel;
            let clean = decode_basic_entities(&strip_html_tags(&html[content_start..content_end]));
            if clean.len() >= 3 && clean.len() <= 64 && seen.insert(clean.to_ascii_lowercase()) {
                items.push(clean);
                if items.len() >= 5 {
                    return items;
                }
            }
            cursor = content_end + close_pat.len();
        }
    }

    items
}

fn build_design_markdown(
    zip_name: &str,
    colors: &[StitchColorToken],
    fonts: &[String],
    radii: &[String],
    spacing: &[String],
    screens: &[StitchScreenManifestItem],
    embedded_notes: Option<&str>,
) -> String {
    let mut md = String::with_capacity(4096);
    md.push_str("# Design Specification (`design.md`)\n\n");
    md.push_str(&format!(
        "> Auto-generated in memory from Stitch export `{zip_name}` (zero temp files).\n\n"
    ));

    md.push_str("## 1. Extracted Color Palette\n\n");
    if colors.is_empty() {
        md.push_str("- No explicit hex color tokens detected in archive.\n\n");
    } else {
        md.push_str("| Hex | Token / Semantic Role | References |\n");
        md.push_str("| :--- | :--- | :---: |\n");
        for c in colors.iter().take(18) {
            let role = c.token_name.as_deref().unwrap_or("surface / accent");
            md.push_str(&format!("| `{}` | `{}` | {} |\n", c.hex, role, c.occurrences));
        }
        md.push('\n');
    }

    md.push_str("## 2. Typography & Font Stack\n\n");
    if fonts.is_empty() {
        md.push_str("- System UI default stack (`Segoe UI Variable`, `system-ui`, `sans-serif`)\n\n");
    } else {
        for (idx, font) in fonts.iter().enumerate() {
            let role = match idx {
                0 => "Primary / Display",
                1 => "Body / UI Controls",
                2 => "Monospace / Code & Tokens",
                _ => "Supporting Family",
            };
            md.push_str(&format!("- **{}** — {}\n", font, role));
        }
        md.push('\n');
    }

    md.push_str("## 3. Shape Radii & Spacing Scale\n\n");
    if radii.is_empty() {
        md.push_str("- **Border Radii:** Default platform radii\n");
    } else {
        let list = radii
            .iter()
            .take(10)
            .map(|r| format!("`{r}`"))
            .collect::<Vec<_>>()
            .join(", ");
        md.push_str(&format!("- **Border Radii:** {list}\n"));
    }

    if spacing.is_empty() {
        md.push_str("- **Spacing Scale:** Standard 4px/8px grid\n\n");
    } else {
        let list = spacing
            .iter()
            .take(12)
            .map(|s| format!("`{s}`"))
            .collect::<Vec<_>>()
            .join(", ");
        md.push_str(&format!("- **Spacing Scale:** {list}\n\n"));
    }

    md.push_str(&format!(
        "## 4. Screen Manifest ({} Detected)\n\n",
        screens.len()
    ));
    if screens.is_empty() {
        md.push_str("- No HTML screen templates found in archive.\n");
    } else {
        for (idx, screen) in screens.iter().enumerate() {
            let preview_tag = if screen.has_screenshot {
                " *(includes `screen.png` reference)*"
            } else {
                ""
            };
            md.push_str(&format!(
                "### {:02}. {}{}\n- **Source:** `{}`\n",
                idx + 1,
                screen.title,
                preview_tag,
                screen.html_path
            ));
            if !screen.highlights.is_empty() {
                md.push_str(&format!(
                    "- **Detected Sections:** {}\n",
                    screen.highlights.join(" • ")
                ));
            }
            md.push('\n');
        }
    }

    if let Some(note) = embedded_notes {
        let first_para = note
            .lines()
            .filter(|l| {
                let t = l.trim();
                !t.is_empty() && !t.starts_with("---") && !t.starts_with('#') && !t.starts_with("```")
            })
            .take(3)
            .collect::<Vec<_>>()
            .join(" ");
        if !first_para.trim().is_empty() {
            md.push_str("## 5. Embedded Design System Notes\n\n");
            md.push_str(first_para.trim());
            md.push('\n');
        }
    }

    md
}

pub fn parse_stitch_zip_bytes(zip_name: &str, bytes: &[u8]) -> Result<StitchZipSummary, String> {
    if bytes.is_empty() {
        return Err("The selected Stitch .zip archive is empty.".to_string());
    }
    if (bytes.len() as u64) > MAX_ZIP_BYTES {
        return Err("Stitch .zip archive exceeds the 48 MB in-memory safety limit.".to_string());
    }

    let cursor = Cursor::new(bytes);
    let mut archive = ZipArchive::new(cursor).map_err(|_| {
        "Invalid or corrupted .zip file. Please drop a valid Google Stitch export archive."
            .to_string()
    })?;

    if archive.len() > MAX_ARCHIVE_ENTRIES {
        return Err(format!(
            "Rejected Stitch .zip archive: entry count ({}) exceeds the {} entry safety limit.",
            archive.len(),
            MAX_ARCHIVE_ENTRIES
        ));
    }

    let mut total_declared_bytes: u64 = 0;
    let mut total_decompressed_text_bytes: u64 = 0;
    let mut image_dirs = BTreeSet::new();
    let mut html_entries: Vec<(String, String)> = Vec::new();
    let mut style_and_doc_texts: Vec<(String, String)> = Vec::new();

    for idx in 0..archive.len() {
        let mut entry = archive
            .by_index(idx)
            .map_err(|_| "Could not read an entry inside the Stitch .zip archive.".to_string())?;

        if entry.is_symlink() {
            return Err(
                "Rejected Stitch .zip archive: symbolic link entries are not permitted."
                    .to_string(),
            );
        }

        // Cross-check with zip crate's enclosed_name() path-traversal check BEFORE inspecting
        if entry.enclosed_name().is_none() {
            return Err(
                "Rejected Stitch .zip archive: unsafe path-traversal entry detected.".to_string(),
            );
        }

        let entry_name = entry
            .name()
            .map_err(|_| "Rejected Stitch .zip archive: entry name is not valid UTF-8.".to_string())?;

        if entry.is_dir() {
            let trimmed_dir = entry_name.trim_end_matches(|c| c == '/' || c == '\\');
            if !trimmed_dir.is_empty() {
                let _ = sanitize_zip_entry_path(trimmed_dir)?;
            }
            continue;
        }

        let safe_path = sanitize_zip_entry_path(entry_name.as_ref())?;
        if safe_path.starts_with("__MACOSX/") || safe_path.ends_with(".DS_Store") {
            continue;
        }

        let declared_uncompressed = entry.size();
        let compressed_size = entry.compressed_size();
        total_declared_bytes = total_declared_bytes.saturating_add(declared_uncompressed);
        if total_declared_bytes > MAX_TOTAL_DECLARED_ARCHIVE_BYTES {
            return Err(
                "Rejected Stitch .zip archive: total uncompressed size exceeds 128 MB limit."
                    .to_string(),
            );
        }

        if declared_uncompressed > 64 * 1024
            && compressed_size > 0
            && (declared_uncompressed / compressed_size) > MAX_COMPRESSION_RATIO
        {
            return Err(
                "Rejected Stitch .zip archive: suspicious compression ratio detected.".to_string(),
            );
        }

        let lower = safe_path.to_ascii_lowercase();
        if lower.ends_with(".png")
            || lower.ends_with(".jpg")
            || lower.ends_with(".jpeg")
            || lower.ends_with(".webp")
        {
            if let Some((parent, _)) = safe_path.rsplit_once('/') {
                image_dirs.insert(parent.to_string());
            } else {
                image_dirs.insert(String::new());
            }
            continue;
        }

        let is_html = lower.ends_with(".html") || lower.ends_with(".htm");
        let is_token_text = lower.ends_with(".css")
            || lower.ends_with(".md")
            || lower.ends_with(".json")
            || lower.ends_with(".yaml")
            || lower.ends_with(".yml");

        if !is_html && !is_token_text {
            continue;
        }

        if declared_uncompressed > MAX_TEXT_ENTRY_BYTES {
            return Err(format!(
                "Rejected Stitch .zip archive: `{safe_path}` exceeds the 2 MB single-file text limit."
            ));
        }

        // Pre-allocate conservatively (max 64 KB) so spoofed ZIP size headers cannot spike RAM,
        // and read at most MAX_TEXT_ENTRY_BYTES + 1 to detect lied-about uncompressed lengths.
        let initial_cap = declared_uncompressed.min(64 * 1024) as usize;
        let mut buf = Vec::with_capacity(initial_cap);
        entry
            .by_ref()
            .take(MAX_TEXT_ENTRY_BYTES + 1)
            .read_to_end(&mut buf)
            .map_err(|_| format!("Failed reading `{safe_path}` in memory."))?;

        if (buf.len() as u64) > MAX_TEXT_ENTRY_BYTES {
            return Err(format!(
                "Rejected Stitch .zip archive: `{safe_path}` decompressed beyond the 2 MB limit."
            ));
        }

        total_decompressed_text_bytes =
            total_decompressed_text_bytes.saturating_add(buf.len() as u64);
        if total_decompressed_text_bytes > MAX_TOTAL_UNCOMPRESSED_TEXT_BYTES {
            return Err(
                "Rejected Stitch .zip archive: cumulative text exceeds the 16 MB in-memory budget."
                    .to_string(),
            );
        }

        let content = String::from_utf8_lossy(&buf).into_owned();
        if is_html {
            html_entries.push((safe_path, content));
        } else {
            style_and_doc_texts.push((safe_path, content));
        }
    }

    if html_entries.is_empty() && style_and_doc_texts.is_empty() {
        return Err(
            "No Stitch HTML screens, CSS stylesheets, or design token files were found in this .zip."
                .to_string(),
        );
    }

    let mut color_counts: HashMap<String, usize> = HashMap::new();
    let mut color_names: HashMap<String, String> = HashMap::new();
    let mut font_seen: BTreeSet<String> = BTreeSet::new();
    let mut fonts: Vec<String> = Vec::new();
    let mut radii_map: BTreeMap<(i64, String), String> = BTreeMap::new();
    let mut spacing_map: BTreeMap<(i64, String), String> = BTreeMap::new();
    let mut embedded_design_doc: Option<String> = None;

    for (path, text) in &style_and_doc_texts {
        collect_hex_colors(text, &mut color_counts, &mut color_names);
        collect_fonts(text, &mut font_seen, &mut fonts);
        collect_radii_and_spacing(text, &mut radii_map, &mut spacing_map);
        if embedded_design_doc.is_none() && path.to_ascii_lowercase().ends_with(".md") {
            embedded_design_doc = Some(text.clone());
        }
    }

    let mut screens: Vec<StitchScreenManifestItem> = Vec::with_capacity(html_entries.len());
    for (path, html) in &html_entries {
        collect_hex_colors(html, &mut color_counts, &mut color_names);
        collect_fonts(html, &mut font_seen, &mut fonts);
        collect_radii_and_spacing(html, &mut radii_map, &mut spacing_map);

        let lower_path = path.to_ascii_lowercase();
        if lower_path.contains("/components/") || lower_path.starts_with("components/") {
            continue;
        }

        let (parent_dir, file_part) = match path.rsplit_once('/') {
            Some((dir, f)) => (dir, f),
            None => ("", path.as_str()),
        };
        let folder_slug = parent_dir
            .rsplit('/')
            .next()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| file_part.trim_end_matches(".html").trim_end_matches(".htm"));

        let title = extract_screen_title(html, folder_slug);
        let highlights = extract_screen_highlights(html);
        let has_screenshot = image_dirs.contains(parent_dir);

        screens.push(StitchScreenManifestItem {
            slug: folder_slug.to_string(),
            title,
            html_path: path.clone(),
            has_screenshot,
            highlights,
        });
    }

    let mut hex_colors: Vec<StitchColorToken> = color_counts
        .into_iter()
        .map(|(hex, occurrences)| StitchColorToken {
            token_name: color_names.remove(&hex),
            hex,
            occurrences,
        })
        .collect();

    hex_colors.sort_by(|a, b| {
        b.token_name
            .is_some()
            .cmp(&a.token_name.is_some())
            .then_with(|| b.occurrences.cmp(&a.occurrences))
            .then_with(|| a.hex.cmp(&b.hex))
    });

    let radii: Vec<String> = radii_map.into_values().collect();
    let spacing: Vec<String> = spacing_map.into_values().collect();

    let safe_zip_label = Path::new(zip_name)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "stitch-export.zip".to_string());

    let design_md = build_design_markdown(
        &safe_zip_label,
        &hex_colors,
        &fonts,
        &radii,
        &spacing,
        &screens,
        embedded_design_doc.as_deref(),
    );

    Ok(StitchZipSummary {
        zip_name: safe_zip_label,
        design_md,
        hex_colors,
        fonts,
        radii,
        spacing,
        screens,
    })
}

#[tauri::command]
pub async fn parse_stitch_zip(request: ParseStitchZipRequest) -> Result<StitchZipSummary, String> {
    let (zip_name, bytes) = if let Some(raw_path) = request
        .zip_path
        .as_deref()
        .map(str::trim)
        .filter(|p| !p.is_empty())
    {
        if raw_path.bytes().any(|b| b == 0) {
            return Err("Invalid file path provided.".to_string());
        }
        let path_obj = Path::new(raw_path);
        if !path_obj.exists() || !path_obj.is_file() {
            return Err("Selected Stitch .zip file could not be found on disk.".to_string());
        }
        let meta = tokio::fs::metadata(path_obj)
            .await
            .map_err(|_| "Could not inspect the selected Stitch .zip file.".to_string())?;
        if meta.len() > MAX_ZIP_BYTES {
            return Err("Stitch .zip archive exceeds the 48 MB in-memory safety limit.".to_string());
        }
        let derived_name = request
            .file_name
            .clone()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| {
                path_obj
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
            })
            .unwrap_or_else(|| "stitch-export.zip".to_string());
        let data = tokio::fs::read(path_obj)
            .await
            .map_err(|_| "Failed to read the Stitch .zip archive into memory.".to_string())?;
        (derived_name, data)
    } else if let Some(b64) = request
        .zip_base64
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let derived_name = request
            .file_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "stitch-export.zip".to_string());
        let data = decode_base64(b64)?;
        (derived_name, data)
    } else {
        return Err("Please drop or select a Stitch .zip export file.".to_string());
    };

    tokio::task::spawn_blocking(move || parse_stitch_zip_bytes(&zip_name, &bytes))
        .await
        .map_err(|_| "In-memory Stitch .zip parser task was interrupted.".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::{CompressionMethod, ZipWriter};

    fn make_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut zw = ZipWriter::new(&mut buf);
            let opts =
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            for (name, data) in entries {
                zw.start_file(*name, opts).unwrap();
                zw.write_all(data).unwrap();
            }
            zw.finish().unwrap();
        }
        buf.into_inner()
    }

    #[test]
    fn rejects_path_traversal_and_reserved_names() {
        assert!(sanitize_zip_entry_path("../evil.html").is_err());
        assert!(sanitize_zip_entry_path("screens/../../evil.html").is_err());
        assert!(sanitize_zip_entry_path("C:\\Windows\\win.ini").is_err());
        assert!(sanitize_zip_entry_path("/etc/passwd").is_err());
        assert!(sanitize_zip_entry_path("screens/CON.html").is_err());
        assert!(sanitize_zip_entry_path("screens/code.html:ads").is_err());
        assert_eq!(
            sanitize_zip_entry_path("stitch\\home_screen\\code.html").unwrap(),
            "stitch/home_screen/code.html"
        );

        let bad_zip = make_zip(&[("../escape/code.html", b"<html></html>")]);
        assert!(parse_stitch_zip_bytes("bad.zip", &bad_zip).is_err());
    }

    #[test]
    fn rejects_excessive_entry_count() {
        let mut buf = Cursor::new(Vec::new());
        {
            let mut zw = ZipWriter::new(&mut buf);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            for i in 0..=MAX_ARCHIVE_ENTRIES {
                zw.start_file(format!("dir/f_{i}.css"), opts).unwrap();
                zw.write_all(b"body{color:#0F0C1B}").unwrap();
            }
            zw.finish().unwrap();
        }
        let err = parse_stitch_zip_bytes("many.zip", &buf.into_inner()).unwrap_err();
        assert!(err.contains("entry count"));
    }

    #[test]
    fn parses_valid_stitch_archive_in_memory() {
        let html = r#"<!doctype html><html><head><title>PromptForge — Main Shell</title>
        <style>:root { --bg-base: #0F0C1B; --accent: #A855F7; font-family: "Space Grotesk", sans-serif; border-radius: 10px; gap: 12px; }</style>
        </head><body><section aria-label="Input Deck"><h1>Input Deck</h1></section></body></html>"#
        .as_bytes();
        let zip_bytes = make_zip(&[("export/main_shell/code.html", html)]);
        let summary = parse_stitch_zip_bytes("export.zip", &zip_bytes).unwrap();
        assert_eq!(summary.screens.len(), 1);
        assert_eq!(summary.screens[0].title, "Main Shell");
        assert!(summary.hex_colors.iter().any(|c| c.hex == "#0F0C1B"));
        assert!(summary.fonts.iter().any(|f| f == "Space Grotesk"));
    }
}
