import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAcceptDiff,
  applyRevertDiff,
  applySectionReplacement,
  mergeSyncedDesignState,
  type PendingDiffMap,
} from "./diffState.ts";
import type { BlueprintBundle, ProjectContext } from "../types/promptforge.ts";

const BASE_CONTEXT: ProjectContext = {
  appName: "PromptForge",
  appIdea: "Desktop blueprint workstation",
  targetPlatform: "Windows",
  primaryLanguage: "Rust",
  secondaryLanguage: "TypeScript / React",
  complexityTier: "Balanced",
  authSecurity: "Store API key in Windows Credential Manager.",
};

test("applyAcceptDiff commits suggestedValue and clears pending diff", () => {
  const pending: PendingDiffMap = {
    authSecurity: {
      suggestedValue: "Use keyring-rs with Windows Credential Manager.",
      previousValue: BASE_CONTEXT.authSecurity,
      contextUsed: ["Target OS: Windows", "Primary: Rust"],
      tradeOffs: ["OS-encrypted vault"],
    },
  };

  const { nextContext, nextDiffs, applied } = applyAcceptDiff(
    BASE_CONTEXT,
    pending,
    "authSecurity"
  );
  assert.equal(applied, true);
  assert.equal(nextContext.authSecurity, "Use keyring-rs with Windows Credential Manager.");
  assert.equal(nextDiffs.authSecurity, undefined);
});

test("applyRevertDiff restores previousValue and clears pending diff", () => {
  const modified: ProjectContext = {
    ...BASE_CONTEXT,
    authSecurity: "Temporary edited text",
  };
  const pending: PendingDiffMap = {
    authSecurity: {
      suggestedValue: "AI suggested text",
      previousValue: BASE_CONTEXT.authSecurity,
      contextUsed: ["Target OS: Windows"],
      tradeOffs: [],
    },
  };

  const { nextContext, nextDiffs } = applyRevertDiff(modified, pending, "authSecurity");
  assert.equal(nextContext.authSecurity, BASE_CONTEXT.authSecurity);
  assert.equal(nextDiffs.authSecurity, undefined);
});

test("applySectionReplacement replaces only the exact textarea range even on duplicate lines", () => {
  const doc = "## Notes\n- Shared bullet\n\n## Details\n- Shared bullet\n";
  const targetText = "- Shared bullet";
  const secondStart = doc.lastIndexOf(targetText);
  const secondEnd = secondStart + targetText.length;

  const res = applySectionReplacement(
    doc,
    { text: targetText, range: { start: secondStart, end: secondEnd } },
    "- Enhanced second bullet"
  );

  assert.equal(res.error, undefined);
  assert.equal(
    res.content,
    "## Notes\n- Shared bullet\n\n## Details\n- Enhanced second bullet\n"
  );
});

test("applySectionReplacement refuses ambiguous duplicate text without an explicit range", () => {
  const doc = "- Shared bullet\n- Shared bullet\n";
  const res = applySectionReplacement(doc, { text: "- Shared bullet" }, "- New");
  assert.ok(res.error);
  assert.equal(res.content, doc);
});

test("mergeSyncedDesignState preserves concurrent edits while applying Stitch and stale warnings", () => {
  const latest: BlueprintBundle = {
    specMd: "# Spec\nLatest user edit in spec.md",
    planMd: "# Plan\nLatest plan edit\n\n## [STALE DESIGN SYNC WARNING]\n- [STALE] old warning",
    tasksMd: "- [ ] Latest task edit",
    agentsMd: "# AGENTS\nLatest agent edit",
    promptsMd: "# Prompts",
    designMd: "# Design\nUpdated design content",
    stitchGlobalPrompt: "Old global",
    stitchScreenPrompts: ["Old screen"],
  };
  const synced: BlueprintBundle = {
    specMd: "# Spec\nStale snapshot\n\n## [STALE DESIGN SYNC WARNING]\n- [STALE] #FF0000",
    planMd: "# Plan\nStale snapshot",
    tasksMd: "- [ ] Stale task",
    agentsMd: "# AGENTS\nStale snapshot",
    promptsMd: "# Prompts",
    designMd: "# Design\nOlder design snapshot",
    stitchGlobalPrompt: "New global tokens",
    stitchScreenPrompts: ["New screen"],
  };

  const merged = mergeSyncedDesignState(latest, synced);
  assert.equal(merged.tasksMd, latest.tasksMd);
  assert.equal(merged.designMd, latest.designMd);
  assert.ok(merged.specMd.startsWith("# Spec\nLatest user edit in spec.md"));
  assert.ok(merged.specMd.includes("## [STALE DESIGN SYNC WARNING]\n- [STALE] #FF0000"));
  assert.equal(merged.planMd, "# Plan\nLatest plan edit");
  assert.equal(merged.agentsMd, "# AGENTS\nLatest agent edit");
  assert.equal(merged.stitchGlobalPrompt, "New global tokens");
  assert.deepEqual(merged.stitchScreenPrompts, ["New screen"]);
});
