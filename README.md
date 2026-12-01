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
  - **Workflow Orchestration (HTTP & Multi-Step Pipeline)**: Edit single HTTP requests or multi-step pipelines on one canvas with lossless switching. Supports HTTP requests (Headers, Query Params, JSON/Form/Raw Body, JSONPath/Regex/Cookie extraction, and assertions), inline JS steps, delays, and notifications, plus automatic Cookie Jar persistence, conditional guards (`when` and `skipIf`), per-step retries, and configurable failure handling (`stop` or `continue`).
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

## Quick Start (Step-by-Step Guide)

### Prerequisites

- **Node.js 18+** (`node -v`) and **npm**
- A **Cloudflare account** (Free tier works cleanly — includes Workers, Cron Triggers, and D1 SQLite)

### Step 1: Clone & Install Dependencies

```bash
git clone https://github.com/Mia0a-hi/cf-task-scheduler.git
cd cf-task-scheduler
npm install
```

### Step 2: Create & Bind Cloudflare D1 Database

Authenticate Wrangler with your Cloudflare account and provision the `task_db` database:

```bash
npx wrangler login
npx wrangler d1 create task_db
```

Wrangler prints a JSON/TOML snippet containing your generated `database_id` (UUID). Copy `wrangler.toml.example` to `wrangler.toml` (`gitignored`) and fill in that `database_id`:

```bash
cp wrangler.toml.example wrangler.toml
```

```toml
[[d1_databases]]
binding = "DB"
database_name = "task_db"
database_id = "<paste-your-d1-database-id-here>"

[vars]
TIMEZONE = "Asia/Shanghai"       # Default IANA timezone (DST-aware)
MAX_LOG_RETENTION_DAYS = "30"    # Auto-purge execution logs older than 30 days
```

### Step 3: Initialize Local Schema & Run Locally

```bash
# 1. Create tables in your local simulated D1 database
npm run d1:init

# 2. Build the Vue frontend and start the local Worker dev server (http://127.0.0.1:8787)
npm run dev
```

Open `http://127.0.0.1:8787` in your browser. On first visit, you will be guided through creating your administrator account and seeded with a sample health-check task.

> [!NOTE]
> For active frontend hot-reloading, run `npm run dev:worker` in Terminal 1 (`127.0.0.1:8787`) and `npm run dev:web` in Terminal 2 (`localhost:5173`, which automatically proxies `/api` to `8787`).

### Step 4: Configure Production Secrets & Deploy to Cloudflare

Before deploying to production, bind dedicated cryptographic secrets via Wrangler (recommended instead of relying on auto-generated D1 fallback keys):

```bash
# Signing key for HMAC-SHA256 JWT sessions & IP rate-limit hashing
npx wrangler secret put JWT_SECRET

# Master key for AES-256-GCM encryption of your Secrets Vault
npx wrangler secret put ENCRYPTION_KEY

# Optional: emergency recovery key to bypass login burst cooldowns from a brand-new IP
npx wrangler secret put RECOVERY_KEY
```

Then initialize the remote D1 schema (first deployment only) and deploy both the Worker and Vue static assets:

```bash
npm run d1:remote
npm run deploy
```

### Step 5: Post-Deployment Console Setup

1. **Create Admin Account**: Open your deployed `*.workers.dev` URL and initialize your username & password (`>= 8` characters).
2. **Store Tokens Safely**: Open **Settings → Encrypted Secrets** and save your API keys or webhook URLs (e.g. `WECOM_KEY`), then reference them as `{{SECRET.WECOM_KEY}}` in tasks.
3. **Configure Alerts & Anti-Lockout Security**: Under **Settings → Global Alerts** you can set a fallback notification channel; under **Settings → Account & Password** you can customize IP rate-limit thresholds or set a Web Emergency Recovery Key.
4. **Create & Dry-Run Your First Task**: Click **New Task**, configure a `GET` or `POST` request (supports **JSON**, **Form urlencoded**, and **Raw Text** bodies), or write an inline JS script. Always click **Test Run (Dry Run)** (`Ctrl + Enter`) first to verify status codes and JSONPath extractions before enabling the Cron schedule.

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
  - **流程编排（单步 HTTP 与多步流水线）**：在同一画布上统一管理单步 HTTP 与多步 `STEPS` 流水线，支持在「单步 HTTP」与「多步工作流」之间无损切换。内置 HTTP 请求（含请求头、Query 参数、JSON / Form 表单 / 原始文本请求体、JSONPath 与正则与 Cookie 提取以及多维度断言）、JS 脚本、延时等待与消息通知四种步骤类型，具备自动 Cookie Jar 传递、条件分支（`when` 与 `skipIf`）、单步重试以及失败中断或跳过容错策略。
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

### 快速开始（详细教程）

#### 准备工作
- 安装 **Node.js 18+**（运行 `node -v` 验证）与 **npm**
- 拥有一个 **Cloudflare 账号**（免费版即包含 Workers、Cron Triggers 与 D1 SQLite，足以满足个人日常任务调度）

#### 第 1 步：克隆仓库并安装依赖

```bash
git clone https://github.com/Mia0a-hi/cf-task-scheduler.git
cd cf-task-scheduler
npm install
```

#### 第 2 步：创建并绑定 Cloudflare D1 数据库

登录 Wrangler 并创建名为 `task_db` 的 D1 数据库：

```bash
npx wrangler login
npx wrangler d1 create task_db
```

执行后终端会打印一段配置信息，复制其中的 `database_id`（UUID）。接着复制配置模板生成 `wrangler.toml`（已加入 `.gitignore`，不会误提交个人 ID）：

```bash
cp wrangler.toml.example wrangler.toml
```

编辑 `wrangler.toml`，填入刚才复制的 `database_id` 与默认环境变量：

```toml
[[d1_databases]]
binding = "DB"
database_name = "task_db"
database_id = "<替换为你的 D1 database_id>"

[vars]
TIMEZONE = "Asia/Shanghai"       # 系统默认 IANA 时区（支持夏令时）
MAX_LOG_RETENTION_DAYS = "30"    # 执行日志自动保留天数
```

#### 第 3 步：初始化本地数据库并运行预览

```bash
# 1. 初始化本地模拟 D1 表结构
npm run d1:init

# 2. 打包 Vue 控制台并启动本地 Worker 服务 (http://127.0.0.1:8787)
npm run dev
```

打开浏览器访问 `http://127.0.0.1:8787`，首次进入会看到「系统初始化」引导页，创建管理员账号密码后即可进入控制台。

> [!NOTE]
> 如需开发前端热更新，可在两个终端分别执行 `npm run dev:worker`（8787 端口提供后端 API）与 `npm run dev:web`（`http://localhost:5173` 自动将 `/api` 代理至 8787）。

#### 第 4 步：绑定生产密钥并部署到 Cloudflare

生产环境强烈建议绑定独立密钥（若未配置，系统会在 D1 `settings` 表自动生成随机兜底密钥，但绑定 Wrangler Secret 安全性更高）：

```bash
# 用于签发管理员会话 JWT 与登录 IP 限流哈希（建议输入 32 位以上随机字符串）
npx wrangler secret put JWT_SECRET

# 用于 AES-256-GCM 加密 Secrets 凭据库的主密钥
npx wrangler secret put ENCRYPTION_KEY

# 可选：应急恢复密钥，在全新 IP 遭遇大规模突发限流冷却时也可应急登录
npx wrangler secret put RECOVERY_KEY
```

随后初始化远程 D1 表结构（仅首次部署需要执行一次）并发布到 Cloudflare：

```bash
npm run d1:remote
npm run deploy
```

#### 第 5 步：部署后控制台上手指南

1. **创建管理员账号**：打开部署完成后的 `*.workers.dev` 域名，设置管理员用户名与不少于 8 位的强密码。
2. **托管敏感密钥**：进入 **系统设置 → 加密凭据库** 保存 Webhook 地址、API Token 等，任务中通过 `{{SECRET.KEY}}` 引用，日志与追踪记录会自动脱敏。
3. **配置告警与防锁死策略**：在 **系统设置 → 全局告警通知** 配置兜底失败提醒；在 **系统设置 → 账号与安全** 可随时调整防爆破阈值、一键清空被锁 IP 或设置 Web 应急恢复密钥。
4. **新建并试跑首个任务**：点击 **新建任务**，切换请求方法为 `POST` 时画布会自动打开 **Body 请求体面板**（支持 `JSON`、`Form` 表单、`Raw` 文本三种模式），建议先点击右上角 **试跑调试**（`Ctrl + Enter`）验证状态码、提取字段及通知结果后再启用 Cron 定时调度。

更多任务编排范例与扩展模块开发说明，请参阅 [examples/README.md](./examples/README.md) 与 [CONTRIBUTING.md](./CONTRIBUTING.md)。

---

## License

Released under the [MIT License](./LICENSE).
