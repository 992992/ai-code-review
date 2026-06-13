import { Probot } from "probot";
import { registerWebhooks } from "./webhook.js";

/**
 * AI Code Review Bot — Probot App 入口
 *
 * 环境变量:
 *   APP_ID          - GitHub App ID
 *   PRIVATE_KEY     - GitHub App 私钥（base64 或 PEM）
 *   WEBHOOK_SECRET  - GitHub Webhook 密钥
 *   ANTHROPIC_API_KEY - Anthropic API 密钥
 */
export default function app(app: Probot): void {
  app.log.info("🤖 AI Code Review Bot 已启动");

  // 注册 webhook 事件
  registerWebhooks(app);

  // 健康检查端点（可选）
  app.log.info("✅ 所有事件处理器已注册");
}

// Probot 启动入口（当直接运行时）
// Probot 会自动读取环境变量并启动 HTTP 服务器
