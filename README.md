# PromptForge (Windows)

A lightweight native **Windows 11** desktop workstation built with **Tauri v2**, **Rust**, **React 19**, **TypeScript**, and **Tailwind CSS** that transforms plain-language app ideas into structured, AI-ready engineering blueprints and Google Stitch UI prompts.

## Features

- **Structured Input Deck & AI Spark:** Configure `appName`, `appIdea`, `targetPlatform` (`Android`, `Web App`, `Windows`, `Ubuntu`), `primaryLanguage` / `secondaryLanguage`, `complexityTier` (`Simple`, `Balanced`, `Pro`), and `authSecurity` with inline AI expansion diffs (Accept / Revert) and live stack Pros/Cons trade-offs.
- **Blueprint Console:** Generate, edit, and compare `spec.md`, `plan.md`, `tasks.md`, `AGENTS.md`, and `design.md` with syntax-highlighted line numbers, Raw Markdown mode, Side-by-Side Compare View, and a right-click **Enhance with AI** context menu.
- **Stitch Studio (Prompt Bundler & In-Memory ZIP Importer):**
  - Generates a **Global Aesthetic Token Prompt** and sequential per-screen & per-menu prompts tailored to your app and target platform.
  - Includes **AI Enhance** and an optional **Custom Stitch Direction** box with **AI Flesh Out**.
  - Parses completed Google Stitch `.zip` exports **in memory** inside Rust (zero temp files) to sync extracted hex swatches, font stacks, radii/spacing tokens, and screen manifests directly into `design.md` and `tasks.md`.
- **Windows Credential Manager Security:** Gemini API keys are stored and read exclusively in Rust via `keyring` (Windows Credential Manager) and are never stored in React state, `localStorage`, or plaintext disk files.
- **Export & Local Drafts:** Save blueprints atomically to a folder, export as a `.zip` archive, or switch between saved project drafts.

## Tech Stack

- **Desktop Shell & Backend:** Tauri v2, Rust (Tokio, `reqwest`, `keyring`, `zip`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Target OS:** Windows 11 (WebView2)

## Prerequisites

- [Node.js](https://nodejs.org/) (v22+)
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- [Tauri v2 Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows) (Microsoft C++ Build Tools & WebView2)

## Getting Started

```powershell
# Install frontend dependencies
npm ci

# Run the desktop app in development mode
npm run tauri dev
```

On first launch, open **Settings** (or the onboarding modal) and enter your Gemini API key—it will be saved in Windows Credential Manager.

## Verification & Build Commands

```powershell
# Frontend unit tests
npm run test

# TypeScript check + production Vite bundle
npm run build

# Rust typecheck and unit tests (run inside src-tauri)
Push-Location src-tauri
cargo check
cargo test --lib
Pop-Location

# Full Windows installer build (MSI & NSIS)
npm run tauri build
```

## Project Structure

```text
├── src/
│   ├── components/   # UI components (TitleBar, InputDeck, BlueprintConsole, StitchPanel, modals)
│   ├── lib/          # Tauri IPC wrappers, stack metadata, diff helpers, tests
│   └── types/        # Shared TypeScript interfaces matching Rust serde structs
├── src-tauri/
│   ├── src/commands/ # Tauri IPC handlers (keyring_cmd, gemini_cmd, stitch_zip_cmd, fs_cmd)
│   ├── tauri.conf.json
│   └── Cargo.toml
└── .github/workflows/
    ├── ci-cd.yml     # CI checks (test, build, cargo check)
    └── release.yml   # Windows MSI & NSIS release + optional Tauri updater signing
```

## Releases

GitHub Actions builds Windows MSI and NSIS installers on `v*` tag pushes (or manual `workflow_dispatch` runs via `.github/workflows/release.yml`). See the [Releases](https://github.com/defiqantcoder/Win-Promptforge/releases) page for pre-built installers.
