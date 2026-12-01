# CF Task Scheduler

**A Lightweight Serverless Cron Task Scheduler, Hybrid Workflow Workbench & Online JS Console built on Cloudflare Workers + D1**  
**基于 Cloudflare Workers + D1 构建的轻量级 Serverless 定时任务调度平台、混合工作流画布与在线 JS 沙盒控制台**

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Cloudflare D1](https://img.shields.io/badge/Database-D1%20SQLite-0051C3?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Vue 3](https://img.shields.io/badge/Frontend-Vue%203%20+%20Tailwind%20v4-4FC08D?logo=vue.js&logoColor=white)](https://vuejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

[English](#english) | [简体中文](#chinese)

---

<a id="english"></a>

## Preview

### Task Dashboard & Run Telemetry
![Dashboard](docs/images/dashboard-task.png)

### Split-Pane Workbench: Hybrid Multi-Step Workflow (`HTTP + JS + Conditions`) & Timeline
![Workflow Workbench](docs/images/workbench-workflow.png)

### Online JS Sandbox (`CodeMirror 6 + SDK Autocomplete + Live Debugger`)
![JS Sandbox Workbench](docs/images/workbench-js.png)

### Master-Detail Audit Logs & Per-Step Trace
![Execution Logs](docs/images/logs-split.png)

### Security Settings, Anti-Lockout Policy & Recovery Key
![Security Settings](docs/images/settings-security.png)

<details>
<summary>Administrator Sign-In Console (PBKDF2-SHA256 Auth)</summary>

![Login](docs/images/login.png)

</details>

---

## Key Features

- **Unified Split-Pane Workbench**:
  - **Workflow Orchestration (HTTP & Multi-Step Pipeline)**: Edit single HTTP requests or multi-step pipelines on one canvas with lossless switching. Supports HTTP requests (Headers, Query Params, Body, JSONPath/Regex/Cookie extraction, and assertions), inline JS steps, delays, and notifications, plus automatic Cookie Jar persistence, conditional guards (`when` and `skipIf`), per-step retries, and configurable failure handling (`stop` or `continue`).
  - **Online JS Sandbox (Zero-Eval)**: Powered by an `acorn` AST interpreter running modern `async/await` JavaScript directly on Cloudflare Workers free tier without `eval()` or `new Function()`. Provides a built-in Cookie Jar HTTP client, crypto and date utilities (`md5`, `sha1`, `sha256`, `hmacSha256`, `hmacSha256Base64`, `today`, `now`, `uuid`, `pickRegex`, `qs`), notification senders, and `sleep`, paired with CodeMirror 6 autocompletion and live JSON formatting.
  - **Built-in Modules**: Fully compatible with repository-registered modules in `src/modules/`.
  - **Sticky 3-Tab Inspector**:
    1. **Debugger & Trace**: One-click **Test Run** (`Ctrl + Enter`), step-level **Run to here** (`stopAfterStepIndex`), Webhook payload simulation (`TRIGGER_QUERY` and `TRIGGER_PAYLOAD`), and an interactive **JSON Tree Picker** to generate JSONPath extraction rules in one click.
    2. **Env Vars**: Bidirectional form and JSON editing with quick copy for global secrets.
    3. **Schedule & Config**: Instant client-side Cron preview (with DST awareness), active toggle, timeout and retry thresholds, per-task notification channels, and **External Webhook Trigger URLs** (`POST` or `GET` `/api/trigger/:id`).

- **Security & Secrets Vault**:
  - Passwords hashed with Web Crypto `PBKDF2-SHA256` (100,000 iterations + per-user random salt, auto-upgrading legacy v1 hashes).
  - **Anti-Lockout Brute-Force Protection**: Per-IP rate limiting + distributed burst cooldown (configurable directly in **Settings -> Account & Password**, with one-click lock clearing), while legitimate admins on other IPs, browsers with an HttpOnly `trusted_device` cookie, or requests supplying a Web-configured Recovery Key / `env.RECOVERY_KEY` can never be DoS-locked out.
  - **HMAC-SHA256 JWT + HttpOnly Cookie** sessions with `token_version` revocation (supports password-change invalidation and one-click "Sign Out All Devices").
  - **AES-256-GCM Global Secrets Vault**: Reference secrets safely via `{{SECRET.KEY}}`; runtime logs and step traces automatically redact configured secrets and dynamically extracted session tokens/cookies.
  - Outbound SSRF protection blocking loopback, private RFC1918 ranges, obfuscated IP encodings, and cloud metadata endpoints across HTTP requests, sandbox `fetch`, and webhook notifications.

- **Multi-Channel Notifications & Inbound Webhooks**:
  - Native support for **WeCom**, **Feishu**, **iOS Bark**, **Telegram Bot**, and **Generic JSON Webhooks**, plus a **Global Default Alert Channel** in Settings.
  - Trigger any task externally via `X-Trigger-Token`, `Authorization: Bearer`, or `?token=...` on `/api/trigger/:id`, forwarding `env.TRIGGER_QUERY` and `env.TRIGGER_PAYLOAD` (JSON, form-urlencoded, or text).

- **High-Precision Cron, Dark Mode & Audit Logs**:
  - Standard Vixie 5-part Cron parser supporting DOM/DOW OR semantics, `*/n`, `a-b/n`, named months (`JAN–DEC`), named weekdays (`MON–FRI`), and IANA DST transitions.
  - Concurrent cron execution (`Promise.allSettled`), hourly log retention cleanup (`MAX_LOG_RETENTION_DAYS`), Light/Dark theme toggle, EN/ZH language switch, and Master-Detail log inspection with keyword search and auto-refresh.

---

## Architecture

- **Edge Compute & Cron**: Cloudflare Workers (`fetch` + `scheduled` Cron Triggers)
- **Database**: Cloudflare D1 (Serverless SQLite)
- **Web Console**: Vite 6 + Vue 3 (Composition API) + Tailwind CSS v4 + CodeMirror 6 + Lucide Icons, served via Workers `[assets]` (`dist/`)
- **Crypto & Sandbox**: Web Crypto API (`PBKDF2-SHA256`, `AES-256-GCM`, `HMAC-SHA256`) + Zero-Eval JS Sandbox (`acorn`)

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/Mia0a-hi/cf-task-scheduler.git
cd cf-task-scheduler
npm install
```

### 2. Create & Bind Cloudflare D1

```bash
npx wrangler login
npx wrangler d1 create task_db
cp wrangler.toml.example wrangler.toml
```

Fill in `database_id` inside `wrangler.toml`, and optionally configure variables:

```toml
[vars]
TIMEZONE = "Asia/Shanghai"
MAX_LOG_RETENTION_DAYS = "30"
```

> [!TIP]
> For production deployments, bind dedicated signing/encryption keys via Wrangler Secrets instead of relying on auto-generated D1 fallback keys:
> ```bash
> npx wrangler secret put JWT_SECRET
> npx wrangler secret put ENCRYPTION_KEY
> ```

### 3. Initialize D1 & Run Locally

```bash
# Initialize local D1 schema
npm run d1:init

# Build frontend & start Wrangler dev server (http://127.0.0.1:8787)
npm run dev
```

On first visit, the console guides you through creating your master administrator account and seeds a starter health-check task.

> For hot-reloading UI development, run `npm run dev:worker` in one terminal and `npm run dev:web` in another (`http://localhost:5173` proxies `/api` to `8787`).

### 4. Deploy to Cloudflare

```bash
# Initialize remote D1 schema (first-time deployment)
npm run d1:remote

# Build frontend & deploy Worker + Assets
npm run deploy
```

---

## Project Structure

```text
cf-task-scheduler/
├── docs/images/                 # README preview screenshots
├── examples/                    # Task orchestration examples & Webhook specs
├── src/
│   ├── index.js                 # Worker entrypoint (Static Assets + API + Cron)
│   ├── scheduler.js             # Concurrent Cron scheduler & hourly log cleanup
│   ├── runner.js                # Execution engine (HTTP / Workflow / JS / Module)
│   ├── templates.js             # Built-in starter task templates
│   ├── auth.js                  # PBKDF2-SHA256 & HMAC-SHA256 JWT helpers
│   ├── crypto-secrets.js        # AES-256-GCM encryption & log redaction
│   ├── cron.js                  # Vixie 5-part Cron parser with named fields & DST
│   ├── db.js                    # D1 persistence, migrations & trace compaction
│   ├── http-utils.js            # Security headers, cookies, auth & settings helpers
│   ├── routes/                  # Modular REST API routes (auth, tasks, logs, secrets, settings)
│   ├── sandbox/                 # Zero-Eval Acorn JS sandbox & built-in SDK utils
│   └── modules/                 # HTTP / Hybrid Workflow engine & custom module registry
├── web/                         # Vite + Vue 3 + Tailwind v4 + CodeMirror 6 frontend
├── test/                        # Node built-in test suite (unit & API integration tests)
├── .github/workflows/ci.yml     # GitHub Actions CI (test + build + wrangler dry-run)
├── schema.sql                   # Cloudflare D1 SQL schema
├── vite.config.js               # Vite build & proxy configuration
├── wrangler.toml.example        # Cloudflare Wrangler configuration template
└── package.json
```

---

## Scripts

| Command | Description |
| :--- | :--- |
| `npm test` | Run all Node unit & end-to-end API tests |
| `npm run build` | Build the Vue console into `./dist` |
| `npm run dev` | Build frontend and launch local Workers + D1 dev server (`http://127.0.0.1:8787`) |
| `npm run deploy` | Build and deploy to Cloudflare Workers |
| `npx wrangler deploy --dry-run` | Validate bundle & `wrangler.toml` bindings without deploying |

For task configuration guides and custom module instructions, see [examples/README.md](./examples/README.md) and [CONTRIBUTING.md](./CONTRIBUTING.md).

---

<a id="chinese"></a>

## 中文说明 (Chinese Documentation)

### 核心特性

- **统一拆分工作台 (Unified Split-Pane Workbench)**：
  - **流程编排（单步 HTTP 与多步流水线）**：在同一画布上统一管理单步 HTTP 与多步 `STEPS` 流水线，支持在「单步 HTTP」与「多步工作流」之间无损切换。内置 HTTP 请求（含请求头、Query 参数、请求体、JSONPath/正则/Cookie 提取与多维度断言）、JS 脚本、延时等待与消息通知四种步骤类型，具备自动 Cookie Jar 传递、条件分支（`when` 与 `skipIf`）、单步重试以及失败中断或跳过容错策略。
  - **在线 JS 脚本沙盒（零 `eval` 运行）**：基于 `acorn` AST 解释执行的轻量沙盒，无需本地修改代码或重新部署即可在线编写现代 `async/await` JS 脚本。内置自动管理 Cookie 的 HTTP 客户端、常用加解密与时间工具集（支持 MD5、SHA 系列哈希、HMAC-SHA256 签名、日期时间格式化、正则提取及参数拼接）、多渠道通知接口与延时函数，同时提供 JS 与 SDK 联合自动补全和 JSON 实时校验格式化。
  - **内置扩展模块 (Built-in Module)**：完全兼容 `src/modules/` 本地模块化任务注册机制。
  - **右栏 3-Tab 实时调试面板 (Sticky Inspector)**：
    1. **调试与追踪**：支持 **「试跑调试」**（`Ctrl + Enter`）、单卡 **「试跑至此」**（`stopAfterStepIndex`）、Webhook 入参模拟（`TRIGGER_QUERY` 与 `TRIGGER_PAYLOAD`），以及交互式 **JSON 树形拾取器**（悬停点击响应字段即可自动生成提取规则）。
    2. **环境变量 (ENV)**：支持可视化键值对、嵌套 JSON 编辑器与全局凭据一键复制引用。
    3. **调度与配置**：本地即时预览 Cron 触发时间（支持夏令时）、任务启用开关、超时及重试阈值、任务级通知渠道以及外部 Webhook 入站触发器（支持 `POST` 与 `GET` 请求）。

- **安全与加密体系 (Security & Secrets Vault)**：
  - 密码存储采用 Web Crypto API `PBKDF2-SHA256`（100,000 次迭代 + 独立随机盐，自动升级旧版哈希）。
  - **防恶意锁死（Anti-Lockout DoS）登录保护**：按客户端 IP 独立限流并支持全站突发冷却保护（可在 **系统设置 -> 账号与安全** 实时调整策略并一键清空锁定记录），不影响管理员在其他 IP 正常登录；已登录浏览器自动签发 `trusted_device` HttpOnly 凭据，且支持在 Web 端设置 PBKDF2 加密存储的应急恢复密钥（同时兼容 Wrangler Secret `RECOVERY_KEY`），避免被恶意请求触发无限锁定。
  - 会话采用 **HMAC-SHA256 JWT + HttpOnly Cookie**（严格区分 `session` 与 `trusted_device` 令牌类型），支持修改密码或点击「下线所有设备」后递增 `token_version` 即时作废全端旧会话。
  - **全局加密凭据库 (`AES-256-GCM`)**：通过 `{{SECRET.KEY}}` 安全引用密钥，日志与步骤时间线自动脱敏配置密钥以及步骤运行中动态提取的敏感令牌和 Cookie（外部触发入参隔离不参与密钥解析）。
  - 强化 SSRF 防护，出站请求、JS 沙盒 `fetch` 与 Webhook 推送统一拦截回环地址、内网 IPv4 及 IPv4-mapped IPv6 地址段、数字/十六进制混淆 IP 与云元数据端点。

- **全局告警与双向 Webhook**：
  - 原生支持 **企业微信 (WeCom)**、**飞书 (Feishu)**、**iOS Bark**、**Telegram Bot** 与 **通用 JSON Webhook**，并可在「系统设置」配置 **全局默认告警通道**。
  - 支持外部系统通过 `X-Trigger-Token`、`Authorization: Bearer` 或 `?token=...` 触发 `/api/trigger/:id`，自动向任务上下文注入 `env.TRIGGER_QUERY` 与 `env.TRIGGER_PAYLOAD`（支持 JSON、表单及纯文本，单次上限 64KB）。

- **高精 Cron 调度、深色模式与分栏审计日志**：
  - 完整支持 Vixie 5 段式 Cron 语法（含 DOM/DOW 并集语义、步进区间、英文缩写月份与星期）及 IANA 时区夏令时（DST）自动校准。
  - 支持浅色与深色模式切换、中英双语即时切换；执行日志页采用 **Master-Detail 分栏视图**，支持关键词检索、自动刷新、按任务/状态/触发方式筛选以及完整分步时间线追踪。

---

### 快速开始

1. **安装与绑定 D1 数据库**

```bash
git clone https://github.com/Mia0a-hi/cf-task-scheduler.git
cd cf-task-scheduler
npm install

npx wrangler login
npx wrangler d1 create task_db
cp wrangler.toml.example wrangler.toml
```

在 `wrangler.toml` 中填入 `database_id`，并在生产环境建议通过 `wrangler secret put` 绑定固定密钥：

```bash
npx wrangler secret put JWT_SECRET
npx wrangler secret put ENCRYPTION_KEY
```

2. **本地调试与线上部署**

```bash
# 初始化本地 D1 表结构并启动本地预览 (http://127.0.0.1:8787)
npm run d1:init
npm run dev

# 初始化远程 D1 表结构并部署到 Cloudflare Workers
npm run d1:remote
npm run deploy
```

更多任务编排范例与扩展模块开发说明，请参阅 [examples/README.md](./examples/README.md) 与 [CONTRIBUTING.md](./CONTRIBUTING.md)。

---

## License

Released under the [MIT License](./LICENSE).
