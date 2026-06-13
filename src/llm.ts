import Anthropic from "@anthropic-ai/sdk";
import pRetry from "p-retry";
import type { ReviewComment, Severity } from "./types.js";
import { buildSystemPrompt, buildUserPrompt } from "./templates/review-prompt.js";

/**
 * Claude API 客户端封装
 */
export class LlmClient {
  private client: Anthropic;

  constructor(apiKey?: string) {
    const key = apiKey ?? process.env["ANTHROPIC_API_KEY"];
    if (!key) {
      throw new Error("ANTHROPIC_API_KEY 环境变量未设置");
    }
    this.client = new Anthropic({ apiKey: key });
  }

  /**
   * 审查单个文件的 diff
   */
  async reviewFileDiff(
    filename: string,
    diff: string,
    fileIndex: number,
    totalFiles: number,
    options: {
      customRules?: string[];
      model?: string;
      maxTokens?: number;
    } = {},
  ): Promise<{ comments: ReviewComment[]; summary: string }> {
    const systemPrompt = buildSystemPrompt(options.customRules ?? []);
    const userPrompt = buildUserPrompt(filename, diff, fileIndex, totalFiles);

    const response = await pRetry(
      async () => {
        const result = await this.client.messages.create({
          model: options.model ?? "claude-sonnet-4-20250514",
          max_tokens: options.maxTokens ?? 4096,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        });

        // 验证响应是否完整
        if (result.stop_reason !== "end_turn" && result.stop_reason !== "stop_sequence") {
          throw new Error(`Claude 返回异常: stop_reason=${result.stop_reason}`);
        }

        return result;
      },
      {
        retries: 3,
        onFailedAttempt: (error) => {
          console.warn(
            `LLM 调用失败 (${error.attemptNumber}/${error.retriesLeft + error.attemptNumber}): ${error.message}`,
          );
        },
        factor: 2,
        minTimeout: 1000,
      },
    );

    return this.parseResponse(response.content[0]?.type === "text" ? response.content[0]?.text ?? "{}" : "{}");
  }

  /**
   * 解析 Claude 返回的 JSON 响应
   */
  private parseResponse(text: string): { comments: ReviewComment[]; summary: string } {
    // 尝试提取 JSON（处理 Claude 可能在前后添加文本的情况）
    let jsonStr = text.trim();

    // 尝试找到 JSON 对象的边界
    const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn("无法从响应中提取 JSON，原始响应:", text.slice(0, 500));
      return { comments: [], summary: "审查失败：无法解析 AI 响应" };
    }

    try {
      const parsed = JSON.parse(jsonMatch[0]);

      // 验证结构
      if (!Array.isArray(parsed["comments"]) || typeof parsed["summary"] !== "string") {
        throw new Error("响应结构无效");
      }

      // 验证每条评论
      const comments: ReviewComment[] = parsed["comments"].map((c: Record<string, unknown>) => ({
        file: String(c["file"] ?? ""),
        line: Number(c["line"] ?? 1),
        severity: (["error", "warning", "info"].includes(String(c["severity"] ?? ""))
          ? String(c["severity"])
          : "info") as Severity,
        message: String(c["message"] ?? ""),
        suggestion: c["suggestion"] ? String(c["suggestion"]) : undefined,
      }));

      return {
        comments,
        summary: String(parsed["summary"]),
      };
    } catch (err) {
      console.warn("JSON 解析失败，原始内容:", jsonStr.slice(0, 500));
      return { comments: [], summary: "审查失败：AI 返回格式异常，请重试" };
    }
  }
}

/** 单例 */
let clientInstance: LlmClient | null = null;

export function getLlmClient(): LlmClient {
  if (!clientInstance) {
    clientInstance = new LlmClient();
  }
  return clientInstance;
}
