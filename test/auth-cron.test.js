import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  dummyVerifyPassword,
  computeLegacyClientHash,
  createSessionToken,
  verifySessionToken
} from '../src/auth.js';
import {
  parseCron,
  getNextCronRun,
  getNextCronRuns,
  describeCron,
  getTimezoneOffsetHours
} from '../src/cron.js';

test('auth: PBKDF2 hash, verify, reject wrong & malformed hashes', async () => {
  const password = 'MasterPassword!2026';
  const hashed = await hashPassword(password);
  assert.match(hashed, /^pbkdf2:sha256:100000:[0-9a-f]{32}:[0-9a-f]{64}$/);
  assert.equal(await verifyPassword(password, hashed), true);
  assert.equal(await verifyPassword('WrongPassword!2026', hashed), false);
  assert.equal(await verifyPassword(password, 'pbkdf2:sha256:5:aa:bb'), false);
  assert.equal(await verifyPassword(password, null), false);
  assert.equal(await dummyVerifyPassword('anything'), false);

  const legacy = await computeLegacyClientHash('Admin', password);
  assert.equal(legacy.length, 64);
});

test('auth: JWT sign, verify, expiration & alg enforcement', async () => {
  const secret = 'test-jwt-secret-key';
  const token = await createSessionToken({ sub: 1, username: 'admin', ver: 2, exp: Date.now() + 60000 }, secret);
  const verified = await verifySessionToken(token, secret);
  assert.equal(verified.sub, 1);
  assert.equal(verified.username, 'admin');
  assert.equal(verified.ver, 2);

  assert.equal(await verifySessionToken(token, 'wrong-secret'), null);

  const expired = await createSessionToken({ sub: 1, exp: Date.now() - 1000 }, secret);
  assert.equal(await verifySessionToken(expired, secret), null);

  // Tampered alg header should be rejected
  const parts = token.split('.');
  const badHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.equal(await verifySessionToken(`${badHeader}.${parts[1]}.${parts[2]}`, secret), null);
});

test('cron: strict validation rejects invalid expressions immediately', () => {
  assert.throws(() => parseCron('invalid cron'), /Expected 5 parts/);
  assert.throws(() => parseCron('abc * * * *'), /Invalid integer/);
  assert.throws(() => parseCron('*/0 * * * *'), /Step must be > 0/);
  assert.throws(() => parseCron('0 25 * * *'), /Out-of-range/);
  assert.throws(() => parseCron('10-5 * * * *'), /Out-of-range/);
  assert.throws(() => parseCron('0 0 30 2 *'), /no valid calendar dates/);
});

test('cron: DST transitions stay accurate in America/New_York', () => {
  // 2026-03-08 is US Spring Forward (EST UTC-5 -> EDT UTC-4 at 02:00)
  const beforeSpring = new Date('2026-03-07T18:00:00Z'); // 13:00 EST
  const nextAfterSpring = getNextCronRun('0 8 * * *', beforeSpring, 'America/New_York');
  // 08:00 EDT on 2026-03-08 is 12:00 UTC (NOT 13:00 UTC!)
  assert.equal(nextAfterSpring.toISOString(), '2026-03-08T12:00:00.000Z');

  // 2026-11-01 is US Fall Back (EDT UTC-4 -> EST UTC-5 at 02:00)
  const beforeFall = new Date('2026-10-31T18:00:00Z'); // 14:00 EDT
  const nextAfterFall = getNextCronRun('0 8 * * *', beforeFall, 'America/New_York');
  // 08:00 EST on 2026-11-01 is 13:00 UTC (NOT 12:00 UTC!)
  assert.equal(nextAfterFall.toISOString(), '2026-11-01T13:00:00.000Z');

  assert.equal(getTimezoneOffsetHours('Asia/Shanghai', beforeSpring), 8);
});

test('cron: Vixie DOM/DOW OR semantics and next-N preview', () => {
  // 2026-11-02 is Monday (dow=1); 2026-11-15 is Sunday (dom=15)
  const runs = getNextCronRuns('0 9 15 * 1', 3, new Date('2026-11-01T00:00:00Z'), 'UTC');
  assert.equal(runs[0].toISOString(), '2026-11-02T09:00:00.000Z');
  assert.equal(runs[1].toISOString(), '2026-11-09T09:00:00.000Z');
  assert.equal(runs[2].toISOString(), '2026-11-15T09:00:00.000Z');

  assert.equal(describeCron('*/15 * * * *', 'zh'), '每 15 分钟执行一次');
  assert.equal(describeCron('*/15 * * * *', 'en'), 'Every 15 minutes');
});

test('cron: named months and weekdays (JAN-DEC, MON-FRI)', () => {
  const runs = getNextCronRuns('0 9 * JAN,MAR MON-FRI', 2, new Date('2026-01-02T00:00:00Z'), 'UTC');
  assert.equal(runs[0].toISOString(), '2026-01-02T09:00:00.000Z'); // Friday Jan 2
  assert.equal(runs[1].toISOString(), '2026-01-05T09:00:00.000Z'); // Monday Jan 5
  assert.equal(describeCron('0 9 * * MON-FRI', 'en'), 'Weekdays (Mon-Fri) at 09:00');
  assert.equal(describeCron('0 8,20 * * *', 'zh'), '每天 08:00, 20:00 执行');
});
