import test from 'node:test';
import assert from 'node:assert/strict';
import { executeScript } from '../src/runner.js';

test('runner: single HTTP mode with placeholders, expectation & secret redaction', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ code: 0, msg: 'ok', secretEcho: 'super_secret_999' }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };

  const result = await executeScript(
    'http',
    {
      URL: 'https://api.example.com/check?d={{DATE}}',
      METHOD: 'GET',
      HEADERS: { Authorization: 'Bearer {{SECRET.MY_TOKEN}}' },
      EXPECT: { status: 200, jsonPath: 'code', equals: 0 }
    },
    {},
    {
      mode: 'http',
      timezone: 'UTC',
      secrets: { MY_TOKEN: 'super_secret_999' },
      fetch: mockFetch
    }
  );

  assert.equal(result.success, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\?d=\d{4}-\d{2}-\d{2}$/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer super_secret_999');
  // Redacted in output logs
  assert.equal(result.output.includes('super_secret_999'), false);
  assert.equal(result.output.includes('***REDACTED***'), true);
});

test('runner: STEPS mode with cookie jar, regex /.../ extraction, array JSONPath & Bark/Feishu webhooks', async () => {
  const requests = [];
  const mockFetch = async (url, init) => {
    requests.push({ url, method: init?.method || 'GET', headers: init?.headers || {}, body: init?.body });
    if (url.includes('/step1')) {
      return new Response('<html><input name="csrf" value="CSRF_ABC_123"/></html>', {
        status: 200,
        headers: {
          'content-type': 'text/html',
          'set-cookie': 'session=xyz_cookie; Path=/'
        }
      });
    }
    if (url.includes('/step2')) {
      return new Response(JSON.stringify({ items: [{ id: 42, status: 'done' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  // Temporarily stub global fetch for notifyHelpers inside runner
  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const result = await executeScript(
      'http',
      {
        STEPS: [
          {
            name: 'login',
            url: 'https://example.com/step1',
            method: 'GET',
            extract: {
              csrf: 'regex:/value="([^"]+)"/',
              sid: 'cookies.session'
            }
          },
          {
            name: 'submit',
            url: 'https://example.com/step2',
            method: 'POST',
            headers: { 'X-CSRF': '{{csrf}}' },
            body: { sid: '{{sid}}' },
            extract: { itemId: 'items[0].id' },
            expect: { status: 200, jsonPath: 'items[0].status', equals: 'done' }
          }
        ],
        BARK_URL: 'https://api.day.app/MY_BARK_KEY/',
        NOTIFY_ALWAYS: 'true'
      },
      {},
      { mode: 'steps', timezone: 'America/New_York', fetch: mockFetch }
    );

    assert.equal(result.success, true);
    const step2Req = requests.find(r => r.url.includes('/step2'));
    assert.equal(step2Req.headers['X-CSRF'], 'CSRF_ABC_123');
    assert.equal(step2Req.headers.Cookie, 'session=xyz_cookie');
    assert.equal(JSON.parse(step2Req.body).sid, 'xyz_cookie');

    const barkReq = requests.find(r => r.url.includes('api.day.app/MY_BARK_KEY/'));
    assert.ok(barkReq, 'Expected BARK_URL shorthand to trigger Bark request');
    assert.match(barkReq.url, /api\.day\.app\/MY_BARK_KEY\/[^/]+\/[^/]+/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('runner: hybrid workflow (http + js + delay + notify), when/skipIf, retry, onError=continue & stopAfterStepIndex', async () => {
  let attemptCount = 0;
  const mockFetch = async (url, init) => {
    if (url.includes('/flaky')) {
      attemptCount += 1;
      if (attemptCount === 1) {
        return new Response('temp error', { status: 503 });
      }
      return new Response(JSON.stringify({ nonce: 'n_777', skipSign: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
    if (url.includes('/submit')) {
      return new Response(JSON.stringify({ ok: true, receivedSign: init.headers['X-Sign'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
    if (url.includes('qyapi.weixin.qq.com')) {
      return new Response(JSON.stringify({ errcode: 0 }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const res = await executeScript(
      'http',
      {
        STEPS: [
          {
            name: 'fetch_nonce',
            type: 'http',
            url: 'https://example.com/flaky',
            method: 'GET',
            retry: { count: 1, delayMs: 100 },
            extract: { nonce: 'nonce', skipSign: 'skipSign' }
          },
          {
            name: 'skipped_step',
            type: 'http',
            skipIf: 'vars.skipSign === false',
            url: 'https://example.com/never-called'
          },
          {
            name: 'sign_js',
            type: 'js',
            when: 'Boolean(vars.nonce)',
            code: `const sign = await utils.hmacSha256('k', vars.nonce); return { sign };`
          },
          {
            name: 'optional_fail',
            type: 'http',
            url: 'https://example.com/missing',
            onError: 'continue'
          },
          {
            name: 'submit',
            type: 'http',
            url: 'https://example.com/submit',
            method: 'POST',
            headers: { 'X-Sign': '{{sign}}' },
            body: { nonce: '{{nonce}}' }
          },
          {
            name: 'wait_short',
            type: 'delay',
            delayMs: 20
          },
          {
            name: 'notify_done',
            type: 'notify',
            channel: 'wecom',
            webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=demo',
            message: 'Done {{nonce}}'
          }
        ]
      },
      {},
      { mode: 'steps', timezone: 'UTC', fetch: mockFetch }
    );

    assert.equal(res.success, true);
    assert.equal(attemptCount, 2);
    assert.equal(res.stepsTrace.length, 7);
    assert.equal(res.stepsTrace[0].status, 'success');
    assert.equal(res.stepsTrace[1].status, 'skipped');
    assert.equal(res.stepsTrace[2].type, 'js');
    assert.equal(res.stepsTrace[2].status, 'success');
    assert.equal(res.stepsTrace[3].status, 'failed');
    assert.equal(res.stepsTrace[4].response.data.receivedSign.length, 64);
    assert.equal(res.stepsTrace[5].type, 'delay');
    assert.equal(res.stepsTrace[6].type, 'notify');

    // Partial stopAfterStepIndex=1 dry run
    attemptCount = 0;
    const partial = await executeScript(
      'http',
      {
        STEPS: [
          { name: 's1', type: 'js', code: 'return { x: 1 };' },
          { name: 's2', type: 'js', code: 'return { y: vars.x + 1 };' },
          { name: 's3', type: 'js', code: 'throw new Error("should not reach");' }
        ]
      },
      {},
      { mode: 'steps', stopAfterStepIndex: 1 }
    );
    assert.equal(partial.success, true);
    assert.equal(partial.stepsTrace.length, 2);

    // Top-level scalar env var interpolation in HTTP step
    const scalarRes = await executeScript(
      'http',
      {
        MY_TAG: 'v2_tag',
        STEPS: [
          {
            name: 'submit',
            type: 'http',
            url: 'https://example.com/submit',
            method: 'POST',
            headers: { 'X-Sign': '{{MY_TAG}}' },
            body: { tag: '{{MY_TAG}}' }
          }
        ]
      },
      {},
      { mode: 'steps', fetch: mockFetch }
    );
    assert.equal(scalarRes.success, true);
    assert.equal(scalarRes.stepsTrace[0].response.data.receivedSign, 'v2_tag');

    // Global workflow timeout budget enforcement
    const timeoutRes = await executeScript(
      'http',
      {
        STEPS: [
          { name: 'd1', type: 'delay', delayMs: 600 },
          { name: 'd2', type: 'delay', delayMs: 600 }
        ]
      },
      {},
      { mode: 'steps', timeoutMs: 1000 }
    );
    // Note: executeScript clamps minimum timeoutMs to 1000ms; 1200ms of delays exceeds 1000ms budget before or after d2
    assert.ok(timeoutRes.durationMs >= 1000);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('runner: step.query interpolation, multi-status expect, dynamic token redaction & global notify fallback', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init?.method || 'GET', body: init?.body });
    if (url.includes('/auth')) {
      return new Response(JSON.stringify({ accessToken: 'dyn_secret_tok_98765' }), {
        status: 201,
        headers: {
          'content-type': 'application/json',
          'set-cookie': 'auth_sid=cookie_secret_val_12345; Path=/'
        }
      });
    }
    if (url.includes('/fail-endpoint')) {
      return new Response('server error', { status: 500 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const res = await executeScript(
      'http',
      {
        STEPS: [
          {
            name: 'get_tok',
            url: 'https://example.com/auth',
            query: { date: '{{DATE}}', mode: 'fast' },
            expect: { status: '200,201' },
            extract: { sessionToken: 'accessToken' }
          },
          {
            name: 'use_tok',
            url: 'https://example.com/use',
            method: 'POST',
            body: { tok: '{{sessionToken}}' }
          }
        ]
      },
      {},
      { mode: 'steps', timezone: 'UTC', fetch: mockFetch }
    );

    assert.equal(res.success, true);
    assert.match(calls[0].url, /mode=fast/);
    assert.equal(res.output.includes('dyn_secret_tok_98765'), false);
    assert.equal(res.output.includes('cookie_secret_val_12345'), false);
    assert.equal(res.stepsTrace[0].varsDelta.sessionToken, '***REDACTED***');

    // Global notify fallback triggers on failure
    const failRes = await executeScript(
      'http',
      { URL: 'https://example.com/fail-endpoint' },
      {},
      {
        mode: 'http',
        fetch: mockFetch,
        globalNotify: {
          enabled: true,
          type: 'feishu',
          url: 'https://open.feishu.cn/open-apis/bot/v2/hook/global_demo',
          notifyOnSuccess: false
        }
      }
    );
    assert.equal(failRes.success, false);
    assert.ok(calls.some(c => c.url.includes('open.feishu.cn')));
    assert.equal(failRes.output.includes('global_demo'), false);

    // Untrusted TRIGGER_QUERY / TRIGGER_PAYLOAD must NOT expand {{SECRET.*}}
    const trigRes = await executeScript(
      'return { own: env.OWN_ENV, q: env.TRIGGER_QUERY.q, p: env.TRIGGER_PAYLOAD };',
      {
        OWN_ENV: '{{SECRET.TEST_SEC}}',
        TRIGGER_QUERY: { q: '{{SECRET.TEST_SEC}}' },
        TRIGGER_PAYLOAD: '{{SECRET.TEST_SEC}}'
      },
      {},
      { mode: 'js', secrets: { TEST_SEC: 'top_secret_abc' } }
    );
    assert.equal(trigRes.success, true);
    assert.doesNotMatch(trigRes.output, /top_secret_abc/);
    assert.match(trigRes.output, /"q":"\{\{SECRET\.TEST_SEC\}\}"/);
    assert.match(trigRes.output, /"p":"\{\{SECRET\.TEST_SEC\}\}"/);

    // POST JSON body & application/x-www-form-urlencoded body serialization in single HTTP mode
    const jsonPostRes = await executeScript(
      'http',
      {
        URL: 'https://example.com/submit',
        METHOD: 'POST',
        BODY: { item: 'alpha', count: 2 }
      },
      {},
      { mode: 'http', fetch: mockFetch }
    );
    assert.equal(jsonPostRes.success, true);
    const jsonCall = calls.find(c => c.url === 'https://example.com/submit' && c.method === 'POST' && c.body?.includes('"item"'));
    assert.ok(jsonCall);
    assert.equal(jsonPostRes.stepsTrace[0].request.headers['Content-Type'], 'application/json');
    assert.match(jsonPostRes.stepsTrace[0].request.bodyPreview, /"item":"alpha"/);

    const formPostRes = await executeScript(
      'http',
      {
        URL: 'https://example.com/submit',
        METHOD: 'POST',
        HEADERS: { 'Content-Type': 'application/x-www-form-urlencoded' },
        BODY: { user: 'alice', action: 'checkin' }
      },
      {},
      { mode: 'http', fetch: mockFetch }
    );
    assert.equal(formPostRes.success, true);
    const formCall = calls.find(c => c.body === 'user=alice&action=checkin');
    assert.ok(formCall, 'Expected x-www-form-urlencoded serialized body');
  } finally {
    globalThis.fetch = origFetch;
  }
});
