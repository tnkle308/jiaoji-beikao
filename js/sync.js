/* 多设备同步：把学习进度存到你自己 GitHub 账号下的一个私密 Gist（secret gist），iPhone / iPad / 电脑各自填一次令牌即可。
 * 令牌只需要 gist 权限，只保存在本设备浏览器里，不会进入同步内容。
 * 合并规则（三方合并：上次同步的版本 / 本机 / 云端）：
 *   做题记录（log）、模考记录：两边取并集；每日统计（days）按合并后的做题记录重算；
 *   题目记忆卡（cards）：只有一边改过就用那边，两边都改过用最后作答时间更晚的；错题（err）跟着对应卡片走；
 *   课程进度：打过勾的优先；设置、收藏、已读：只有一边改过就用那边，两边都改过以本机为准（第一次同步以云端为准）。
 */
(function (global) {
  'use strict';
  const CFG_KEY = 'jjbk.sync', BASE_KEY = 'jjbk.syncbase', FILE = 'jjbk-sync.json';
  const API = 'https://api.github.com';
  const Sync = global.Sync = {};
  let cfg = {}; try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) { cfg = {}; }
  const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { } };
  let busy = null, busyAt = 0, runId = 0, dirty = false, timer = null, retryTimer = null, lastErr = '', errKind = '', listeners = [];
  Sync.on = () => !!(cfg.token && cfg.gist);
  Sync.status = () => ({ on: Sync.on(), at: cfg.at || 0, err: lastErr, errKind, busy: !!busy, dirty });
  Sync.onChange = fn => listeners.push(fn);
  const emit = () => listeners.forEach(fn => { try { fn(Sync.status()); } catch (e) { } });

  /* ---------------- GitHub Gist ---------------- */
  const NET_MSG = '连不上 GitHub（国内网络有时不稳定），稍后自动重试；一直失败可以换个网络或开加速器';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fail = (msg, kind, status) => { const e = new Error(msg); e.kind = kind; e.status = status; return e; };
  /** 一次请求：25 秒超时；网络错误、超时、5xx、409 自动重试 2 次 */
  async function gh(path, opts) {
    opts = opts || {};
    const waits = [1500, 4000];
    for (let i = 0; ; i++) {
      let r;
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const to = setTimeout(() => ctl && ctl.abort(), Sync.TIMEOUT);
      try {
        r = await fetch(API + path, {
          method: opts.method || 'GET', cache: 'no-store', signal: ctl ? ctl.signal : undefined,
          headers: Object.assign({ Authorization: 'Bearer ' + (opts.token || cfg.token), Accept: 'application/vnd.github+json' }, opts.body ? { 'Content-Type': 'application/json' } : {}),
          body: opts.body ? JSON.stringify(opts.body) : undefined
        });
      } catch (e) {
        // Safari 断网/被系统挂起时报 TypeError "Load failed"；超时是 AbortError
        if (i < waits.length) { await sleep(waits[i]); continue; }
        throw fail(NET_MSG, 'net');
      } finally { clearTimeout(to); }
      if ((r.status >= 500 || r.status === 409) && i < waits.length) { await sleep(waits[i]); continue; }
      if (r.status === 401) throw fail('令牌无效或已过期，请到设置里关闭同步后重新填写令牌', 'auth', 401);
      if (r.status === 403 || r.status === 429) {
        const t = await r.text().catch(() => '');
        if (r.status === 429 || /rate limit/i.test(t) || r.headers.get('x-ratelimit-remaining') === '0') throw fail('GitHub 请求太频繁，稍后会自动重试', 'net', r.status);
        throw fail('令牌没有 Gist 权限（创建令牌时要勾选 gist），请重新生成令牌', 'auth', 403);
      }
      if (r.status === 404) throw fail('找不到云端同步文件', 'notfound', 404);
      if (r.status >= 500) throw fail('GitHub 服务器暂时出错（' + r.status + '），稍后自动重试', 'net', r.status);
      if (!r.ok) throw fail('GitHub 返回 ' + r.status, 'other', r.status);
      try { return await r.json(); } catch (e) { throw fail(NET_MSG, 'net'); }
    }
  }
  Sync.TIMEOUT = 25000;
  async function findGist(token) {
    for (let page = 1; page <= 10; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`, { token });
      const g = list.find(x => x.files && x.files[FILE]);
      if (g) return g.id;
      if (list.length < 100) break;
    }
    return null;
  }
  async function pull() {
    const g = await gh('/gists/' + cfg.gist);
    const f = g.files && g.files[FILE]; if (!f) return null;
    let text = f.content;
    if (f.truncated) {
      let r;
      try { r = await fetch(f.raw_url, { cache: 'no-store' }); } catch (e) { throw fail(NET_MSG, 'net'); }
      if (!r.ok) throw fail('读取云端进度失败（' + r.status + '），稍后自动重试', 'net', r.status);
      text = await r.text();
    }
    let obj; try { obj = JSON.parse(text); } catch (e) { obj = null; } // 只做 JSON 解析；云端文件坏了就当作没有，用本机进度覆盖
    return obj && obj.app === 'jjbk' && obj.state && typeof obj.state === 'object' ? obj : null;
  }
  const payload = state => JSON.stringify({ app: 'jjbk', v: 1, at: Date.now(), device: deviceName(), state });
  async function push(state) {
    await gh('/gists/' + cfg.gist, { method: 'PATCH', body: { files: { [FILE]: { content: payload(state) } } } });
  }
  async function createGist(token, state) {
    const g = await gh('/gists', { token, method: 'POST', body: { description: '教基备考 · 学习进度同步（网页自动生成，请勿手动修改）', public: false, files: { [FILE]: { content: payload(state) } } } });
    return g.id;
  }
  /** 云端同步文件找不到了（被删了或记录的编号不对）：先按文件名重新找，找不到就新建一个 */
  async function relocate(state) {
    const id = await findGist(cfg.token);
    if (id && id !== cfg.gist) { cfg.gist = id; saveCfg(); return 'found'; }
    cfg.gist = await createGist(cfg.token, state); saveCfg();
    try { localStorage.removeItem(BASE_KEY); } catch (e) { }
    return 'created';
  }
  function deviceName() {
    const ua = navigator.userAgent;
    return /iPhone/.test(ua) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : '电脑';
  }

  /* ---------------- 合并 ---------------- */
  const js = x => x === undefined ? undefined : JSON.stringify(x);
  function mergeMap(base, loc, rem, resolve) {
    base = base || null; loc = loc || {}; rem = rem || {};
    const out = {};
    for (const k of new Set([...Object.keys(loc), ...Object.keys(rem)])) {
      const l = loc[k], r = rem[k], b = base ? base[k] : undefined;
      const lj = js(l), rj = js(r), bj = js(b);
      let v;
      if (lj === rj) v = l;
      else if (base && lj === bj) v = r;      // 只有云端改过（包括删除）
      else if (base && rj === bj) v = l;      // 只有本机改过
      else if (l === undefined) v = r;
      else if (r === undefined) v = l;
      else v = resolve(k, l, r);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  function dayKey(t) { return global.Engine && Engine.today ? Engine.today(t) : new Date(t).toISOString().slice(0, 10); }
  function rebuildDays(log, oldDays, truncated) {
    const days = Object.assign({}, oldDays || {});
    const seen = new Set(); const fresh = {};
    for (const l of log) {
      const d = dayKey(l[0]);
      const x = fresh[d] = fresh[d] || { n: 0, ok: 0, ms: 0, newN: 0 };
      x.n++; if (l[2] === 1 || l[2] === 2) x.ok++; x.ms += Math.min(l[3] || 0, 300000);
      if (!seen.has(l[1])) { seen.add(l[1]); x.newN++; }
    }
    const first = log.length ? dayKey(log[0][0]) : null;
    for (const d in fresh) {
      if (truncated && d === first && days[d]) { for (const k of ['n', 'ok', 'ms', 'newN']) days[d][k] = Math.max(days[d][k] || 0, fresh[d][k]); }
      else days[d] = fresh[d];
    }
    return days;
  }
  Sync.merge = function (base, loc, rem) {
    const out = Object.assign({}, rem, loc);
    // 做题记录：并集
    const lk = new Set(); const log = [];
    for (const l of (loc.log || []).concat(rem.log || [])) { const k = l[0] + '|' + l[1]; if (!lk.has(k)) { lk.add(k); log.push(l); } }
    log.sort((a, b) => a[0] - b[0]);
    out.log = log.length > 30000 ? log.slice(-25000) : log;
    out.days = rebuildDays(out.log, mergeMap(base && base.days, loc.days, rem.days, (k, l, r) => (r.n || 0) > (l.n || 0) ? r : l), out.log.length < log.length || log.length >= 25000);
    // 记忆卡：两边都改过，用最后作答更晚的
    const newer = (l, r) => ((r && r.last) || 0) > ((l && l.last) || 0);
    out.cards = mergeMap(base && base.cards, loc.cards, rem.cards, (k, l, r) => newer(l, r) ? r : l);
    out.err = mergeMap(base && base.err, loc.err, rem.err, (k, l, r) => {
      const lc = (loc.cards || {})[k], rc = (rem.cards || {})[k];
      if (lc || rc) return newer(lc, rc) ? r : l;
      return (r.last || 0) > (l.last || 0) ? r : l;
    });
    out.course = mergeMap(base && base.course, loc.course, rem.course, (k, l, r) => {
      const v = Object.assign({}, l, r);
      if (l.done || r.done) v.done = [l.done, r.done].filter(Boolean).sort()[0];
      return v;
    });
    const prefer = (k, l, r) => base ? l : r;
    out.settings = mergeMap(base && base.settings, loc.settings, rem.settings, prefer);
    for (const key of ['fav', 'kpRead', 'notes']) out[key] = mergeMap(base && base[key], loc[key], rem[key], prefer);
    const mk = new Set(); out.mocks = [];
    for (const m of (loc.mocks || []).concat(rem.mocks || [])) { const k = js(m.t !== undefined ? m.t : m); if (!mk.has(k)) { mk.add(k); out.mocks.push(m); } }
    out.mocks.sort((a, b) => (a.t || 0) - (b.t || 0));
    // 当天固定的冲刺任务：日期新的优先；同一天取并集
    const ls = loc.sprintDay, rs = rem.sprintDay;
    if (ls && rs) {
      if (ls.date === rs.date && ls.sig === rs.sig) out.sprintDay = Object.assign({}, ls, { groups: [...new Set((ls.groups || []).concat(rs.groups || []))] });
      else out.sprintDay = ls.date >= rs.date ? ls : rs;
    } else out.sprintDay = ls || rs || null;
    out.created = Math.min(loc.created || Infinity, rem.created || Infinity);
    if (!isFinite(out.created)) out.created = Date.now();
    return out;
  };
  const baseOf = s => { const b = Object.assign({}, s); delete b.log; return b; };
  function getBase() { try { return JSON.parse(localStorage.getItem(BASE_KEY) || 'null'); } catch (e) { return null; } }
  function setBase(s) { try { localStorage.setItem(BASE_KEY, JSON.stringify(baseOf(s))); } catch (e) { console.warn('同步基线保存失败', e); } }

  /* ---------------- 一次完整同步：拉取 → 合并 → 上传 ---------------- */
  Sync.STUCK = 120000;
  Sync.RETRY = 30000;
  Sync.run = function (why) {
    if (!Sync.on()) return Promise.resolve(false);
    // iOS 切到后台时，正在进行的请求可能被挂起、永远不返回：超过 2 分钟的就当作卡死，重新开始
    if (busy && Date.now() - busyAt < Sync.STUCK) return busy;
    const my = ++runId; busyAt = Date.now();
    const p = (async () => {
      emit();
      let changed = false;
      try {
        let remote;
        try { remote = await pull(); }
        catch (e) { if (e.kind !== 'notfound') throw e; await relocate(Store.s); remote = await pull(); }
        if (my !== runId) return false; // 已经有更新的一次同步接手了
        const local = Store.s;
        const before = JSON.stringify(local);
        dirty = false;
        let merged = local, needPush = true;
        if (remote) {
          merged = Sync.merge(getBase(), local, remote.state);
          const after = JSON.stringify(merged);
          if (after !== before) { Store.replace(merged); changed = true; }
          needPush = after !== JSON.stringify(remote.state);
        }
        if (needPush) {
          try { await push(merged); }
          catch (e) { if (e.kind !== 'notfound') throw e; await relocate(merged); await push(merged); }
        }
        setBase(merged);
        cfg.at = Date.now(); saveCfg(); lastErr = ''; errKind = '';
        clearTimeout(retryTimer);
      } catch (e) {
        if (my !== runId) return false;
        dirty = true;
        const kind = e.kind || 'other';
        const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        // 页面在后台时的网络失败（iOS 切 App 时常见）不提示，回到页面会重新同步
        if (!(kind === 'net' && hidden)) { lastErr = e.message || String(e); errKind = kind; }
        if (kind === 'net') { clearTimeout(retryTimer); retryTimer = setTimeout(() => Sync.run('retry'), Sync.RETRY); }
        console.warn('同步失败', e);
      } finally { if (my === runId) busy = null; emit(); }
      if (changed && global.App && App.onSynced) App.onSynced();
      return changed;
    })();
    busy = p;
    return p;
  };
  /** 本机有改动：20 秒内没有新改动就同步一次 */
  Sync.touch = function () {
    if (!Sync.on()) return;
    dirty = true; clearTimeout(timer);
    timer = setTimeout(() => Sync.run('save'), 20000);
  };
  Sync.flush = function () { if (Sync.on() && dirty) { clearTimeout(timer); return Sync.run('flush'); } return Promise.resolve(false); };

  /** 连接：用令牌找到（或新建）同步用的私密 Gist；云端已有进度就先合并下来 */
  Sync.connect = async function (token) {
    token = String(token || '').trim();
    if (!/^(gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|[0-9a-f]{40})$/.test(token)) throw new Error('令牌格式不对：应以 ghp_ 或 github_pat_ 开头');
    let id = await findGist(token);
    if (!id) {
      id = await createGist(token, Store.s);
      cfg = { token, gist: id, at: Date.now() }; saveCfg(); setBase(Store.s);
      return 'created';
    }
    cfg = { token, gist: id, at: 0 }; saveCfg();
    try { localStorage.removeItem(BASE_KEY); } catch (e) { } // 新设备：第一次合并没有基线，设置以云端为准
    await Sync.run('connect');
    if (lastErr) throw new Error(lastErr);
    return 'joined';
  };
  Sync.disconnect = function () {
    cfg = {}; saveCfg();
    try { localStorage.removeItem(CFG_KEY); localStorage.removeItem(BASE_KEY); } catch (e) { }
    emit();
  };

  // 回到页面时拉一次；离开页面时把没传的改动传上去；页面开着时每 3 分钟检查一次
  document.addEventListener('visibilitychange', () => {
    if (!Sync.on()) return;
    if (document.visibilityState === 'visible') Sync.run('visible'); else Sync.flush();
  });
  global.addEventListener('pagehide', () => Sync.flush());
  setInterval(() => { if (Sync.on() && document.visibilityState === 'visible') Sync.run('tick'); }, 180000);
})(window);
