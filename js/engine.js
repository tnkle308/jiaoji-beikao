/* 学习引擎：考频权重、掌握度估计、今日计划、错题滚动、变式推送、组卷 */
(function (global) {
  'use strict';
  const DAY = 86400000;
  const E = {};
  let B = null;          // 题库
  E.byId = {}; E.byKp = {}; E.byGroup = {}; E.byExam = {}; E.byMat = {};
  E.kps = [];            // [{key, module, kp, n, w, perExam, exams, groups}]
  E.modules = [];

  const S = () => Store.s;
  const set = () => Store.s.settings;
  const kpKey = q => q.module + '|' + q.kp;
  /** 某时刻所在“学习日”的日期：每天 1:00 换日，0:00–0:59 仍算前一天 */
  const today = (t) => { const d = new Date((t ? +new Date(t) : Date.now()) - FSRS.DAY_START); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  E.today = today;
  E.kpKey = kpKey;
  const endOfToday = () => FSRS.startOfDay(Date.now()) + DAY - 1;
  // 学习日的结束时间：次日 0:59:59
  E.endOfToday = endOfToday;

  /** 有标准答案、能自动判分 */
  E.answerable = q => !!(q.answer && q.options && q.options.length && !q.broken);
  /* 留作考前全真模拟的整卷：做完这套模考之前，它的题不进任何刷题、复习、变式、智能模考（2025 年第二次、2026 年第一次统考） */
  E.RESERVE_DEFAULT = ['2025-2', '2026-1'];
  E.reserveList = () => set().reserveExams || E.RESERVE_DEFAULT;
  E.reserveDone = id => (S().mocks || []).some(m => m.examId === id);
  let resv = { key: '', set: new Set() };
  E.reservedSet = function () {
    const list = E.reserveList(); const key = list.join(',') + '|' + (S().mocks || []).length;
    if (resv.key !== key) resv = { key, set: new Set(list.filter(id => !E.reserveDone(id))) };
    return resv.set;
  };
  E.isReserved = q => E.reservedSet().has(q.exam);
  /** 能用来刷题：有答案，且不属于还没做的全真模拟卷 */
  E.gradable = q => E.answerable(q) && !E.isReserved(q);
  /** 全真模拟安排：留存的卷子按时间顺序放到最后几个模考日（考前 6 天、3 天…） → {日期: 试卷 id} */
  E.mockPapers = function () {
    const d = E.daysLeft(); const out = {};
    if (d === null || d <= 0) return out;
    const offs = [d - 17, d - 10, d - 6, d - 3].filter(x => x >= 1).sort((a, b) => a - b);
    const ids = E.reserveList().filter(id => E.byExam[id]).sort();
    const pend = ids.filter(id => !E.reserveDone(id));
    // 已做过的卷子不再占位；没做的依次排到最后几个模考日
    const tail = offs.slice(Math.max(0, offs.length - pend.length));
    pend.forEach((id, i) => { if (tail[i] !== undefined) { const dt = new Date(); dt.setDate(dt.getDate() + tail[i]); out[today(dt)] = id; } });
    return out;
  };
  E.isMulti = q => q.qtype === '多选' || q.qtype === '不定项' || (q.answer && q.answer.length > 1);

  function shuffle(a, rnd) { rnd = rnd || Math.random; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  E.shuffle = shuffle;

  /* ---------------- 建索引 ---------------- */
  /** 只保留四川全省统考《教育公共基础》试卷（剔除地市自命题、旧科目） */
  function scFilter(bank) {
    const sc = bank.exams.filter(e => /四川公招/.test(e.label || ''));
    if (!sc.length || (Store.s && Store.s.settings.scOnly === false)) return bank;
    const keep = new Set(sc.map(e => e.id));
    const qs = bank.questions.filter(q => keep.has(q.exam));
    const ids = new Set(qs.map(q => q.id));
    return Object.assign({}, bank, {
      questions: qs, exams: sc,
      groups: bank.groups.map(g => Object.assign({}, g, { qids: g.qids.filter(id => ids.has(id)) })).filter(g => g.qids.length),
      dropped: bank.questions.length - qs.length
    });
  }

  E.init = function (rawBank) {
    if (global.FixBank) FixBank.fix(rawBank); // 识别错误的题自动纠正，修不好的标 broken
    E.rawBank = rawBank;
    const bank = scFilter(rawBank);
    B = bank; E.bank = bank;
    E.byId = {}; E.byKp = {}; E.byGroup = {}; E.byExam = {}; E.byMat = {};
    for (const q of bank.questions) {
      E.byId[q.id] = q;
      (E.byKp[kpKey(q)] = E.byKp[kpKey(q)] || []).push(q);
      (E.byExam[q.exam] = E.byExam[q.exam] || []).push(q);
      if (q.mat) (E.byMat[q.mat] = E.byMat[q.mat] || []).push(q);
    }
    for (const g of bank.groups) E.byGroup[g.id] = g.qids.filter(id => E.byId[id]);
    // 没有分组信息的题自成一组
    for (const q of bank.questions) if (!q.group || !E.byGroup[q.group]) { q.group = 'S-' + q.id; E.byGroup[q.group] = [q.id]; }
    E.groupName = {}; for (const g of bank.groups) E.groupName[g.id] = g.name;
    for (const id in E.byExam) E.byExam[id].sort((a, b) => a.num - b.num);

    // 考频权重：近年题目权重更高（2023+ ×1.0，2019–2022 ×0.6，更早 ×0.3）
    const years = bank.questions.map(q => q.year).filter(Boolean);
    const maxY = years.length ? Math.max.apply(null, years) : 2026;
    const recentExams = new Set(bank.exams.filter(e => e.year >= maxY - 2).map(e => e.id));
    const kps = [];
    let total = 0;
    for (const key in E.byKp) {
      const list = E.byKp[key];
      let w = 0, recent = 0; const ex = new Set(); const gs = new Set();
      for (const q of list) {
        w += q.year >= maxY - 3 ? 1 : q.year >= maxY - 7 ? 0.6 : 0.3;
        if (recentExams.has(q.exam)) recent++;
        if (q.exam) ex.add(q.exam); gs.add(q.group);
      }
      total += w;
      kps.push({ key, module: list[0].module, kp: list[0].kp, n: list.length, raw: w, perExam: recentExams.size ? recent / recentExams.size : 0, exams: ex.size, groups: gs.size });
    }
    for (const k of kps) k.w = total ? k.raw / total : 0;
    kps.sort((a, b) => b.w - a.w);
    E.kps = kps; E.kpMap = {}; for (const k of kps) E.kpMap[k.key] = k;
    const mods = {};
    for (const k of kps) { (mods[k.module] = mods[k.module] || { name: k.module, w: 0, n: 0, kps: [] }); mods[k.module].w += k.w; mods[k.module].n += k.n; mods[k.module].kps.push(k); }
    E.modules = Object.values(mods).sort((a, b) => b.w - a.w);
    E.examCount = bank.exams.length;
    E.maxYear = maxY;
    analyze(bank, maxY);
    E.bankVersion = (E.bankVersion || 0) + 1;
    E.version++;
  };

  /* ---------------- 真题分析：分值、复现率、难度 → 考点分档 ----------------
   * 分值按 2025 年起的结构：判断 0.6、单选 1、多选 1.6、不定项（案例）2，共 100 分。
   * 复现率：近 4 年（近 7 场左右）的题目里，所属题组在更早的考试中出现过的比例——
   *         即“把以前的真题吃透，能直接覆盖多少”。
   */
  const PTS = { '判断': 0.6, '单选': 1, '多选': 1.6, '不定项': 2 };
  E.PTS = PTS;
  E.points = q => PTS[q.qtype] || 1;
  const APPLY = /体现|属于|运用|反映|说明了|做法|符合|违背|遵循|这是|该教师|该老师|这位|案例/;
  E.TIERS = {
    S: { name: '稳拿分', color: 'ok', desc: '几乎每题都是旧题组换个说法，题组少、以判断单选为主。吃透真题就能接近全对。' },
    A: { name: '主攻·反复练', color: 'bad', desc: '分值最大的考点，案例题、多选和情境辨析题多。要多轮间隔复习加变式训练。' },
    B: { name: '高性价比', color: 'brand', desc: '题组少、复现率高，花一两个小时就能拿下的稳定分。' },
    C: { name: '常规覆盖', color: '', desc: '分值中等、题组较多。按计划过一遍代表题，错题滚动兜底。' },
    D: { name: '低回报·抓高频', color: 'warn', desc: '每次多是新题或分值很小，练了也难保得分。只学反复出现的高频题组，不追求全覆盖。' }
  };
  function analyze(bank, maxY) {
    const order = bank.exams.slice().sort((a, b) => String(a.date || a.id).localeCompare(String(b.date || b.id))).map(e => e.id);
    const idx = {}; order.forEach((id, i) => idx[id] = i);
    const recent = new Set(bank.exams.filter(e => e.year >= maxY - 3).map(e => e.id));
    const nRecent = recent.size || 1;
    const gEx = {}; // group -> Set(exam)
    for (const q of bank.questions) (gEx[q.group] = gEx[q.group] || new Set()).add(q.exam);
    E.gStat = {};
    for (const g in gEx) {
      const ex = [...gEx[g]];
      const since18 = ex.filter(id => { const e = bank.exams.find(x => x.id === id); return e && e.year >= 2018; });
      const lastYear = Math.max(...(E.byGroup[g] || []).map(id => E.byId[id].year));
      E.gStat[g] = { exams: ex.length, since18: since18.length, lastYear, first: Math.min(...ex.map(id => idx[id] ?? 0)), hot: since18.length >= 3 };
    }
    for (const k of E.kps) {
      const list = E.byKp[k.key] || [];
      let pts = 0, n = 0, rep = 0, hard = 0, apply = 0;
      const stock = new Set();
      for (const q of list) {
        if (q.year >= 2018) stock.add(q.group);
        if (!recent.has(q.exam)) continue;
        n++; pts += E.points(q);
        if (q.qtype === '多选' || q.qtype === '不定项') hard++;
        if (APPLY.test(q.stem) || q.mat) apply++;
        const firstIdx = Math.min(...[...gEx[q.group]].map(id => idx[id] ?? 0));
        if (firstIdx < idx[q.exam]) rep++;
      }
      Object.assign(k, { ppe: pts / nRecent, rep: n ? rep / n : 0, hard: n ? hard / n : 0, apply: n ? apply / n : 0, stock: stock.size, nRecent: n });
      k.roi = k.stock ? k.ppe * k.rep / k.stock : 0;
      k.tier = k.kp === '其他' || k.ppe < 0.5 || k.rep < 0.5 ? 'D'
        : k.rep >= 0.8 && k.hard <= 0.3 ? 'S'
        : k.ppe >= 2.3 ? 'A'
        : k.stock <= 14 && k.rep >= 0.6 ? 'B' : 'C';
    }
    // 整体复现率
    let rn = 0, rr = 0;
    for (const q of bank.questions) if (recent.has(q.exam)) { rn++; const f = Math.min(...[...gEx[q.group]].map(id => idx[id] ?? 0)); if (f < idx[q.exam]) rr++; }
    E.repeatRate = rn ? rr / rn : 0;
  }

  /** 某考点在冲刺计划中要学的题组：低回报档只学高频/近两年出现的题组 */
  E.planGroups = function (k) {
    const gs = new Set();
    for (const q of E.byKp[k.key] || []) {
      if (!E.gradable(q)) continue;
      const st = E.gStat[q.group];
      const hotOnly = k.tier === 'D' || (k.tier === 'C' && set().sprintScope === 'lean');
      if (hotOnly) { if (st.since18 >= 2 || st.lastYear >= E.maxYear - 1) gs.add(q.group); }
      else if (q.year >= 2018) gs.add(q.group);
    }
    return [...gs].sort((a, b) => (E.gStat[b].since18 - E.gStat[a].since18) || (E.gStat[b].lastYear - E.gStat[a].lastYear));
  };
  E.version = 0;

  /* ---------------- 掌握度模型 ----------------
   * 每题“预计答对概率” p：
   *   已进入复习 → FSRS 可提取概率 R；学习/重学中 → 0.35；
   *   未做过 → 该考点的先验（首次作答正确率的贝叶斯平滑，(对+3)/(做+6)）。
   * 考点掌握度 = 考点内所有题 p 的平均；预测得分率 = Σ 考频权重 × 掌握度。
   */
  E.qP = function (q, now, prior) {
    const c = S().cards[q.id];
    if (!c || c.state === 'new') return prior;
    if (c.state === 'learning' || c.state === 'relearning') return 0.35;
    return FSRS.cardR(c, now);
  };
  E.kpStat = function (key, now) {
    now = now || Date.now();
    const list = E.byKp[key] || [];
    let seen = 0, firstOk = 0, due = 0, errs = 0, mastered = 0;
    const cards = S().cards, err = S().err;
    for (const q of list) {
      const c = cards[q.id];
      if (c && c.state !== 'new') { seen++; if (c.first === 1) firstOk++; if (c.due <= endOfToday()) due++; if (FSRS.cardR(c, now) >= 0.9 && c.state === 'review' && c.reps >= 2) mastered++; }
      if (err[q.id] && !err[q.id].done) errs++;
    }
    // 先验向 50% 收缩（相当于 6 道虚拟题），避免只做了几道题就高估
    const prior = (firstOk + 3) / (seen + 6);
    let p = 0; for (const q of list) p += E.qP(q, now, prior);
    return { n: list.length, seen, cover: list.length ? seen / list.length : 0, prior, mastery: list.length ? p / list.length : 0, due, errs, mastered };
  };
  let cache = { t: 0, v: -1, data: null };
  E.allStats = function (force) {
    const now = Date.now();
    if (!force && cache.data && cache.v === E.version && now - cache.t < 5000) return cache.data;
    const m = {}; let score = 0, seen = 0, mastered = 0;
    for (const k of E.kps) { const st = E.kpStat(k.key, now); m[k.key] = st; score += k.w * st.mastery; seen += st.seen; mastered += st.mastered; }
    cache = { t: now, v: E.version, data: { kp: m, score, seen, mastered } };
    return cache.data;
  };
  E.touch = function () { E.version++; };

  /* ---------------- 考试倒计时与阶段 ---------------- */
  E.daysLeft = function () {
    const d = new Date(set().examDate + 'T09:00:00');
    if (isNaN(d)) return null;
    return Math.ceil((FSRS.startOfDay(d.getTime()) - FSRS.startOfDay(Date.now())) / DAY);
  };
  E.phase = function () {
    const d = E.daysLeft();
    if (d === null || d < 0) return { id: 'free', name: '自由练习', tip: '考试日期已过或未设置，请在设置中更新考试日期。' };
    if (d > 60) return { id: 'base', name: '系统学习期', tip: '按考点“先学要点、再做真题”，每天集中攻 2–3 个考点，错题从第二天起滚动。' };
    if (d > 21) return { id: 'boost', name: '专项强化期', tip: '交错练习高频薄弱考点，错题按遗忘曲线滚动，每周 1 套智能模考。' };
    if (d > 7) return { id: 'mock', name: '模考冲刺期', tip: '每 2–3 天一套限时模考，新题减量，重点清空未攻克错题。' };
    return { id: 'final', name: '考前回顾期', tip: '只做到期复习和错题，回看高频考点要点，调整作息。' };
  };
  E.maxDue = function () {
    const d = E.daysLeft();
    if (d === null || d < 5) return null;
    const exam = new Date(set().examDate + 'T00:00:00').getTime();
    return exam - 3 * DAY + 4 * 3600000; // 保证考前 3 天内每道学过的题都至少再见一次
  };
  E.retention = function () {
    const d = E.daysLeft();
    const r = set().retention || 0.9;
    return d !== null && d >= 0 && d <= 14 ? Math.max(r, 0.93) : r;
  };

  /* ---------------- 作答判分与记录 ---------------- */
  E.grade = function (q, picked) {
    if (!E.answerable(q)) return { gradable: false };
    const ans = q.answer.split('').sort().join('');
    const p = (picked || []).slice().sort().join('');
    if (p === ans) return { gradable: true, ok: true };
    const subset = p.length > 0 && p.split('').every(ch => ans.includes(ch));
    return { gradable: true, ok: false, partial: subset, kind: subset ? '少选' : (E.isMulti(q) ? '错选' : '选错') };
  };

  function fastLimit(q) { return q.qtype === '判断' ? 6000 : E.isMulti(q) ? 20000 : 10000; }

  /** 记录一次作答。res: {ok, unsure, partial, selfRated}；返回 {rating, card, errChange} */
  E.record = function (q, res, ms, mode) {
    const st = S(); const now = Date.now();
    const prev = st.cards[q.id] || { state: 'new' };
    const wasNew = prev.state === 'new';
    let g;
    if (!res.ok) g = 1;
    else if (res.unsure) g = 2;
    else if (prev.reps > 0 && ms > 0 && ms < fastLimit(q)) g = 4;
    else g = 3;
    const c = FSRS.review(prev, g, { now, retention: E.retention(), maxDue: E.maxDue() });
    // 做错的题当天不再滚动（刚看过答案，当天再做只是在背答案），从明天开始按错题规则滚动
    if (g === 1) c.due = Math.max(c.due, FSRS.startOfDay(now) + DAY + 3 * 3600000);
    if (wasNew) { c.first = res.ok && !res.unsure ? 1 : 0; c.seenAt = now; }
    st.cards[q.id] = c;

    // 错题池（含“蒙对”）
    const tday = today(now);
    let e = st.err[q.id]; let change = null;
    if (!res.ok || res.unsure) {
      if (!e) { e = st.err[q.id] = { n: 0, g: 0, first: now, causes: {}, clear: 0, clearDay: '', done: false }; change = 'new'; }
      else if (e.done) { e.done = false; change = 'back'; }
      if (!res.ok) e.n++; else e.g = (e.g || 0) + 1;
      if (res.unsure && res.ok) e.causes['蒙对'] = (e.causes['蒙对'] || 0) + 1;
      if (res.partial) e.causes['少选'] = (e.causes['少选'] || 0) + 1;
      e.last = now; e.lastDay = tday; e.clear = 0; e.clearDay = '';
    } else if (e && !e.done) {
      // 只有“在与上次出错不同的日子里”答对才计入攻克进度——避免短时记忆造成的假掌握
      if (e.lastDay !== tday && e.clearDay !== tday) {
        e.clear++; e.clearDay = tday; change = 'progress';
        if (e.clear >= (set().graduate || 3)) { e.done = true; e.doneAt = now; change = 'done'; }
      }
    }

    // 结果码：1=确定且对 2=不确定但对 0=确定但错 3=不确定且错
    st.log.push([now, q.id, res.ok ? (res.unsure ? 2 : 1) : (res.unsure ? 3 : 0), Math.round(ms || 0), mode || '']);
    const d = st.days[tday] = st.days[tday] || { n: 0, ok: 0, ms: 0, newN: 0 };
    d.n++; if (res.ok) d.ok++; d.ms += Math.min(ms || 0, 300000); if (wasNew) d.newN++;
    E.touch(); Store.save();
    return { rating: g, card: c, errChange: change, err: e };
  };
  E.setCause = function (qid, cause, on) {
    const e = S().err[qid]; if (!e) return;
    if (on) e.causes[cause] = (e.causes[cause] || 0) + 1; else delete e.causes[cause];
    Store.save();
  };

  /* ---------------- 今日计划 ---------------- */
  E.newQuota = function () {
    const s = set();
    if (s.newPerDay > 0) return s.newPerDay;
    const unseen = B.questions.filter(q => !S().cards[q.id] && E.gradable(q)).length;
    const d = E.daysLeft();
    if (d === null || d < 0) return 20;
    if (d <= 7) return 0;
    if (d <= 60) {
      // 短周期：目标是考前一周前把每个题组的代表题都过一遍，同组其余题靠变式检验和错题滚动覆盖
      const touched = new Set();
      for (const id in S().cards) { const q = E.byId[id]; if (q) touched.add(q.group); }
      const groupsLeft = new Set(B.questions.filter(q => E.gradable(q) && !touched.has(q.group)).map(q => q.group)).size;
      return Math.max(15, Math.min(80, Math.ceil(groupsLeft / Math.max(1, d - 7))));
    }
    const span = Math.max(1, d - 21); // 长周期：留出最后 3 周做模考和复习
    return Math.max(10, Math.min(80, Math.ceil(unseen / span)));
  };
  E.todayNewDone = function () { const d = S().days[today()]; return d ? d.newN : 0; };

  E.dueLists = function () {
    const end = endOfToday(); const now = Date.now();
    const st = S(); const errDue = [], revDue = []; const tday = today();
    for (const id in st.cards) {
      const c = st.cards[id]; const q = E.byId[id];
      if (!q || q.broken || c.state === 'new' || c.due > end || E.isReserved(q)) continue; // 全真模拟卷做之前不复习
      const e = st.err[id];
      if (e && !e.done && e.lastDay === tday) continue; // 今天刚错的：明天再滚动
      if (e && !e.done) errDue.push(q); else revDue.push(q);
    }
    const r = q => FSRS.cardR(st.cards[q.id], now);
    errDue.sort((a, b) => (st.err[b.id].n - st.err[a.id].n) || (r(a) - r(b)));
    revDue.sort((a, b) => r(a) - r(b));
    return { errDue, revDue };
  };

  /** 按考点优先级挑选新题：优先级 = 考频权重 × (1 − 掌握度)，代表题与高频题组优先 */
  E.pickNew = function (n, opts) {
    opts = opts || {};
    if (n <= 0) return [];
    const st = S(); const stats = E.allStats();
    const phase = E.phase().id;
    const focusN = opts.focus || (phase === 'base' ? 3 : 8);
    const cand = E.kps.filter(k => k.kp !== '其他' || E.kps.length < 3).map(k => {
      const s = stats.kp[k.key];
      const unseen = (E.byKp[k.key] || []).filter(q => !st.cards[q.id] && E.gradable(q));
      return { k, pri: k.w * (1 - s.mastery) * (unseen.length ? 1 : 0), unseen };
    }).filter(x => x.unseen.length).sort((a, b) => b.pri - a.pri);
    const top = cand.slice(0, focusN);
    if (!top.length) return [];
    const touchedGroups = new Set();
    for (const id in st.cards) { const q = E.byId[id]; if (q) touchedGroups.add(q.group); }
    const gsize = g => (E.byGroup[g] || []).length;
    for (const t of top) {
      t.unseen.sort((a, b) => (touchedGroups.has(a.group) - touchedGroups.has(b.group)) || (gsize(b.group) - gsize(a.group)) || (b.year - a.year));
    }
    // 按优先级比例分配名额
    const sum = top.reduce((a, t) => a + t.pri, 0) || 1;
    const picked = []; const used = new Set();
    let quotas = top.map(t => Math.max(1, Math.round(n * t.pri / sum)));
    let guard = 0;
    while (picked.length < n && guard++ < 50) {
      let added = false;
      top.forEach((t, i) => {
        let take = quotas[i];
        while (take > 0 && t.unseen.length && picked.length < n) {
          // 同一题组今天只先上一道（代表题），其余留给变式检验
          let ix = t.unseen.findIndex(x => !used.has(x.group));
          if (ix < 0) ix = 0;
          const q = t.unseen.splice(ix, 1)[0];
          picked.push(q); used.add(q.group); take--; added = true;
          if (q.mat) for (const m of E.byMat[q.mat] || []) if (m !== q && !st.cards[m.id] && picked.length < n + 6 && !picked.includes(m)) { picked.push(m); const ix = t.unseen.indexOf(m); if (ix >= 0) t.unseen.splice(ix, 1); }
        }
      });
      quotas = top.map(() => 1);
      if (!added) break;
    }
    return picked;
  };

  /** 交错排列：相邻题尽量来自不同考点（材料题保持连续） */
  E.interleave = function (list) {
    const buckets = {}; const order = [];
    for (const q of list) { const k = q.mat ? 'M' + q.mat : kpKey(q); if (!buckets[k]) { buckets[k] = []; order.push(k); } buckets[k].push(q); }
    const out = []; let any = true;
    while (any) {
      any = false;
      for (const k of order) {
        if (!buckets[k].length) continue;
        any = true;
        if (k[0] === 'M') { out.push.apply(out, buckets[k]); buckets[k] = []; }
        else out.push(buckets[k].shift());
      }
    }
    return out;
  };

  /* ---------------- 冲刺计划 ----------------
   * 按“距考试天数”倒排：
   *   学习日：按考点顺序学完所有题组的代表题（主攻档与稳拿分档交替、最先安排，因为它们需要最多轮复习）；
   *   模考日：考前 17/10/6/3 天各一套智能模考，当天不加新题；
   *   巩固周：考前第 7 天起不再学新题组，清空错题、二刷高频题组；
   *   最后 2 天：只看要点卡和高频错题。
   * 计划每天根据实际进度重排；当天的任务在第一次打开时固定，做完也不会被后面的任务顶上来。
   */
  E.sprintOn = () => set().sprint !== false && E.daysLeft() !== null && E.daysLeft() > 0 && E.daysLeft() <= 60 && B.source !== 'sample';
  function kpOrder() {
    const by = t => E.kps.filter(k => k.tier === t);
    const A = by('A').sort((a, b) => b.ppe - a.ppe), S = by('S').sort((a, b) => b.roi - a.roi);
    const out = [];
    while (A.length || S.length) { if (A.length) out.push(A.shift()); if (S.length) out.push(S.shift()); }
    return out.concat(by('B').sort((a, b) => b.roi - a.roi), by('C').sort((a, b) => b.ppe - a.ppe), by('D').sort((a, b) => b.ppe - a.ppe));
  }
  E.kpOrder = kpOrder;
  function touchedGroups() {
    const t = new Set(); for (const id in S().cards) { const q = E.byId[id]; if (q && S().cards[id].state !== 'new') t.add(q.group); } return t;
  }
  /** 当天固定下来的冲刺任务只在“排序依据”没变时有效：切换课程顺序、开关课程表后当天任务重新生成（已做过的题组不受影响） */
  function sprintSig() { return E.courseOn() ? 'q:' + (set().courseOrder || 'video') + ':' + E.courseList().map(c => c.id).join('') + ':' + !!set().psyVideo : 'k'; }
  function sprintFresh(sd, tday) { return !!(sd && sd.date === tday && (sd.sig || 'old') === sprintSig()); }
  E.sprint = function () {
    const d = E.daysLeft();
    if (d === null || d <= 0) return null;
    const touched = touchedGroups();
    const st = S();
    const tday = today();
    const frozen = sprintFresh(st.sprintDay, tday) ? st.sprintDay : null;
    const frozenSet = new Set(frozen ? frozen.groups : []);
    const mockOff = new Set([d - 17, d - 10, d - 6, d - 3].filter(x => x >= 1));
    const days = [];
    for (let off = 0; off < d; off++) {
      const dt = new Date(); dt.setDate(dt.getDate() + off);
      const type = off >= d - 2 ? 'final' : off >= d - 7 ? (mockOff.has(off) ? 'mock' : 'consolidate') : (mockOff.has(off) ? 'mock' : 'learn');
      days.push({ off, date: today(dt), type, items: [], groups: [] });
    }
    const learnDays = days.filter(x => x.type === 'learn' && !(x.off === 0 && frozen));
    const cp = E.courseOn() ? E.coursePlan() : null;
    const unitQ = !!cp; // 跟课模式：任务单位是“题”（每讲全部真题），否则是“题组代表题”
    // 剩余队列
    const queue = []; const all = new Set();
    if (unitQ) {
      for (const c of E.courseList()) for (const q of E.courseQs(c)) {
        if (all.has(q.id)) continue;
        all.add(q.id);
        if (!seenQ(q.id) && !frozenSet.has(q.id)) queue.push({ g: q.id, k: E.kpMap[kpKey(q)], c });
      }
    } else {
      for (const k of kpOrder()) for (const g of E.planGroups(k)) {
        if (all.has(g)) continue; // 一个题组可能跨两个考点，只算一次
        all.add(g);
        if (!touched.has(g) && !frozenSet.has(g)) queue.push({ g, k });
      }
    }
    const totalPlanned = all.size;
    const cap = learnDays.length ? Math.ceil(queue.length / learnDays.length) : 0;
    let qi = 0;
    if (unitQ && learnDays.length) {
      // 跟课走：每讲的全部真题排在上这讲的那天（已学完的课排在最近的学习日）；排不下的课放到最后一个学习日
      const target = {};
      for (const c of E.courseList()) { const s = E.courseSt()[c.id]; if (s && s.done) target[c.id] = 0; }
      cp.days.forEach(day => day.items.forEach(c => { if (!(c.id in target)) target[c.id] = day.off; }));
      for (const x of queue) {
        const t = x.c.id in target ? target[x.c.id] : d;
        (learnDays.find(l => l.off >= t) || learnDays[learnDays.length - 1]).groups.push(x);
      }
      qi = queue.length;
    } else if (unitQ) {
      qi = 0;
    } else {
      for (const day of learnDays) {
        for (let i = 0; i < cap && qi < queue.length; i++, qi++) day.groups.push(queue[qi]);
      }
    }
    if (frozen) days[0].groups = unitQ
      ? frozen.groups.filter(id => E.byId[id]).map(id => ({ g: id, k: E.kpMap[kpKey(E.byId[id])] }))
      : frozen.groups.filter(g => E.byGroup[g] && E.byGroup[g].length).map(g => ({ g, k: E.kpMap[kpKey(E.byId[E.byGroup[g][0]])] }));
    for (const day of days) {
      const agg = {};
      for (const x of day.groups) { if (!x.k) continue; (agg[x.k.key] = agg[x.k.key] || { k: x.k, n: 0 }).n++; }
      day.items = Object.values(agg);
    }
    const isDone = unitQ ? seenQ : (g => touched.has(g));
    return { unit: unitQ ? 'q' : 'g', days, total: totalPlanned, done: [...all].filter(isDone).length, left: queue.length + (frozen ? frozen.groups.filter(g => !isDone(g) && all.has(g)).length : 0), overflow: queue.length - qi };
  };
  /** 今日冲刺任务（首次调用时固定下来） */
  E.todaySprint = function () {
    if (!E.sprintOn()) return null;
    const st = S(); const tday = today();
    if (!sprintFresh(st.sprintDay, tday)) {
      st.sprintDay = null;
      const sp = E.sprint();
      const d0 = sp.days[0];
      st.sprintDay = { date: tday, type: d0.type, groups: d0.groups.map(x => x.g), sig: sprintSig(), unit: sp.unit };
      Store.save();
    }
    return st.sprintDay;
  };
  /** 代表题：题组的 canon 题（若可判分），否则最新一年的题 */
  E.canonOf = function (g) {
    const grp = (B.groups.find(x => x.id === g) || {});
    const c = grp.canon && E.byId[grp.canon];
    if (c && E.gradable(c)) return c;
    return (E.byGroup[g] || []).map(id => E.byId[id]).filter(E.gradable).sort((a, b) => b.year - a.year)[0];
  };
  /** 冲刺模式下的新题：今日题组的代表题 + 主攻档高频题组的变式巩固 */
  function sprintNew() {
    const sd = E.todaySprint(); if (!sd) return null;
    const st = S(); const out = []; const seen = new Set();
    E.variantSet = new Set();
    const touched = touchedGroups();
    if (sd.unit === 'q') {
      // 跟课模式：只出已经学完（在课程表里打了勾）的讲次里还没做过的题——没学到的知识点不出题
      const ids = sd.groups.slice();
      for (const c of E.courseList()) if (E.courseLearned(c.id)) for (const q of E.courseQs(c)) ids.push(q.id);
      for (const id of ids) {
        const q = E.byId[id]; if (!q || seenQ(id) || seen.has(id) || !E.courseLearnedQ(id)) continue;
        out.push(q); seen.add(id);
        if (q.mat) for (const m of E.byMat[q.mat] || []) if (!seenQ(m.id) && !seen.has(m.id)) { out.push(m); seen.add(m.id); }
      }
      return out;
    }
    for (const g of sd.groups) {
      if (touched.has(g)) continue;
      const q = E.canonOf(g); if (!q || seen.has(q.id)) continue;
      out.push(q); seen.add(q.id);
      if (q.mat) for (const m of E.byMat[q.mat] || []) if (!st.cards[m.id] && !seen.has(m.id)) { out.push(m); seen.add(m.id); }
    }
    // 变式巩固：主攻档的高频题组，代表题学过 ≥2 天且答对过，就再上一道同组新题（每天最多 12 道）
    if (sd.type !== 'final') {
      const now = Date.now(); let v = 0;
      const doneToday = new Set(st.log.filter(l => l[0] >= FSRS.startOfDay(now)).map(l => l[1]));
      for (const g of touched) {
        if (v >= 12) break;
        const gs = E.gStat[g]; if (!gs || !gs.hot) continue;
        const ids = E.byGroup[g] || []; const q0 = E.byId[ids[0]];
        const k = E.kpMap[E.kpKey(q0)]; if (!k || k.tier !== 'A') continue;
        const learned = ids.map(id => st.cards[id]).filter(c => c && c.state === 'review');
        if (!learned.length || learned.some(c => now - c.seenAt < 2 * DAY)) continue;
        if (ids.some(id => doneToday.has(id) && st.cards[id] && st.cards[id].seenAt >= FSRS.startOfDay(now))) continue;
        const sib = ids.map(id => E.byId[id]).filter(q => E.gradable(q) && !st.cards[q.id] && !q.mat).sort((a, b) => b.year - a.year)[0];
        if (sib && !seen.has(sib.id)) { E.variantSet.add(sib.id); out.push(sib); seen.add(sib.id); v++; }
      }
    }
    return out;
  }

  /* ---------------- 网课课程表 ----------------
   * 课程（data/course.js）按推荐顺序排进“学新课窗口”（今天 ～ 考前第 8 天）。
   * 每天给“看课 + 刷本讲全部真题”的时间 = 当天可用时间 × 80%（模考日 35%），其余留给错题滚动和到期复习。
   * 排不下时自动压缩：从最不重要的课开始，快看 → 先测后看 → 只看背书版，仍排不下再把精看降为快看。
   * 冲刺的新题跟着课程走：每讲的全部真题排在上这讲的那天（已学完的课排在最近的学习日）。
   */
  E.COURSE_MODES = {
    deep: { name: '精看', how: '1.5 倍速，课上的题暂停自己做' },
    fast: { name: '快看', how: '2 倍速，会的部分直接跳过' },
    test: { name: '先测后看', how: '先刷本节真题：正确率 ≥85% 只读背书版，否则 2 倍速看视频' },
    book: { name: '只看背书版', how: '不看视频，读背书版课件 + 刷本节真题' },
    self: { name: '自学', how: '看考点小卡 + 刷真题，错了看推送的小卡' }
  };
  E.courseOn = () => set().course !== false && (window.COURSE || []).length > 0 && E.daysLeft() !== null && E.daysLeft() > 0;
  /** 课程的价值排名：data/course.js 的数组顺序（分值 × 复现率 ÷ 时长），压缩时从排名最低的开始 */
  E.courseRank = c => (window.COURSE || []).indexOf(c);
  /**
   * 学习顺序。
   * 'block'（默认）：按板块清，教育学第 1～23 讲（课堂管理接在第 22 讲后）→ 教心第 1～16 讲和教心自学块 → 法律第 1～12 讲（2026-12-08 用户改：教心分值大、要多轮巩固先学，法律偏记忆放后面）；
   * 'video'：各科按讲次顺序，按剩余时长比例交替穿插，保证各科差不多同时学完；
   *   教心视频还没上传时（psyVideo=false），先交替学完教育学和法律，教心整体放在后面；
   *   网课没讲到的教心考点（气质性格、思维创造性自学块）接在教心第 16 讲后面，课堂管理接在教育学第 22 讲后面，时政放最后一天。
   * 'value'：完全按价值排名。
   */
  let orderCache = { key: '', list: null };
  E.courseList = function () {
    const all = window.COURSE || [];
    if (set().courseOrder === 'value') return all;
    const block = set().courseOrder === 'block';
    const key = all.length + '|' + !!set().psyVideo + '|' + block;
    if (orderCache.key === key) return orderCache.list;
    const byN = sub => all.filter(c => c.sub === sub).sort((a, b) => a.n - b.n);
    const edu = byN('教育学'), law = byN('法律'), psy = byN('教心');
    const selfs = all.filter(c => c.sub === '自学' && !c.late);
    const cm = selfs.find(c => c.kps.some(k => k.startsWith('德育与班级管理|')));
    if (cm) { const i = edu.findIndex(c => c.n === 22); edu.splice(i + 1, 0, cm); }
    // 自学块：blk 标了 E / L 的接在教育学 / 法律后面（“网课没讲到的真题”），其余接在教心后面
    for (const c of selfs) if (c !== cm) (c.blk === 'E' ? edu : c.blk === 'L' ? law : psy).push(c);
    if (block) {
      // 一个板块一个板块地清：教育学全部学完 → 教心（含教心自学块）→ 法律，时政放最后一天
      const out = [...edu, ...psy, ...law, ...all.filter(c => c.late)];
      orderCache = { key, list: out };
      return out;
    }
    // 教心视频还没上传时：先把教育学和法律交替学完，教心（含教心自学块）整体放到后面；视频到了再三科交替
    const late = !set().psyVideo;
    const streams = (late ? [edu, law] : [edu, law, psy]).map(q => ({ q, i: 0, used: 0, total: q.reduce((a, c) => a + E.courseMins(c), 0) || 1 }));
    const out = [];
    while (streams.some(s => s.i < s.q.length)) {
      const s = streams.filter(s => s.i < s.q.length).sort((a, b) => (a.used + E.courseMins(a.q[a.i]) / 2) / a.total - (b.used + E.courseMins(b.q[b.i]) / 2) / b.total)[0];
      const c = s.q[s.i++]; s.used += E.courseMins(c); out.push(c);
    }
    if (late) out.push(...psy);
    for (const c of all) if (c.late) out.push(c);
    orderCache = { key, list: out };
    return out;
  };
  E.courseById = id => E.courseList().find(c => c.id === id);
  E.courseSt = () => (S().course = S().course || {});
  E.hasVideo = c => c.sub === '自学' ? false : c.sub === '教心' ? !!set().psyVideo : true;
  /** 某节课按某种方式学完需要的分钟数（不含刷题） */
  E.courseMins = function (c, mode) {
    mode = mode || c.mode;
    if (c.sub === '自学') return c.min || 40;
    if (!E.hasVideo(c)) return mode === 'test' || mode === 'book' ? 30 : 50; // 视频没到：读课件答案版自学
    const R = c.min || (c.mb ? Math.round(c.mb / 6.5) : 95);
    return Math.round(mode === 'deep' ? R / 1.5 + 10 : mode === 'fast' ? R / 2 : mode === 'test' ? 20 + R / 4 : 25);
  };
  // 每天给“看课 + 刷本讲全部真题”的时间比例，其余留给错题滚动和到期复习
  E.COURSE_SHARE = 0.8; E.COURSE_SHARE_MOCK = 0.35;
  E.dayStudyMin = function (dt) { const w = new Date(today(dt) + 'T12:00:00').getDay(); return (w === 0 || w === 6 ? set().minWe : set().minWd) || 240; };
  E.coursePlan = function () {
    if (!E.courseOn()) return null;
    const d = E.daysLeft();
    const st = E.courseSt(); const tday = today();
    const all = E.courseList();
    const todo = all.filter(c => !(st[c.id] && st[c.id].done));
    const W = Math.max(1, d - 7); // 考前 7 天起不学新课
    const mockOff = new Set([d - 17, d - 10, d - 6, d - 3].filter(x => x >= 1));
    const userMode = id => st[id] && st[id].mode;
    const modes = {}; for (const c of todo) modes[c.id] = userMode(c.id) || c.mode;
    const doneToday = all.filter(c => st[c.id] && st[c.id].done === tday);
    function fill() {
      const days = [];
      for (let off = 0; off < W; off++) {
        const dt = new Date(); dt.setDate(dt.getDate() + off);
        const mock = mockOff.has(off);
        days.push({ off, date: today(dt), mock, budget: Math.round(E.dayStudyMin(dt) * (mock ? E.COURSE_SHARE_MOCK : E.COURSE_SHARE)), items: [], used: 0 });
      }
      for (const c of doneToday) days[0].used += E.courseMins(c, st[c.id].mode || c.mode) + E.courseQuizMins(c);
      const left = [];
      for (const c of todo.filter(c => c.late)) { const last = days[days.length - 1]; last.items.push(c); last.used += E.courseMins(c, modes[c.id]) + E.courseQuizMins(c); }
      let i = 0;
      for (const c of todo.filter(c => !c.late)) {
        const m = E.courseMins(c, modes[c.id]) + E.courseQuizMins(c);
        while (i < days.length && days[i].used > 0 && days[i].used + m > days[i].budget + 15) i++;
        if (i >= days.length) { left.push(c); continue; }
        days[i].items.push(c); days[i].used += m;
      }
      return { days, left };
    }
    let res = fill();
    const compressed = [];
    const rev = todo.filter(c => c.sub !== '自学' && !userMode(c.id)).sort((a, b) => E.courseRank(b) - E.courseRank(a));
    for (const [from, to] of [['fast', 'test'], ['test', 'book'], ['deep', 'fast']]) {
      for (const c of rev) {
        if (!res.left.length) break;
        if (modes[c.id] === from) { modes[c.id] = to; compressed.push(c.id); res = fill(); }
      }
    }
    const need = todo.reduce((a, c) => a + E.courseMins(c, modes[c.id]) + E.courseQuizMins(c), 0);
    return { days: res.days, left: res.left, modes, compressed: new Set(compressed), total: all.length, done: all.length - todo.length, doneToday, need };
  };
  E.courseMode = function (c, cp) {
    const s = E.courseSt()[c.id];
    if (s && s.done) return s.mode || c.mode;
    return (cp && cp.modes[c.id]) || (s && s.mode) || c.mode;
  };
  /** 课程决定的考点顺序：学完的课 → 按排课日期 → 其余按原冲刺顺序 */
  E.courseKpOrder = function () {
    const base = kpOrder();
    const cp = E.coursePlan(); if (!cp) return base;
    const st = E.courseSt(); const rank = {};
    for (const c of E.courseList()) if (st[c.id] && st[c.id].done) for (const k of c.kps) if (!(k in rank)) rank[k] = 0;
    cp.days.forEach((day, i) => day.items.forEach(c => c.kps.forEach(k => { if (!(k in rank)) rank[k] = 1 + i; })));
    cp.left.forEach(c => c.kps.forEach(k => { if (!(k in rank)) rank[k] = 900; }));
    return base.slice().sort((a, b) => (rank[a.key] ?? 999) - (rank[b.key] ?? 999));
  };
  /** 每讲对应的真题（逐题，不是只挑代表题）：
   *  data/course-map.js 预先把每道四川统考真题分到“学到才出”的那一讲（课件收录的真题放在收录它的讲次；其余看答案要用的知识第一次讲到的讲次；
   *  课件里找不到的放进各科最后的“网课没讲到的真题”块），不硬塞进不相干的讲次；
   *  题库更新后新出现的题，按考点 + 关键词兜底分配。历年原样重考的题只做最新的一次。 */
  const cqCache = { key: '', m: {}, of: {} };
  function courseQsAll() {
    const all = window.COURSE || [];
    const ck = E.bankVersion + '|' + all.length + '|' + [...E.reservedSet()].join(',');
    if (cqCache.key === ck) return cqCache;
    const CM = window.COURSE_MAP || {}; const map = CM.lec || {}; const dup = CM.dup || {};
    const ok = q => q && E.gradable(q) && !(dup[q.id] && E.byId[dup[q.id]]);
    const m = {}, of = {};
    for (const c of all) {
      m[c.id] = [];
      for (const id of map[c.id] || []) { const q = E.byId[id]; if (ok(q) && !of[id]) { m[c.id].push(q); of[id] = c.id; } }
    }
    const byKey = {}; for (const c of all) for (const k of c.kps) (byKey[k] = byKey[k] || []).push(c);
    for (const q of B.questions) {
      if (of[q.id] || !ok(q)) continue;
      const cs = byKey[kpKey(q)]; if (!cs) continue;
      const text = (E.groupName[q.group] || '') + ' ' + (q.concept || '') + ' ' + q.stem;
      const c = cs.find(c => c.kw && new RegExp(c.kw).test(text)) || cs[0];
      m[c.id].push(q); of[q.id] = c.id;
    }
    // 材料题保持同一讲（按第一小题所在讲次）
    for (const mid in E.byMat) {
      const lst = E.byMat[mid].filter(q => of[q.id]); if (lst.length < 2) continue;
      const home = of[lst[0].id];
      for (const q of lst) if (of[q.id] !== home) { m[of[q.id]] = m[of[q.id]].filter(x => x !== q); m[home].push(q); of[q.id] = home; }
    }
    for (const id in m) m[id] = orderQs(m[id]);
    cqCache.key = ck; cqCache.m = m; cqCache.of = of;
    return cqCache;
  }
  /** 讲内顺序：先每个题组的代表题（高频题组在前），再轮流上各组的其余题，避免同类题扎堆；材料题整份连在一起 */
  function orderQs(list) {
    const units = []; const byG = {}; const seenMat = new Set();
    for (const q of list) {
      if (q.mat) { if (seenMat.has(q.mat)) continue; seenMat.add(q.mat); }
      const u = q.mat ? list.filter(x => x.mat === q.mat).sort((a, b) => a.num - b.num) : [q];
      (byG[q.group] = byG[q.group] || []).push(u);
    }
    const canon = g => { const c = E.canonOf(g); return c ? c.id : ''; };
    const gs = Object.keys(byG).sort((a, b) => ((E.gStat[b] || {}).since18 || 0) - ((E.gStat[a] || {}).since18 || 0) || ((E.gStat[b] || {}).lastYear || 0) - ((E.gStat[a] || {}).lastYear || 0));
    for (const g of gs) { const cid = canon(g); byG[g].sort((a, b) => (b[0].id === cid) - (a[0].id === cid) || b[0].year - a[0].year); }
    for (let r = 0, any = true; any; r++) { any = false; for (const g of gs) if (byG[g][r]) { units.push(byG[g][r]); any = true; } }
    return [].concat(...units);
  }
  E.courseQs = c => courseQsAll().m[c.id] || [];
  E.courseOfQ = id => courseQsAll().of[id];
  E.courseLearned = id => { const s = E.courseSt()[id]; return !!(s && s.done); };
  /** 这道题对应的讲次是否已学完（课程表没开或这道题不属于任何一讲时，当作已学） */
  E.courseLearnedQ = id => { if (!E.courseOn()) return true; const l = E.courseOfQ(id); return !l || E.courseLearned(l); };
  E.courseGroups = c =>[...new Set(E.courseQs(c).map(q => q.group))];
  const seenQ = id => { const c = S().cards[id]; return !!(c && c.state !== 'new'); };
  E.courseProgress = function (c) {
    const qs = E.courseQs(c);
    return { n: qs.length, done: qs.filter(q => seenQ(q.id)).length };
  };
  // 课后刷题每道用时（含看解析、错了看小卡）：判断 0.6 分钟、单选 1、多选 1.5、案例不定项 1.6
  E.qMins = q => q.qtype === '判断' ? 0.6 : q.qtype === '不定项' ? 1.6 : E.isMulti(q) ? 1.5 : 1;
  E.courseQuizMins = c => Math.round(E.courseQs(c).reduce((a, q) => a + (seenQ(q.id) ? 0 : E.qMins(q)), 0));
  /** 刷本节真题：本讲所有还没做过的题（做题页按“每组题数”分批，可以分几次做完）；都做过了就挑本讲最不熟的题复习 */
  E.courseQuiz = function (c) {
    const st = S(); const qs = E.courseQs(c);
    const fresh = qs.filter(q => !seenQ(q.id));
    if (fresh.length) return { list: fresh, rest: [], fresh: true };
    const now = Date.now(); const tday = today();
    const learned = qs.filter(q => st.cards[q.id] && !(st.err[q.id] && !st.err[q.id].done && st.err[q.id].lastDay === tday));
    learned.sort((a, b) => FSRS.cardR(st.cards[a.id], now) - FSRS.cardR(st.cards[b.id], now));
    return { list: learned.slice(0, 20), rest: [], fresh: false };
  };
  E.courseDone = function (id, on, mode) {
    const st = E.courseSt();
    if (on) st[id] = Object.assign(st[id] || {}, { done: today(), mode: mode || (st[id] && st[id].mode) || undefined });
    else if (st[id]) delete st[id].done;
    Store.save(); E.touch();
  };

  E.todayPlan = function () {
    const { errDue, revDue } = E.dueLists();
    if (E.sprintOn()) {
      const list = sprintNew();
      return { errDue, revDue, quota: list.length + E.todayNewDone(), newLeft: list.length, sprint: E.todaySprint(), newList: list };
    }
    const quota = E.newQuota();
    const newLeft = Math.max(0, quota - E.todayNewDone());
    return { errDue, revDue, quota, newLeft };
  };

  /* 今日学习的出题顺序（2026-12-16 按用户要求）：
   *   ① 新学：最近 3 天第一次学的题（趁热复习，加强记忆）+ 今天的新题；
   *   ② 久远：上次练习已经过去 ≥5 天的到期题，隔得越久越先做；
   *   ③ 中间：其余到期题（练过没几天）。
   * 错题和普通复习按同样的时间规则分段，每段里相邻题尽量来自不同考点（材料题保持连续）。 */
  E.STAGE_RECENT = 3; E.STAGE_OLD = 5;
  E.todayStage = {};
  E.buildToday = function () {
    const p = E.todayPlan(); const st = S(); const now = Date.now();
    const newQs = p.newList || E.pickNew(p.newLeft);
    const errs = p.errDue.slice(0, 40);
    const revs = p.revDue.slice(0, 120);
    const recentFrom = FSRS.startOfDay(now) - E.STAGE_RECENT * DAY;
    const gap = q => now - ((st.cards[q.id] || {}).last || 0);
    const A = [], B = [], C = [];
    for (const q of errs.concat(revs)) {
      const c = st.cards[q.id] || {};
      if ((c.seenAt || 0) >= recentFrom) A.push(q); else if (gap(q) >= E.STAGE_OLD * DAY) B.push(q); else C.push(q);
    }
    const byGap = (a, b) => gap(b) - gap(a);
    A.sort((a, b) => (st.cards[b.id].seenAt || 0) - (st.cards[a.id].seenAt || 0)); B.sort(byGap); C.sort(byGap);
    const sA = E.interleave(A).concat(E.interleave(newQs)), sB = E.interleave(B), sC = E.interleave(C);
    E.todayStage = {};
    for (const [arr, name] of [[sA, '① 新学巩固'], [sB, '② 久远回顾'], [sC, '③ 近期复习']]) for (const q of arr) E.todayStage[q.id] = name;
    return { list: sA.concat(sB, sC), counts: { err: errs.length, rev: revs.length, nw: newQs.length, a: sA.length, b: sB.length, c: sC.length } };
  };


  /* ---------------- 各类练习组卷 ---------------- */
  E.errorList = function (filter) {
    const st = S(); const now = Date.now(); const end = endOfToday();
    let ids = Object.keys(st.err).filter(id => E.byId[id] && !E.byId[id].broken && !st.err[id].done && !E.isReserved(E.byId[id]));
    if (filter === 'due') ids = ids.filter(id => (!st.cards[id] || st.cards[id].due <= end) && st.err[id].lastDay !== today());
    const list = ids.map(id => E.byId[id]);
    list.sort((a, b) => (st.err[b.id].n - st.err[a.id].n) || (FSRS.cardR(st.cards[a.id], now) - FSRS.cardR(st.cards[b.id], now)));
    return list;
  };

  E.kpList = function (key, mode) {
    const st = S(); const now = Date.now();
    let list = (E.byKp[key] || []).filter(E.gradable);
    const gsize = g => (E.byGroup[g] || []).length;
    if (mode === 'new') list = list.filter(q => !st.cards[q.id]);
    if (mode === 'weak') list = list.filter(q => st.cards[q.id]).sort((a, b) => FSRS.cardR(st.cards[a.id], now) - FSRS.cardR(st.cards[b.id], now));
    else list.sort((a, b) => (gsize(b.group) - gsize(a.group)) || a.group.localeCompare(b.group) || (b.year - a.year));
    return list;
  };

  /** 做错后的变式题：同题组中未做过（或最不熟）的另一道题 */
  E.variantFor = function (q, exclude) {
    // 跟课模式下变式题只从已学完的讲次（或本题所在讲次）里挑，不会推还没学到的知识点
    const sib = (E.byGroup[q.group] || []).map(id => E.byId[id]).filter(x => x && x.id !== q.id && E.gradable(x) && !exclude.has(x.id) && !x.mat
      && (E.courseLearnedQ(x.id) || E.courseOfQ(x.id) === E.courseOfQ(q.id)));
    if (!sib.length) return null;
    const st = S(); const now = Date.now();
    sib.sort((a, b) => (!!st.cards[a.id] - !!st.cards[b.id]) || (FSRS.cardR(st.cards[a.id], now) - FSRS.cardR(st.cards[b.id], now)) || (b.year - a.year));
    return sib[0];
  };

  /** 摸底测评：按考频权重分层抽样，每个考点取代表题 */
  E.buildDiagnostic = function (n) {
    n = n || 40;
    const out = []; const used = new Set();
    const kps = E.kps.filter(k => k.kp !== '其他');
    const alloc = kps.map(k => ({ k, m: Math.max(1, Math.round(n * k.w)) }));
    for (const a of alloc) {
      const list = (E.byKp[a.k.key] || []).filter(q => E.gradable(q) && !q.mat && q.year >= E.maxYear - 5);
      const gsize = g => (E.byGroup[g] || []).length;
      list.sort((x, y) => gsize(y.group) - gsize(x.group) || Math.random() - 0.5);
      for (const q of list) { if (a.m <= 0) break; if (used.has(q.group)) continue; used.add(q.group); out.push(q); a.m--; }
    }
    // 按权重分配时四舍五入可能多出几题：保留高权重考点的题
    return shuffle(out.slice(0, n));
  };

  /** 智能模考：按 2025 年起新题型结构 判断30+单选50+多选10+不定项8，按考频抽样，优先未做/不熟的题 */
  E.buildMock = function (blue) {
    blue = blue || { '判断': 30, '单选': 50, '多选': 10, '不定项': 8 };
    const st = S(); const now = Date.now();
    const minYear = E.maxYear - 8;
    const out = []; const usedG = new Set();
    const score = q => (st.cards[q.id] ? FSRS.cardR(st.cards[q.id], now) : -0.5) + Math.random() * 0.6 - (q.year >= E.maxYear - 3 ? 0.2 : 0);
    // 不定项：整组材料题
    const mats = Object.keys(E.byMat).map(m => E.byMat[m]).filter(l => l.some(q => q.qtype === '不定项') && l.every(E.gradable) && l[0].year >= minYear);
    shuffle(mats);
    let need = blue['不定项'] || 0;
    for (const l of mats) { if (need <= 0) break; const k = l.filter(q => q.qtype === '不定项').length; out.push.apply(out, l.slice().sort((a, b) => a.num - b.num)); need -= k; l.forEach(q => usedG.add(q.group)); }
    for (const t of ['判断', '单选', '多选']) {
      const n = blue[t] || 0; if (!n) continue;
      const pool = B.questions.filter(q => q.qtype === t && !q.mat && E.gradable(q) && q.year >= minYear);
      const byK = {}; for (const q of pool) (byK[kpKey(q)] = byK[kpKey(q)] || []).push(q);
      for (const k in byK) byK[k].sort((a, b) => score(a) - score(b));
      const keys = Object.keys(byK);
      const wsum = keys.reduce((a, k) => a + (E.kpMap[k] ? E.kpMap[k].w : 0), 0) || 1;
      const picked = [];
      // 按权重轮盘抽考点
      let guard = 0;
      while (picked.length < n && guard++ < n * 40) {
        let r = Math.random() * wsum, key = keys[0];
        for (const k of keys) { r -= E.kpMap[k] ? E.kpMap[k].w : 0; if (r <= 0) { key = k; break; } }
        const l = byK[key]; if (!l || !l.length) continue;
        const q = l.shift(); if (usedG.has(q.group)) continue;
        usedG.add(q.group); picked.push(q);
      }
      out.push.apply(out, picked.sort(() => Math.random() - 0.5));
    }
    const order = { '判断': 0, '单选': 1, '多选': 2, '不定项': 3 };
    return out.sort((a, b) => (a.mat ? 3 : order[a.qtype] ?? 1) - (b.mat ? 3 : order[b.qtype] ?? 1));
  };

  E.variantSet = new Set();

  /* ---------------- 知识点（题组）掌握度：供思维导图着色 ----------------
   * 没做过任何一题 → 未学；有未攻克的错题 → 最高算 55%（薄弱）；
   * 否则 = 已做题目的平均记忆强度（FSRS 可提取概率，学习中的题算 35%）。
   */
  E.groupStat = function (g, now) {
    now = now || Date.now();
    const st = S();
    const ids = (E.byGroup[g] || []).filter(id => E.byId[id] && E.gradable(E.byId[id]));
    let seen = 0, p = 0, errs = 0;
    for (const id of ids) {
      const c = st.cards[id];
      if (c && c.state !== 'new') { seen++; p += c.state === 'review' ? FSRS.cardR(c, now) : 0.35; }
      if (st.err[id] && !st.err[id].done) errs++;
    }
    let m = seen ? p / seen : null;
    if (m !== null && errs) m = Math.min(m, 0.55);
    return { n: ids.length, seen, errs, mastery: m };
  };
  E.level = m => m === null || m === undefined ? 'none' : m >= 0.8 ? 'good' : m >= 0.6 ? 'mid' : 'bad';
  /** 某考点的知识点（题组）列表：2018 年以来考过的，按出现场次排序 */
  let groupKp = null, groupKpV = -1;
  /** 题组归属的考点：组内多数题目所属的考点（并列时取最近一年的题） */
  E.groupKp = function (g) {
    if (!groupKp || groupKpV !== E.bankVersion) {
      groupKp = {}; groupKpV = E.bankVersion;
      for (const gid in E.byGroup) {
        const c = {}; let best = null, bestN = 0, bestY = 0;
        for (const id of E.byGroup[gid]) { const q = E.byId[id]; if (!q) continue; const k = E.kpKey(q); c[k] = (c[k] || 0) + 1; }
        for (const id of E.byGroup[gid]) { const q = E.byId[id]; if (!q) continue; const k = E.kpKey(q); if (c[k] > bestN || (c[k] === bestN && q.year > bestY)) { best = k; bestN = c[k]; bestY = q.year; } }
        groupKp[gid] = best;
      }
    }
    return groupKp[g];
  };
  E.kpGroups = function (key) {
    const gs = new Set();
    for (const q of E.byKp[key] || []) if (q.year >= 2018 && E.gradable(q) && E.groupKp(q.group) === key) gs.add(q.group);
    return [...gs].sort((a, b) => (E.gStat[b].since18 - E.gStat[a].since18) || (E.gStat[b].lastYear - E.gStat[a].lastYear));
  };

  /* ---------------- 题目 → 知识点小卡 匹配 ----------------
   * 关键词出现在“本题考查……”、题组名、概念标签里权重高，出现在题干选项里次之，解析里最低；同考点的卡加分。
   */
  const cardCache = {}; let cardCacheV = -1;
  E.allCards = function () {
    const out = []; const C = global.CARDS || {};
    for (const key in C) C[key].forEach((c, i) => { c._key = key; c._id = key + '#' + i; out.push(c); });
    return out;
  };
  function focusText(q) {
    const m = (q.expl || '').match(/本题考查([^。；;]{1,60})/);
    return [m ? m[1] : '', q.concept || '', E.groupName[q.group] || ''].join(' ');
  }
  function scoreCard(c, hi, mid, lo) {
    let s = 0;
    const keys = c.k.concat([c.t]);
    for (const k of keys) {
      if (!k) continue;
      if (hi.includes(k)) s += 3; else if (mid.includes(k)) s += 1; else if (lo.includes(k)) s += 0.4;
    }
    return s;
  }
  E.cardsFor = function (q, limit) {
    if (cardCacheV !== E.bankVersion) { for (const k in cardCache) delete cardCache[k]; cardCacheV = E.bankVersion; E.allCards(); }
    const ck = q.id + ':' + (limit || 2);
    if (cardCache[ck]) return cardCache[ck];
    const C = global.CARDS || {}; const key = kpKey(q);
    const hi = focusText(q), mid = q.stem + ' ' + q.options.join(' '), lo = (q.expl || '').slice(0, 400);
    const score = (c, bonus) => ({ c, s: scoreCard(c, hi, mid, lo) * bonus });
    let list = (C[key] || []).map(c => score(c, 1.3)).filter(x => x.s >= 1.5);
    if (!list.length || list[0].s < 3) {
      for (const k2 in C) if (k2 !== key) for (const c of C[k2]) { const x = score(c, 1); if (x.s >= 3) list.push(x); }
    }
    list.sort((a, b) => b.s - a.s);
    const out = list.slice(0, limit || 2).map(x => x.c);
    cardCache[ck] = out;
    return out;
  };
  /** 每张小卡对应的真题（取每题最匹配的一张），用于小卡掌握度 */
  let cardQ = null, cardQV = -1;
  E.cardQuestions = function (c) {
    if (!cardQ || cardQV !== E.bankVersion) {
      cardQ = {}; cardQV = E.bankVersion;
      for (const q of B.questions) { if (!E.gradable(q)) continue; const top = E.cardsFor(q, 1)[0]; if (top) (cardQ[top._id] = cardQ[top._id] || []).push(q.id); }
    }
    return cardQ[c._id] || [];
  };
  E.cardStat = function (c) {
    const st = S(); const now = Date.now();
    const ids = E.cardQuestions(c); let seen = 0, p = 0, errs = 0;
    for (const id of ids) { const cd = st.cards[id]; if (cd && cd.state !== 'new') { seen++; p += cd.state === 'review' ? FSRS.cardR(cd, now) : 0.35; } if (st.err[id] && !st.err[id].done) errs++; }
    let m = seen ? p / seen : null; if (m !== null && errs) m = Math.min(m, 0.55);
    return { n: ids.length, seen, errs, mastery: m };
  };

  /** 案例分析（不定项）专项：近年整组材料题，未做过的优先 */
  E.caseSets = function (nSets) {
    const st = S();
    const sets = Object.keys(E.byMat).map(m => E.byMat[m].slice().sort((a, b) => a.num - b.num))
      .filter(l => l.some(q => q.qtype === '不定项') && l.every(E.gradable) && l[0].year >= 2018);
    sets.sort((a, b) => (a.filter(q => st.cards[q.id]).length - b.filter(q => st.cards[q.id]).length) || (b[0].year - a[0].year) || Math.random() - 0.5);
    return [].concat(...sets.slice(0, nSets || 3));
  };
  E.caseCount = function () {
    return Object.keys(E.byMat).filter(m => E.byMat[m].some(q => q.qtype === '不定项') && E.byMat[m][0].year >= 2018).length;
  };

  /** 按 2025 年起分值估分（多选/不定项按全对才得分保守估计） */
  E.scoreOf = function (list, okFn) {
    let got = 0, full = 0;
    for (const q of list) { const p = E.points(q); full += p; if (okFn(q)) got += p; }
    return { got, full, pct100: full ? got / full * 100 : 0 };
  };

  E.search = function (kw, limit) {
    kw = (kw || '').trim(); if (!kw) return [];
    const words = kw.split(/\s+/);
    const out = [];
    for (const q of B.questions) {
      const text = q.stem + ' ' + q.options.join(' ') + ' ' + (q.expl || '') + ' ' + (q.concept || '');
      if (words.every(w => text.includes(w))) { out.push(q); if (out.length >= (limit || 200)) break; }
    }
    return out;
  };

  /* ---------------- 统计 ---------------- */
  E.forecast = function (days) {
    const st = S(); const base = FSRS.startOfDay(Date.now()); const arr = new Array(days).fill(0);
    for (const id in st.cards) {
      const c = st.cards[id]; if (c.state === 'new') continue;
      const d = Math.floor((c.due - base) / DAY);
      arr[Math.max(0, Math.min(days - 1, d))] += d < days ? 1 : 0;
    }
    return arr;
  };
  E.streak = function () {
    const st = S(); let n = 0; const t = new Date();
    if (!st.days[today(t)]) t.setDate(t.getDate() - 1);
    while (st.days[today(t)] && st.days[today(t)].n > 0) { n++; t.setDate(t.getDate() - 1); }
    return n;
  };
  /** 信心校准：标“不确定”的题与“确定”的题各自的正确率 */
  E.calibration = function () {
    const c = [0, 0, 0, 0];
    for (const l of S().log) if (c[l[2]] !== undefined) c[l[2]]++;
    const sure = c[1] + c[0], unsure = c[2] + c[3];
    return { sure, unsure, sureAcc: sure ? c[1] / sure : null, unsureAcc: unsure ? c[2] / unsure : null };
  };

  global.Engine = E;
})(window);
