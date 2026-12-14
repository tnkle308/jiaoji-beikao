/* 数据层：学习进度（localStorage）+ 题库缓存（IndexedDB） */
(function (global) {
  'use strict';
  const KEY = 'jjbk.v1';
  const DEFAULT_SETTINGS = {
    examDate: '2026-12-26',      // 2026 年下半年四川公招笔试，可在设置中修改
    examDateConfirmed: true,
    newPerDay: 0,                // 0 = 按距考试天数自动计算
    retention: 0.9,              // 目标记忆保持率
    chunk: 30,                   // 每组题量
    variant: true,               // 做错后推送同类变式题
    requeueGap: 4,               // 错题在本轮内间隔几题后回炉
    graduate: 3,                 // 错题需在不同的天里连续答对几次才“攻克”
    learnFirst: true,            // 新考点先看要点再练
    scOnly: true,                // 只用四川全省统考试卷
    sprint: true,                // 距考试 ≤60 天时启用冲刺计划
    course: true,                // 按网课课程表安排每天的新课
    courseOrder: 'block',        // block 按板块（教育学 → 法律 → 教心）/ video 三科交替 / value 按分值排
    minWd: 240, minWe: 480,      // 工作日 / 周末每天可用于备考的分钟数
    psyVideo: true,              // 教心视频是否已上传（2026-12-14 起 16 讲视频和课件都齐了）
    theme: 'auto'
  };

  function blank() {
    return {
      v: 1, created: Date.now(),
      cards: {},     // qid -> FSRS 卡片
      err: {},       // qid -> {n, first, last, causes:{}, clear, clearDay, done, doneAt}
      fav: {}, notes: {},
      kpRead: {},    // 已学习过要点的考点
      log: [],       // [时间, qid, 结果(1对/0错/2对但不确定), 用时ms, 模式]
      days: {},      // 'YYYY-MM-DD' -> {n, ok, ms, newN}
      mocks: [],
      course: {},    // 课程 id -> {done: 'YYYY-MM-DD', mode}
      settings: Object.assign({}, DEFAULT_SETTINGS)
    };
  }

  let state = null;
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? JSON.parse(raw) : blank();
    } catch (e) { console.warn('读取进度失败', e); state = blank(); }
    const b = blank();
    for (const k of Object.keys(b)) if (state[k] === undefined) state[k] = b[k];
    state.settings = Object.assign({}, DEFAULT_SETTINGS, state.settings || {});
    // 2026-11-29 用户改为按板块清知识点：原来的“三科交替”自动切成“按板块”（只切一次，之后可以在课程页改回）
    if (!state.settings.orderV2) { if (state.settings.courseOrder === 'video') state.settings.courseOrder = 'block'; state.settings.orderV2 = true; }
    // 2026-12-08 教心视频上传（13 讲）：第 11～13 讲替换原来的学习动机、迁移、策略、技能自学块，已学完的进度跟着搬过去
    if (!state.settings.psyV13) {
      state.settings.psyVideo = true;
      const co = state.course || {}, mv = (to, from) => { if (!co[to] && from.every(f => co[f] && co[f].done)) co[to] = Object.assign({}, co[from[0]]); };
      mv('P13', ['S01']); mv('P11', ['S07']); mv('P12', ['S06', 'S04']);
      state.settings.psyV13 = true;
    }
    // 2026-12-14 教心改为 16 讲（课件到齐）：原来推测的第 12 讲（迁移+策略）拆成第 13、14 讲，第 13 讲（动机）改为第 15 讲；
    // 品德、心理健康、认知风格自学块并入第 12、16 讲。已学完的进度跟着搬过去
    if (!state.settings.psyV16) {
      const co = state.course || {}, o = Object.assign({}, co), ok = (...ks) => ks.every(k => o[k] && o[k].done);
      delete co.P13; delete co.S02; delete co.S05;
      const put = (to, from) => { if (!co[to] && ok(...from)) co[to] = Object.assign({}, o[from[0]]); };
      put('P15', ['P13']); put('P13', ['P12']); put('P14', ['P12']); put('P12', ['S05', 'P12']); put('P16', ['S02', 'S03']);
      if (o.P12 && !ok('S05', 'P12')) delete co.P12;
      state.settings.psyV16 = true;
    }
    return state;
  }
  let saveTimer = null;
  function save(now, quiet) {
    if (state.log.length > 30000) state.log = state.log.slice(-25000);
    const write = () => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); }
      catch (e) { console.warn('保存失败', e); global.App && App.toast('⚠ 本地存储已满或不可用，请在设置中导出备份'); }
    };
    clearTimeout(saveTimer);
    if (now) write(); else saveTimer = setTimeout(write, 300);
    if (!quiet && global.Sync) global.Sync.touch(); // 有改动就安排一次多设备同步
  }
  /** 同步合并后整体替换进度（不再触发同步） */
  function replace(obj) {
    state = Object.assign(blank(), obj);
    state.settings = Object.assign({}, DEFAULT_SETTINGS, obj.settings || {});
    save(true, true);
  }
  function exportJSON() { return JSON.stringify(state); }
  function importJSON(text) {
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || !obj.cards) throw new Error('不是本系统导出的备份文件');
    state = Object.assign(blank(), obj);
    state.settings = Object.assign({}, DEFAULT_SETTINGS, obj.settings || {});
    save(true);
  }
  function reset() { state = blank(); save(true); }

  /* ---------- 题库缓存（IndexedDB，容量远大于 localStorage） ---------- */
  function idb() {
    return new Promise((res, rej) => {
      if (!global.indexedDB) return rej(new Error('浏览器不支持 IndexedDB'));
      const r = indexedDB.open('jjbk-bank', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function bankGet() {
    try {
      const db = await idb();
      return await new Promise((res, rej) => {
        const t = db.transaction('kv').objectStore('kv').get('bank');
        t.onsuccess = () => res(t.result || null); t.onerror = () => rej(t.error);
      });
    } catch (e) { console.warn(e); return null; }
  }
  async function bankPut(bank) {
    const db = await idb();
    return new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite').objectStore('kv').put(bank, 'bank');
      t.onsuccess = () => res(); t.onerror = () => rej(t.error);
    });
  }
  async function bankClear() {
    const db = await idb();
    return new Promise((res) => { const t = db.transaction('kv', 'readwrite').objectStore('kv').delete('bank'); t.onsuccess = () => res(); t.onerror = () => res(); });
  }

  /** 解析题库文本：支持本系统格式，以及 sc-jiaoyu-gongji 的 data.js（window.QB={...}）。只做 JSON 解析，不执行脚本。 */
  function parseBankText(text) {
    let s = String(text).trim();
    if (!s.startsWith('{')) {
      const i = s.indexOf('=');
      if (i < 0) throw new Error('无法识别的题库格式');
      s = s.slice(i + 1).trim();
    }
    s = s.replace(/;\s*$/, '');
    const obj = JSON.parse(s);
    return normalizeBank(obj);
  }
  function normalizeBank(obj) {
    if (!obj || !Array.isArray(obj.questions)) throw new Error('题库缺少 questions 数组');
    const qs = obj.questions.filter(q => q && q.id && q.stem).map(q => ({
      id: String(q.id), exam: q.exam || '', year: +q.year || 0, num: +q.num || 0,
      qtype: q.qtype || '单选', stem: String(q.stem), options: Array.isArray(q.options) ? q.options.map(String) : [],
      mat: q.mat || null, answer: q.answer || null, expl: q.expl || '', esrc: q.esrc || '', asrc: q.asrc || '',
      module: q.module || '综合/其他', kp: q.kp || '其他', concept: q.concept || null, group: q.group || null
    }));
    return {
      questions: qs,
      materials: obj.materials || {},
      exams: Array.isArray(obj.exams) ? obj.exams : [],
      groups: Array.isArray(obj.groups) ? obj.groups.map(g => ({ id: g.id, name: g.name, qids: g.qids || [], canon: g.canon, kp: g.kp, module: g.module })) : [],
      meta: Object.assign({}, obj.meta || {}, { importedAt: Date.now() }),
      source: obj.source || 'imported'
    };
  }

  global.Store = {
    load, save, replace, exportJSON, importJSON, reset, get s() { return state; },
    bankGet, bankPut, bankClear, parseBankText, normalizeBank, DEFAULT_SETTINGS
  };
})(window);
