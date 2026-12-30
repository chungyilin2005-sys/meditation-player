/* 冥想引導播放器：離線快取
   改了任何檔案就把 VERSION 加 1，使用者下次連網時會自動更新。 */
const VERSION = 'v10';
const CORE = 'medi-core-' + VERSION;
const FONTS = 'medi-fonts';
const VOICE = ['a_1','a_2','a_3','a_4','a_5','a_6','a_7','a_intro','b_intro','c_hold','c_in','c_last','c_ok1','c_ok2','c_out','c_outslow','d_breath','d_drop','d_end','d_eyes','d_hands','d_intro','d_name','d_safe','e_feel','e_natural','e_open','o_eyes','o_pose','o_shoulder','o_welcome','s_arms','s_back','s_belly','s_chest','s_eyes','s_face','s_feet','s_hands','s_head','s_hips','s_intro','s_jaw','s_legs','s_neck','s_stay','s_whole','z_breath','z_day','z_end','z_heavy','z_intro','z_quiet'];
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'voice/manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  ...VOICE.map(id => 'voice/' + id + '.mp3')];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('medi-core-') && k !== CORE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* 音檔播放時瀏覽器會要求某一段（Range），Safari 一定要拿到 206 才肯播 */
async function rangeResponse(req, res) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  const start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
  const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' }
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* Google 字型：用過一次就存起來，離線時沿用 */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  /* 只管本工具資料夾裡的檔案；/tools.json、/shared/nuw.js 等其他同網域檔案照一般方式連網、不存快取（2026-12-20） */
  if (!url.href.startsWith(self.registration.scope)) return;

  /* 網頁本體：先試網路拿最新版，離線時用快取 */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) caches.open(CORE).then(c => c.put('index.html', r.clone()));
      return r;
    }).catch(() => caches.match('index.html')));
    return;
  }

  /* 其他檔案（語音、圖示）：快取優先 */
  e.respondWith(caches.match(req.url, { ignoreSearch: true }).then(hit => {
    if (hit) return req.headers.has('range') ? rangeResponse(req, hit) : hit;
    return fetch(req);
  }));
});
