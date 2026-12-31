import type {
  BlueprintBundle,
  StitchZipSummary,
  TargetPlatform,
} from "../types/promptforge";

export interface LanguageOption {
  name: string;
  badge: string;
  badgeClass: string;
  shortDesc: string;
  beginnerDesc: string;
  pros: string[];
  cons: string[];
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    name: "Rust",
    badge: "RS",
    badgeClass: "bg-[#F97316]/[0.16] border-[#F97316]/[0.34] text-[#FB923C]",
    shortDesc: "Memory-safe native performance with minimal RAM.",
    beginnerDesc:
      "Fast, secure systems language that produces tiny apps—ideal for 8GB RAM laptops, though harder to learn at first.",
    pros: ["Tiny binary & low RAM", "Memory-safe async I/O", "Native keyring crate"],
    cons: ["Slower compile times", "Steeper lifetime curve"],
  },
  {
    name: "Python",
    badge: "PY",
    badgeClass: "bg-[#EAB308]/[0.14] border-[#EAB308]/[0.32] text-[#FACC15]",
    shortDesc: "Rapid prototyping & rich AI/data ecosystem.",
    beginnerDesc:
      "Easy-to-read language packed with AI and automation libraries, though packaged desktop apps use more RAM.",
    pros: ["Rapid prototyping speed", "Rich AI & data ecosystem", "Readable team code"],
    cons: ["Higher runtime RAM usage", "Heavier desktop packaging"],
  },
  {
    name: "TypeScript / React",
    badge: "TS",
    badgeClass: "bg-[#38BDF8]/[0.14] border-[#38BDF8]/[0.30] text-[#7DD3FC]",
    shortDesc: "Type-safe modern UI with component reuse.",
    beginnerDesc:
      "Adds safety checks to JavaScript so building interactive screens and forms catches bugs before you run the app.",
    pros: ["Fast UI iteration", "Strong typed IPC contracts", "Huge component ecosystem"],
    cons: ["Requires bundle discipline", "WebView overhead vs native"],
  },
  {
    name: "Kotlin",
    badge: "KT",
    badgeClass: "bg-[#A855F7]/[0.16] border-[#A855F7]/[0.34] text-[#C084FC]",
    shortDesc: "Modern null-safe JVM & first-class Android.",
    beginnerDesc:
      "Google's preferred language for Android apps—concise and safe, though JVM apps consume more memory than Rust.",
    pros: ["First-class Android SDK", "Null-safe concise syntax", "Coroutines for async I/O"],
    cons: ["JVM memory footprint", "Less ideal for tiny CLI tools"],
  },
  {
    name: "C# / .NET",
    badge: "C#",
    badgeClass: "bg-[#6366F1]/[0.16] border-[#6366F1]/[0.34] text-[#818CF8]",
    shortDesc: "Mature Windows tooling & fast async runtime.",
    beginnerDesc:
      "Microsoft's flagship app language with great Windows integration and visual tools, though builds are larger than Rust.",
    pros: ["Mature Windows tooling", "Strong async/await runtime", "High IDE productivity"],
    cons: ["Larger self-contained build", "Heavier than native Rust"],
  },
] as const;

export const NONE_LANGUAGE_OPTION: LanguageOption = {
  name: "None",
  badge: "—",
  badgeClass: "bg-white/[0.05] border-[#A78BFA]/[0.18] text-[#8479A6]",
  shortDesc: "Single-language stack only.",
  beginnerDesc: "Skip adding a second language if your app can run cleanly with just the primary stack.",
  pros: [],
  cons: [],
};

export const PRIMARY_LANGUAGES = LANGUAGE_OPTIONS.map((l) => l.name);
export const SECONDARY_LANGUAGES = [...PRIMARY_LANGUAGES, "None"];

export const PLATFORM_LIST: readonly TargetPlatform[] = [
  "Android",
  "Web App",
  "Windows",
  "Ubuntu",
] as const;

export const PLATFORM_DELTAS: Record<
  TargetPlatform,
  { title: string; deltas: string; beginnerNote: string }
> = {
  Android: {
    title: "Android Blueprint Deltas",
    deltas: "Scoped Storage • Keystore • APK/AAB",
    beginnerNote:
      "Adapts specs for mobile permissions, Android Keystore secret encryption, and Play-ready APK/AAB packaging.",
  },
  "Web App": {
    title: "Web App Blueprint Deltas",
    deltas: "IndexedDB • OAuth/JWT • Static/Edge",
    beginnerNote:
      "Configures browser-safe storage, token-based server auth, and lightweight static or edge deployment rules.",
  },
  Windows: {
    title: "Windows Blueprint Deltas",
    deltas: "AppData • Credential Manager • MSIX/EXE",
    beginnerNote:
      "Targets Windows 11 with encrypted Credential Manager API key storage, native dialogs, and slim EXE/MSIX bundles.",
  },
  Ubuntu: {
    title: "Ubuntu Blueprint Deltas",
    deltas: "XDG paths • Secret Service • .deb/AppImage",
    beginnerNote:
      "Follows Linux XDG folders, GNOME/Secret Service keyring storage, and .deb or AppImage desktop packaging.",
  },
};

export function findLanguageOption(name: string | null): LanguageOption {
  if (!name || name === "None") return NONE_LANGUAGE_OPTION;
  const normalized = name.toLowerCase();
  const exact = LANGUAGE_OPTIONS.find((opt) => opt.name.toLowerCase() === normalized);
  if (exact) return exact;
  if (normalized.startsWith("rust")) return LANGUAGE_OPTIONS[0];
  if (normalized.startsWith("python")) return LANGUAGE_OPTIONS[1];
  if (normalized.startsWith("typescript") || normalized.startsWith("react")) return LANGUAGE_OPTIONS[2];
  if (normalized.startsWith("kotlin")) return LANGUAGE_OPTIONS[3];
  if (normalized.startsWith("c#") || normalized.startsWith("csharp") || normalized.includes(".net")) {
    return LANGUAGE_OPTIONS[4];
  }
  return LANGUAGE_OPTIONS[0];
}

export function extractMentionedLanguages(text: string): {
  primary: string | null;
  secondary: string | null;
} {
  const lower = text.toLowerCase();
  const matches: Array<{ idx: number; name: string }> = [];
  const patterns: Array<{ regex: RegExp; name: string }> = [
    { regex: /\brust\b/, name: "Rust" },
    { regex: /\bpython\b/, name: "Python" },
    { regex: /\btypescript\b|\breact\b/, name: "TypeScript / React" },
    { regex: /\bkotlin\b/, name: "Kotlin" },
    { regex: /c#|\.net\b/, name: "C# / .NET" },
  ];
  for (const p of patterns) {
    const m = lower.match(p.regex);
    if (m && m.index !== undefined) {
      matches.push({ idx: m.index, name: p.name });
    }
  }
  matches.sort((a, b) => a.idx - b.idx);
  return {
    primary: matches[0]?.name ?? null,
    secondary: matches[1]?.name ?? null,
  };
}

export interface StackTradeOffs {
  pros: string[];
  cons: string[];
}

export function getStackTradeOffs(primary: string, secondary: string | null): StackTradeOffs {
  const base = findLanguageOption(primary);
  if (!secondary || secondary === "None") {
    return { pros: base.pros, cons: base.cons };
  }
  const extra = findLanguageOption(secondary);
  if (extra.name === "None" || extra.name === base.name) {
    return { pros: base.pros, cons: base.cons };
  }
  return {
    pros: [base.pros[0], base.pros[1], extra.pros[0]],
    cons: [base.cons[0], extra.cons[1] ?? base.cons[1]],
  };
}

export const DEFAULT_AUTH_SECURITY =
  "Store Gemini API keys in Windows Credential Manager via the keyring crate; enforce zero plaintext secrets written to disk.";

export const DEFAULT_DESIGN_MD = `# Design Specification (\`design.md\`)

> Drop a completed Google Stitch \`.zip\` archive in **Stitch Studio** to replace this template with exact extracted hex swatches, font stacks, radii, spacing tokens, and detected screen manifests.

## 1. Baseline Purple Glass Palette
| Hex | Token / Semantic Role |
| :--- | :--- |
| \`#0F0C1B\` | \`dark-background\` / Primary obsidian-violet canvas |
| \`#2D214A\` | \`grape-hover\` / Interactive grape-glass highlight |
| \`#A855F7\` | \`electric-violet\` / Primary CTA & focus accent |
| \`#34D399\` | \`mint-status\` / Connected vault & diff-accept pill |

## 2. Typography & Font Stack
- **Space Grotesk** — Primary / Display
- **Geist** — Body / UI Controls
- **Space Mono** — Monospace / Code & Tokens`;

const STITCH_TASKS_HEADER = "## Stitch UI Screen Manifest";

export function syncStitchScreensIntoTasks(
  existingTasksMd: string,
  summary: StitchZipSummary
): string {
  const base = existingTasksMd.includes(STITCH_TASKS_HEADER)
    ? existingTasksMd.slice(0, existingTasksMd.indexOf(STITCH_TASKS_HEADER)).trimEnd()
    : existingTasksMd.trimEnd();

  if (summary.screens.length === 0) {
    return base;
  }

  const lines = summary.screens.map((screen) => {
    const detail =
      screen.highlights.length > 0 ? ` — ${screen.highlights.slice(0, 2).join(", ")}` : "";
    return `- [ ] Port **${screen.title}** (\`${screen.htmlPath}\`)${detail}`;
  });

  return `${base}\n\n${STITCH_TASKS_HEADER} (${summary.zipName})\n${lines.join("\n")}`;
}

export function syncStitchScreensIntoPrompts(
  existingPrompts: string[],
  summary: StitchZipSummary
): string[] {
  if (summary.screens.length === 0) {
    return existingPrompts;
  }
  return summary.screens.map((screen) => {
    const landmarks =
      screen.highlights.length > 0
        ? `Key sections: ${screen.highlights.join(" • ")}.`
        : "Port layout and tokens faithfully into React components.";
    return `${screen.title} — Source: ${screen.htmlPath}. ${landmarks}`;
  });
}

export const DEFAULT_PROMPTS_MD = `# PromptForge — AI Coding Agent Prompts (\`prompts.md\`)

## 1. Kickoff / Repo Scaffold Prompt
\`\`\`\`text
Read spec.md, plan.md, tasks.md, AGENTS.md, and design.md before making edits. Scaffold the repository structure matching spec.md, keep API keys exclusively in Windows Credential Manager via keyring-rs, and never write plaintext secrets to disk or logs.
\`\`\`\`

## 2. Per-Phase Implementation Prompts

### 2.1 Phase 1: Rust IPC & Keyring Bridge
\`\`\`\`text
Implement set_api_key, has_api_key, and delete_api_key inside src-tauri/src/commands/keyring_cmd.rs using keyring-rs, plus sanitized Gemini/Ollama requests in gemini_cmd.rs. Mock external network/keyring I/O in unit tests and confirm cargo test passes.
\`\`\`\`

### 2.2 Phase 2: Split-Pane Workstation & AI Spark
\`\`\`\`text
Wire Input Deck state in src/App.tsx and src/components/InputDeck.tsx to BlueprintConsole.tsx with inline AI diff Accept/Revert controls and Ctrl+1–7 tab navigation. Run npm run test and npm run build after changes.
\`\`\`\`

### 2.3 Phase 3: Stitch Studio ZIP Importer
\`\`\`\`text
Parse Stitch .zip exports in memory inside src-tauri/src/commands/stitch_zip_cmd.rs with zero temp files, sync canonical tokens into design.md and stitch-prompt.txt, and surface unresolved drift in ExportConfirmModal.tsx.
\`\`\`\`

## 3. Security & Test Verification Prompt
\`\`\`\`text
Audit owned vs forbidden paths in AGENTS.md, verify zero plaintext secrets or unredacted API keys in logs/console output, confirm all external I/O is mocked in tests, and run: npm run test, npm run build, cargo check, and cargo test (inside src-tauri).
\`\`\`\`

## 4. Troubleshooting / Rollback Prompt
\`\`\`\`text
If generation, Stitch sync, or export fails, inspect pre-export validation diagnostics first, revert incomplete temp-file swaps cleanly, preserve user edits via undo/revert history, and re-run the failing unit test suite before retrying.
\`\`\`\``;

export const DEFAULT_BLUEPRINTS: BlueprintBundle = {
  specMd: `# PromptForge — Technical Specification (Windows 11)

## 1. Core Architecture & Local Runtime
- Host shell: Tauri v2 + WebView2 (Windows 11 Purple Glass surface)
- Native core: Rust async Tokio runtime handling filesystem export & ZIP parsing
- Frontend UI: React 19 + TypeScript + Tailwind Purple Glass design tokens

## 2. Authentication & Secret Storage
- Gemini API keys stored exclusively via Windows Credential Manager (\`keyring-rs\`)
- Zero plaintext \`.env\` or JSON secret caches written to \`%APPDATA%\`

## 3. Deliverable Artifacts
- Generates \`spec.md\`, \`plan.md\`, \`tasks.md\`, \`AGENTS.md\`, \`prompts.md\`, \`design.md\`, and \`stitch-prompt.txt\`
- In-memory Stitch \`.zip\` importer syncs extracted \`design.md\` tokens directly`,
  planMd: `# Phase 1: Rust IPC & Keyring Bridge
- Implement \`set_api_key\`, \`has_api_key\`, and \`delete_api_key\` backed by \`keyring\`.
- Route Gemini requests through a single \`OnceLock<reqwest::Client>\` with sanitized errors.

# Phase 2: Split-Pane Workstation & AI Spark
- Wire Input Deck state to live Markdown blueprint preview with diff accept/revert.

# Phase 3: Stitch Studio ZIP Importer
- Parse Stitch \`.zip\` exports in memory via \`zip-rs\` with zero temp files.`,
  tasksMd: `# Execution Checklist
- [x] Configure Purple Glass Tailwind tokens & Space Grotesk / Geist fonts
- [x] Build 4-Way Target Platform Switcher & Trade-Off Card
- [ ] Bind \`Ctrl+Enter\` to Gemini blueprint generation
- [ ] Import Stitch \`.zip\` archive to sync \`design.md\` & screen tasks`,
  agentsMd: `# AGENTS.md — Coding Agent Guardrails
- Never persist API keys to disk; always invoke \`keyring::Entry::new("PromptForge", "gemini_api_key")\`.
- Keep all UI components aligned to Purple Glass semantic tokens (\`#0F0C1B\`).
- Run \`cargo check\` inside \`src-tauri\` after backend changes.`,
  promptsMd: DEFAULT_PROMPTS_MD,
  designMd: DEFAULT_DESIGN_MD,
  stitchGlobalPrompt:
    "Theme: #0F0C1B Purple Glass obsidian-violet dark mode • Surfaces: translucent grape-glass panels (#191230/72, #1E1636/62) with 24px backdrop blur & 1px #A78BFA/20 borders • Accents: #A855F7 electric violet primary CTAs, #C084FC AI spark glow, #34D399 mint status & diff-accept pills, #F59E0B amber warning • Typography: Space Grotesk (headlines), Geist (UI controls), Space Mono (code, tokens, line numbers) • Radii: 8px–12px cards, 999px status pills • Chrome: slim native Windows 11 frameless title bar with subtle top-edge inner highlight.",
  stitchScreenPrompts: [
    "Top Title Bar & Menu Suite — Slim 38px native Windows 11 frameless title bar with geometric violet spark logo, interactive File / Edit / Blueprints / View / Help dropdown menus with keyboard shortcut hints (Ctrl+N, Ctrl+S, Ctrl+I), centered Workspace Folder status pill, mint API Vault Connected dot, Settings gear button, and native minimize/maximize/close caption controls.",
    "File, Edit, Blueprints, View & Help Dropdown Menus — Translucent #18112E/95 grape-glass popover menus anchored beneath the title bar with 1px #A78BFA/25 borders, 24px blur, icon + label + right-aligned monospace shortcut rows, subtle #2D214A hover states, and destructive/action separators.",
    "Main Split-Pane Workstation (Input Deck + Blueprint Console) — Responsive 12-column split workspace: left 5-col Input Deck housing Application Name, App Idea, 4-Way Target Platform Switcher (Android / Web App / Windows / Ubuntu), Primary & Secondary Language Stack selectors with live Pros/Cons card, Complexity Tier selector, Auth & Security field, and bottom Generate Blueprints CTA; right 7-col Blueprint Console with file tabs, toolbar, and live editor.",
    "AI Spark Inline Diff & Accept/Revert Bar — Grape-glass input field state showing mint-highlighted AI-expanded text (#10B981/15 fill, #10B981/35 bottom border), context-used pill tags (Target OS, Primary, Tier), concise architectural trade-off bullets, and inline Accept / Revert action buttons.",
    "Blueprint Console & Right-Click Editor Context Menu — Tabbed Markdown viewer/editor (spec.md, plan.md, tasks.md, AGENTS.md, design.md) with line-numbered syntax highlighting, Raw Markdown toggle, Side-by-Side Compare View, and a right-click context menu offering Copy Selection, Copy Entire File, Enhance with AI, Toggle Raw Markdown, and Reveal in Explorer.",
    "Stitch Studio Pipeline & ZIP Importer — Dedicated tab with Prompt Bundler header (AI Enhance + Copy All Prompts in Sequence buttons), Global Aesthetic Token card, optional Custom Stitch Direction textarea with AI Flesh Out spark button, collapsible per-screen/per-menu prompt accordion rows, and an in-memory drag-and-drop .zip importer showing extracted hex swatches, font stack, radii/spacing scale, and screen manifest.",
    "Onboarding / First-Run Welcome Modal — Centered grape-glass modal with 3-step horizontal setup indicator (Connect API Key, Choose Output Folder, Launch Workstation), masked Gemini API key input saved to Windows Credential Manager, folder browse row, and primary Launch Workstation CTA.",
    "Settings & Theme Preferences Modal — Centered modal with Windows Credential Manager API key status badge, masked key update/delete controls, Purple Glass / Midnight Obsidian theme preset cards, Windows 11 Mica backdrop toggle, and keyboard shortcut reference link.",
    "Export & Save Confirmation Modal — Pre-flight export dialog listing target output folder, subfolder creation toggle, overwrite protection checkbox, individual blueprint file checkboxes (spec.md, plan.md, tasks.md, AGENTS.md, design.md, stitch-prompt.txt), and Save to Folder / Export ZIP actions.",
    "Recent Drafts & Keyboard Shortcuts Modals — Local draft switcher modal displaying saved project cards with timestamps, platform/stack badges, and delete actions; plus a clean two-column Keyboard Shortcuts cheat sheet modal.",
  ],
};
