# PromptForge (Windows) — Tasks

## Phase 1: Project Setup & Shell
- [ ] Initialize Tauri v2 + React 19 + TypeScript + Tailwind CSS project for Windows.
- [ ] Configure `tauri.conf.json` for custom frameless/slim title bar (`decorations: false`) and single-instance behavior.
- [ ] Add Tailwind theme tokens for Purple Glass (`#0F0C1B`, grape glass borders, electric violet, mint green pills).
- [ ] Build custom `TitleBar` component with minimize, maximize, close, and top menu strip (`File`, `Edit`, `Blueprints`, `View`, `Help`).

## Phase 2: Rust Backend (`src-tauri`)
- [ ] Add crates: `keyring`, `reqwest`, `serde`, `serde_json`, `zip`, `tokio`.
- [ ] Implement Windows Credential Manager commands (`set_api_key`, `has_api_key`, `delete_api_key`).
- [ ] Build `OnceLock<reqwest::Client>` Gemini API proxy with timeout and sanitized error mapping (never return API key in errors).
- [ ] Implement `expand_field` IPC command accepting current form context + target field name.
- [ ] Implement `generate_blueprints` IPC command returning structured `spec.md`, `plan.md`, `tasks.md`, and `AGENTS.md`.
- [ ] Implement `parse_stitch_zip` IPC command to read ZIP entries in memory, extract colors/fonts/screens, and return `design.md`.
- [ ] Wire native Windows folder picker and "Reveal in File Explorer" command.

## Phase 3: Frontend Workspace & Components
- [ ] Build Left Input Deck: plain-language idea textarea, 4-way target selector (`Android`, `Web App`, `Windows`, `Ubuntu`), language selector (`Rust`, `Python`, `TypeScript`, `Kotlin`, `C#`) + Pros/Cons preview card, 3-tier complexity switcher.
- [ ] Create reusable `AiSparkButton` component with context badge tooltip and mint diff Accept/Revert controls.
- [ ] Create reusable `InfoTooltip` wrapper honoring Settings verbosity (`Beginner` vs `Short`).
- [ ] Build Right Live Blueprint Console with tabs (`spec.md`, `plan.md`, `tasks.md`, `AGENTS.md`, `design.md`), copy button, and `Save to Folder`.
- [ ] Build Stitch section with Global Token Prompt + Per-Screen Prompts bundle copy and `.zip` drag-and-drop zone.

## Phase 4: Modals, Drawers & Polish
- [ ] Build Settings modal (API key vault badge, default folder, tooltip mode, Mica toggle).
- [ ] Build Recent Projects collapsible drawer (search, load, delete, open folder).
- [ ] Build Onboarding welcome modal, Export confirmation modal, and Keyboard Shortcuts overlay (`Ctrl+Enter`, `Ctrl+S`, `Ctrl+1-5`).
- [ ] Test full workflow on Windows 11 with missing key, invalid key, large ZIP, and offline draft reload.