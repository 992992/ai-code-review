import { z } from "zod";
import yaml from "js-yaml";
import type { CodeReviewConfig, ReviewCategory } from "./types.js";

const REVIEW_CATEGORIES: readonly [ReviewCategory, ...ReviewCategory[]] = [
  "security",
  "bug",
  "style",
  "performance",
];

/**
 * 配置文件的 Zod 验证模式
 */
const configSchema = z.object({
  version: z.number().min(1).max(1),
  review: z.object({
    severity: z.array(z.enum(REVIEW_CATEGORIES)),
    max_files: z.number().min(1).max(100),
    max_lines_per_file: z.number().min(10).max(2000),
    ignore: z.array(z.string()),
    custom_rules: z.array(z.string()),
  }),
  llm: z.object({
    model: z.string(),
    max_tokens: z.number().min(100).max(32000),
  }),
});

/**
 * 默认配置
 */
export const DEFAULT_CONFIG: CodeReviewConfig = {
  version: 1,
  review: {
    severity: ["security", "bug", "style", "performance"],
    max_files: 30,
    max_lines_per_file: 500,
    ignore: [
      "*.lock",
      "package-lock.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "dist/**",
      "build/**",
      "**/*.min.js",
      "**/*.min.css",
      "**/generated/**",
      "**/*.generated.*",
      "*.png",
      "*.jpg",
      "*.gif",
      "*.ico",
      "*.svg",
      "*.woff*",
      "*.ttf",
      "*.eot",
    ],
    custom_rules: [],
  },
  llm: {
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
  },
};

/**
 * 解析并验证 .codereview.yml 配置
 */
export function parseConfig(yamlContent: string): CodeReviewConfig {
  const raw = yaml.load(yamlContent);

  if (!raw || typeof raw !== "object") {
    return DEFAULT_CONFIG;
  }

  try {
    return configSchema.parse(raw) as CodeReviewConfig;
  } catch {
    console.warn("⚠ .codereview.yml 配置格式无效，将使用默认配置");
    return DEFAULT_CONFIG;
  }
}

/**
 * 合并配置：用户配置覆盖默认值
 */
export function mergeConfig(raw: Record<string, unknown>): CodeReviewConfig {
  const merged = { ...DEFAULT_CONFIG };

  if (raw["review"] && typeof raw["review"] === "object") {
    const review = raw["review"] as Record<string, unknown>;
    if (review["severity"]) {
      merged.review.severity = review["severity"] as ReviewCategory[];
    }
    if (review["max_files"] !== undefined) merged.review.max_files = review["max_files"] as number;
    if (review["max_lines_per_file"] !== undefined) {
      merged.review.max_lines_per_file = review["max_lines_per_file"] as number;
    }
    if (review["ignore"]) merged.review.ignore = review["ignore"] as string[];
    if (review["custom_rules"]) merged.review.custom_rules = review["custom_rules"] as string[];
  }

  if (raw["llm"] && typeof raw["llm"] === "object") {
    const llm = raw["llm"] as Record<string, unknown>;
    if (llm["model"]) merged.llm.model = llm["model"] as string;
    if (llm["max_tokens"] !== undefined) merged.llm.max_tokens = llm["max_tokens"] as number;
  }

  return merged;
}
