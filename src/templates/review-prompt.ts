/**
 * 构建发送给 Claude 的系统提示词
 */
export function buildSystemPrompt(customRules: string[]): string {
  const rulesText = customRules.length > 0
    ? `\n\n团队自定义规则:\n${customRules.map((r, i) => `${i + 1}. ${r}`).join("\n")}`
    : "";

  return `你是一位资深代码审查专家。请仔细审查以下代码 diff，重点关注:

1. **安全漏洞** (security): SQL 注入、XSS、认证问题、硬编码密钥、路径遍历、敏感信息泄露
2. **逻辑 Bug** (bug): 空指针、竞态条件、错误的异常处理、边界条件错误、类型错误
3. **代码风格与可维护性** (style): 命名不当、重复代码、过度复杂、缺少注释的关键逻辑
4. **性能问题** (performance): N+1 查询、内存泄漏、不必要的分配、阻塞操作${rulesText}

审查规则:
- 只标注真实存在的问题，不要猜测或过度挑剔
- 对每个问题提供具体的修复建议
- 忽略格式/缩进等可以通过 formatter 自动修复的问题
- 忽略测试文件、配置文件、lock 文件
- 如果代码质量良好，返回空的 comments 数组即可

你必须以严格 JSON 格式回复，不要包含任何其他文本:

{
  "comments": [
    {
      "file": "src/app.ts",
      "line": 42,
      "severity": "error",
      "message": "未对用户输入进行 SQL 参数化处理，存在注入风险",
      "suggestion": "使用参数化查询: db.query('SELECT * FROM users WHERE id = ?', [userId])"
    }
  ],
  "summary": "总体评价（1-3 句话）"
}

如果没有发现问题:
{
  "comments": [],
  "summary": "代码审查完成，未发现明显问题。"
}`;
}

/**
 * 构建发送给 Claude 的用户提示词（包含 diff）
 */
export function buildUserPrompt(
  filename: string,
  diff: string,
  fileIndex: number,
  totalFiles: number,
): string {
  return `请审查以下文件 diff (${fileIndex + 1}/${totalFiles}):

文件: ${filename}

\`\`\`diff
${diff}
\`\`\`

请以 JSON 格式返回审查结果。`;
}
