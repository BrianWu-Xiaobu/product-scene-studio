import './style.css';

const $ = selector => document.querySelector(selector);
const form = $('#generator');
const input = $('#image-input');
let photo = null;
let preview = null;
let processing = false;
let busy = false;
let selection = 0;
let activeStep = 0;
let results = [];
let runSettings = null;
let resultSettings = null;

for (const ratio of ['1:1','3:4','4:3','2:3','3:2','16:9','9:16']) {
  const [w,h] = ratio.split(':').map(Number);
  const label = document.createElement('label');
  label.className = 'ratio-choice';
  label.innerHTML = `<input type="radio" name="ratio" value="${ratio}" ${ratio === '1:1' ? 'checked' : ''} /><span class="ratio-icon-space"><span class="ratio-outline" style="width:${Math.round(20*w/Math.max(w,h))}px;height:${Math.round(20*h/Math.max(w,h))}px"></span></span><small>${ratio}</small>`;
  $('#ratios').append(label);
}
for (let n=1; n<=4; n++) {
  const label = document.createElement('label');
  label.className = 'count-choice';
  label.innerHTML = `<input type="radio" name="count" value="${n}" ${n === 2 ? 'checked' : ''} /><span>${n}</span>`;
  $('#counts').append(label);
}

function error(message) { $('#error').textContent = message; $('#error').hidden = false; }
function updateButton() {
  $('#generate-button').disabled = processing || busy;
  $('#generate-button span').textContent = processing ? '正在处理商品图…' : busy ? '正在创作，请稍候…' : '生成场景图片';
}
function revokePreview() { if (preview) URL.revokeObjectURL(preview); preview = null; }

async function decodeImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally { URL.revokeObjectURL(url); }
}

async function compress(file) {
  if (file.size > 50000000) throw new Error('原图超过 50 MB，请选择较小的商品照片。');
  if (!/image\/(jpeg|png|webp|heic|heif)/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error('请选择 JPG、PNG、WebP 或 HEIC 图片。');
  let source = file;
  let image;
  try { image = await decodeImage(source); }
  catch {
    if (!/hei[cf]/i.test(file.type + file.name)) throw new Error('无法读取这张图片，请更换清晰的商品照片。');
    $('#upload-status').textContent = '正在转换手机 HEIC 原图…';
    const { default: heic2any } = await import('heic2any');
    const converted = await heic2any({ blob: source, toType: 'image/jpeg', quality: .92 });
    source = Array.isArray(converted) ? converted[0] : converted;
    image = await decodeImage(source);
  }
  // Canvas removes photo metadata and applies the browser's EXIF orientation.
  const canvas = document.createElement('canvas');
  const factor = Math.min(1, 2560 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器无法处理图片，请更新浏览器后重试。');
  context.fillStyle = '#ffffff'; context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(image,0,0,canvas.width,canvas.height);
  const encode = quality => new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片压缩失败，请重新选择。')), 'image/jpeg', quality));
  let blob = await encode(.92);
  for (const quality of [.84,.74,.62,.48]) { if (blob.size <= 3000000) break; blob = await encode(quality); }
  while (blob.size > 3000000 && canvas.width > 500) {
    const smaller = document.createElement('canvas');
    smaller.width = Math.round(canvas.width*.8); smaller.height = Math.round(canvas.height*.8);
    smaller.getContext('2d').drawImage(canvas,0,0,smaller.width,smaller.height);
    canvas.width = smaller.width; canvas.height = smaller.height;
    context.drawImage(smaller,0,0);
    blob = await encode(.8);
  }
  if (blob.size > 3000000) throw new Error('图片未能压缩到 3 MB 以内，请换一张重试。');
  return { file: new File([blob], 'product.jpg', { type: 'image/jpeg' }), width: canvas.width, height: canvas.height };
}

async function selectPhoto(file) {
  if (!file || busy) return;
  const ticket = ++selection;
  processing = true; photo = null; updateButton();
  $('#error').hidden = true;
  revokePreview(); $('#upload-preview').hidden = true; $('#upload-empty').hidden = false; $('.replace-image').hidden = true;
  $('#upload-status').hidden = false; $('#upload-status').textContent = '正在浏览器内优化图片…';
  try {
    const optimized = await compress(file);
    if (ticket !== selection) return;
    photo = optimized.file; preview = URL.createObjectURL(photo);
    $('#upload-preview').src = preview; $('#upload-preview').hidden = false;
    $('#upload-empty').hidden = true; $('.replace-image').hidden = false;
    $('#file-meta').textContent = `${optimized.width} × ${optimized.height} · ${(photo.size/1000000).toFixed(2)} MB`;
    $('#compression-meta').textContent = '✓ 已准备好';
    $('#upload-status').textContent = `原图 ${(file.size/1000000).toFixed(2)} MB → 上传 ${(photo.size/1000000).toFixed(2)} MB，已在本地优化。`;
  } catch (e) {
    if (ticket !== selection) return;
    $('#upload-status').textContent = e.message;
    $('#file-meta').textContent = 'JPG · PNG · WebP · HEIC'; $('#compression-meta').textContent = '自动压缩 ≤ 3 MB';
  } finally {
    if (ticket === selection) { processing = false; updateButton(); input.value = ''; }
  }
}
input.addEventListener('change', () => selectPhoto(input.files[0]));
$('#dropzone').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!busy) input.click(); } });
for (const type of ['dragenter','dragover']) $('#dropzone').addEventListener(type,e => {e.preventDefault(); if (!busy) $('#dropzone').classList.add('dragging');});
for (const type of ['dragleave','drop']) $('#dropzone').addEventListener(type,e => {e.preventDefault(); $('#dropzone').classList.remove('dragging');});
$('#dropzone').addEventListener('drop',e => selectPhoto(e.dataTransfer.files[0]));

function progress(data) {
  activeStep = Math.max(activeStep, data.step);
  $('#progress-label').textContent = data.label;
  document.querySelectorAll('.steps li').forEach(li => {
    const step = Number(li.dataset.step);
    li.classList.toggle('active', step === activeStep);
    li.classList.toggle('done', step < activeStep);
    li.querySelector('span').textContent = step < activeStep ? '✓' : step + 1;
  });
}

async function consume(body, onEvent) {
  const reader = body.getReader(); const decoder = new TextDecoder(); let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value,{stream:!done}).replace(/\r\n/g,'\n');
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0,end); buffer = buffer.slice(end+2);
        const event = frame.split('\n').find(line => line.startsWith('event:'))?.slice(6).trim();
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (event && data) onEvent(event,JSON.parse(data));
      }
      if (done) break;
    }
  } finally { reader.releaseLock(); }
}

function renderResults() {
  const gallery = $('#gallery'); gallery.replaceChildren(); gallery.hidden = false;
  results.forEach((url,index) => {
    const figure = document.createElement('figure'); figure.className = 'result-card';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'result-preview';
    button.setAttribute('aria-label',`放大查看场景 ${index+1}`);
    button.style.aspectRatio = resultSettings.ratio.replace(':','/');
    const img = document.createElement('img'); img.alt = `AI 生成的商品场景 ${index+1}`; img.src = url;
    const loading = document.createElement('span'); loading.className = 'image-loading'; loading.textContent = '正在加载图片…';
    img.onload = () => loading.remove();
    img.onerror = () => { loading.textContent = '图片加载失败，点击重试'; button.onclick = () => { img.src = `${url}&retry=${Date.now()}`; }; };
    const hint = document.createElement('span'); hint.className = 'zoom-hint'; hint.textContent = '放大查看';
    button.append(img,loading,hint);
    const caption = document.createElement('figcaption');
    const title = document.createElement('div'); title.textContent = `场景 ${String(index+1).padStart(2,'0')} `;
    const meta = document.createElement('span'); meta.textContent = ` · ${resultSettings.ratio}`; title.append(meta);
    const download = document.createElement('button'); download.type = 'button'; download.className = 'download-button';
    download.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>下载原图';
    download.onclick = () => downloadImage(url,index,download);
    button.onclick = () => {
      $('#lightbox-image').src = url;
      $('#lightbox-download').href = `${url}&download=1&n=${index+1}`;
      $('#lightbox-download').download = `product-scene-${index+1}.png`;
      $('#lightbox').showModal();
    };
    caption.append(title,download); figure.append(button,caption); gallery.append(figure);
  });
  $('#gallery-subtitle').textContent = '灵感已成形。选一张，让它成为你的下一张主角。';
  $('#result-count').textContent = `${results.length} 张作品`;
}

async function downloadImage(url,index,button) {
  button.disabled = true; const previous = button.innerHTML; button.textContent = '下载中…';
  try {
    const response = await fetch(`${url}&download=1&n=${index+1}`);
    if (!response.ok) throw new Error(await response.text());
    const blob = await response.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = href;
    const extension = { 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif' }[blob.type] || 'png';
    a.download = `product-scene-${index+1}.${extension}`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href),60000);
  } catch (e) { error(e.message || '下载失败，请稍后重试。'); }
  finally { button.disabled = false; button.innerHTML = previous; }
}

form.addEventListener('submit', async e => {
  e.preventDefault(); if (busy || processing) return;
  if (!photo) { $('#upload-status').hidden = false; $('#upload-status').textContent = '请先上传一张商品图。'; $('#dropzone').focus(); return; }
  busy = true; activeStep = 0; updateButton();
  document.body.classList.add('is-busy');
  form.querySelectorAll('input').forEach(el => { el.disabled = true; });
  $('#error').hidden = true; $('#result-warning').hidden = true; $('#empty-state').hidden = true; $('#gallery').hidden = true;
  $('#generation-state').hidden = false; $('#working-image').src = preview;
  $('#result-count').textContent = '创作中'; $('#long-wait').hidden = true;
  progress({step:0,label:'正在上传商品图'});
  if (matchMedia('(max-width:800px)').matches) $('#generation-state').scrollIntoView({behavior:'smooth',block:'center'});
  const started = Date.now();
  $('#elapsed').textContent = '已等待 0 秒';
  const timer = setInterval(() => {
    const seconds = Math.floor((Date.now()-started)/1000);
    $('#elapsed').textContent = seconds < 60 ? `已等待 ${seconds} 秒` : `已等待 ${Math.floor(seconds/60)} 分 ${seconds%60} 秒`;
    $('#long-wait').hidden = seconds < 120;
  },1000);
  const data = new FormData();
  runSettings = {ratio:form.querySelector('[name=ratio]:checked').value,scene:form.querySelector('[name=scene]:checked').value,count:form.querySelector('[name=count]:checked').value};
  data.append('image',photo); Object.entries(runSettings).forEach(([key,value]) => data.append(key,value));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),285000);
  let complete = false;
  try {
    const response = await fetch('/api/generate',{method:'POST',body:data,signal:controller.signal});
    if (!response.ok) { const payload = await response.json().catch(()=>({})); throw new Error(payload.error || '无法连接生成服务，请稍后重试。'); }
    await consume(response.body,(event,payload) => {
      if (event === 'progress') progress(payload);
      if (event === 'failure') throw new Error(payload.message);
      if (event === 'complete') {
        complete = true; results = payload.images; resultSettings = runSettings;
        $('#generation-state').hidden = true; renderResults();
        if (payload.warning) { $('#result-warning').textContent = payload.warning; $('#result-warning').hidden = false; }
      }
    });
    if (!complete) throw new Error('连接已中断，未收到完整生成结果。请检查网络后重试。');
  } catch (e) {
    $('#generation-state').hidden = true;
    error(e.name === 'AbortError' ? '等待超时，请重新尝试。' : e.message);
    if (results.length) renderResults();
    else { $('#empty-state').hidden = false; $('#result-count').textContent = '等待重试'; }
  } finally {
    clearInterval(timer); clearTimeout(timeout);
    busy = false; updateButton(); document.body.classList.remove('is-busy');
    form.querySelectorAll('input').forEach(el => { el.disabled = false; });
  }
});

$('#help-toggle').onclick = () => { const open = $('#help').hidden; $('#help').hidden = !open; $('#help-toggle').setAttribute('aria-expanded',String(open)); };
$('#close-lightbox').onclick = () => $('#lightbox').close();
$('#lightbox').addEventListener('click',e => { if (e.target === $('#lightbox')) $('#lightbox').close(); });
window.addEventListener('beforeunload',e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('pagehide',revokePreview);
