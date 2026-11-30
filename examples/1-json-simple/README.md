# 示例一：简单 HTTP GET / POST 定时请求

此示例演示如何在工作台中无需编写任何代码，直接配置一个标准的 HTTP 定时接口调用任务，适用于：**服务保活、每日接口汇报、健康检查（Health Check）与定时群机器人推送**。

## 示例配置文件

参考：[task-config.json](./task-config.json)

## 操作步骤

1. 登录 Web 管理控制台，点击 **「新建任务」** 进入拆分工作台。
2. 在左侧工作流画布中保持模式为 **「工作流 (HTTP / Steps)」** -> **「单步 HTTP」**：
   - **任务名称**：`GitHub 仓库监控`
   - **Cron 表达式**：通过可视化 Cron 构建器选择预设或自定义，例如 `0 8 * * *`（每天早上 08:00）
   - **HTTP 方法与地址**：`GET` `https://api.github.com/repos/cloudflare/workers-sdk`
   - **Headers**：使用键值对编辑器添加 `User-Agent: CF-Task-Scheduler/2.1`
   - **通知渠道**：在底部面板选择渠道（如企业微信 / 飞书 / iOS Bark / 通用 Webhook），或切换右侧 **「环境变量」** 页签直接粘贴 `task-config.json` 内容。
3. 点击右上角 **「试跑调试」**（或 `Ctrl + Enter`）在右侧 **「调试与追踪」** 面板查看响应头、状态码与耗时。
4. 确认无误后点击 **「保存任务」**（或 `Ctrl + S`）。

---

## 支持的高级特性

- **动态时间与 UUID 占位符**（可在 URL、Headers、Query 与 Body 中直接使用）：
  - `{{NOW_ISO}}`：ISO-8601 UTC 时间戳
  - `{{DATE}}` / `{{TIME}}` / `{{DATETIME}}`：按系统设置 IANA 时区格式化
  - `{{TIMESTAMP}}` / `{{TIMESTAMP_SEC}}`：毫秒 / 秒级时间戳
  - `{{UUID}}`：随机 UUID v4
- **加密凭据引用**：在 URL、Header 或 Body 中写入 `{{SECRET.MY_TOKEN}}`，运行时自动从 D1 AES-256-GCM 凭据库解密注入，日志自动脱敏为 `***`。
- **响应断言 (`EXPECT`)**：支持配置 `status`（如 `200` 或 `[200, 201]`）、`jsonPath` + `equals` / `notEquals` / `exists`、`bodyContains`、`bodyNotContains`。
- **失败阈值容错**：支持 `FAIL_ON_ERROR: false` 以忽略偶发非 2xx 返回；或在 **「调度与配置」** 中设置任务级 `timeout_ms`（1000-60000ms）与 `max_retries`（0-3 次）。
