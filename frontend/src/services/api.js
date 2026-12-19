
/**
 * Core HTTP client.
 *
 * Single place that knows about fetch, base paths, auth headers and error
 * shapes. Auth/token logic lives in services/authApi.js.
 *
 * Authentication uses sessionStorage so different browser tabs
 * can maintain independent user sessions.
 */

export const TOKEN_STORAGE_KEY = 'ispp.token';
const USER_KEY = 'ispp.user';
const API_BASE_URL = (import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '');

function getApiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    /* storage unavailable */
  }
}

export function getStoredUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  try {
    if (user) {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(USER_KEY);
    }
  } catch {
    /* storage unavailable */
  }
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, form, cache = 'no-store' } = {}) {
  const headers = {};
  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let payload;

  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;

  try {
    res = await fetch(getApiUrl(path), {
      method,
      headers,
      body: payload,
      cache,
    });
  } catch {
    throw new ApiError(
      'Cannot reach the server. Check that the backend is running and try again.',
      0,
      null
    );
  }

  let data = null;
  const text = await res.text();

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = new ApiError(
      (data && data.error) || `Request failed (${res.status})`,
      res.status,
      data
    );

    if (res.status === 429) {
      const retryAfter = res.headers.get('Retry-After');

      if (retryAfter) err.retryAfter = Number(retryAfter) || null;

      err.message =
        data && data.error
          ? data.error
          : err.retryAfter
            ? `Too many requests. Please try again in ${err.retryAfter}s.`
            : 'Too many requests. Please try again later.';
    }

    throw err;
  }

  return data;
}

/**
 * Server-Sent Events POST.
 * Calls onDelta(text) as the response streams.
 */
async function stream(path, body, { onDelta, signal } = {}) {
  const headers = {
    'Content-Type': 'application/json',
  };

  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res;

  try {
    res = await fetch(getApiUrl(path), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(
      'Cannot reach the server. Check that the backend is running and try again.',
      0,
      null
    );
  }

  if (!res.ok) {
    let data = {};

    try {
      data = await res.json();
    } catch {
      /* non-JSON error body */
    }

    throw new ApiError(
      (data && data.error) || `Request failed (${res.status})`,
      res.status,
      data
    );
  }

  if (!res.body) {
    throw new ApiError(
      'Streaming is not supported by this browser.',
      res.status,
      null
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  let buffer = '';
  let full = '';

  for (;;) {
    const { done, value } = await reader.read();

    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data:')) continue;

      const raw = line.slice(5).trim();

      if (!raw) continue;

      let msg;

      try {
        msg = JSON.parse(raw);
      } catch {
        continue;
      }

      if (msg && msg.delta !== undefined) {
        full += msg.delta;

        if (onDelta) {
          onDelta(msg.delta);
        }
      }

      if (msg && msg.error) {
        throw new Error(msg.error);
      }

      if (msg && msg.done) {
        return full;
      }
    }
  }

  return full;
}

export const http = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),

  post: (path, body) =>
    request(path, { method: 'POST', body }),

  postForm: (path, form) =>
    request(path, { method: 'POST', form }),

  patch: (path, body) =>
    request(path, { method: 'PATCH', body }),

  patchForm: (path, form) =>
    request(path, { method: 'PATCH', form }),

  del: (path) =>
    request(path, { method: 'DELETE' }),

  stream,
};
