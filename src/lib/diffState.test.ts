import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAcceptDiff,
  applyRevertDiff,
  applySectionReplacement,
  type PendingDiffMap,
} from "./diffState.ts";
import type { ProjectContext } from "../types/promptforge.ts";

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
