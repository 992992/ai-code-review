import { describe, it, expect } from "vitest";
import { parseConfig, mergeConfig, DEFAULT_CONFIG } from "../src/config.js";

describe("parseConfig", () => {
  it("returns default config for empty input", () => {
    const result = parseConfig("{}");
    expect(result).toBeDefined();
  });

  it("returns default config for null input", () => {
    const result = parseConfig("null");
    expect(result).toEqual(DEFAULT_CONFIG);
  });

  it("parses valid config", () => {
    const yaml = `
version: 1
review:
  severity:
    - security
    - bug
  max_files: 10
  max_lines_per_file: 200
  ignore:
    - "*.lock"
  custom_rules:
    - "No console.log"
llm:
  model: "claude-sonnet-4-20250514"
  max_tokens: 2048
`;
    const config = parseConfig(yaml);
    expect(config.review.max_files).toBe(10);
    expect(config.review.custom_rules).toContain("No console.log");
    expect(config.llm.max_tokens).toBe(2048);
  });

  it("falls back to defaults for invalid config", () => {
    const yaml = "version: 1\nreview:\n  severity: [invalid]";
    const config = parseConfig(yaml);
    expect(config.review.max_files).toBe(DEFAULT_CONFIG.review.max_files);
  });
});

describe("mergeConfig", () => {
  it("overrides specified fields", () => {
    const result = mergeConfig({
      review: { max_files: 5 },
    });
    expect(result.review.max_files).toBe(5);
    expect(result.review.max_lines_per_file).toBe(DEFAULT_CONFIG.review.max_lines_per_file);
  });

  it("overrides llm settings", () => {
    const result = mergeConfig({
      llm: { model: "claude-opus-4-8" },
    });
    expect(result.llm.model).toBe("claude-opus-4-8");
    expect(result.llm.max_tokens).toBe(DEFAULT_CONFIG.llm.max_tokens);
  });
});
