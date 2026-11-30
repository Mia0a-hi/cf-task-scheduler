import test from 'node:test';
import assert from 'node:assert/strict';
import { runSandboxedJs } from '../src/sandbox/js-sandbox.js';
import { createHttpHelper, createTaskUtils } from '../src/sandbox/utils.js';

test('sandbox: top-level await & return, sync array callbacks, destructuring & optional chaining', async () => {
  const logs = [];
  const res = await runSandboxedJs(
    `
    const items = [{ id: 1, ok: true }, { id: 2, ok: false }, { id: 3, ok: true }];
    const ids = items.filter(x => x.ok).map(x => x.id);
    const [first, ...rest] = ids;
    const nested = { a: { b: 42 } };
    const missing = nested?.x?.y ?? 'fallback';
    const text = 'num=10'.replace(/(\\d+)/, (_, d) => String(Number(d) * 2));
    const md5Val = utils.md5('abc');
    const shaVal = await utils.sha256('abc');
    log('done', first, rest, missing, text);
    return { ids, first, rest, missing, text, md5Val, shaVal };
    `,
    {
      log: (...a) => logs.push(a.join(' ')),
      utils: createTaskUtils('UTC')
    }
  );

  assert.deepEqual(res.ids, [1, 3]);
  assert.equal(res.first, 1);
  assert.deepEqual(res.rest, [3]);
  assert.equal(res.missing, 'fallback');
  assert.equal(res.text, 'num=20');
  assert.equal(res.md5Val, '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(res.shaVal, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(logs.length, 1);
});

test('sandbox: export default async function style and http cookie jar client', async () => {
  const seenCookies = [];
  const mockFetch = async (url, init) => {
    seenCookies.push(init?.headers?.Cookie || '');
    if (url.includes('/login')) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'set-cookie': 'sid=abc123; Path=/; HttpOnly' }
      });
    }
    return new Response(JSON.stringify({ signed: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };

  const result = await runSandboxedJs(
    `
    export default async function({ env, http, utils }) {
      const client = http.createClient();
      await client.post('https://example.com/login', { body: { u: env.USER } });
      const res = await client.get('https://example.com/checkin');
      const sig = await utils.hmacSha256('k', 'msg');
      return { res: res.data, cookie: client.cookies.sid, sigLen: sig.length };
    }
    `,
    {
      env: { USER: 'alice' },
      http: createHttpHelper(mockFetch),
      utils: createTaskUtils('UTC')
    }
  );

  assert.equal(seenCookies[0], '');
  assert.equal(seenCookies[1], 'sid=abc123');
  assert.deepEqual(result, { res: { signed: true }, cookie: 'abc123', sigLen: 64 });
});

test('sandbox: try/catch/finally semantics & security guards', async () => {
  const finVal = await runSandboxedJs(`
    function testFinally() {
      try {
        throw new Error('fail');
      } catch (e) {
        return 'caught:' + e.message;
      } finally {
        // does not override return unless returning explicitly
      }
    }
    return testFinally();
  `);
  assert.equal(finVal, 'caught:fail');

  await assert.rejects(
    () => runSandboxedJs(`while (true) {}`, {}, { maxOps: 500 }),
    /exceeded max operation budget/
  );

  await assert.rejects(
    () => runSandboxedJs(`return ({}).constructor.constructor('return 1')()`),
    /SecurityError.*forbidden/
  );

  await assert.rejects(
    () => runSandboxedJs(`await fetch('file:///etc/passwd')`),
    /Unsupported URL protocol/
  );

  await assert.rejects(
    () => runSandboxedJs(`await ctx.fetch('file:///etc/passwd')`, { fetch: globalThis.fetch }),
    /Unsupported URL protocol/
  );

  await assert.rejects(
    () => runSandboxedJs(`await fetch('http://169.254.169.254/latest/meta-data/')`),
    /Blocked restricted host/
  );

  await assert.rejects(
    () => runSandboxedJs(`return Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => {}), 'constructor').value`),
    /SecurityError/
  );

  // SSRF blocks localhost, private IPv4 & IPv4-mapped IPv6 ranges
  await assert.rejects(
    () => runSandboxedJs(`await fetch('http://127.0.0.1:8080/admin')`),
    /Blocked restricted host/
  );
  await assert.rejects(
    () => runSandboxedJs(`await fetch('http://localhost/api')`),
    /Blocked restricted host/
  );
  await assert.rejects(
    () => runSandboxedJs(`await fetch('http://[::ffff:127.0.0.1]/admin')`),
    /Blocked restricted host/
  );
  await assert.rejects(
    () => runSandboxedJs(`await fetch('http://[::ffff:169.254.169.254]/latest')`),
    /Blocked restricted host/
  );

  // Block stateful toString() TOCTOU property-key escape (key coerced once, never touches .constructor)
  const toctouRead = await runSandboxedJs(`
    const k = { i: 0, toString() { this.i++; return this.i === 1 ? 'a' : 'constructor'; } };
    return { val: ({ a: 123 })[k], calls: k.i };
  `);
  assert.deepEqual(toctouRead, { val: 123, calls: 1 });

  const toctouWrite = await runSandboxedJs(`
    const k = { i: 0, toString() { this.i++; return this.i === 1 ? 'safeKey' : 'constructor'; } };
    const obj = { [k]: 99 };
    return { keys: Object.keys(obj), val: obj.safeKey, calls: k.i };
  `);
  assert.deepEqual(toctouWrite, { keys: ['safeKey'], val: 99, calls: 1 });

  await assert.rejects(
    () => runSandboxedJs(`
      const k = { toString() { return 'constructor'; } };
      return ({})[k];
    `),
    /SecurityError/
  );

  // Destructuring assignment & AbortSignal availability
  const swapRes = await runSandboxedJs(`
    let a = 1, b = 2;
    [a, b] = [b, a];
    const sig = AbortSignal.timeout(500);
    return { a, b, hasSignal: Boolean(sig) };
  `);
  assert.deepEqual(swapRes, { a: 2, b: 1, hasSignal: true });
});
