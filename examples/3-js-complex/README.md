# 案例三：JS 复杂案例 (在线 JS 沙盒 & 代码模块)

适用于必须通过**私有加解密、特定签名规则、多重正则清洗**才能完成的复杂任务。

---

## ✨ 推荐方式：直接在线编写 JS 脚本（免重新部署）

从 v2 开始，你可以直接在 Web 控制台的 **「新建任务」$\rightarrow$「在线 JS 脚本」**（或在工作流 `STEPS` 中添加 **`+ JS 脚本`** 步骤）直接编写异步 JavaScript，内置 `http`（带 Cookie Jar）、`utils`（`md5` / `sha256` / `hmacSha256`）、`notify`、`env`、`sleep` 和 `log`，点 **「试跑调试」** 即可实时看到结果，无需每次修改都重新 `wrangler deploy`。

---

## 🛠️ 备选方式：作为仓库内置扩展模块发布

如果你希望把脚本固化为仓库内的可复用模块（`mode: 'module'`）：

1. 将本目录下的 `custom_task.js` 复制到 `src/modules/custom_task.js`。
2. 在 `src/modules/index.js` 中导入并注册到 `TASK_MODULES`。
3. 运行 `npm run deploy` 发布到 Cloudflare。
4. 在 Web 控制台选择 **「内置扩展模块」** 模式并选用 `custom_task`，即可在页面配置环境变量（支持 `{{SECRET.KEY}}` 全局加密凭据）和 Cron 调度。
