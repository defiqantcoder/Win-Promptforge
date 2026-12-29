# PromptForge (Windows) — Specification

## 1. Purpose
PromptForge is a lightweight, native Windows 11 desktop workstation that transforms plain-language app ideas into structured AI-ready blueprints (`spec.md`, `plan.md`, `tasks.md`, `AGENTS.md`) and Google Stitch UI prompts, then ingests completed Stitch export ZIPs to auto-generate `design.md`.

## 2. Core Features
1. **Plain-Language Idea Expansion:** Uses the Gemini API (proxied through Rust) to expand short descriptions into thorough technical requirements.
2. **Per-Field Context AI Buttons:** Every input field and selector includes a spark/AI button that sends the current form state (`targetPlatform`, `primaryLanguage`, `complexityTier`, existing inputs) to Gemini to auto-fill that specific field with diff-highlighting (Accept / Revert).
3. **4-Way Target Platform Selector:** Switch between `Android`, `Web App`, `Windows` (default), and `Ubuntu`. Blueprint output adapts storage, auth, IPC, and packaging rules automatically.
4. **Code Language Selector + Pros/Cons Matrix:** Select `Rust`, `Python`, `TypeScript/React`, `Kotlin`, or `C#/.NET` (primary + optional secondary). Displays concise Pros/Cons trade-off cards and embeds them in `plan.md`.
5. **3-Tier Complexity Switcher:** `Simple`, `Balanced`, and `Pro` modes controlling output depth and jargon level.
6. **Universal Hover Tooltips:** Every control, input, and menu option displays a concise description on hover (toggleable between Beginner and Short mode in Settings).
7. **Stitch Section & ZIP-to-`design.md` Pipeline:**
   - Generates a **Global Aesthetic Token Prompt** and **Per-Screen Prompts** tailored to the chosen platform.
   - Accepts a completed Stitch `.zip` export, parses HTML/CSS/tokens in memory using Rust (`zip` crate), and generates `design.md` with exact hex colors, spacing, typography, and detected screen manifest.
8. **Windows-Native Integrations:**
   - **Windows Credential Manager** via the Rust `keyring` crate for Gemini API key storage.
   - **Native File Explorer Dialogs** for choosing output folders and opening generated directories.
   - **Custom Windows 11 Title Bar** with `#0F0C1B` Purple Glass styling, menus (`File`, `Edit`, `Blueprints`, `View`, `Help`), and native window controls.

## 3. Non-Functional Requirements
- **Memory Footprint:** Stay lean for 8GB RAM laptops (lazy-loaded panels, single `OnceLock` HTTP client in Rust, in-memory ZIP parsing without leaving temp junk).
- **Security:** Never expose the raw Gemini API key to the React/WebView frontend. All API calls route through Rust IPC commands with sanitized error responses.
- **Offline Tolerance:** Cache the last 20 generated blueprints/drafts locally in a lightweight JSON/SQLite store.