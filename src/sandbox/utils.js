/**
 * Built-in Utility & HTTP Client SDK for Online JS Sandbox and Custom Task Modules
 */

import { validateHttpUrl } from '../modules/http.js';

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

// Pure-JS RFC 1321 MD5 (WebCrypto does not provide MD5)
export function md5Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const len = bytes.length;
  const wordLen = (((len + 8) >>> 6) + 1) * 16;
  const words = new Uint32Array(wordLen);
  for (let i = 0; i < len; i++) {
    words[i >>> 2] |= bytes[i] << ((i % 4) * 8);
  }
  words[len >>> 2] |= 0x80 << ((len % 4) * 8);
  words[wordLen - 2] = (len * 8) >>> 0;
  words[wordLen - 1] = Math.floor((len * 8) / 0x100000000);

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  for (let i = 0; i < wordLen; i += 16) {
    let A = a;
    let B = b;
    let C = c;
    let D = d;
    for (let j = 0; j < 64; j++) {
      let F;
      let g;
      if (j < 16) {
        F = (B & C) | (~B & D);
        g = j;
      } else if (j < 32) {
        F = (D & B) | (~D & C);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        F = B ^ C ^ D;
        g = (3 * j + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * j) % 16;
      }
      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + K[j] + words[i + g]) >>> 0;
      const rot = ((sum << S[j]) | (sum >>> (32 - S[j]))) >>> 0;
      B = (B + rot) >>> 0;
      A = temp;
    }
    a = (a + A) >>> 0;
    b = (b + B) >>> 0;
    c = (c + C) >>> 0;
    d = (d + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  view.setUint32(0, a, true);
  view.setUint32(4, b, true);
  view.setUint32(8, c, true);
  view.setUint32(12, d, true);
  return bytesToHex(out);
}

async function digestHex(algo, input) {
  const buf = await crypto.subtle.digest(algo, new TextEncoder().encode(String(input)));
  return bytesToHex(buf);
}

async function hmacRaw(algo, secret, input) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: algo },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(input)));
  return new Uint8Array(sig);
}

export function createTaskUtils(defaultTz = 'Asia/Shanghai') {
  return {
    md5: md5Hex,
    sha1: (str) => digestHex('SHA-1', str),
    sha256: (str) => digestHex('SHA-256', str),
    sha512: (str) => digestHex('SHA-512', str),
    hmacSha1: async (key, str) => bytesToHex(await hmacRaw('SHA-1', key, str)),
    hmacSha256: async (key, str) => bytesToHex(await hmacRaw('SHA-256', key, str)),
    hmacSha256Base64: async (key, str) => bytesToBase64(await hmacRaw('SHA-256', key, str)),
    base64Encode: (str) => bytesToBase64(new TextEncoder().encode(String(str))),
    base64Decode: (b64) => {
      const bin = atob(String(b64));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    },
    uuid: () => crypto.randomUUID(),
    qs: (obj = {}) => new URLSearchParams(Object.entries(obj).map(([k, v]) => [k, String(v ?? '')])).toString(),
    today: (tz = defaultTz) => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date());
      } catch {
        return new Date().toISOString().slice(0, 10);
      }
    },
    now: (tz = defaultTz) => {
      try {
        return new Intl.DateTimeFormat('zh-CN', {
          timeZone: tz,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23'
        }).format(new Date()).replace(/\//g, '-');
      } catch {
        return new Date().toISOString();
      }
    },
    pickRegex: (text, pattern) => {
      const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
      const m = String(text || '').match(re);
      if (!m) return undefined;
      return m[1] !== undefined ? m[1] : m[0];
    }
  };
}

function mergeCookiesFromResp(resp, jar) {
  let raw = [];
  if (typeof resp.headers.getSetCookie === 'function') {
    raw = resp.headers.getSetCookie();
  } else {
    const sc = resp.headers.get('set-cookie');
    if (sc) raw = sc.split(/,(?=\s*[^;=,\s]+=)/);
  }
  for (const item of raw) {
    const pair = String(item).split(';')[0].trim();
    const idx = pair.indexOf('=');
    if (idx > 0) {
      jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }
}

export function createHttpHelper(fetchFn, defaultTimeoutMs = 15000) {
  function buildClient(baseOpts = {}) {
    const cookieJar = {};

    async function request(url, opts = {}) {
      const targetUrl = validateHttpUrl(
        baseOpts.baseUrl && !/^https?:\/\//i.test(url)
          ? baseOpts.baseUrl.replace(/\/+$/, '') + '/' + String(url).replace(/^\/+/, '')
          : url
      );

      const method = (opts.method || 'GET').toUpperCase();
      const headers = {
        ...(baseOpts.headers || {}),
        ...(opts.headers || {})
      };

      if (opts.query && typeof opts.query === 'object') {
        const u = new URL(targetUrl);
        for (const [k, v] of Object.entries(opts.query)) {
          if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
        }
        url = u.toString();
      } else {
        url = targetUrl;
      }

      if (opts.useCookies !== false && Object.keys(cookieJar).length > 0) {
        const hasCookie = Object.keys(headers).some(k => k.toLowerCase() === 'cookie');
        if (!hasCookie) {
          headers.Cookie = Object.entries(cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
        }
      }

      const timeout = Math.min(Math.max(1000, Number(opts.timeout || baseOpts.timeout || defaultTimeoutMs)), 60000);
      const init = {
        method,
        headers,
        signal: opts.signal || AbortSignal.timeout(timeout)
      };

      if (opts.body !== undefined && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (typeof opts.body === 'object' && !(opts.body instanceof URLSearchParams)) {
          init.body = JSON.stringify(opts.body);
          if (!headers['Content-Type'] && !headers['content-type']) {
            headers['Content-Type'] = 'application/json';
          }
        } else {
          init.body = String(opts.body);
        }
      } else if (opts.form && typeof opts.form === 'object') {
        init.body = new URLSearchParams(Object.entries(opts.form).map(([k, v]) => [k, String(v ?? '')])).toString();
        if (!headers['Content-Type'] && !headers['content-type']) {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      }

      const resp = await fetchFn(url, init);
      if (opts.useCookies !== false) {
        mergeCookiesFromResp(resp, cookieJar);
      }

      const text = await resp.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }

      const respHeaders = {};
      resp.headers.forEach((v, k) => { respHeaders[k.toLowerCase()] = v; });

      return {
        status: resp.status,
        statusText: resp.statusText,
        ok: resp.ok,
        headers: respHeaders,
        cookies: { ...cookieJar },
        text,
        data
      };
    }

    return {
      request,
      get: (url, opts = {}) => request(url, { ...opts, method: 'GET' }),
      post: (url, opts = {}) => request(url, { ...opts, method: 'POST' }),
      put: (url, opts = {}) => request(url, { ...opts, method: 'PUT' }),
      delete: (url, opts = {}) => request(url, { ...opts, method: 'DELETE' }),
      cookies: cookieJar
    };
  }

  const root = buildClient();
  root.createClient = buildClient;
  return root;
}
