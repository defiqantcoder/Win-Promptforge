# PromptForge (Windows) — Implementation Plan

## Architecture Overview
- **Shell:** Tauri v2 (Windows 11 / WebView2)
- **Backend (`src-tauri`):** Rust
  - `keyring` crate -> Windows Credential Manager
  - `reqwest` (with `OnceLock<Client>`) -> Gemini API proxy
  - `zip` crate -> In-memory Stitch export parsing -> `design.md` generator
  - `tauri-plugin-dialog` & `tauri-plugin-opener` -> Native folder picker & File Explorer reveal
- **Frontend (`src/`):** React 19 + TypeScript + Tailwind CSS
  - Purple Glass theme (`#0F0C1B` base, translucent grape cards, `#7C3AED` violet accents, mint status pills)
  - Shared state store holding `targetPlatform`, `primaryLanguage`, `secondaryLanguage`, `complexityTier`, and field history for AI diff revert.

## Stack Decision & Trade-Offs
| Layer | Choice | Pros | Cons |
| :--- | :--- | :--- | :--- |
| Desktop Shell | Tauri v2 (Rust) | Tiny binary, low RAM footprint vs Electron, native OS dialogs | Requires WebView2 runtime (built into Windows 11) |
| Backend IPC | Rust | Memory safety, zero key leakage to JS, fast async ZIP parsing | Slower compile times, stricter borrow checking |
| Frontend UI | React 19 + Tailwind | Rapid component iteration, clean TS IPC contracts | Requires strict bundle splitting to stay lightweight |
| Secret Storage | Windows Credential Manager | OS-encrypted, zero plaintext `.env` files on disk | Windows-only backend target (Ubuntu used Secret Service) |

## Milestones
1. **Scaffold & Window Chrome:** Initialize Tauri v2 + React 19 + Tailwind, configure slim custom Windows 11 title bar and Purple Glass tokens.
2. **Rust Security & IPC Layer:** Implement `save_api_key`, `get_key_status`, `delete_api_key`, and `gemini_generate` with sanitized errors.
3. **Core Form & Context AI Buttons:** Build the two-column workspace, 4-target selector, language picker + pros/cons card, hover tooltips, and per-field spark buttons.
4. **Blueprint Engine & Export:** Wire `spec.md`, `plan.md`, `tasks.md`, and `AGENTS.md` generation, markdown tab viewer, and File Explorer save/export.
5. **Stitch Pipeline:** Build the Stitch prompt bundler and the Rust `parse_stitch_zip` command that writes `design.md`.
6. **Menus, Settings & Polish:** Add dropdown menus, Settings modal (Credential Manager, tooltip verbosity, Mica toggle), Recent Projects drawer, and keyboard shortcuts.