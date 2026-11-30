# 任务编排示例与 Webhook 指南

本目录汇总了三种典型复杂度的自动化任务范例，以及完整的结果推送 / 外部 Webhook 触发器指南：

| 范例 / 指南 | 适用场景 | 核心能力 |
| :--- | :--- | :--- |
| [1. 简单 HTTP 请求](./1-json-simple/README.md) | 单接口保活、心跳探测、固定频率报时推送 | 可视化 URL/Method/Headers 表单、断言校验 (`EXPECT`)、时间占位符 |
| [2. 混合多步工作流](./2-json-complex/README.md) | 先登录/拿 Nonce 再签到、多接口串联、条件跳过 | `STEPS` 混合步骤 (`http` / `js` / `delay` / `notify`)、自动 Cookie Jar、JSONPath 变量拾取器、`when`/`skipIf` 分支与单步重试 |
| [3. 在线 JS 与自定义模块](./3-js-complex/README.md) | 复杂加密签名、多接口聚合、任意控制流 | 零 `eval` 的 **在线 JS 沙盒**（实时编辑 + 试跑）与 `src/modules/` 扩展模块 |
| [Webhook 通知与触发器规范](./WEBHOOK_SUPPORT.md) | 任务结果推送 & CI/GitHub 外部回调触发 | 原生支持 **企业微信、飞书、iOS Bark、Telegram、通用 JSON Webhook**，以及 `/api/trigger/:id` 入站触发器 |

---

## 新手推荐路径

1. 在 Web 控制台点击 **「新建任务」** 进入全屏拆分工作台。
2. 左上角选择预设模板（如 `服务健康检查`、`混合工作流: HTTP + JS 签名 + 条件跳过`、`在线 JS：带签名与通知的动态脚本`）即可一键填充完整配置。
3. 在 **「环境变量」** 页签或 **「系统设置 -> 全局加密凭据库 (AES-256-GCM)」** 管理 Token/Key，并通过 `{{SECRET.KEY}}` 引用，日志会自动脱敏。
4. 点击右上角 **「试跑调试」**（或按 `Ctrl + Enter`）即可在右侧 **「调试与追踪」** 面板查看分步耗时的 `stepsTrace` 详情与脱敏日志。
