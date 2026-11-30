/**
 * Centralized API Client with automatic 401 session expiration handling
 * and localized offline/network error messaging.
 */

let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export async function apiRequest(url, options = {}) {
  let res;
  try {
    res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
  } catch {
    const isZh = (localStorage.getItem('cf_task_lang') || navigator.language || '').startsWith('zh');
    throw new Error(isZh ? '网络连接失败，请确认服务是否正常运行' : 'Network request failed, please verify the server is running');
  }

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (res.status === 401 && !options.skipAuthRedirect && typeof onUnauthorizedHandler === 'function') {
    onUnauthorizedHandler();
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
