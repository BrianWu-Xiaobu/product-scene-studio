import { createHmac, timingSafeEqual } from 'node:crypto';

export function config() {
  const key = process.env.DIFY_API_KEY;
  if (!key) throw new Error('服务尚未配置，请设置服务端 DIFY_API_KEY。');
  return { key, base: (process.env.DIFY_API_BASE || 'https://api.dify.ai/v1').replace(/\/$/, '') };
}

export async function dify(path, options = {}) {
  const { key, base } = config();
  const response = await fetch(base + path, {
    ...options, headers: { ...options.headers, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) {
    // Upstream error text may contain provider credentials; never forward it.
    const error = new Error(response.status === 401 ? 'Dify 密钥无效，请检查服务端配置。'
      : response.status === 429 ? '生成服务繁忙或额度不足，请稍后重试。'
      : `生成服务暂时无法处理请求（${response.status}），请稍后重试。`);
    error.status = response.status;
    throw error;
  }
  return response;
}

export function imageLink(url) {
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password) return null;
    const payload = Buffer.from(JSON.stringify({ url: target.href, exp: Date.now() + 86400000 })).toString('base64url');
    const signature = createHmac('sha256', config().key).update(payload).digest('base64url');
    return `/api/image?token=${payload}.${signature}`;
  } catch { return null; }
}

export function verifyLink(token) {
  const [payload, signature] = String(token).split('.');
  if (!payload || !signature || payload.length > 12000) throw new Error('图片链接无效。');
  const expected = createHmac('sha256', config().key).update(payload).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) throw new Error('图片链接无效。');
  const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (Date.now() > data.exp) throw new Error('图片链接已过期，请重新生成。');
  return data.url;
}

// Handles CRLF, UTF-8 characters split across chunks and multiple data lines.
export async function* events(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, '\n');
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (data && data !== '[DONE]') { try { yield JSON.parse(data); } catch {} }
      }
      if (done) break;
    }
    const data = buffer.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    if (data && data !== '[DONE]') { try { yield JSON.parse(data); } catch {} }
  } finally { reader.releaseLock(); }
}

export function findImages(value) {
  const urls = new Set();
  const add = raw => {
    const decoded = raw.replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    try { if (new URL(decoded).protocol === 'https:') urls.add(decoded); } catch {}
  };
  const walk = item => {
    if (!item) return;
    if (typeof item === 'string') {
      try { const parsed = JSON.parse(item); if (typeof parsed !== 'string') { walk(parsed); return; } } catch {}
      for (const match of item.matchAll(/!\[[^\]]*\]\(\s*<?(https:\/\/[^\s<>]+?)>?(?:\s+"[^"]*")?\s*\)/g)) add(match[1]);
      for (const match of item.matchAll(/<img\b[^>]*src=["'](https:\/\/[^"']+)["']/gi)) add(match[1]);
      for (const match of item.matchAll(/https:\/\/[^\s<>"'\[\]\\)]+/g)) {
        const url = match[0].replace(/[,;。]+$/, '');
        if (/\.(png|jpe?g|webp|gif|avif)(?:\?|$)|\/file-preview(?:\?|$)|\/image(?:\/|\?)/i.test(url)) add(url);
      }
    } else if (Array.isArray(item)) item.forEach(walk);
    else if (typeof item === 'object') {
      if ((item.type === 'image' || item.mime_type?.startsWith('image/')) && item.url) add(item.url);
      for (const [name, child] of Object.entries(item)) {
        if (['url', 'image_url', 'download_url'].includes(name) && typeof child === 'string' && (item.type === 'image' || name === 'image_url')) add(child);
        else walk(child);
      }
    }
  };
  walk(value);
  return [...urls];
}

export function imageIdentity(raw) {
  const url = new URL(raw);
  // Dify signs the same tool file afresh in message_file, workflow outputs
  // and the final answer. They identify one image even with different nonces.
  if (url.hostname === 'dify.ai' || url.hostname.endsWith('.dify.ai')) {
    for (const name of ['timestamp', 'nonce', 'sign']) url.searchParams.delete(name);
  }
  return url.href;
}
