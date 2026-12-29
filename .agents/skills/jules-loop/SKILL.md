---
name: jules-loop
description: Autonomous plan -> branch -> implement -> self-verify -> review -> PR summary workflow for PromptForge.
---

# Jules-Style Autonomous Workflow

Follow this loop for every non-trivial feature, bugfix, or refactor in this repository:

## 1. Restate & Plan
- Restate the user's goal in 1–2 sentences.
- Write a short, numbered implementation plan naming the exact files to create or edit and the verification commands you will run.

## 2. Branch
- Never commit directly to `main` or `master`.
- Create or switch to a dedicated feature branch using a conventional prefix (`feat/...`, `fix/...`, `chore/...`, `refactor/...`).

## 3. Implement
- Keep changes minimal, modular, and aligned with `AGENTS.md` (no raw Gemini API keys in React/localStorage/`console`, sanitized Rust IPC errors, `#0F0C1B` Purple Glass aesthetic, hover tooltips on interactive controls).

## 4. Self-Verify
- Run the repository's real verification commands after your final edit:
  - `npm run test`
  - `npm run build`
  - `cargo check` (and `cargo test --lib` when native build scripts are unblocked) inside `src-tauri`
- Fix any failures or compiler warnings before proceeding.

## 5. Self-Review Pass
- Inspect `git diff` and `git status --short` for:
  - Leaked secrets, `.env` files, or API keys
  - Edge cases, race conditions, or unhandled errors
  - Unused imports, dead files, or unintended edits

## 6. PR Summary
Output a concise PR-ready summary containing:
- **What Changed:** Bullet list of files and behavior
- **Verification Commands Run + Results:** Exact commands and observed pass/fail output
- **Risks / Follow-Ups:** Any environment blockers or follow-up items
