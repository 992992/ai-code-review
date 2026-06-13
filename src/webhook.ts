import type { Probot } from "probot";
import { reviewPullRequest, postReview } from "./reviewer.js";

// Probot 的 Context 类型（泛型版本）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyContext = any;

/**
 * 注册 Webhook 事件处理器
 */
export function registerWebhooks(app: Probot): void {
  // PR 创建事件
  app.on("pull_request.opened", async (context: AnyContext) => {
    await handlePrEvent(context, "opened");
  });

  // PR 更新事件（新 commit 推送）
  app.on("pull_request.synchronize", async (context: AnyContext) => {
    await handlePrEvent(context, "synchronize");
  });

  // 评论触发审查：@ai-review
  app.on("issue_comment.created", async (context: AnyContext) => {
    const comment = context.payload.comment;
    const issue = context.payload.issue;

    // 只处理 PR 评论（不是普通 Issue）
    if (!("pull_request" in issue) || !issue.pull_request) return;

    // 检查是否包含 @ai-review 触发词
    const body: string = comment.body.toLowerCase();
    if (!body.includes("@ai-review")) return;

    // 防止 bot 自己触发
    if (comment.user?.type === "Bot") return;

    const { owner, repo }: { owner: string; repo: string } = context.repo();
    const prNumber: number = issue.number;

    context.log.info(`收到 @ai-review 触发: ${owner}/${repo}#${prNumber}`);

    // 获取 PR 的 head SHA
    const { data: pr } = await context.octokit.pulls.get({
      owner,
      repo,
      pull_number: prNumber,
    });

    // 先回复确认收到
    try {
      await context.octokit.issues.createComment({
        owner,
        repo,
        issue_number: prNumber,
        body: "🔍 收到 @ai-review 请求，正在审查中...",
      });
    } catch {
      // 非关键操作
    }

    const result = await reviewPullRequest(
      { octokit: context.octokit, log: context.log },
      owner,
      repo,
      prNumber,
      pr.head.sha,
    );

    if (result) {
      await postReview(
        { octokit: context.octokit, log: context.log },
        result,
      );
    }
  });
}

/**
 * 处理 PR 创建/更新事件
 */
async function handlePrEvent(
  context: AnyContext,
  eventType: string,
): Promise<void> {
  const pr = context.payload.pull_request;

  if (!pr) {
    context.log.warn("收到无 PR 数据的事件");
    return;
  }

  // 跳过 closed/merged 的 PR
  if (pr.state !== "open") return;

  // 跳过 draft PR
  if (pr.draft) {
    context.log.info(`跳过 draft PR: ${pr.number}`);
    return;
  }

  const { owner, repo } = context.repo();

  context.log.info(
    `PR ${eventType}: ${owner}/${repo}#${pr.number} (sha: ${pr.head.sha.slice(0, 7)})`,
  );

  const result = await reviewPullRequest(
    { octokit: context.octokit, log: context.log },
    owner,
    repo,
    pr.number,
    pr.head.sha,
  );

  if (result) {
    await postReview(
      { octokit: context.octokit, log: context.log },
      result,
    );
  }
}
