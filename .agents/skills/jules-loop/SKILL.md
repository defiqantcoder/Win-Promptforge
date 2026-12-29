---
name: jules-loop
description: Autonomous plan -> branch -> implement -> self-verify -> review -> PR summary workflow for PromptForge.
---

# Jules-Style Autonomous Workflow

Follow this end-to-end loop for every feature, bugfix, refactor, or CI/CD change in this repository.

## 1. Restate & Plan
- Restate the user's goal in 1-2 sentences to confirm scope and constraints.
- Write a short, numbered implementation plan before editing any file, listing:
  - Exact files to create, update, or delete
  - Any architectural or security constraints from `AGENTS.md`
  - Exact verification commands to run after edits

## 2. Branch Discipline
- Never commit directly to `main` or `master`.
- Sync with the latest default branch when starting a fresh task and create a dedicated feature branch with a conventional prefix (`feat/...`, `fix/...`, `chore/...`, `refactor/...`, `docs/...`).
- Keep commits scoped strictly to the task. Never stage `.env`, credentials, build artifacts, or scratch archives (such as `stitch_promptforge_custom_title_bar.zip`).

## 3. Implement
- Make minimal, focused, modular edits that follow `AGENTS.md`:
  - **API Key Security:** Never pass, store, or log the Gemini API key in React state, `localStorage`, or console output; keep it strictly in Rust via `keyring` (Windows Credential Manager).
  - **Error Handling:** Map all Rust/network/API errors to clean, user-friendly strings before returning across Tauri IPC.
  - **UI Aesthetic:** Preserve the `#0F0C1B` Purple Glass design system and ensure every interactive control has a hover tooltip.
  - **No Temp File Clutter:** Parse Stitch `.zip` archives strictly in memory inside Rust.

## 4. Self-Verify
Run the repository's real build, typecheck, and test commands after your final edit and fix any failures or warnings before stopping:
1. `npm run test` — Run Node/TypeScript unit tests (`src/lib/diffState.test.ts`).
2. `npx tsc --noEmit` — Verify strict TypeScript type safety.
3. `npm run build` — Run `tsc && vite build` (required before Rust checks so `dist/` exists for `tauri::generate_context!()`).
4. `cargo check` (inside `src-tauri`) — Verify Rust compilation, Tauri IPC handlers, and zero warnings.
5. `cargo test --lib` (inside `src-tauri`) — Run Rust unit tests for key sanitization, JSON schema parsing, ZIP guards, atomic exports, and draft recovery.
6. `npm run tauri build` — Run for release/packaging changes when verifying full Windows bundling.

> If a local host security policy (such as Windows Defender ASR) blocks local Cargo build scripts (`os error 5`), never bypass or disable host security controls. Report the exact error honestly and verify Rust jobs via GitHub Actions on `windows-latest`.

## 5. Independent Self-Review Pass
Before committing or reporting completion, inspect `git status --short` and `git diff` with a skeptical reviewer's eye:
- **Security & Secrets:** Confirm zero API keys (`AIza...`), tokens (`ghp_`, `gho_`, `sk-`), `.env` files, or raw secret leaks in code, tests, or logs.
- **Correctness & Edge Cases:** Check null/undefined guards, async race conditions, error paths, and cross-platform/Windows path handling.
- **Hygiene:** Confirm zero unused imports, dead files, debug logs, or unintended edits outside task scope.

## 6. PR-Ready Summary
Finish every completed task with a structured PR-ready summary containing:
- **What Changed:** Concise bullet list of modified/added files and behavior.
- **Verification Commands Run + Results:** Exact commands executed and their observed pass/fail/blocked outcomes.
- **Risks / Follow-Ups:** Known edge cases, environment blockers, or recommended next steps.
