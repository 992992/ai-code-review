import { describe, it, expect } from "vitest";
import { buildSystemPrompt, buildUserPrompt } from "../src/templates/review-prompt.js";

describe("buildSystemPrompt", () => {
  it("includes custom rules", () => {
    const prompt = buildSystemPrompt(["禁止 console.log"]);
    expect(prompt).toContain("禁止 console.log");
    expect(prompt).toContain("团队自定义规则");
  });

  it("does not include custom rules section when empty", () => {
    const prompt = buildSystemPrompt([]);
    expect(prompt).not.toContain("团队自定义规则");
  });
});

describe("buildUserPrompt", () => {
  it("includes filename and diff", () => {
    const prompt = buildUserPrompt("src/app.ts", "@@ -1 +1 @@\n-test\n+test2", 0, 3);
    expect(prompt).toContain("src/app.ts");
    expect(prompt).toContain("@@ -1 +1 @@");
    expect(prompt).toContain("1/3");
  });
});
