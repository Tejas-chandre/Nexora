import { get } from './auth';

async function request(path, { method = 'GET', body, isForm = false } = {}) {
  const token = get().token;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body) {
    if (isForm) payload = body;
    else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const res = await fetch(path, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* Server-sent-events POST. Calls onDelta(text) as it streams, returns when
   the server sends {done:true} or the stream ends. Throws on {error} events. */
async function stream(path, body, { onDelta, signal } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = get().token;
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body), signal });
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running and try again.');
  }

  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* non-JSON error body */ }
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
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
      try { msg = JSON.parse(raw); } catch { continue; }
      if (msg && msg.delta !== undefined) {
        full += msg.delta;
        if (onDelta) onDelta(msg.delta);
      }
      if (msg && msg.error) throw new Error(msg.error);
      if (msg && msg.done) return full;
    }
  }
  return full;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  postForm: (p, form) => request(p, { method: 'POST', body: form, isForm: true }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p) => request(p, { method: 'DELETE' }),
  stream: stream,
};
