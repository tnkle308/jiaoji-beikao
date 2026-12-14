/* 课件：导入到本机浏览器（IndexedDB），按讲次识别，用内置阅读器打开。
 * 课件只存在你自己的设备上，不会上传，也不会随网站发布。
 * 阅读器用 PDF.js（从 cdnjs 按需加载，加载一次后离线可用）。iPad 主屏幕 App 里不能可靠地另开窗口看 PDF，所以在页面内渲染。
 */
(function (global) {
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const KIND_ORDER = ['背书版', '答案版', '课件', '笔记', '法条考法', '上课版', '无答案版', '汇总版课件', '习题汇总'];
  const CN = '一二三四五六七八九十';
  const pad = n => String(n).padStart(2, '0');
  function cn2n(s) {
    if (s === '十') return 10;
    if (s[0] === '十') return 10 + CN.indexOf(s[1]) + 1;
    if (s.endsWith('十')) return (CN.indexOf(s[0]) + 1) * 10;
    return CN.indexOf(s) + 1;
  }
  /** 认文件名：精简包（教育学22_背书版.pdf）或原始课件名（26下教育学冲刺22【背书版】_xxx.pdf 等） */
  function parse(name) {
    name = String(name).split(/[\\/]/).pop();
    if (!/\.pdf$/i.test(name)) return null;
    let m = name.match(/^(教育学|法律|教心)(\d{2})?_(.+?)\.pdf$/i);
    if (m) return { lec: { 教育学: 'E', 法律: 'L', 教心: 'P' }[m[1]] + (m[2] || '00'), kind: m[3] };
    const br = (name.match(/【(.*?)】/) || [])[1] || '';
    m = name.match(/教育学冲刺(\d+)/);
    if (m) return { lec: 'E' + pad(+m[1]), kind: /背书/.test(br) ? '背书版' : /答案/.test(br) && !/无答案/.test(br) ? '答案版' : '上课版' };
    if (/汇总版/.test(name)) return { lec: 'L00', kind: '汇总版课件' };
    if (/习题汇总/.test(name)) return { lec: 'L00', kind: '习题汇总' };
    m = name.match(/(?:教育法学|公基法律)冲刺([一二三四五六七八九十]+)/);
    if (m) return { lec: 'L' + pad(cn2n(m[1])), kind: br ? br.replace('有', '') : '课件' };
    m = name.match(/^冲刺(\d+)_/);
    if (m && /20261127222443/.test(name)) return { lec: 'P11', kind: '答案版' }; // 冲刺11 的答案版（37.8MB）文件名误标成了【无答案版】
    if (m) return { lec: 'P' + pad(+m[1]), kind: /背书/.test(br) ? '背书版' : /无答案/.test(br) ? '无答案版' : /答案/.test(br) ? '答案版' : '课件' };
    return null;
  }

  /* ---------- 存储 ---------- */
  let dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      if (!global.indexedDB) return rej(new Error('浏览器不支持 IndexedDB'));
      const r = indexedDB.open('jjbk-files', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pdf', { keyPath: 'key' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbP = null; rej(r.error); };
    });
    return dbP;
  }
  function req(mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction('pdf', mode); const r = fn(t.objectStore('pdf'));
      t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('写入被中止（可能是存储空间不够）'));
    }));
  }
  let index = [];          // [{key, lec, kind, name, size}]，不含文件内容
  const Files = global.Files = {};
  Files.parse = parse;
  Files.init = async function () {
    try {
      const keys = await req('readonly', s => s.getAllKeys());
      const metas = [];
      for (const k of keys || []) { const p = parse(k); if (p) metas.push(Object.assign({ key: k, name: k }, p)); }
      // 大小单独存了一份，避免启动时把所有 PDF 读进内存
      let sizes = {}; try { sizes = JSON.parse(localStorage.getItem('jjbk.filesizes') || '{}'); } catch (e) { }
      metas.forEach(m => m.size = sizes[m.key] || 0);
      index = metas;
    } catch (e) { console.warn('课件索引读取失败', e); index = []; }
    return index;
  };
  Files.count = () => index.length;
  Files.totalMB = () => index.reduce((a, f) => a + (f.size || 0), 0) / 1e6;
  Files.forLec = id => index.filter(f => f.lec === id).sort((a, b) => {
    const ia = KIND_ORDER.findIndex(k => a.kind.startsWith(k)), ib = KIND_ORDER.findIndex(k => b.kind.startsWith(k));
    return ((ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)) || a.kind.localeCompare(b.kind);
  });
  Files.lecs = () => new Set(index.map(f => f.lec));
  /** 导入：只收能认出讲次的 PDF；同名文件覆盖 */
  Files.import = async function (fileList, onProgress) {
    const list = [...fileList].filter(f => parse(f.name));
    const skipped = [...fileList].length - list.length;
    if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) { } }
    let sizes = {}; try { sizes = JSON.parse(localStorage.getItem('jjbk.filesizes') || '{}'); } catch (e) { }
    let done = 0;
    for (const f of list) {
      const p = parse(f.name);
      await req('readwrite', s => s.put({ key: f.name, lec: p.lec, kind: p.kind, blob: f, at: Date.now() }));
      sizes[f.name] = f.size; done++;
      try { localStorage.setItem('jjbk.filesizes', JSON.stringify(sizes)); } catch (e) { }
      onProgress && onProgress(done, list.length);
    }
    await Files.init();
    return { added: done, skipped };
  };
  Files.clear = async function () {
    await req('readwrite', s => s.clear());
    try { localStorage.removeItem('jjbk.filesizes'); } catch (e) { }
    await Files.init();
  };

  /* ---------- 内置阅读器 ---------- */
  let libP = null;
  function loadLib() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    if (libP) return libP;
    libP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; res(global.pdfjsLib); };
      s.onerror = () => { libP = null; rej(new Error('第一次打开需要联网下载阅读组件，请联网后再试')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function posGet(k) { try { return (JSON.parse(localStorage.getItem('jjbk.pdfpos') || '{}'))[k] || 0; } catch (e) { return 0; } }
  function posSet(k, p) { try { const o = JSON.parse(localStorage.getItem('jjbk.pdfpos') || '{}'); o[k] = p; localStorage.setItem('jjbk.pdfpos', JSON.stringify(o)); } catch (e) { } }

  let cur = null;
  Files.close = function () {
    if (!cur) return;
    try { cur.io && cur.io.disconnect(); cur.doc && cur.doc.destroy(); } catch (e) { }
    URL.revokeObjectURL(cur.url);
    cur.el.remove(); document.body.classList.remove('pdf-open');
    cur = null;
  };
  Files.open = async function (key, title) {
    Files.close();
    const rec = await req('readonly', s => s.get(key));
    if (!rec) { global.App && App.toast('找不到这个课件，请重新导入'); return; }
    const url = URL.createObjectURL(rec.blob);
    const el = document.createElement('div');
    el.id = 'pdfv';
    el.innerHTML = `<div class="pv-bar"><button class="btn sm" data-pv="close">✕ 关闭</button><b class="pv-t"></b><span class="sub num pv-pg"></span><span class="pv-z"><button class="btn sm" data-pv="z-">－</button><button class="btn sm" data-pv="z+">＋</button></span></div><div class="pv-sc"><div class="pv-in"><div class="muted" style="padding:30px;text-align:center">正在打开…</div></div></div>`;
    el.querySelector('.pv-t').textContent = title || rec.key;
    document.body.appendChild(el); document.body.classList.add('pdf-open');
    const st = cur = { el, url, key, z: 1, pages: [], doc: null };
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-pv]'); if (!b) return;
      const a = b.dataset.pv;
      if (a === 'close') Files.close();
      else { st.z = Math.max(1, Math.min(3, st.z + (a === 'z+' ? 0.5 : -0.5))); relayout(); }
    });
    let lib, doc;
    try { lib = await loadLib(); doc = await lib.getDocument({ url }).promise; }
    catch (e) { if (cur === st) el.querySelector('.pv-in').innerHTML = `<div class="muted" style="padding:30px;text-align:center">打不开：${String(e.message || e)}</div>`; return; }
    if (cur !== st) { doc.destroy(); return; }
    st.doc = doc;
    const p1 = await doc.getPage(1); const v1 = p1.getViewport({ scale: 1 });
    const sc = el.querySelector('.pv-sc'), inner = el.querySelector('.pv-in');
    inner.innerHTML = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const d = document.createElement('div'); d.className = 'pv-p'; d.dataset.i = i;
      d.style.aspectRatio = `${v1.width} / ${v1.height}`;
      inner.appendChild(d); st.pages.push({ d, on: false, task: null, seen: false });
    }
    const visible = new Set();
    async function render(i) {
      const pg = st.pages[i - 1]; if (pg.on) return; pg.on = true;
      try {
        const page = await doc.getPage(i); if (!pg.on || cur !== st) return;
        const v = page.getViewport({ scale: 1 });
        pg.d.style.aspectRatio = `${v.width} / ${v.height}`;
        const dpr = Math.min(2, global.devicePixelRatio || 1);
        const vp = page.getViewport({ scale: pg.d.clientWidth * dpr / v.width });
        const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
        pg.task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
        await pg.task.promise; pg.task = null;
        if (!pg.on || cur !== st) { c.width = 0; return; }
        pg.d.innerHTML = ''; pg.d.appendChild(c);
      } catch (e) { pg.on = false; }
    }
    function unrender(i) {
      const pg = st.pages[i - 1]; if (!pg.on) return; pg.on = false;
      if (pg.task) { try { pg.task.cancel(); } catch (e) { } pg.task = null; }
      const c = pg.d.querySelector('canvas'); if (c) { c.width = 0; c.remove(); }
    }
    st.io = new IntersectionObserver(es => {
      for (const e of es) { const i = +e.target.dataset.i; if (e.isIntersecting) { visible.add(i); render(i); } else { visible.delete(i); unrender(i); } }
    }, { root: sc, rootMargin: '1200px 0px' });
    st.pages.forEach(p => st.io.observe(p.d));
    function relayout() {
      inner.style.width = (st.z * 100) + '%';
      st.pages.forEach((p, k) => unrender(k + 1));
      visible.forEach(i => render(i));
    }
    const pgEl = el.querySelector('.pv-pg');
    function curPage() {
      const top = sc.scrollTop + 40; let n = 1;
      for (const p of st.pages) { if (p.d.offsetTop <= top) n = +p.d.dataset.i; else break; }
      return n;
    }
    let tmr = null;
    sc.addEventListener('scroll', () => {
      clearTimeout(tmr);
      tmr = setTimeout(() => { const n = curPage(); pgEl.textContent = `${n} / ${doc.numPages}`; posSet(key, n); }, 120);
    }, { passive: true });
    pgEl.textContent = `1 / ${doc.numPages}`;
    const last = posGet(key);
    if (last > 1 && last <= doc.numPages) { sc.scrollTop = st.pages[last - 1].d.offsetTop - 8; pgEl.textContent = `${last} / ${doc.numPages}`; }
  };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) Files.close(); });
})(window);
