import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { verifyLink } from '../lib/dify.js';

async function publicUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) throw new Error('无效图片地址');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || addresses.some(({ address: ip }) => ip.includes(':')
    ? !/^2|^3/.test(ip)
    : /^(0|10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|23\d|24\d|25\d)\./.test(ip))) throw new Error('无效图片地址');
  return url;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); res.end(); return; }
  try {
    const params = new URL(req.url, 'http://localhost').searchParams;
    let url = await publicUrl(verifyLink(params.get('token')));
    const signal = AbortSignal.timeout(50000);
    let response;
    for (let i = 0; i < 4; i++) {
      response = await fetch(url, { redirect: 'manual', signal });
      if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); url = await publicUrl(new URL(response.headers.get('location'), url).href); }
      else break;
    }
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(type)) throw new Error('图片暂时无法下载，链接可能已过期。');
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length;
      if (size > 20000000) { await reader.cancel(); throw new Error('图片超出下载大小限制。'); }
      chunks.push(Buffer.from(value));
    }
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (params.get('download') === '1') {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[type];
      res.setHeader('Content-Disposition', `attachment; filename="product-scene-${Math.max(1, Math.min(99, Number(params.get('n')) || 1))}.${ext}"`);
    }
    res.end(Buffer.concat(chunks));
  } catch (error) { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(error.message || '图片加载失败。'); }
}
