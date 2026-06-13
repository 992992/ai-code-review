import { createHash } from "node:crypto";
import { minimatch } from "minimatch";
import pMap from "p-map";
import type { Probot } from "probot";
import type {
  ReviewComment,
  ReviewResult,
  DiffFile,
  CodeReviewConfig,
} from "./types.js";
import { DEFAULT_CONFIG, parseConfig, mergeConfig } from "./config.js";
import { getLlmClient } from "./llm.js";

/**
 * 评论去重缓存（LRU 风格，按 PR 分组）
 */
class ReviewCache {
  private cache = new Map<string, Set<string>>();

  /**
   * 生成评论的去重 hash
   */
  private hash(file: string, line: number, message: string): string {
    return createHash("md5").update(`${file}:${line}:${message}`).digest("hex");
  }

  /**
   * 检查是否已存在
   */
  has(prKey: string, file: string, line: number, message: string): boolean {
    const h = this.hash(file, line, message);
    return this.cache.get(prKey)?.has(h) ?? false;
  }

  /**
   * 添加评论 hash
   */
  add(prKey: string, file: string, line: number, message: string): void {
    const h = this.hash(file, line, message);
    if (!this.cache.has(prKey)) {
      this.cache.set(prKey, new Set());
    }
    this.cache.get(prKey)!.add(h);
  }

  /**
   * 清理特定 PR 中被修改文件的缓存
   */
  clearForChangedFiles(prKey: string, changedFiles: string[]): void {
    // 简化实现：文件变更时清除整个 PR 缓存
    this.cache.delete(prKey);
  }

  /**
   * 限制缓存大小
   */
  prune(maxEntries = 50): void {
    if (this.cache.size > maxEntries) {
      const keys = [...this.cache.keys()];
      for (const key of keys.slice(0, this.cache.size - maxEntries)) {
        this.cache.delete(key);
      }
    }
  }
}

const reviewCache = new ReviewCache();

/**
 * 判断文件是否应被忽略
 */
function shouldIgnore(filename: string, ignorePatterns: string[]): boolean {
  return ignorePatterns.some((pattern) => minimatch(filename, pattern, { dot: true }));
}

/**
 * 截断过长的 diff
 */
function truncateDiff(patch: string, maxLines: number): string {
  const lines = patch.split("\n");
  if (lines.length <= maxLines) return patch;

  const half = Math.floor(maxLines / 2);
  const head = lines.slice(0, half);
  const tail = lines.slice(-half);
  return [
    ...head,
    `... (省略 ${lines.length - maxLines} 行) ...`,
    ...tail,
  ].join("\n");
}

/**
 * 从 PR 获取 diff 文件列表
 */
async function getPrDiff(
  context: ProbotContext,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<DiffFile[]> {
  const { data: files } = await context.octokit.pulls.listFiles({
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  });

  return files.map((f: { filename: string; patch?: string; status: string; additions: number; deletions: number; changes: number }) => ({
    filename: f.filename,
    patch: f.patch ?? "",
    status: f.status,
    additions: f.additions,
    deletions: f.deletions,
    changes: f.changes,
  }));
}

/**
 * 获取仓库中的 .codereview.yml 配置
 */
async function getRepoConfig(
  context: ProbotContext,
  owner: string,
  repo: string,
): Promise<CodeReviewConfig> {
  try {
    const { data } = await context.octokit.repos.getContent({
      owner,
      repo,
      path: ".codereview.yml",
    });

    if ("content" in data && data.content) {
      const yamlContent = Buffer.from(data.content, "base64").toString("utf-8");
      return parseConfig(yamlContent);
    }
  } catch {
    // 文件不存在，使用默认配置
  }

  return DEFAULT_CONFIG;
}

/**
 * Probot 上下文简化类型
 */
interface ProbotContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  octokit: any;
  log: Probot["log"];
}

/**
 * 主要审查流程
 */
export async function reviewPullRequest(
  context: ProbotContext,
  owner: string,
  repo: string,
  prNumber: number,
  headSha: string,
): Promise<ReviewResult | null> {
  const log = context.log;

  log.info(`开始审查 PR: ${owner}/${repo}#${prNumber}`);

  // 1. 加载配置
  const config = await getRepoConfig(context, owner, repo);

  // 2. 获取 diff
  let files: DiffFile[];
  try {
    files = await getPrDiff(context, owner, repo, prNumber);
  } catch (err) {
    log.error(`获取 PR diff 失败: ${err}`);
    return null;
  }

  // 3. 过滤文件
  const reviewFiles = files.filter((f) => {
    if (!f.patch || f.patch.trim() === "") return false;
    if (shouldIgnore(f.filename, config.review.ignore)) {
      log.info(`忽略文件: ${f.filename}`);
      return false;
    }
    return true;
  });

  if (reviewFiles.length === 0) {
    log.info("没有需要审查的文件");
    return null;
  }

  if (reviewFiles.length > config.review.max_files) {
    log.warn(
      `PR 包含 ${reviewFiles.length} 个文件，超过限制 ${config.review.max_files}，将只审查前 ${config.review.max_files} 个`,
    );
    reviewFiles.splice(config.review.max_files);
  }

  // 4. 调用 LLM 审查每个文件
  const llm = getLlmClient();

  const allComments: ReviewComment[] = [];
  const summaries: string[] = [];
  const prKey = `${owner}/${repo}#${prNumber}`;

  const results = await pMap(
    reviewFiles,
    async (file, index) => {
      const patch = truncateDiff(file.patch, config.review.max_lines_per_file);

      try {
        const result = await llm.reviewFileDiff(
          file.filename,
          patch,
          index,
          reviewFiles.length,
          {
            customRules: config.review.custom_rules,
            model: config.llm.model,
            maxTokens: config.llm.max_tokens,
          },
        );

        // 过滤去重
        const newComments = result.comments.filter((c) => {
          if (reviewCache.has(prKey, c.file, c.line, c.message)) {
            return false;
          }
          reviewCache.add(prKey, c.file, c.line, c.message);
          return true;
        });

        // 修正文件名为 PR 中的实际文件名
        const normalizedComments = newComments.map((c) => ({
          ...c,
          file: c.file || file.filename,
        }));

        return {
          comments: normalizedComments,
          summary: result.summary,
        };
      } catch (err) {
        log.error(`审查文件 ${file.filename} 失败: ${err}`);
        return { comments: [], summary: "" };
      }
    },
    { concurrency: 3 },
  );

  for (const r of results) {
    allComments.push(...r.comments);
    if (r.summary) summaries.push(r.summary);
  }

  reviewCache.prune();

  const overallSummary =
    summaries.length > 0
      ? summaries.join("\n\n")
      : "代码审查完成。";

  return {
    owner,
    repo,
    prNumber,
    headSha,
    comments: allComments,
    summary: overallSummary,
  };
}

/**
 * 将审查结果发布为 PR Review
 */
export async function postReview(
  context: ProbotContext,
  result: ReviewResult,
): Promise<void> {
  const log = context.log;

  // 过滤掉 line 为 0 或无效的评论
  const validComments = result.comments.filter((c) => c.line > 0 && c.message);

  if (validComments.length === 0) {
    // 没有需要 inline 的评论，仅发布 summary
    try {
      await context.octokit.issues.createComment({
        owner: result.owner,
        repo: result.repo,
        issue_number: result.prNumber,
        body: `## 🤖 AI Code Review 完成\n\n${result.summary}\n\n---\n*Powered by [AI Code Review Bot](https://github.com)*`,
      });
      log.info("已发布 PR summary comment（无 inline 评论）");
    } catch (err) {
      log.error(`发布 summary comment 失败: ${err}`);
    }
    return;
  }

  // 分组评论：severity 为 error 的用 REQUEST_CHANGES，否则用 COMMENT
  const hasErrors = validComments.some((c) => c.severity === "error");

  try {
    await context.octokit.pulls.createReview({
      owner: result.owner,
      repo: result.repo,
      pull_number: result.prNumber,
      commit_id: result.headSha,
      event: hasErrors ? "REQUEST_CHANGES" : "COMMENT",
      body: `## 🤖 AI Code Review\n\n${result.summary}\n\n共发现 ${validComments.length} 个问题。\n\n---\n*Powered by [AI Code Review Bot](https://github.com)*`,
      comments: validComments.map((c) => ({
        path: c.file,
        line: c.line,
        body: `**${severityLabel(c.severity)}** ${c.message}${c.suggestion ? `\n\n💡 建议: ${c.suggestion}` : ""}`,
      })),
    });

    log.info(
      `已发布 PR review: ${validComments.length} 条评论 (${hasErrors ? "REQUEST_CHANGES" : "COMMENT"})`,
    );
  } catch (err) {
    log.error(`发布 PR review 失败: ${err}`);

    // 降级：发布为普通 comment
    try {
      const commentBody = [
        "## 🤖 AI Code Review",
        "",
        result.summary,
        "",
        `共发现 ${validComments.length} 个问题：`,
        "",
        ...validComments.map(
          (c, i) =>
            `${i + 1}. **\`${c.file}:${c.line}\`** [${severityLabel(c.severity)}] ${c.message}`,
        ),
        "",
        "---",
        "*Powered by [AI Code Review Bot](https://github.com)*",
      ].join("\n");

      await context.octokit.issues.createComment({
        owner: result.owner,
        repo: result.repo,
        issue_number: result.prNumber,
        body: commentBody,
      });
      log.info("已发布降级 summary comment");
    } catch (err2) {
      log.error(`发布降级 comment 也失败: ${err2}`);
    }
  }
}

function severityLabel(severity: string): string {
  switch (severity) {
    case "error":
      return "🔴 严重";
    case "warning":
      return "🟡 警告";
    case "info":
      return "🔵 建议";
    default:
      return "📝";
  }
}
