# AGENTS.md — PromptForge (Windows)

## Project Identity
- **App Name:** PromptForge (Windows Remake)
- **Stack:** Tauri v2, Rust, React 19, TypeScript, Tailwind CSS
- **Target OS:** Windows 11 (keep footprint light for 8GB RAM laptops)

## Hard Rules
1. **API Key Security:** Never pass, store, or log the Gemini API key in React state, `localStorage`, or console output. Always read/write it exclusively in Rust via `keyring` (Windows Credential Manager).
2. **Error Handling:** Map all Rust/network/API errors to clean, user-friendly strings before returning across Tauri IPC.
3. **UI Aesthetic:** Preserve the `#0F0C1B` Purple Glass aesthetic (grape glass panels, electric violet primary buttons, mint status pills). Every interactive control must include a hover tooltip.
4. **No Temp File Clutter:** Parse uploaded Stitch `.zip` archives in memory inside Rust using the `zip` crate.

## Directory Conventions
- `src/components/` — UI components (`TitleBar`, `InputDeck`, `BlueprintConsole`, `StitchPanel`, `AiSparkButton`, `InfoTooltip`, modals)
- `src/types/` — Shared TypeScript interfaces matching Rust `serde` structs
- `src-tauri/src/commands/` — Tauri IPC handlers (`keyring_cmd.rs`, `gemini_cmd.rs`, `stitch_zip_cmd.rs`, `fs_cmd.rs`)

## Coding Standards
- Prefer small, single-purpose components and pure helper functions.
- Always pass `targetPlatform`, `primaryLanguage`, `secondaryLanguage`, and `complexityTier` into Gemini context payloads.
- Confirm builds pass with `npm run tauri build` (or `cargo check` inside `src-tauri`) after backend changes.

## Jules-Style Automated Checks
The following verification commands are **mandatory before reporting a task complete** (run in order; `npm run build` must precede Rust checks so `dist/` exists for Tauri context generation):

- `npm run test` — Runs the Node/TypeScript unit test suite (`node --test src/lib/diffState.test.ts`).
- `npx tsc --noEmit` — Runs strict TypeScript typechecking across `src/`.
- `npm run build` — Runs `tsc && vite build` to verify zero TypeScript errors and clean production bundle output.
- `cargo check` (inside `src-tauri`) — Verifies Rust types, Tauri v2 IPC commands, and zero compiler warnings.
- `cargo test --lib` (inside `src-tauri`) — Runs Rust unit tests for `gemini_cmd.rs`, `stitch_zip_cmd.rs`, and `fs_cmd.rs`.
- `npm run tauri build` — Required for release, capability, or packaging changes to verify the full Windows bundle.

Before finishing, always inspect `git status --short` and `git diff` to verify zero leaked secrets, no `.env` or credential files staged, and no unintended changes.
