import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDraftFromTask,
  buildEnvObjFromDraft,
  buildTaskPayloadFromDraft,
  buildSingleTaskExport
} from '../web/src/utils/workflowModel.js';

test('workflowModel: preserves multi-channel webhooks, query params, multi-status & assertions losslessly', () => {
  const originalTask = {
    id: 7,
    name: 'Complex Workflow',
    cron: '0 9 * * MON-FRI',
    mode: 'steps',
    script: 'http',
    enabled: 1,
    timeout_ms: 30000,
    max_retries: 2,
    env_vars: JSON.stringify({
      WECOM_WEBHOOK: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=k1',
      FEISHU_WEBHOOK: 'https://open.feishu.cn/open-apis/bot/v2/hook/k2',
      USE_GLOBAL_NOTIFY: false,
      FAIL_ON_ERROR: false,
      COOKIE_JAR: true,
      STEPS: [
        {
          name: 'step_1',
          type: 'http',
          url: 'https://api.example.com/search',
          method: 'GET',
          query: { q: 'hello', date: '{{DATE}}' },
          expect: {
            status: [200, 201],
            jsonPath: 'code',
            notEquals: -1,
            bodyContains: 'ok',
            bodyNotContains: 'error'
          },
          failOnError: false,
          retry: { count: 2, delayMs: 1200 },
          extract: { token: 'data.token' }
        }
      ]
    })
  };

  const draft = createDraftFromTask(originalTask);
  assert.equal(draft.webhookType, 'wecom');
  assert.equal(draft.extraWebhooks.FEISHU_WEBHOOK, 'https://open.feishu.cn/open-apis/bot/v2/hook/k2');
  assert.equal(draft.useGlobalNotify, false);
  assert.equal(draft.failOnError, false);
  assert.equal(draft.steps[0].queryPairs.length, 2);
  assert.equal(draft.steps[0].expectStatus, '200, 201');
  assert.equal(draft.steps[0].expectMatchMode, 'notEquals');
  assert.equal(draft.steps[0].expectEquals, '-1');
  assert.equal(draft.steps[0].expectBodyContains, 'ok');
  assert.equal(draft.steps[0].expectBodyNotContains, 'error');
  assert.equal(draft.steps[0].failOnError, false);
  assert.equal(draft.steps[0].retryDelayMs, 1200);

  const rebuilt = buildEnvObjFromDraft(draft);
  assert.equal(rebuilt.FEISHU_WEBHOOK, 'https://open.feishu.cn/open-apis/bot/v2/hook/k2');
  assert.equal(rebuilt.USE_GLOBAL_NOTIFY, false);
  assert.equal(rebuilt.FAIL_ON_ERROR, false);
  assert.deepEqual(rebuilt.STEPS[0].query, { q: 'hello', date: '{{DATE}}' });
  assert.deepEqual(rebuilt.STEPS[0].expect.status, [200, 201]);
  assert.equal(rebuilt.STEPS[0].expect.notEquals, -1);
  assert.equal(rebuilt.STEPS[0].expect.bodyContains, 'ok');
  assert.equal(rebuilt.STEPS[0].expect.bodyNotContains, 'error');
  assert.equal(rebuilt.STEPS[0].failOnError, false);
  assert.equal(rebuilt.STEPS[0].retry.delayMs, 1200);

  // Switching to JS editorKind still retains webhook notification fields
  draft.editorKind = 'js';
  draft.script = 'return { ok: true };';
  const jsPayload = buildTaskPayloadFromDraft(draft);
  const jsEnv = JSON.parse(jsPayload.env_vars);
  assert.equal(jsEnv.WEBHOOK_TYPE, 'wecom');
  assert.equal(jsEnv.FEISHU_WEBHOOK, 'https://open.feishu.cn/open-apis/bot/v2/hook/k2');

  const exported = buildSingleTaskExport(originalTask);
  assert.equal(exported.version, 2);
  assert.equal(exported.tasks.length, 1);
  assert.equal(exported.tasks[0].name, 'Complex Workflow');

  // Form (x-www-form-urlencoded) and JSON single-HTTP POST round-trip
  const postJsonTask = {
    name: 'POST JSON Task',
    cron: '0 8 * * *',
    mode: 'http',
    script: 'http',
    env_vars: JSON.stringify({
      URL: 'https://api.example.com/post',
      METHOD: 'POST',
      BODY: { action: 'sync', count: 3 }
    })
  };
  const postJsonDraft = createDraftFromTask(postJsonTask);
  assert.equal(postJsonDraft.steps[0].bodyMode, 'json');
  assert.match(postJsonDraft.steps[0].bodyStr, /"action": "sync"/);

  const postFormTask = {
    name: 'POST Form Task',
    cron: '0 8 * * *',
    mode: 'http',
    script: 'http',
    env_vars: JSON.stringify({
      URL: 'https://api.example.com/form',
      METHOD: 'POST',
      HEADERS: { 'Content-Type': 'application/x-www-form-urlencoded' },
      BODY: { user: 'alice', token: 'abc' }
    })
  };
  const postFormDraft = createDraftFromTask(postFormTask);
  assert.equal(postFormDraft.steps[0].bodyMode, 'form');
  assert.equal(postFormDraft.steps[0].bodyFormPairs.length, 2);
  const rebuiltForm = buildEnvObjFromDraft(postFormDraft);
  assert.deepEqual(rebuiltForm.BODY, { user: 'alice', token: 'abc' });
  assert.equal(rebuiltForm.HEADERS['Content-Type'], 'application/x-www-form-urlencoded');
});
