import { randomUUID } from 'node:crypto';
import { config as difyConfig, dify, events, findImages, imageLink, imageIdentity } from '../lib/dify.js';

export const config = { api: { bodyParser: false } };
const ratios = ['1:1', '3:4', '4:3', '2:3', '3:2', '16:9', '9:16'];
const scenes = { both: '两者都要', product: '纯商品展示', interaction: '人机交互场景' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-transform');
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); res.end(); return; }
  const origin = req.headers.origin;
  let allowedOrigin = !origin;
  try { allowedOrigin ||= [req.headers.host, req.headers['x-forwarded-host']].includes(new URL(origin).host); } catch {}
  if (!allowedOrigin) {
    res.writeHead(403); res.end(JSON.stringify({ error: '请求来源无效。' })); return;
  }
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 270000);
  let heartbeat;
  let terminal = false;
  const send = (event, data) => { if (!res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
  res.on('close', () => abort.abort());
  try {
    difyConfig();
    let size = 0;
    const chunks = [];
    const body = req.body;
    if (body && (Buffer.isBuffer(body) || typeof body === 'string')) {
      const chunk = Buffer.from(body); size = chunk.length; chunks.push(chunk);
    } else {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 3200000) { const e = new Error('图片过大，请重新上传并压缩至 3 MB 以内。'); e.status = 413; throw e; }
        chunks.push(chunk);
      }
    }
    if (size > 3200000) { const e = new Error('图片过大，请重新上传并压缩至 3 MB 以内。'); e.status = 413; throw e; }
    const form = await new Request('http://localhost', { method: 'POST', headers: { 'content-type': req.headers['content-type'] || '' }, body: Buffer.concat(chunks) }).formData();
    const file = form.get('image');
    const ratio = form.get('ratio');
    const scene = form.get('scene');
    const count = Number(form.get('count'));
    if (!file || !file.size || file.size > 3000000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('请上传 3 MB 以内的 JPG、PNG 或 WebP 商品图。');
    if (!ratios.includes(ratio) || !scenes[scene] || !Number.isInteger(count) || count < 1 || count > 4) throw new Error('请选择有效的尺寸、场景类型和 1–4 张图片。');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    heartbeat = setInterval(() => { if (!res.destroyed) res.write(': heartbeat\n\n'); }, 12000);
    send('progress', { step: 0, label: '正在上传商品图' });
    const user = `studio-${randomUUID()}`;
    const upload = new FormData();
    upload.append('file', file, `product.${file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'}`);
    upload.append('user', user);
    const uploaded = await (await dify('/files/upload', { method: 'POST', body: upload, signal: abort.signal })).json();
    send('progress', { step: 1, label: '正在识别商品，构思场景' });
    const response = await dify('/chat-messages', {
      method: 'POST', signal: abort.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inputs: { product_image: { type: 'image', transfer_method: 'local_file', upload_file_id: uploaded.id }, ratio, scen: scenes[scene], cout: count },
        query: `请根据商品图生成 ${count} 张 ${ratio} 的${scenes[scene]}图片。请按设定数量和场景完成生成，并在回复中展示所有生成图片。`,
        response_mode: 'streaming', user, auto_generate_name: false,
      }),
    });
    let answer = '';
    let succeeded = false;
    let ended = false;
    let runId = '';
    let conversationId = '';
    const imageUrls = new Map();
    const collect = value => findImages(value).forEach(url => imageUrls.set(imageIdentity(url), url));
    let step = 1;
    try {
    for await (const event of events(response.body)) {
      runId ||= event.workflow_run_id || (event.event === 'workflow_started' ? event.data?.id : '');
      conversationId ||= event.conversation_id || '';
      if (event.event === 'error' || event.event === 'workflow_paused' || event.event === 'human_input_required') throw new Error('生成流程未能完成，请检查 Dify 工作流后重试。');
      if (event.event === 'node_started') {
        const { node_type: type = '', title = '' } = event.data || {};
        if (/tool|http-request|iteration/i.test(type) || /生图|绘图|图像|图片生成/.test(title)) step = Math.max(step, 2);
        send('progress', { step, label: step === 2 ? '正在生成场景图片，请稍候' : '正在分析商品与设计场景' });
      }
      if (event.event === 'message' || event.event === 'agent_message') answer += event.answer || '';
      if (event.event === 'message_replace') answer = event.answer || '';
      if (event.event === 'message_file' && event.belongs_to !== 'user') collect(event);
      if (event.event === 'workflow_finished') {
        if (event.data?.status !== 'succeeded') throw new Error('图片生成失败，请稍后重试，或检查 Dify 中的模型额度。');
        succeeded = true;
        collect(event.data.outputs);
        send('progress', { step: 3, label: '图片已生成，正在整理作品' });
      }
      if (event.event === 'message_end') { ended = true; collect(event.metadata?.files); }
    }
    } catch (error) {
      // A transport disconnect must not trigger a second paid generation.
      if (abort.signal.aborted || !runId || !(error instanceof TypeError)) throw error;
    }
    if ((!succeeded || !ended) && runId && !abort.signal.aborted) {
      send('progress', { step, label: '正在确认生成进度，请继续等待' });
      while (!abort.signal.aborted) {
        const run = await (await dify(`/workflows/run/${encodeURIComponent(runId)}`, { signal: abort.signal })).json();
        if (run.status === 'succeeded') {
          succeeded = true; collect(run.outputs);
          if (conversationId) {
            const query = new URLSearchParams({ conversation_id: conversationId, user, limit: '1' });
            const history = await (await dify(`/messages?${query}`, { signal: abort.signal })).json();
            for (const message of history.data || []) { collect(message.answer); collect(message.message_files?.filter(file => file.belongs_to === 'assistant')); }
          }
          ended = true;
          send('progress', { step: 3, label: '图片已生成，正在整理作品' });
          break;
        }
        if (run.status !== 'running') throw new Error('图片生成失败，请检查 Dify 中的模型额度及工作流运行日志。');
        await new Promise((resolve,reject) => {
          const timer = setTimeout(() => { abort.signal.removeEventListener('abort',cancel); resolve(); }, 4000);
          const cancel = () => { clearTimeout(timer); reject(new Error('生成等待超时。')); };
          abort.signal.addEventListener('abort',cancel,{once:true});
        });
      }
    }
    collect(answer);
    const images = [...imageUrls.values()].map(imageLink).filter(Boolean);
    if (!succeeded || !ended) throw new Error('生成连接已中断，未收到完整结果。请稍后重试。');
    if (!images.length) throw new Error('流程已结束，但没有返回可下载图片。请检查 Dify 的回答节点是否输出图片链接。');
    send('complete', { images, requested: count, warning: images.length !== count ? `本次工作流实际返回 ${images.length} 张图片（请求 ${count} 张）。` : null });
    terminal = true;
  } catch (error) {
    const message = abort.signal.aborted ? '等待超时或连接已断开，请重新尝试。' : error.message;
    if (res.headersSent) send('failure', { message });
    else { res.writeHead(error.status === 413 ? 413 : 400, { 'Content-Type': 'application/json; charset=utf-8' }); res.write(JSON.stringify({ error: message })); }
  } finally {
    clearTimeout(timeout); clearInterval(heartbeat);
    if (!terminal) abort.abort();
    res.end();
  }
}
