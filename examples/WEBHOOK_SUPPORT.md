# Webhook 通知推送与外部触发器指南

本项目支持双向 Webhook 能力：
1. **出站通知推送（Outbound Notification）**：原生支持 **企业微信 (WeCom)**、**飞书 (Feishu)**、**iOS Bark**、**Telegram** 以及 **通用 JSON Webhook**。
2. **入站外部触发器（Inbound Webhook Trigger）**：为任意任务生成专属 Trigger Token 后，可通过外部系统（如 GitHub Actions、CI/CD、监控告警）实时触发执行。

---

## 一、出站通知配置方式

### 方式 1：工作台「通知渠道」面板配置（推荐）

在工作流画布底部的 **「通知渠道」** 区域可直接勾选与填写：
- **通知渠道 (`WEBHOOK_TYPE`)**：支持企业微信（`wecom`）、飞书机器人（`feishu`）、iOS Bark（`bark`）、Telegram Bot（`telegram`）与通用 JSON POST（`generic`）
- **Webhook URL (`WEBHOOK_URL`)**：支持直接填写地址，或引用加密凭据 `{{SECRET.WECOM_URL}}`
- **成功也通知 (`NOTIFY_ALWAYS`)**：默认仅在任务失败或显式触发 `notify` 步骤时推送，勾选后成功与失败均推送

### 方式 2：在任务「环境变量」JSON 中配置多通道

同一任务可同时配置多个通知通道，Runner 会遍历所有已配置的通道并逐个发送：

| 字段名 | 说明 | 示例值 |
| :--- | :--- | :--- |
| `WECOM_WEBHOOK` | 企业微信群机器人 Webhook | `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key={{SECRET.WECOM_KEY}}` |
| `FEISHU_WEBHOOK` | 飞书群机器人 Webhook | `https://open.feishu.cn/open-apis/bot/v2/hook/xxx` |
| `BARK_URL` | iOS Bark 推送 Key 或完整 URL | `https://api.day.app/{{SECRET.BARK_KEY}}` |
| `TELEGRAM_BOT_TOKEN` | Telegram Bot Token（需配合 Chat ID） | `{{SECRET.TG_BOT_TOKEN}}` |
| `TELEGRAM_CHAT_ID` | Telegram 目标群组或用户 Chat ID | `123456789` |
| `WEBHOOK_URL` | 通用单一 Webhook 地址 | `https://example.com/webhook` |
| `WEBHOOK_TYPE` | 配合 `WEBHOOK_URL` 指定格式 | `wecom` / `feishu` / `bark` / `telegram` / `generic`（默认 `wecom`） |
| `NOTIFY_ALWAYS` | 布尔值，成功是否推送汇总消息 | `true` / `false`（默认 `false`） |
| `FAIL_ON_ERROR` | HTTP 非 2xx 或断言失败时是否判定任务失败 | `true` / `false`（默认 `true`） |

> [!TIP]
> 强烈建议将 Webhook Key、Bot Token 等敏感信息保存在 **系统设置 -> 全局加密凭据库** 中（底层使用 AES-256-GCM 加密落库），再在任务中通过 `{{SECRET.KEY}}` 引用，执行日志与追踪详情会自动脱敏。

---

## 二、示例 JSON 配置

```json
{
  "URL": "https://api.example.com/v1/health",
  "METHOD": "GET",
  "EXPECT": { "status": 200 },
  "WECOM_WEBHOOK": "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key={{SECRET.WECOM_KEY}}",
  "BARK_URL": "{{SECRET.BARK_URL}}",
  "NOTIFY_ALWAYS": false,
  "FAIL_ON_ERROR": true
}
```

### 在 JS 脚本或 Hybrid `notify` 步骤中主动发送

在 **在线 JS 脚本** 或工作流的 **`js` 步骤** 中，可直接调用注入的 `notify` 对象：

```javascript
await notify.wecom(env.WECOM_WEBHOOK, '### ✅ 签到完成\n> 日期: ' + utils.today(), 'markdown');
await notify.feishu(env.FEISHU_WEBHOOK, '任务执行完成');
await notify.bark(env.BARK_URL, '任务提醒', '今日签到已完成');
await notify.telegram(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID, '<b>任务完成</b>');
await notify.generic(env.CUSTOM_HOOK, { status: 'ok', date: utils.today() });
```

在工作流画布中也可直接添加 **`notify` 步骤**，按 `when` / `skipIf` 条件发送模板消息（支持 `{{var}}` 插值）。

---

## 三、外部 Webhook 入站触发 (`/api/trigger/:id`)

在任务工作台右侧 **「调度与配置」** 页签下生成 **外部 Webhook 触发器** Token 后，可通过任意外部系统主动拉起该任务：

- **端点**：`POST /api/trigger/<task_id>?token=<trigger_token>`（亦支持 `GET`）
- **鉴权方式**（任选其一，恒定时间比对）：
  1. Query 参数：`?token=<trigger_token>`
  2. 请求头：`X-Trigger-Token: <trigger_token>`
  3. Bearer 头：`Authorization: Bearer <trigger_token>`
- **入参透传**：外部请求的 Query 参数会注入 `env.TRIGGER_QUERY`，POST 请求体（上限 64KB，自动解析 JSON 或保留文本）会注入 `env.TRIGGER_PAYLOAD`，日志标记触发类型为 `webhook`。
