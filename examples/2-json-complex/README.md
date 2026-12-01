# 示例二：混合多步工作流（HTTP + JS + 条件分支）

此示例演示如何编排一个完整的多步骤自动化链路：
1. 第一步 (`http`) 发起登录/初始化请求，自动保留响应 Cookie（`COOKIE_JAR: true`），并通过 **JSONPath / Cookie / Regex** 提取动态凭证存入共享上下文变量 `vars`；
2. 也可插入 **`js` 步骤** 实时计算 HMAC/SHA 签名，或通过 `delay` 延时防频控；
3. 下游步骤通过 `{{varName}}` 引用上游变量，支持 `when` / `skipIf` 条件表达式、单步重试与失败容错，最后结合通知渠道或 `notify` 步骤上报结果。

## 示例配置文件

参考：[task-config.json](./task-config.json)

## 核心特性说明

### 1. 支持的 4 种混合步骤类型 (`type`)
- **`http`**：发起 HTTP 请求，支持 `url`、`method`、`headers`、`query`、`body`、`extract` 变量提取、`expect` 断言。
- **`js`**：在无 `eval` 的轻量 JS 沙盒中执行代码片段，可直接读取 `vars`（上游提取的所有变量）、`env`、`utils`（支持 MD5、SHA256、HMAC-SHA256 等工具函数）并返回对象自动合入 `vars`。
- **`delay`**：等待指定毫秒数（`delayMs` 或 `ms`，单次上限 10000ms）用于接口限流避让。
- **`notify`**：主动向配置的 Webhook 推送模板消息（支持 `channel`、`target`、`message`）。

### 2. 自动状态提取规则 (`extract`)

试跑任意 HTTP 步骤后，可在右侧 **「调试与追踪」** 中点击 **交互式 JSON 树形拾取器** 一键生成提取路径：

| 规则前缀 / 语法 | 提取来源 | 示例 |
| :--- | :--- | :--- |
| 默认 JSONPath（支持数组索引） | 响应 JSON 数据体 | `data.token`、`items[0].id` |
| `headers.<name>` | 响应 HTTP Header（不区分大小写） | `headers.set-cookie`、`headers.x-request-id` |
| `cookies.<name>` | 响应 `Set-Cookie` 解析后的键值 | `cookies.session_id` |
| `regex:/pattern/flags` 或 `regex:pattern` | 正则匹配正文（优先返回第 1 捕获组） | `regex:/csrfToken=([a-z0-9]+)/i` |
| `status` | HTTP 数字状态码 | `status` |
| `body` | 原始文本响应体 | `body` |

### 3. 流程控制与容错字段
- **`COOKIE_JAR: true`**：自动收集上游步骤返回的 `Set-Cookie` 并透明注入后续 `http` 步骤的 `Cookie` 请求头。
- **条件分支**：支持 JS 表达式 `when`（为真才执行）与 `skipIf`（为真则跳过），表达式可直接访问 `vars` 与 `env`，如 `vars.alreadySigned === 'true'`。
- **单步重试与错误处理**：支持 `retry: { count: 1, delayMs: 500 }` 以及 `onError: 'stop' | 'continue'`。
- **局部单步调试**：在工作台可点击任意步骤的 **「运行至此步」**，只执行至该步骤并实时预览中间态 `vars` 与响应 JSON。

## 工作台操作流程

1. 新建任务，直接套用内置模板 **「混合工作流: HTTP + JS 签名 + 条件跳过」**，或在 **「环境变量」** 页签粘贴 [task-config.json](./task-config.json)。
2. 切换到左侧 **「工作流 (HTTP / Steps)」** 画布，逐卡检查与微调每个步骤的参数、提取规则与断言。
3. 在右上角点击 **「试跑调试」**，在右侧 **「调试与追踪 -> 步骤时间线」** 逐一检查每步请求/响应摘要与变量快照。
