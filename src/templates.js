/**
 * Starter Templates for CF Task Scheduler v2.1
 * Covers HTTP, Hybrid Multi-Step Workflows (HTTP + JS + Conditions), and Online JS Scripts
 */

export const TEMPLATES = {
  health_check: {
    name: '服务健康检查 (Health Check)',
    cron: '*/15 * * * *',
    mode: 'http',
    description: '每 15 分钟探测目标服务是否存活，状态码非 200 时可触发告警',
    env_vars: {
      URL: 'https://httpbin.org/status/200',
      METHOD: 'GET',
      EXPECT: { status: 200 },
      WECOM_WEBHOOK: ''
    },
    script: 'http'
  },

  http_get: {
    name: '通用 HTTP GET 定时请求',
    cron: '0 8 * * *',
    mode: 'http',
    description: '每天早上 08:00 定时请求目标接口并抓取状态数据',
    env_vars: {
      URL: 'https://httpbin.org/get?date={{DATE}}',
      METHOD: 'GET',
      HEADERS: {
        'User-Agent': 'CF-Task-Scheduler/2.1',
        Accept: 'application/json'
      }
    },
    script: 'http'
  },

  hybrid_workflow: {
    name: '混合工作流: HTTP + JS 签名 + 条件跳过',
    cron: '0 9 * * *',
    mode: 'steps',
    description: '第 1 步请求拿状态，第 2 步用 JS 计算动态签名，第 3 步按条件提交打卡',
    env_vars: {
      COOKIE_JAR: true,
      STEPS: [
        {
          name: 'fetch_nonce',
          type: 'http',
          url: 'https://httpbin.org/get?nonce=hello_world&signed=false',
          method: 'GET',
          extract: {
            nonce: 'args.nonce',
            alreadySigned: 'args.signed'
          },
          expect: { status: 200 }
        },
        {
          name: 'compute_signature',
          type: 'js',
          skipIf: "vars.alreadySigned === 'true'",
          code: `// 直接使用上一步提取的 vars.nonce 计算签名\nconst ts = Date.now();\nconst sign = await utils.hmacSha256(env.APP_SECRET || 'demo', vars.nonce + ':' + ts);\nlog('生成签名:', sign.slice(0, 12));\nreturn { sign, ts };`
        },
        {
          name: 'submit_checkin',
          type: 'http',
          skipIf: "vars.alreadySigned === 'true'",
          url: 'https://httpbin.org/post',
          method: 'POST',
          headers: {
            'X-Timestamp': '{{ts}}',
            'X-Signature': '{{sign}}'
          },
          body: {
            nonce: '{{nonce}}',
            date: '{{DATE}}'
          },
          expect: { status: 200 },
          retry: { count: 1, delayMs: 500 }
        }
      ],
      APP_SECRET: 'demo_secret',
      NOTIFY_ALWAYS: false
    },
    script: 'http'
  },

  js_api_sign: {
    name: '在线 JS：带签名与通知的动态脚本',
    cron: '30 8 * * *',
    mode: 'js',
    description: '直接在浏览器编写异步 JS：生成签名、请求接口、判断业务字段并推送通知',
    env_vars: {
      API_KEY: 'demo_secret_key',
      WECOM_WEBHOOK: ''
    },
    script: `// 可直接使用异步语法、内置 http / utils / notify / env / log
const ts = Date.now();
const sign = await utils.hmacSha256(env.API_KEY || 'demo', 'ts=' + ts);

log('开始执行签名请求, ts =', ts);

const res = await http.post('https://httpbin.org/post', {
  headers: {
    'X-Timestamp': String(ts),
    'X-Signature': sign
  },
  body: {
    action: 'daily_checkin',
    date: utils.today()
  }
});

if (!res.ok) {
  throw new Error('接口请求失败: HTTP ' + res.status);
}

log('接口返回成功:', res.data?.json);

if (env.WECOM_WEBHOOK) {
  await notify.wecom(env.WECOM_WEBHOOK, '### ✅ 定时签到成功\\n> 日期: ' + utils.today());
}

return { status: res.status, date: utils.today() };`
  },

  wecom_notify: {
    name: '企业微信机器人定时提醒',
    cron: '30 9 * * 1-5',
    mode: 'http',
    description: '工作日 09:30 定时触发企业微信群机器人通知（动态替换当前时间）',
    env_vars: {
      URL: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=YOUR_BOT_KEY',
      METHOD: 'POST',
      BODY: {
        msgtype: 'markdown',
        markdown: {
          content: '### ☀️ 早上好！\n\n> 定时任务服务正常运行中\n> 时间：{{DATETIME}}'
        }
      }
    },
    script: 'http'
  }
};
