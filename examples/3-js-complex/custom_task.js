/**
 * 案例三：自定义复杂 JavaScript 任务模块（也可拆去 export 函数壳后直接在在线 JS 工作台运行）
 * 适用于：私有 HMAC/SHA 签名、动态业务编排、多接口聚合与定制化推送
 */

export async function runCustomTask({ env, log, notify, http, utils, sleep }) {
  log('🚀 === 开始执行自定义业务任务 ===');

  // 1. 读取任务环境变量（推荐将敏感 Key 存入全局 Secrets 后以 {{SECRET.API_KEY}} 引用）
  const apiKey = env.API_KEY;
  const webhook = env.WECOM_WEBHOOK;

  if (!apiKey) {
    throw new Error('未在任务环境变量中配置 API_KEY');
  }

  // 2. 第一步：使用内置 utils 计算 HMAC-SHA256 签名与防重放时间戳
  log('[步骤 1/3] 正在生成 HMAC-SHA256 请求签名与时间戳...');
  const timestamp = Date.now();
  const signRaw = `key=${apiKey}&time=${timestamp}`;
  const signature = await utils.hmacSha256(apiKey, signRaw);
  log(`[+] 签名计算完成: ${signature.slice(0, 16)}...`);

  // 3. 延时防频控（内置 sleep 上限单次 10s）
  log('[*] 等待 800ms...');
  await sleep(800);

  // 4. 第二步：使用内置 http 客户端发起 POST 请求（自动带超时保护与 JSON 解析）
  log('[步骤 2/3] 发送签名业务请求...');
  const resp = await http.post('https://httpbin.org/post', {
    headers: {
      'X-Signature': signature,
      'X-Timestamp': String(timestamp)
    },
    body: {
      action: 'daily_reward',
      date: utils.today(),
      client: 'cf-task-scheduler'
    }
  });

  if (!resp.ok) {
    throw new Error(`接口请求失败: HTTP ${resp.status}`);
  }
  log(`[+] 接口响应成功: HTTP ${resp.status}`);

  // 5. 第三步：组装 Markdown 报告并推送通知
  log('[步骤 3/3] 正在分发执行通报...');
  const resultMsg = [
    '### 🌟 自定义任务执行成功',
    `- **时间**: ${utils.now()}`,
    `- **状态**: HTTP ${resp.status}`,
    `- **签名摘要**: \`${signature.slice(0, 12)}...\``
  ].join('\n');

  if (webhook) {
    await notify.wecom(webhook, resultMsg, 'markdown');
    log('[+] 已发送企业微信通知');
  }

  log('🎉 === 任务全部顺利结束 ===');
  return {
    status: resp.status,
    signaturePrefix: signature.slice(0, 12),
    timestamp
  };
}
