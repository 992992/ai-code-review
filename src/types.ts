/** 审查输出标签（评论严重级别） */
export type Severity = "error" | "warning" | "info";

/** 审查类别（配置中定义要检查什么） */
export type ReviewCategory = "security" | "bug" | "style" | "performance";

/** 单条审查评论 */
export interface ReviewComment {
  /** 文件路径 */
  file: string;
  /** 行号 */
  line: number;
  /** 严重级别 */
  severity: Severity;
  /** 评论内容 */
  message: string;
  /** 建议修复方案（可选） */
  suggestion?: string;
}

/** Claude 返回的审查响应 */
export interface ReviewResponse {
  comments: ReviewComment[];
  summary: string;
}

/** 审查结果（内部） */
export interface ReviewResult {
  owner: string;
  repo: string;
  prNumber: number;
  headSha: string;
  comments: ReviewComment[];
  summary: string;
}

/** 配置文件结构 */
export interface CodeReviewConfig {
  version: number;
  review: {
    severity: ReviewCategory[];
    max_files: number;
    max_lines_per_file: number;
    ignore: string[];
    custom_rules: string[];
  };
  llm: {
    model: string;
    max_tokens: number;
  };
}

/** PR diff 文件块 */
export interface DiffFile {
  filename: string;
  patch: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
}
