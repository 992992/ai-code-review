# 🤖 AI Code Review Bot

> 基于 Claude API 的 GitHub PR 自动代码审查机器人 — 让每个 PR 都获得专业级的代码审查。

[![CI](https://github.com/user/ai-code-review/actions/workflows/ci.yml/badge.svg)](https://github.com/user/ai-code-review/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## 功能

- 🔍 **自动审查** — PR 创建或更新时自动触发代码审查
- 📝 **Inline Comments** — 审查结果精确到文件行，直接显示在 PR Diff 中
- 🏷️ **严重级别** — 按 `error`/`warning`/`info` 分级标注问题
- ⚙️ **自定义配置** — 通过 `.codereview.yml` 定制审查规则和忽略模式
- 💬 **@ai-review 触发** — 在 PR 评论中 `@ai-review` 手动触发审查
- 🔄 **去重机制** — 同一问题的重复评论自动过滤
- 📊 **Summary 报告** — 每次审查生成总结性评论

## 架构

```
PR opened/synchronize → GitHub Webhook → Probot 验证
    → 加载 .codereview.yml 配置
    → 提取 PR diff（按文件拆分）
    → 调用 Claude API（结构化 Prompt）
    → 解析 JSON 响应
    → 创建 GitHub PR Review（inline comments）
    → 发布 Summary comment
```

## 配置 (.codereview.yml)

在仓库根目录创建 `.codereview.yml`：

```yaml
version: 1
review:
  severity:
    - security      # 安全漏洞
    - bug           # 逻辑错误
    - style         # 代码风格
    - performance   # 性能问题
  max_files: 30
  max_lines_per_file: 500
  ignore:
    - "*.lock"
    - "dist/**"
    - "**/*.min.js"
  custom_rules:
    - "所有数据库查询必须使用参数化语句"
    - "禁止在循环中使用 await（应使用 Promise.all）"
llm:
  model: "claude-sonnet-4-20250514"
  max_tokens: 4096
```

## 部署

### 1. 创建 GitHub App

在 GitHub Settings → Developer settings → GitHub Apps 创建新 App：

**权限要求：**
- Pull Requests: Read & Write
- Contents: Read
- Issues: Read & Write
- Metadata: Read (auto)

**订阅事件：**
- Pull request
- Issue comment

### 2. 环境变量

```bash
APP_ID=your_github_app_id
PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"
WEBHOOK_SECRET=your_webhook_secret
ANTHROPIC_API_KEY=sk-ant-...
```

### 3. 部署到 Railway / Render

```bash
git clone https://github.com/user/ai-code-review.git
cd ai-code-review
npm install
npm run build
npm start
```

推荐使用 [Railway](https://railway.app) 或 [Render](https://render.com) 一键部署。

### 4. 本地开发

```bash
# 使用 smee 转发 webhook
npx smee-client -u https://smee.io/your-channel -t http://localhost:3000

# 启动开发服务器
npm run dev
```

## 开发

```bash
npm install
npm run dev     # 开发模式
npm run build   # 编译
npm test        # 运行测试
```

## 技术栈

- **TypeScript** (strict mode)
- **Probot** v13 — GitHub App 官方框架
- **Anthropic SDK** — Claude API 客户端
- **Zod** — 配置验证
- **Vitest** + **nock** — 测试 + HTTP Mock

## License

MIT
