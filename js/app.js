/* 界面层：路由、各页面、做题会话 */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const pct = (x, d) => (x == null || isNaN(x)) ? '—' : (x * 100).toFixed(d || 0) + '%';
  const L = 'ABCDEFGH';
  const REMOTE = [
    'https://raw.githubusercontent.com/XianFeiXia/sc-jiaoyu-gongji/main/data.js',
    'https://xianfeixia.github.io/sc-jiaoyu-gongji/data.js'
  ];
  const CAUSES = ['概念不清', '记忆模糊', '易混淆', '审题失误', '蒙对', '少选'];
  const S = () => Store.s;
  const E = Engine;

  const App = window.App = {};
  App.toast = function (msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(App._tt); App._tt = setTimeout(() => t.classList.remove('show'), ms || 2200);
  };
  function modal(html) { $('#modal-body').innerHTML = html; $('#modal').classList.remove('hidden'); }
  function closeModal() { $('#modal').classList.add('hidden'); }
  App.modal = modal; App.closeModal = closeModal;

  /* ---------------- 主题 ---------------- */
  function applyTheme() {
    const t = S().settings.theme;
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  }

  /* ---------------- 导航 ---------------- */
  const NAV = [
    ['home', '⌂', '今日'], ['course', '▶', '课程'], ['plan', '⚑', '冲刺'], ['learn', '◎', '考点'], ['map', '✦', '导图'], ['errors', '✎', '错题'], ['exams', '▤', '模考'], ['stats', '▥', '统计'], ['search', '⌕', '搜索'], ['settings', '⚙', '设置']
  ];
  function renderNav(cur) {
    const errN = Object.values(S().err).filter(e => !e.done).length;
    const html = NAV.map(([id, ic, name]) => `<a href="#/${id}" class="${cur === id ? 'on' : ''}"><span class="ic">${ic}</span>${name}${id === 'errors' && errN ? `<span class="badge bad">${errN}</span>` : ''}</a>`).join('');
    $('#nav').innerHTML = html;
    $('#tabbar').innerHTML = NAV.filter(n => n[0] !== 'search' && n[0] !== 'stats' && n[0] !== 'exams').map(([id, ic, name]) => `<a href="#/${id}" class="${cur === id ? 'on' : ''}"><span class="ic">${ic}</span>${name}</a>`).join('');
    const b = E.bank;
    $('#side-foot').innerHTML = `题库：${b.source === 'sample' ? '示例题' : '四川统考真题'} ${b.questions.length} 道`;
  }

  const routes = {};
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  App.go = go;
  function render() {
    const h = location.hash.replace(/^#\/?/, '') || 'home';
    const [name, ...rest] = h.split('/');
    const arg = rest.map(decodeURIComponent).join('/');
    if (name !== 'quiz' && session && session.mode === 'exam' && !session.submitted) {
      // 模考中途离开：保留会话，可从首页继续
    }
    const fn = routes[name] || routes.home;
    renderNav(name === 'quiz' || name === 'result' ? '' : name);
    $('#view').innerHTML = '';
    fn(arg);
    if (name !== 'quiz') window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', render);

  /* ---------------- 小组件 ---------------- */
  function bar(x, cls) {
    const c = cls || (x < 0.5 ? 'low' : x < 0.75 ? 'mid' : '');
    return `<div class="bar ${c}"><i style="width:${Math.max(0, Math.min(100, x * 100)).toFixed(1)}%"></i></div>`;
  }
  function kpLink(key) { return '#/kp/' + encodeURIComponent(key); }
  /* 知识点小卡：一句话 → 表格/要点 → 记法 → 易错 → 真题信号 */
  function cardHtml(c, opts) {
    opts = opts || {};
    const st = opts.stat ? E.cardStat(c) : null;
    const lv = st ? E.level(st.mastery) : null;
    const dot = st ? `<span class="kc-dot lv-${lv}" title="${{ good: '掌握好', mid: '一般', bad: '薄弱', none: '未学' }[lv]}${st.mastery != null ? ' ' + Math.round(st.mastery * 100) + '%' : ''} · 对应 ${st.n} 道真题"></span>` : '';
    let body = `<div class="kc-one">${md(c.one || '')}</div>`;
    if (c.tbl) body += `<div class="kc-tw"><table class="kc-t"><tr>${c.tbl.h.map(x => `<th>${md(x)}</th>`).join('')}</tr>${c.tbl.r.map(r => `<tr>${r.map((x, i) => `<td${i === 0 ? ' class="kc-k"' : ''}>${md(x)}</td>`).join('')}</tr>`).join('')}</table></div>`;
    if (c.rows) body += `<dl class="kc-rows">${c.rows.map(([a, b]) => `<dt>${md(a)}</dt><dd>${md(b)}</dd>`).join('')}</dl>`;
    if (c.tip) body += `<div class="kc-tip">💡 ${md(c.tip)}</div>`;
    if (c.trap) body += `<div class="kc-trap">⚠ 易错：${md(c.trap)}</div>`;
    if (c.ask) body += `<div class="kc-ask">🎯 真题信号：${md(c.ask)}</div>`;
    return `<div class="kc${opts.recall ? ' recall' : ''}"${opts.recall ? ' data-act="kc-reveal"' : ''}><div class="kc-h">${dot}<b>${esc(c.t)}</b>${opts.kp ? `<span class="sub">${esc(c._key.split('|')[1])}</span>` : ''}${opts.recall ? '<span class="kc-hint">先回忆，点一下看答案</span>' : ''}</div><div class="kc-b">${body}</div></div>`;
  }
  function kpCardsHtml(key, recall) {
    const cs = (window.CARDS || {})[key];
    if (!cs || !cs.length) return noteHtml(key);
    return `<div class="kc-grid">${cs.map(c => cardHtml(c, { stat: true, recall })).join('')}</div>`;
  }
  function noteHtml(key, compact) {
    const n = (window.KNOWLEDGE || {})[key];
    if (!n) return '<p class="muted">该考点暂无要点卡，可直接做题，解析会帮助你建立认识。</p>';
    let h = `<div class="note"><ul>${n.pts.map(p => `<li>${md(p)}</li>`).join('')}</ul>`;
    if (n.cmp && n.cmp.length) h += `<div class="cmp"><b>易混辨析</b><ul>${n.cmp.map(p => `<li>${md(p)}</li>`).join('')}</ul></div>`;
    if (n.tip) h += `<div class="tip">💡 ${md(n.tip)}</div>`;
    return h + '</div>';
  }
  function tierBadge(k) {
    if (!k || !k.tier) return '';
    const t = E.TIERS[k.tier];
    return `<span class="badge ${t.color}" title="${esc(t.desc)}">${t.name}</span>`;
  }
  const SYLLABUS = { '教育学原理': '大纲第一部分 教育学基础', '课程与教学': '大纲第一部分 教育学基础', '德育与班级管理': '大纲第一部分 教育学基础', '心理学基础': '大纲第二部分 教育心理学', '教育心理学': '大纲第二部分 教育心理学', '教育法律法规': '大纲第三部分 教育法学', '教师职业道德': '大纲第四部分 教师职业道德', '教育时政与政策': '大纲未单列，2020 年后每场都考', '综合/其他': '零散题' };
  const MIN_NEW = 1.3, MIN_REV = 0.5; // 估算：新题含看解析约 1.3 分钟，复习题约 0.5 分钟
  function qBadges(q) {
    const ex = E.bank.exams.find(e => e.id === q.exam);
    return `<span class="badge">${esc(q.qtype)}</span><span class="badge brand">${esc(q.kp)}</span>${ex ? `<span class="badge">${esc(ex.label || ex.id)}</span>` : ''}${q.esrc === 'AI解析' ? '<span class="badge acc">AI解析</span>' : ''}`;
  }

  /* ================= 首页 ================= */
  routes.home = function () {
    const st = S(); const set = st.settings;
    const plan = E.todayPlan();
    const stats = E.allStats(true);
    const d = E.daysLeft(); const ph = E.phase();
    const total = E.bank.questions.filter(E.gradable).length;
    const errOpen = Object.values(st.err).filter(e => !e.done).length;
    const todayD = st.days[E.today()] || { n: 0, ok: 0 };
    const sd = plan.sprint;
    const nothing = !plan.errDue.length && !plan.revDue.length && !plan.newLeft;
    const fresh = !st.log.length;
    const mins = Math.round(plan.newLeft * MIN_NEW + (plan.errDue.length + plan.revDue.length) * MIN_REV);
    const sp = sd ? E.sprint() : null;

    let h = '';
    if (E.bank.source === 'sample') h += `<div class="banner">当前使用的是 <b>24 道原创示例题</b>，仅供体验功能。<button class="btn sm pri" data-act="fetch-bank" style="margin-left:8px">一键获取四川真题库</button> <a href="#/settings" class="sub">或从文件导入</a></div>`;
    if (session && !session.done) h += `<div class="banner info">有一个未完成的练习：<b>${esc(session.title)}</b>（${session.i + 1}/${session.queue.length}）<button class="btn sm pri" data-act="resume" style="margin-left:8px">继续</button></div>`;

    const typeName = { learn: '学习日', mock: '模考日', consolidate: '巩固日', final: '考前回顾' };
    let focus = '';
    if (sd) {
      const items = sp.days[0].items.sort((a, b) => b.n - a.n);
      focus = `<div class="sub" style="margin:8px 0 2px">今日${typeName[sd.type]}${items.length ? '，攻：' : ''}${items.slice(0, 5).map(i => `<a href="${kpLink(i.k.key)}">${esc(i.k.kp)}</a>`).join('、')}${items.length > 5 ? ' 等' : ''}</div>`;
      const paper = E.mockPapers()[E.today()]; const pex = paper && E.bank.exams.find(x => x.id === paper);
      if (sd.type === 'mock') focus += paper ? `<div class="notice">今天是<b>全真模拟</b>日：做 <b>${esc(pex ? pex.label || pex.id : paper)}</b> 整套真题（之前从没刷过），限时 120 分钟，按考场节奏一次做完，做完再清理到期错题。<button class="btn sm pri" data-act="paper" data-e="${esc(paper)}" data-m="exam">开始全真模拟</button></div>`
        : `<div class="notice">今天是模考日：先做一套限时智能模考（120 分钟），再清理到期错题。<button class="btn sm pri" data-act="mock">开始模考</button></div>`;
      if (sd.type === 'consolidate') focus += `<div class="notice">巩固周：不再学新题组，把未攻克错题清零，再用“案例分析专项”练手。</div>`;
      if (sd.type === 'final') focus += `<div class="notice">考前回顾：只做到期复习，翻看“主攻”和“稳拿分”考点的要点卡，早点休息。</div>`;
    }

    h += Final.banner();
    h += homeCourseHtml();
    h += `<div class="hero">
      <div class="card">
        <div class="row between"><div><div class="sub">距四川公招笔试 ${set.examDateConfirmed ? '' : '<a href="#/settings" class="badge warn">预估日期</a>'}</div>
        <div class="count">${d == null ? '—' : d < 0 ? '已结束' : d + ' <span style="font-size:18px">天</span>'}</div><div class="sub">${esc(set.examDate)}</div></div>
        <div style="text-align:right"><span class="badge brand">${sd ? '冲刺期' : ph.name}</span></div></div>
        ${sp ? `<div style="margin-top:12px"><div class="row between sub"><span>${sp.unit === 'q' ? '真题进度（每讲全部真题）' : '真题题组进度'}</span><span class="num">${sp.total - sp.left}/${sp.total}</span></div>${bar((sp.total - sp.left) / Math.max(1, sp.total), 'cover')}
          ${sp.overflow > 0 ? `<div class="sub" style="color:var(--bad);margin-top:4px">进度落后：还有 ${sp.overflow} ${sp.unit === 'q' ? '道题' : '个题组'}排不进学习日，建议在设置里改成“精简范围”</div>` : ''}</div>` : `<p class="sub" style="margin:10px 0 0">${esc(ph.tip)}</p>`}
        <div style="margin-top:10px"><a href="#/plan" class="btn sm">查看冲刺日历与真题分析</a></div>
      </div>
      <div class="card">
        <h2>今日任务 <span class="sub">约 ${mins} 分钟</span></h2>
        <div class="plan-line"><span>错题滚动 <span class="sub">到期未攻克</span></span><b>${plan.errDue.length}</b></div>
        <div class="plan-line"><span>到期复习 <span class="sub">按遗忘曲线</span></span><b>${plan.revDue.length}</b></div>
        <div class="plan-line"><span>${sd ? (sd.unit === 'q' ? '已学课程的真题 <span class="sub">打勾学完的讲次里还没做的</span>' : '新题组代表题 <span class="sub">含变式巩固</span>') : `新题 <span class="sub">今日配额 ${plan.quota}</span>`}</span><b>${plan.newLeft}</b></div>
        ${focus}${nothing ? '' : '<div class="sub" style="margin-top:6px">做题顺序：① 最近 3 天新学的（含今天新题）→ ② 隔了 5 天以上没练的 → ③ 前几天刚练过的</div>'}
        <div style="margin-top:12px">${nothing ? '<div class="muted">今日任务已完成 ✓ 可以做一组“案例分析专项”或回看要点卡。</div>' : '<button class="btn pri big" data-act="start-today" style="width:100%">开始今日学习</button>'}</div>
        <div class="sub" style="margin-top:8px">今日已做 ${todayD.n} 题，正确率 ${todayD.n ? pct(todayD.ok / todayD.n) : '—'}</div>
        <div class="sub" id="sync-foot" style="margin-top:4px">${window.Sync && Sync.on() ? syncLine() : '<a href="#/settings">在 iPhone / iPad 间同步进度 →</a>'}</div>
      </div></div>`;

    h += Trend.html();
    h += `<div class="grid g4" style="margin-bottom:14px">
      <div class="stat"><div class="v">${(stats.score * 100).toFixed(0)}<span class="sub"> 分</span></div><div class="k">预测分数 <span title="各考点预计答对概率 × 考频权重，折算为百分制">ⓘ</span></div></div>
      <div class="stat"><div class="v">${stats.seen}<span class="sub">/${total}</span></div><div class="k">已学题目</div></div>
      <div class="stat"><div class="v">${errOpen}</div><div class="k">未攻克错题</div></div>
      <div class="stat"><div class="v">${E.streak()}</div><div class="k">连续学习天数</div></div></div>`;

    if (fresh) h += `<div class="card"><h2>第一步：摸底测评（约 30 分钟）</h2><p class="sub">按近年考频抽 40 道各考点代表题，用来估计你的起点；这些题也算进冲刺进度。做完直接开始今日学习。</p><button class="btn pri" data-act="diag">开始摸底测评</button> <button class="btn" data-act="start-today">跳过，直接学习</button></div>`;

    const weak = E.kps.filter(k => k.kp !== '其他' && k.tier !== 'D').map(k => ({ k, s: stats.kp[k.key], gain: k.ppe * (1 - stats.kp[k.key].mastery) })).sort((a, b) => b.gain - a.gain).slice(0, 6);
    h += `<div class="card"><div class="row between"><h2>最能提分的考点</h2><span class="sub">可提分 = 每场分值 × (1 − 掌握度)</span></div>
      ${weak.map(w => `<div class="kp-row" data-href="${kpLink(w.k.key)}"><div><div class="nm">${esc(w.k.kp)} ${tierBadge(w.k)}</div><div class="meta">每场约 ${w.k.ppe.toFixed(1)} 分 · 真题复现 ${pct(w.k.rep)} · 还能提 ${w.gain.toFixed(1)} 分${w.s.errs ? ` · <span style="color:var(--bad)">错题 ${w.s.errs}</span>` : ''}</div></div>${bar(w.s.mastery)}<div class="pct">${pct(w.s.mastery)}</div></div>`).join('')}
    </div>`;
    $('#view').innerHTML = h;
    Trend.mount();
  };

  /* ================= 思维导图 ================= */
  const LV_NAME = { good: '掌握好', mid: '一般', bad: '薄弱', none: '未学' };
  const mmOpen = new Set(); let mmZoom = 1, mmHideGood = false, mmMore = new Set();
  let mmFirst = true;
  try { const raw = localStorage.getItem('jjbk.mm'); if (raw) { const o = JSON.parse(raw); (o.open || []).forEach(x => mmOpen.add(x)); mmZoom = o.zoom || 1; mmHideGood = !!o.hide; mmFirst = false; } } catch (e) { }
  function mmSave() { try { localStorage.setItem('jjbk.mm', JSON.stringify({ open: [...mmOpen], zoom: mmZoom, hide: mmHideGood })); } catch (e) { } }

  /** 构造导图数据：根 → 模块 → 考点 → 知识点（题组） */
  function mmKpNode(k, stats, opts) {
    const s = stats.kp[k.key];
    const groups = E.kpGroups(k.key);
    const leaves = groups.map(g => { const gs = E.groupStat(g); const gst = E.gStat[g]; return { id: 'g:' + g + '@' + k.key, gid: g, kind: 'leaf', label: E.groupName[g] || (E.byId[E.byGroup[g][0]].concept) || '知识点', lv: E.level(gs.mastery), m: gs.mastery, sub: `${gst.since18}场`, errs: gs.errs, hot: gst.hot }; });
    const cnt = { good: 0, mid: 0, bad: 0, none: 0 }; leaves.forEach(l => cnt[l.lv]++);
    return { id: 'k:' + k.key, key: k.key, kind: 'kp', label: k.kp, tier: k.tier, lv: s.seen ? E.level(s.mastery) : 'none', m: s.seen ? s.mastery : null, sub: `${(k.ppe || 0).toFixed(1)}分/场`, kids: leaves, cnt };
  }
  function mmData() {
    const stats = E.allStats(true);
    const mods = E.modules.map(m => {
      const kps = m.kps.filter(k => E.kpGroups(k.key).length).map(k => mmKpNode(k, stats));
      let ms = 0, mw = 0, seen = 0; for (const k of m.kps) { ms += k.w * stats.kp[k.key].mastery; mw += k.w; seen += stats.kp[k.key].seen; }
      const mm = mw ? ms / mw : 0;
      return { id: 'm:' + m.name, kind: 'mod', label: m.name, lv: seen ? E.level(mm) : 'none', m: seen ? mm : null, sub: `${pct(m.w)}`, kids: kps };
    }).filter(m => m.kids.length);
    return { id: 'root', kind: 'root', label: '四川公招·教育公共基础', lv: 'root', kids: mods };
  }
  function mmNode(n) {
    const open = n.kind === 'root' || mmOpen.has(n.id);
    let kids = n.kids || [];
    if (n.kind === 'kp' && mmHideGood) kids = kids.filter(x => x.lv !== 'good');
    const limit = 14;
    const showAll = mmMore.has(n.id);
    const shown = n.kind === 'kp' && !showAll ? kids.slice(0, limit) : kids;
    const pctTxt = n.m === null || n.m === undefined ? '' : `<span class="mm-p">${Math.round(n.m * 100)}%</span>`;
    const caret = kids.length && n.kind !== 'root' ? `<span class="mm-c">${open ? '−' : '+'}${n.kind === 'kp' ? kids.length : ''}</span>` : '';
    const tierTag = n.tier ? `<span class="mm-t t-${n.tier}">${E.TIERS[n.tier].name.slice(0, 2)}</span>` : '';
    const errTag = n.errs ? `<span class="mm-e">错${n.errs}</span>` : '';
    const hotTag = n.kind === 'leaf' && n.hot ? '<span class="mm-h" title="2018 年后考过 3 场以上">★</span>' : '';
    const bar = n.kind === 'kp' && n.cnt ? `<span class="mm-dist" title="知识点：掌握好 ${n.cnt.good} · 一般 ${n.cnt.mid} · 薄弱 ${n.cnt.bad} · 未学 ${n.cnt.none}">${['good', 'mid', 'bad', 'none'].map(l => n.cnt[l] ? `<i class="d-${l}" style="flex:${n.cnt[l]}"></i>` : '').join('')}</span>` : '';
    const act = n.kind === 'leaf' ? `data-act="mm-leaf" data-g="${esc(n.gid)}" data-k="${esc(n.id.split('@')[1])}"` : n.kind === 'root' ? '' : `data-act="mm-toggle" data-id="${esc(n.id)}"`;
    let h = `<div class="mm-wrap"><div class="mm-n mm-${n.kind} lv-${n.lv}" ${act} title="${esc(n.label)}${n.m != null ? ' · ' + LV_NAME[E.level(n.m)] : n.kind !== 'root' ? ' · 未学' : ''}">${tierTag}${hotTag}<span class="mm-l">${esc(n.label)}</span>${pctTxt}${n.sub && n.kind !== 'leaf' ? `<span class="mm-s">${esc(n.sub)}</span>` : ''}${errTag}${caret}${bar}</div>`;
    if (open && shown.length) {
      h += `<div class="mm-kids">${shown.map(c => `<div class="mm-item">${mmNode(c)}</div>`).join('')}`;
      if (n.kind === 'kp' && kids.length > limit) h += `<div class="mm-item"><div class="mm-wrap"><div class="mm-n mm-more" data-act="mm-more" data-id="${esc(n.id)}">${showAll ? '收起低频知识点' : `+${kids.length - limit} 个低频知识点`}</div></div></div>`;
      h += `</div>`;
    }
    return h + '</div>';
  }
  function mmLegend(stats) {
    return `<div class="mm-legend"><span><i class="lv-good"></i>掌握好 ≥80%</span><span><i class="lv-mid"></i>一般 60–80%</span><span><i class="lv-bad"></i>薄弱 &lt;60% 或有未攻克错题</span><span><i class="lv-none"></i>未学</span><span>★ 高频（2018 年后 ≥3 场）</span></div>`;
  }
  function mmToolbar(scope) {
    return `<div class="row" style="margin-bottom:10px">
      <button class="btn sm" data-act="mm-expand" data-s="${scope}" data-m="all">全部展开</button>
      <button class="btn sm" data-act="mm-expand" data-s="${scope}" data-m="weak">只展开薄弱</button>
      <button class="btn sm" data-act="mm-expand" data-s="${scope}" data-m="none">收起</button>
      <label class="sub row" style="gap:4px"><input type="checkbox" data-act="mm-hide" ${mmHideGood ? 'checked' : ''}>隐藏已掌握</label>
      <span style="margin-left:auto" class="row"><button class="btn sm" data-act="mm-zoom" data-z="-1">－</button><span class="sub num">${Math.round(mmZoom * 100)}%</span><button class="btn sm" data-act="mm-zoom" data-z="1">＋</button></span></div>`;
  }
  routes.map = function () {
    let data = mmData();
    if (mmFirst) { data.kids.forEach(m => mmOpen.add(m.id)); mmFirst = false; mmSave(); }
    const all = { good: 0, mid: 0, bad: 0, none: 0 };
    data.kids.forEach(m => m.kids.forEach(k => k.kids.forEach(l => all[l.lv]++)));
    const tot = all.good + all.mid + all.bad + all.none;
    const weakKps = [];
    data.kids.forEach(m => m.kids.forEach(k => { if (k.cnt.bad) weakKps.push(k); }));
    weakKps.sort((a, b) => b.cnt.bad - a.cnt.bad);
    let h = `<h1>知识框架导图</h1>
      <p class="sub">模块 → 考点 → 知识点。知识点就是四川真题里反复出现的“题组”（2018 年以来），颜色表示你的掌握情况，做题后会自动更新。点模块或考点可以展开、收起，点知识点可以查看详情并直接练习。</p>
      <div class="grid g4" style="margin-bottom:12px">
        <div class="stat"><div class="v" style="color:var(--ok)">${all.good}</div><div class="k">掌握好</div></div>
        <div class="stat"><div class="v" style="color:var(--warn)">${all.mid}</div><div class="k">一般</div></div>
        <div class="stat"><div class="v" style="color:var(--bad)">${all.bad}</div><div class="k">薄弱</div></div>
        <div class="stat"><div class="v">${all.none}<span class="sub">/${tot}</span></div><div class="k">未学知识点</div></div></div>
      ${weakKps.length ? `<div class="card" style="padding:10px 14px"><span class="sub">薄弱知识点最多的考点：</span>${weakKps.slice(0, 6).map(k => `<a class="chip" style="margin:3px" href="${kpLink(k.key)}">${esc(k.label)} <b style="color:var(--bad)">${k.cnt.bad}</b></a>`).join('')} <button class="btn sm pri" data-act="mm-weak-train">练全部薄弱知识点</button></div>` : ''}
      ${mmToolbar('all')}${mmLegend()}
      <div class="mm-box"><div class="mm" style="zoom:${mmZoom}">${mmNode(data)}</div></div>`;
    $('#view').innerHTML = h;
  };
  function mmKpHtml(key) {
    const k = E.kpMap[key]; const n = mmKpNode(k, E.allStats());
    mmOpen.add(n.id);
    return `${mmToolbar('kp')}${mmLegend()}<div class="mm-box"><div class="mm" style="zoom:${mmZoom}">${mmNode(n)}</div></div>`;
  }
  function mmExpand(mode) {
    const data = mmData();
    if (mode === 'none') { mmOpen.clear(); data.kids.forEach(m => mmOpen.add(m.id)); }
    else data.kids.forEach(m => {
      const weakM = m.kids.some(k => k.kids.some(l => l.lv === 'bad' || l.lv === 'mid'));
      if (mode === 'all' || weakM) mmOpen.add(m.id); else mmOpen.delete(m.id);
      m.kids.forEach(k => { const w = k.kids.some(l => l.lv === 'bad' || l.lv === 'mid'); if (mode === 'all' || w) mmOpen.add(k.id); else mmOpen.delete(k.id); });
    });
    mmSave();
  }
  function rerenderMap() { const h = location.hash; if (h.startsWith('#/kp/')) { const box = $('#kp-mm'); if (box) box.innerHTML = mmKpHtml(decodeURIComponent(h.slice(5))); } else routes.map(); }

  /* ================= 网课课程表 ================= */
  const WD = '日一二三四五六';
  const SUB_CLS = { '教育学': 'brand', '法律': 'acc', '教心': 'warn', '自学': 'ok' };
  const MODE_CLS = { deep: 'bad', fast: 'brand', test: 'warn', book: '', self: 'ok' };
  function wdOf(date) { return '周' + WD[new Date(date + 'T12:00:00').getDay()]; }
  function courseItemHtml(c, cp, opts) {
    opts = opts || {};
    const cs = E.courseSt()[c.id] || {};
    const mode = E.courseMode(c, cp);
    const M = E.COURSE_MODES[mode];
    const pg = E.courseProgress(c);
    const noVideo = c.sub === '教心' && !E.hasVideo(c);
    const comp = cp && cp.compressed.has(c.id);
    const modeSel = c.sub === '自学' ? '' : `<select class="sm-sel" data-chg="course-mode" data-id="${c.id}" title="学习方式">${['', 'deep', 'fast', 'test', 'book'].map(m => `<option value="${m}" ${(cs.mode || '') === m ? 'selected' : ''}>${m ? E.COURSE_MODES[m].name : '自动'}</option>`).join('')}</select>`;
    const how = noVideo ? '视频还没上传：先读课件【答案版】自学，视频到了再按需补看' : M.how;
    return `<div class="ci${cs.done ? ' done' : ''}">
      <label class="ci-ck" title="学完了打勾"><input type="checkbox" data-act="course-done" data-id="${c.id}" ${cs.done ? 'checked' : ''}></label>
      <div class="ci-b">
        <div class="ci-h"><span class="badge ${SUB_CLS[c.sub]}">${c.sub}${c.n ? ' ' + c.n : ''}</span><b>${esc(c.title)}</b></div>
        <div class="ci-m">${c.sub === '自学' ? '' : `<span class="badge ${MODE_CLS[mode]}">${M.name}</span>`}${comp ? '<span class="badge" title="时间不够，系统自动降了一档">已压缩</span>' : ''}<span class="sub">${c.sub === '自学' ? '' : '看课'}约 ${E.courseMins(c, mode)} 分钟${pg.n > pg.done ? ` + 本讲真题 ${pg.n - pg.done} 道约 ${E.courseQuizMins(c)} 分钟` : ''} · ${esc(how)}</span></div>
        ${opts.brief ? '' : `<div class="ci-n">${esc(c.note || '')}</div>`}
        <div class="ci-a"><button class="btn sm ${cs.done || mode === 'test' ? 'pri' : ''}" data-act="course-quiz" data-id="${c.id}">${pg.done < pg.n ? `刷本节真题 ${pg.done}/${pg.n}` : '复习本节真题 ✓'}</button>${pdfBtns(c)}${opts.brief ? '' : modeSel}${c.dir && !opts.brief && !hasPdf(c) ? `<span class="sub">课件：${esc(c.dir)}</span>` : ''}</div>
      </div></div>`;
  }
  const hasPdf = c => window.Files && Files.forLec(c.id).length > 0;
  function pdfBtns(c) {
    if (!window.Files) return '';
    return Files.forLec(c.id).map(f => `<button class="btn sm pdf-b" data-act="pdf" data-k="${esc(f.key)}" data-t="${esc((c.sub === '自学' ? '' : c.sub + c.n + ' ') + f.kind)}">📄 ${esc(f.kind)}</button>`).join('');
  }
  function filesCardHtml() {
    if (!window.Files) return '';
    const n = Files.count();
    const lawAll = Files.forLec('L00');
    const missing = E.courseList().filter(c => c.sub !== '自学' && !hasPdf(c)).length;
    return `<div class="card"><div class="row between"><h2>课件</h2><span class="sub">${n ? `已导入 ${n} 个 · ${Files.totalMB().toFixed(0)} MB` : '还没导入'}</span></div>
      <p class="sub" style="margin-top:0">导入一次，以后每节课旁边会出现 📄 按钮，点一下就在网页里打开，不用再去文件夹里找。课件只存在这台设备的浏览器里，不会上传，也不会公开。iPad 和电脑要各导入一次。</p>
      <div class="row"><label class="btn ${n ? '' : 'pri'}">选择课件 PDF<input type="file" id="pdf-files" accept="application/pdf,.pdf" multiple hidden></label>
        <label class="btn" title="电脑上可以直接选整个文件夹">选择文件夹<input type="file" id="pdf-dir" webkitdirectory multiple hidden></label>
        ${n ? '<button class="btn warn" data-act="pdf-clear">清除已导入的课件</button>' : ''}</div>
      ${lawAll.length ? `<div class="row" style="margin-top:8px"><span class="sub">法律汇总：</span>${lawAll.map(f => `<button class="btn sm pdf-b" data-act="pdf" data-k="${esc(f.key)}" data-t="法律 ${esc(f.kind)}">📄 ${esc(f.kind)}</button>`).join('')}</div>` : ''}
      ${n && missing ? `<p class="sub" style="margin:8px 0 0">还有 ${missing} 节课没找到对应课件（教心视频课、法律第十讲本来就没有课件）。</p>` : ''}
      <details style="margin-top:8px"><summary class="sub" style="cursor:pointer">iPad 上怎么导入</summary><ol class="sub" style="margin:6px 0 0;padding-left:20px;line-height:1.8">
        <li>电脑上已经做好了一份压缩过的课件包：<b>课件 › 导入网页用_精简课件</b>（约 1.2 GB 压到几百 MB，文字清楚）。</li>
        <li>把这个文件夹传到 iPad 的“文件”App：上传到百度网盘再在 iPad 上下载到“文件”，或者用微信“文件传输助手”、iCloud 云盘都可以。</li>
        <li>在这里点“选择课件 PDF”，进到那个文件夹，右上角“选择”→ 全选 → 打开。导入时别切到别的 App。</li></ol></details></div>`;
  }
  function courseTargetHtml() {
    const stats = E.allStats();
    return `<div class="card"><h2>冲 85+ 要做到什么</h2>
      <table class="t"><tr><th>题型</th><th class="right">满分</th><th class="right">85 分要拿</th><th>怎么练</th></tr>
        <tr><td>判断 30 + 单选 50</td><td class="right num">68</td><td class="right num"><b>≥ 61</b>（约 90%）</td><td class="sub">基本盘。约 7 成是老题组换问法：每讲对应的历年真题全部做一遍，再按遗忘曲线复习</td></tr>
        <tr><td>多选 10 题</td><td class="right num">16</td><td class="right num"><b>≥ 11</b>（对 7 题）</td><td class="sub">全对才得分（保守算）。师德、法规、教学方法这类“逐项对应”的题，错了必看小卡</td></tr>
        <tr><td>案例不定项 8 题</td><td class="right num">16</td><td class="right num"><b>≥ 13</b>（对 6–7 题）</td><td class="sub">学习动机、班级管理、伤害事故是主力。巩固周每天一组“案例分析专项”</td></tr></table>
      <p class="sub" style="margin:8px 0 0">现在的预测分数：<b>${(stats.score * 100).toFixed(0)}</b>（按每个考点的掌握度和分值估算，做题越多越准）。时政每场约 5 分，复现率低，按 3 分预期，不要把希望押在它上面。</p></div>`;
  }
  routes.course = function () {
    const st = S(); const s = st.settings;
    let h = `<h1>网课课程表</h1>`;
    if (!E.courseList().length) { $('#view').innerHTML = h + '<div class="card">没有课程数据。</div>'; return; }
    const cp = E.coursePlan();
    if (!cp) { $('#view').innerHTML = h + `<div class="card">${s.course === false ? '课程表已在设置里关闭。' : '请先在设置里填写考试日期。'}</div>`; return; }
    const avail = cp.days.reduce((a, d) => a + d.budget, 0);
    h += `<p class="sub">共 ${cp.total} 节：教育学 23 讲、法律 12 讲、教心 16 讲${s.psyVideo ? '' : '（视频待上传）'}，加上网课没讲到的 4 个考点自学块，以及每科最后一块“网课没讲到的真题”（课件里找不到对应讲解的题，学完这一科再刷，不会提前出现在讲次里）。${s.courseOrder === 'value' ? '<b>按“分值 × 复现率 ÷ 时长”排</b>，最值钱的先学，留出最多轮复习。' : s.courseOrder === 'block' ? '<b>按板块清</b>：先把教育学第 1～23 讲（含课堂管理）连同每讲的全部真题清完，再清教心第 1～16 讲和网课没讲到的教心考点（气质性格、创造性），最后清法律第 1～12 讲（法律偏记忆，离考试近记得牢）；时政放在最后一天。每节课看得多细仍按分值定。' : '<b>三科交替</b>：每科从第 1 讲往后看，三科交替推进、差不多同时学完；网课没讲到的教心考点（气质性格、创造性）接在教心第 16 讲后面。每节课看得多细仍按分值定。'}考前 7 天不再学新课。</p>
      <div class="card"><div class="row between"><h2>进度</h2><span class="sub">已学 ${cp.done}/${cp.total}</span></div>${bar(cp.done / cp.total, 'cover')}
        <div class="row" style="margin-top:10px;gap:14px;flex-wrap:wrap">
          <label class="sub row" style="gap:4px">工作日每天可用<input type="number" id="c-wd" min="60" max="900" step="10" value="${s.minWd}" style="width:76px">分钟</label>
          <label class="sub row" style="gap:4px">周末<input type="number" id="c-we" min="60" max="900" step="10" value="${s.minWe}" style="width:76px">分钟</label>
          <label class="sub row" style="gap:4px"><input type="checkbox" id="c-psy" ${s.psyVideo ? 'checked' : ''}>教心视频已上传</label>
          <label class="sub row" style="gap:4px">顺序<select id="c-order" class="sm-sel"><option value="block" ${s.courseOrder === 'block' ? 'selected' : ''}>按板块：教育学 → 教心 → 法律</option><option value="video" ${s.courseOrder === 'video' ? 'selected' : ''}>三科交替</option><option value="value" ${s.courseOrder === 'value' ? 'selected' : ''}>按分值（最值钱的先学）</option></select></label></div>
        <p class="sub" style="margin:8px 0 0">每讲对应的全部真题都要做（共 ${E.courseList().reduce((a, c) => a + E.courseQs(c).length, 0)} 道，每道题都归到了它所属的那一讲）。每天 ${Math.round(E.COURSE_SHARE * 100)}% 的时间给“看课 + 刷本讲真题”，其余留给错题滚动和到期复习（模考日只留 ${Math.round(E.COURSE_SHARE_MOCK * 100)}%）。剩下的课和题约需 <b>${Math.round(cp.need / 60)} 小时</b>，学新课的 ${cp.days.length} 天里可用约 <b>${Math.round(avail / 60)} 小时</b>。</p>
        ${cp.compressed.size ? `<div class="notice" style="margin-top:8px">时间不够，已把 ${cp.compressed.size} 节不太值钱的课自动降了一档（标着“已压缩”）。多挤出时间、调高上面的分钟数，就会自动恢复。</div>` : ''}
        ${cp.left.length ? `<div class="notice" style="margin-top:8px;border-color:var(--bad)">压缩后仍有 ${cp.left.length} 节排不进考前 7 天之前：${cp.left.map(c => esc(c.title)).join('、')}。要么增加每天的时间，要么接受这些只刷题不看课。</div>` : ''}
      </div>
      <div class="card"><h2>每天怎么学</h2><ol class="sub" style="margin:0;padding-left:20px;line-height:1.9">
        <li><b>看课 / 自学</b>：照下面的日程。“精看”1.5 倍速，课上的题暂停自己做；“快看”2 倍速；“先测后看”先刷本节真题，正确率 ≥85% 就只读背书版。</li>
        <li><b>刷本节真题</b>：看完马上点“刷本节真题”，把这一讲对应的历年真题<b>全部</b>做完（按“每组题数”分批，可以分几次）。先上各题组的代表题，再上同组的其他问法。错了看推送的小卡。</li>
        <li><b>今日学习</b>（首页）：前几天错的题 + 到期复习 + 已打勾学完的讲次里还没刷完的题（没学的讲次不出题）。今天做错的题今天不再重复，<b>明天起</b>才滚动。这一步每天都不能断，它决定你考场上还记不记得。</li></ol></div>`;
    h += filesCardHtml();
    h += courseTargetHtml();
    for (const day of cp.days) {
      if (!day.items.length && day.off > 0) continue;
      const isToday = day.off === 0;
      const items = isToday ? cp.doneToday.concat(day.items) : day.items;
      h += `<div class="card${isToday ? ' today' : ''}"><div class="row between"><h2>${day.date.slice(5)} ${wdOf(day.date)}${isToday ? ' · 今天' : ''}${day.mock ? ' <span class="badge acc">模考日</span>' : ''}</h2><span class="sub">看课 + 刷题约 ${Math.round(day.used)} 分钟 / 计划 ${day.budget}</span></div>
        ${items.length ? items.map(c => courseItemHtml(c, cp)).join('') : '<div class="muted">今天的课都学完了 ✓</div>'}</div>`;
    }
    if (cp.left.length) h += `<div class="card"><h2>排不下的课</h2>${cp.left.map(c => courseItemHtml(c, cp)).join('')}</div>`;
    const done = E.courseList().filter(c => st.course[c.id] && st.course[c.id].done && st.course[c.id].done !== E.today());
    if (done.length) h += `<details class="card"><summary><b>已学完 ${done.length} 节</b> <span class="sub">点开可以再刷题</span></summary>${done.map(c => courseItemHtml(c, cp, { brief: true })).join('')}</details>`;
    $('#view').innerHTML = h;
    const bindN = (id, key) => $('#' + id).addEventListener('change', e => { s[key] = Math.max(60, Math.min(900, +e.target.value || 240)); st.sprintDay = st.sprintDay && st.sprintDay.date === E.today() ? st.sprintDay : null; Store.save(); E.touch(); routes.course(); });
    bindN('c-wd', 'minWd'); bindN('c-we', 'minWe');
    $('#c-psy').addEventListener('change', e => { s.psyVideo = e.target.checked; Store.save(); E.touch(); routes.course(); });
    const onPick = async e => {
      const fl = e.target.files; if (!fl || !fl.length) return;
      App.toast('正在导入课件…', 60000);
      try {
        const r = await Files.import(fl, (d, t) => App.toast(`正在导入课件 ${d}/${t}…`, 60000));
        App.toast(`已导入 ${r.added} 个课件${r.skipped ? `，跳过 ${r.skipped} 个认不出讲次的文件` : ''}`, 4000);
      } catch (err) { alert('导入失败：' + (err && err.message || err) + '。可能是设备存储空间不够，可以只导入背书版和答案版。'); }
      routes.course();
    };
    $('#pdf-files') && $('#pdf-files').addEventListener('change', onPick);
    $('#pdf-dir') && $('#pdf-dir').addEventListener('change', onPick);
    $('#c-order').addEventListener('change', e => { s.courseOrder = e.target.value; Store.save(); E.touch(); routes.course(); });
  };
  function homeCourseHtml() {
    const cp = E.coursePlan(); if (!cp) return '';
    const d0 = cp.days[0];
    const items = cp.doneToday.concat(d0.items);
    if (!items.length) return '';
    const left = d0.items.length;
    return `<div class="card"><div class="row between"><h2>今日网课 <span class="sub">${left ? `还剩 ${left} 节 · 看课和刷题约 ${d0.items.reduce((a, c) => a + E.courseMins(c, E.courseMode(c, cp)) + E.courseQuizMins(c), 0)} 分钟` : '已学完 ✓'}</span></h2><a class="sub" href="#/course">完整课程表 →</a></div>
      ${items.map(c => courseItemHtml(c, cp, { brief: true })).join('')}
      <p class="sub" style="margin:6px 0 0">看完一节就点“刷本节真题”，学完把左边的勾打上。下面的“今日学习”只出打了勾的讲次里的题，不会出还没学到的知识点。</p></div>`;
  }

  /* ================= 冲刺计划与真题分析 ================= */
  routes.plan = function () {
    const sp = E.sprint();
    const stats = E.allStats(true);
    const typeName = { learn: '学习', mock: '模考', consolidate: '巩固', final: '回顾' };
    const typeCls = { learn: 'brand', mock: 'acc', consolidate: 'warn', final: 'ok' };
    const cp = E.coursePlan(); let cpd = null;
    if (cp) { cpd = {}; cp.days.forEach(d => { cpd[d.date] = (d.off === 0 ? cp.doneToday : []).concat(d.items); }); }
    let h = `<h1>冲刺计划</h1>`; const mp = E.mockPapers();
    if (cp) h += `<div class="banner info" style="font-size:14px">新题已经跟网课课程表对齐：哪天上哪一讲，那天就做这一讲对应的全部真题（共 ${sp ? sp.total : ''} 道，每道题都归到了某一讲）。<a href="#/course">看课程表 →</a></div>`;
    if (!sp) { $('#view').innerHTML = h + '<div class="card">请先在设置中填写考试日期。</div>'; return; }
    if (E.bank.source === 'sample') h += `<div class="banner">冲刺计划基于四川真题库生成，请先导入真题库。<button class="btn sm pri" data-act="fetch-bank">一键获取</button></div>`;
    h += `<div class="card"><h2>思路</h2><div class="sub">
      <p style="margin-top:0">近 4 年（${E.bank.exams.filter(e => e.year >= E.maxYear - 3).length} 场）的四川统考里，<b>${pct(E.repeatRate)}</b> 的题所属的题组在更早的考试中出现过。也就是说，<b>把历年真题的每个题组吃透，就能覆盖约 7 成考题</b>。剩下约 3 成是新题，要靠考点理解和临场判断。</p>
      ${sp.unit === 'q' ? `<p>所以计划是：跟着网课，在 ${sp.days.filter(x => x.type === 'learn').length} 个学习日里把 ${sp.total} 道四川统考真题全部做一遍——每道题都按课件内容归到了它所属的那一讲，上完哪一讲就做那一讲的全部真题。之后每天按遗忘曲线复习；做错的题当天不再重复，从第二天起滚动，在不同的日子里连续答对才算攻克。考前第 7 天起停止学新课，安排 4 套限时模考，并把错题清零。</p>`
      : `<p>所以计划是：先在 ${sp.days.filter(x => x.type === 'learn').length} 个学习日里把 ${sp.total} 个题组的代表题各学一遍。分值最大、最容易错的“主攻”考点排在最前面，这样它们有最多轮复习。之后每天按遗忘曲线复习，做错的题从第二天起滚动，主攻考点的高频题组还会追加同组变式题。考前第 7 天起停止学新题组，安排 4 套限时模考，并把错题清零。</p>`}
      <p style="margin-bottom:0">分值按 2025 年起的结构估算：判断 30×0.6、单选 50×1、多选 10×1.6、案例不定项 8×2。多选和不定项是否给少选分，公告没有写明，这里按全对才得分保守计算。</p></div></div>`;
    h += `<div class="card"><div class="row between"><h2>日历</h2><span class="sub">每天根据实际进度自动重排</span></div><table class="t">
      <tr><th>日期</th><th>类型</th>${cpd ? '<th>网课</th>' : ''}<th>${sp.unit === 'q' ? '新题（按考点）' : '新题组'}</th><th class="right">${sp.unit === 'q' ? '题数' : '个数'}</th></tr>
      ${sp.days.map((x, i) => `<tr${i === 0 ? ' style="background:var(--brand2)"' : ''}><td class="num" style="white-space:nowrap">${x.date.slice(5)}${i === 0 ? ' 今天' : ''}</td><td><span class="badge ${typeCls[x.type]}">${typeName[x.type]}</span></td>${cpd ? `<td class="sub">${(cpd[x.date] || []).map(c => `<a href="#/course">${esc(c.sub === '自学' ? '自学·' + c.title : c.sub + c.n + ' ' + c.title)}</a>`).join('<br>')}</td>` : ''}
        <td>${x.type === 'learn' ? x.items.sort((a, b) => b.n - a.n).map(it => `<a href="${kpLink(it.k.key)}">${esc(it.k.kp)}</a><span class="sub">×${it.n}</span>`).join('、') : x.type === 'mock' ? (mp[x.date] ? `<b>全真模拟</b>：${esc((E.bank.exams.find(e => e.id === mp[x.date]) || {}).label || mp[x.date])}` : '限时智能模考 + 清理错题') : x.type === 'consolidate' ? '错题清零 · 二刷高频题组 · 案例分析专项' : '只看要点卡和到期复习'}</td>
        <td class="right num">${x.groups.length || ''}</td></tr>`).join('')}
    </table></div>`;

    h += `<div class="card"><h2>考点分档 <span class="sub">由近年四川真题算出</span></h2>
      <p class="sub">每场分值：近 4 年平均每场在该考点拿到的分。复现率：近年考题所属题组在更早考试中出现过的比例（越高，刷真题越管用）。难题占比：多选和案例不定项的比例（全对才得分，容易丢分）。题组：2018 年以来该考点的题组数（学习工作量）。</p>`;
    for (const t of ['A', 'S', 'B', 'C', 'D']) {
      const ks = E.kps.filter(k => k.tier === t).sort((a, b) => b.ppe - a.ppe);
      if (!ks.length) continue;
      const sum = ks.reduce((a, k) => a + k.ppe, 0);
      h += `<h3 style="margin-top:16px">${tierBadge({ tier: t })} <span class="sub">每场合计约 ${sum.toFixed(1)} 分</span></h3><p class="sub" style="margin:0 0 6px">${E.TIERS[t].desc}</p>
        <table class="t"><tr><th>考点</th><th class="right">每场分值</th><th class="right">复现率</th><th class="right">难题占比</th><th class="right">题组</th><th class="right">掌握度</th></tr>
        ${ks.map(k => `<tr><td><a href="${kpLink(k.key)}">${esc(k.kp)}</a></td><td class="right num">${k.ppe.toFixed(1)}</td><td class="right num">${pct(k.rep)}</td><td class="right num">${pct(k.hard)}</td><td class="right num">${k.stock}</td><td class="right num">${pct(stats.kp[k.key].mastery)}</td></tr>`).join('')}</table>`;
    }
    h += `</div>`;
    $('#view').innerHTML = h;
  };

  /* ================= 考点 ================= */
  routes.learn = function () {
    const stats = E.allStats(true);
    let h = `<h1>考点地图</h1><p class="sub">只含四川全省统考真题。分档说明见“冲刺”页。按近年考频排序。掌握度 = 该考点每道题的预计答对概率平均值（做过的题用记忆模型估计，没做过的用你在该考点的首答正确率估计）。</p>`;
    for (const m of E.modules) {
      let ms = 0, mw = 0; for (const k of m.kps) { ms += k.w * stats.kp[k.key].mastery; mw += k.w; }
      h += `<div class="card"><div class="row between"><h2>${esc(m.name)}</h2><span class="sub">考频占比 ${pct(m.w)} · 掌握度 ${pct(mw ? ms / mw : 0)}</span></div>`;
      for (const k of m.kps) {
        const s = stats.kp[k.key];
        const read = S().kpRead[k.key];
        h += `<div class="kp-row" data-href="${kpLink(k.key)}"><div><div class="nm">${esc(k.kp)} ${tierBadge(k)} ${read ? '' : (window.KNOWLEDGE[k.key] ? '<span class="badge">未看要点</span>' : '')}</div><div class="meta">${k.n} 题 · ${k.exams}/${E.examCount} 场考过 · 每场约 ${(k.ppe || 0).toFixed(1)} 分 · 复现 ${pct(k.rep)} · 已学 ${pct(s.cover)}${s.errs ? ` · <span style="color:var(--bad)">错题 ${s.errs}</span>` : ''}</div></div>${bar(s.mastery)}<div class="pct">${pct(s.mastery)}</div></div>`;
      }
      h += '</div>';
    }
    $('#view').innerHTML = h;
  };

  routes.kp = function (key) {
    const k = E.kpMap[key];
    if (!k) { $('#view').innerHTML = '<div class="card">未找到该考点。<a href="#/learn">返回</a></div>'; return; }
    const s = E.kpStat(key);
    S().kpRead[key] = S().kpRead[key] || Date.now(); Store.save();
    const groups = {};
    for (const q of E.byKp[key]) (groups[q.group] = groups[q.group] || []).push(q);
    const gl = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
    const newN = E.kpList(key, 'new').length, weakN = E.kpList(key, 'weak').length;
    // 四川真题里这个考点具体考过哪些概念（2018 年以来）
    const cc = {};
    for (const q of E.byKp[key]) if (q.concept && q.year >= 2018) { const c = cc[q.concept] = cc[q.concept] || { n: 0, ys: new Set() }; c.n++; c.ys.add(q.year); }
    const concepts = Object.entries(cc).sort((a, b) => b[1].n - a[1].n).slice(0, 24);
    let h = `<div class="sub"><a href="#/learn">考点</a> / ${esc(k.module)} · ${esc(SYLLABUS[k.module] || '')}</div><h1>${esc(k.kp)} ${tierBadge(k)}</h1>
      <div class="grid g4" style="margin-bottom:14px">
        <div class="stat"><div class="v">${pct(s.mastery)}</div><div class="k">掌握度</div></div>
        <div class="stat"><div class="v">${(k.ppe || 0).toFixed(1)}<span class="sub"> 分</span></div><div class="k">近年每场分值</div></div>
        <div class="stat"><div class="v">${pct(k.rep)}</div><div class="k">真题复现率</div></div>
        <div class="stat"><div class="v">${s.seen}<span class="sub">/${s.n}</span></div><div class="k">已学题目 · 错题 ${s.errs}</div></div></div>
      <div class="banner info" style="font-size:14px"><b>${E.TIERS[k.tier] ? E.TIERS[k.tier].name : ''}：</b>${E.TIERS[k.tier] ? esc(E.TIERS[k.tier].desc) : ''}${k.hard >= 0.3 ? ` 本考点 ${pct(k.hard)} 是多选或案例不定项，务必做“案例分析专项”。` : ''}</div>
      ${concepts.length ? `<div class="card"><div class="row between"><h2>四川真题考过什么</h2><span class="sub">2018 年以来，按出现次数排序，点击可搜索原题</span></div><div class="chips">${concepts.map(([c, v]) => `<span class="chip" data-href="#/search/${encodeURIComponent(c)}">${esc(c)} <b>${v.n}</b><span class="sub"> · ${[...v.ys].sort().slice(-1)[0]}</span></span>`).join('')}</div></div>` : ''}
      <div class="card"><div class="row between"><h2>本考点知识导图</h2><a class="sub" href="#/map">看全部导图 →</a></div><div id="kp-mm">${mmKpHtml(key)}</div></div>
      <div class="card"><div class="row between"><h2>知识点小卡 <span class="sub">${((window.CARDS || {})[key] || []).length} 张</span></h2><label class="sub row" style="gap:4px"><input type="checkbox" data-act="kc-recall" ${S().settings.recall ? 'checked' : ''}>回忆模式（先遮住，想一想再看）</label></div>
        <p class="sub" style="margin-top:0">圆点颜色是这张卡对应真题的掌握情况。口径与四川真题解析一致；有出入时以真题解析为准。</p>
        <div id="kp-cards">${kpCardsHtml(key, S().settings.recall)}</div></div>
      <div class="card"><h2>练习</h2><div class="row">
        <button class="btn pri" data-act="kp-practice" data-k="${esc(key)}" data-m="new" ${newN ? '' : 'disabled'}>练新题（${newN}）</button>
        <button class="btn" data-act="kp-practice" data-k="${esc(key)}" data-m="weak" ${weakN ? '' : 'disabled'}>巩固已学（${weakN}）</button>
        <button class="btn" data-act="kp-practice" data-k="${esc(key)}" data-m="all">按题组全刷（${E.kpList(key, 'all').length}）</button></div>
        <p class="sub" style="margin-bottom:0">“练新题”按题组规模排序：反复考的题组排在前面，每组先做一道代表题。</p></div>
      <div class="card"><h2>同类题组 <span class="sub">${gl.length} 组</span></h2>
      ${gl.slice(0, 60).map(([g, list]) => `<div class="list-q" data-href="#/group/${encodeURIComponent(g)}"><div class="row between"><span>${esc(E.groupName[g] || list[0].concept || list[0].stem.slice(0, 24))}</span><span class="sub">${list.length} 题 · ${[...new Set(list.map(q => q.year))].length} 个年份</span></div></div>`).join('')}
      </div>`;
    $('#view').innerHTML = h;
  };

  routes.group = function (gid) {
    const ids = E.byGroup[gid] || [];
    const list = ids.map(id => E.byId[id]).filter(Boolean).sort((a, b) => b.year - a.year);
    if (!list.length) { $('#view').innerHTML = '<div class="card">题组为空。</div>'; return; }
    const key = E.kpKey(list[0]);
    let h = `<div class="sub"><a href="${kpLink(key)}">${esc(list[0].kp)}</a> / 题组</div><h1>${esc(E.groupName[gid] || '同类题组')}</h1>
      <p class="sub">同一考点在不同年份的考法。对比着看，找出不变的核心与变化的问法。</p>
      <div class="row" style="margin-bottom:14px"><button class="btn pri" data-act="group-practice" data-g="${esc(gid)}">把这组题做一遍</button></div>`;
    for (const q of list) h += `<div class="card">${qStatic(q, true)}</div>`;
    $('#view').innerHTML = h;
  };

  function qStatic(q, showAns) {
    let h = `<div class="q-top">${qBadges(q)}</div>${q.broken ? `<div class="notice" style="border-color:var(--bad)">⚠ 这道题的数据有缺陷，已从刷题、复习和模考中去掉：${esc(q.broken)}</div>` : ''}`;
    if (q.mat && E.bank.materials[q.mat]) h += `<div class="mat">${esc(E.bank.materials[q.mat])}</div>`;
    h += `<div class="stem" style="font-size:15px">${esc(q.stem)}</div><div class="opts">`;
    q.options.forEach((o, i) => { const right = showAns && q.answer && q.answer.includes(L[i]); h += `<div class="opt ${right ? 'right' : ''}" style="cursor:default"><span class="L">${L[i]}</span><span>${esc(o)}</span></div>`; });
    h += '</div>';
    if (showAns) h += `<details style="margin-top:10px"><summary class="sub" style="cursor:pointer">答案 ${esc(q.answer || '（主观题）')} · 查看解析</summary><div class="expl">${esc(q.expl || '暂无解析')}</div></details>`;
    return h;
  }

  /* ================= 做题会话 ================= */
  let session = null;
  App.session = () => session;

  function startSession(opts) {
    closeModal();
    const list = (opts.list || []).filter(Boolean);
    if (!list.length) { App.toast('没有可练习的题目'); return; }
    session = {
      title: opts.title, kind: opts.kind || 'practice', mode: opts.mode || 'practice',
      queue: list.map(q => q.id), rest: (opts.rest || []).map(q => q.id), i: 0,
      ans: {}, tags: {}, requeued: {}, results: [], start: Date.now(), qStart: Date.now(),
      timeLimit: opts.timeLimit || 0, examId: opts.examId || null, courseId: opts.courseId || null, done: false, submitted: false,
      counts: { newErr: 0, done: 0, progress: 0 }
    };
    if (session.mode === 'exam') session.deadline = Date.now() + session.timeLimit * 60000;
    session.queue.forEach((id, i) => { if (E.variantSet.has(id) && session.kind === 'today') session.tags[i] = '变式巩固'; });
    go('#/quiz');
  }
  App.startSession = startSession;

  routes.final = () => { $('#view').innerHTML = Final.html(); };

  routes.quiz = function () {
    if (!session) { go('#/home'); return; }
    if (session.mode === 'exam') return renderExam();
    renderPractice();
  };

  function curQ() { return E.byId[session.queue[session.i]]; }

  function renderPractice() {
    const q = curQ();
    if (!q) return finishSession();
    const a = session.ans[q.id + '#' + session.i] || (session.ans[q.id + '#' + session.i] = { picked: [], state: 'ask' });
    const total = session.queue.length;
    const tag = session.tags[session.i];
    const key = E.kpKey(q);
    const unread = S().settings.learnFirst && !S().kpRead[key] && window.KNOWLEDGE[key] && !S().cards[q.id];
    const multi = E.isMulti(q);
    let h = `<div class="row between" style="margin-bottom:6px"><b>${esc(session.title)}</b><span class="row"><span class="sub num">${session.i + 1} / ${total}</span><button class="btn sm ghost" data-act="quit">结束</button></span></div>
      <div class="q-prog"><i style="width:${(session.i / total * 100).toFixed(1)}%"></i></div>
      <div class="card">
      <div class="q-top">${qBadges(q)}${session.kind === 'today' && E.todayStage[q.id] ? `<span class="badge brand">${E.todayStage[q.id]}</span>` : ''}${tag ? `<span class="badge acc">${esc(tag)}</span>` : ''}${S().err[q.id] && !S().err[q.id].done ? `<span class="badge bad">错题 ×${S().err[q.id].n || 0}</span>` : ''}
        <span style="margin-left:auto"><button class="btn sm ghost" data-act="fav" data-q="${q.id}">${S().fav[q.id] ? '★ 已收藏' : '☆ 收藏'}</button></span></div>`;
    if (q.mat && E.bank.materials[q.mat]) h += `<div class="mat">${esc(E.bank.materials[q.mat])}</div>`;
    h += `<div class="stem">${esc(q.stem)}</div>`;
    if (!E.answerable(q)) {
      h += a.state === 'ask' ? `<div class="q-actions"><button class="btn pri" data-act="reveal">查看参考答案</button></div>` :
        `<div class="fb"><div class="expl">${esc(q.expl || '暂无参考答案')}</div>${a.state === 'self' ? `<div class="q-actions"><span class="sub">对照参考答案，你能答出要点吗？</span><button class="btn" data-act="self" data-v="1">能答出</button><button class="btn" data-act="self" data-v="0">答不全</button></div>` : ''}</div>`;
    } else {
      h += `<div class="opts">`;
      q.options.forEach((o, i) => {
        const ch = L[i]; let cls = '';
        if (a.state === 'ask') { if (a.picked.includes(ch)) cls = 'sel'; }
        else {
          const inAns = q.answer.includes(ch), picked = a.picked.includes(ch);
          cls = inAns && picked ? 'right' : (!inAns && picked ? 'wrong' : (inAns ? 'right miss' : ''));
        }
        h += `<button class="opt ${cls}" data-act="pick" data-c="${ch}" ${a.state === 'ask' ? '' : 'disabled'}><span class="L">${ch}</span><span>${esc(o)}</span></button>`;
      });
      h += '</div>';
      if (a.state === 'ask') {
        h += `<div class="q-actions"><button class="btn pri" data-act="submit" ${a.picked.length ? '' : 'disabled'}>确定 <span class="kbd">Enter</span></button>
          <button class="btn" data-act="submit-unsure" ${a.picked.length ? '' : 'disabled'} title="答对也会进入错题池复查">不确定，提交 <span class="kbd">?</span></button>
          <span class="sub">${multi ? '多选/不定项：可选多个' : q.qtype === '判断' ? '按 A/B 或 1/2 选择' : '按 A–D 或 1–4 选择'}</span></div>`;
      }
    }
    if (a.state === 'fb') {
      const r = a.res;
      const v = r.ok ? (a.unsure ? '答对了（但你标了不确定，已加入错题池复查）' : '答对了') : (r.partial ? '少选了' : '答错了');
      h += `<div class="fb ${r.ok ? 'ok' : 'bad'}"><div class="verdict ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : '✗'} ${v}　<span class="sub">正确答案 ${esc(q.answer)}${a.picked.length ? '，你选 ' + esc(a.picked.slice().sort().join('')) : ''}</span></div>
        <div class="expl">${esc(q.expl || '暂无解析')}</div>`;
      if (!r.ok || a.unsure) {
        const e = S().err[q.id];
        h += `<div class="sub" style="margin-top:10px">错因（可多选，便于之后按错因复盘）：</div><div class="chips">${CAUSES.map(c => `<span class="chip ${e && e.causes[c] ? 'on' : ''}" data-act="cause" data-c="${c}">${c}</span>`).join('')}</div>`;
      }
      if (a.notice) h += `<div class="notice">${esc(a.notice)}</div>`;
      const cs = E.cardsFor(q, 2);
      if (cs.length) {
        const wrongish = !r.ok || a.unsure;
        h += `<div class="kc-feed"><div class="sub" style="margin:12px 0 6px">📌 这道题考的知识点${wrongish ? '（先看懂这张卡，再点下一题）' : ''}</div>${cardHtml(cs[0], { stat: false })}${cs[1] ? `<details style="margin-top:6px"><summary class="sub" style="cursor:pointer">相关：${esc(cs[1].t)}</summary>${cardHtml(cs[1])}</details>` : ''}<a class="sub" href="${kpLink(key)}">看「${esc(q.kp)}」全部小卡 →</a></div>`;
      } else h += `<details style="margin-top:10px"><summary class="sub" style="cursor:pointer">考点要点：${esc(q.kp)}</summary>${noteHtml(key)}</details>`;
      h += `<div class="q-actions"><button class="btn pri" data-act="next">下一题 <span class="kbd">Enter</span></button>${q.group && (E.byGroup[q.group] || []).length > 1 ? `<a class="btn ghost" href="#/group/${encodeURIComponent(q.group)}" target="_self">看同类题组（${E.byGroup[q.group].length}）</a>` : ''}</div></div>`;
    }
    h += '</div>';
    h += `<p class="sub">快捷键：A–E / 1–5 选择 · Enter 提交/下一题 · ? 不确定提交</p>`;
    $('#view').innerHTML = h;
    if (a.state === 'ask' && !a.t0) a.t0 = Date.now();
  }

  function submitPractice(unsure) {
    const q = curQ(); const a = session.ans[q.id + '#' + session.i];
    if (!a || a.state !== 'ask' || !a.picked.length) return;
    const ms = Date.now() - (a.t0 || Date.now());
    const r = E.grade(q, a.picked);
    a.res = r; a.unsure = !!unsure; a.state = 'fb';
    const rec = E.record(q, { ok: r.ok, unsure: !!unsure, partial: r.partial }, ms, session.kind);
    session.results.push({ id: q.id, ok: r.ok && !unsure, rawOk: r.ok, tag: session.tags[session.i] || '' });
    if (rec.errChange === 'new' || rec.errChange === 'back') session.counts.newErr++;
    if (rec.errChange === 'done') { session.counts.done++; a.notice = '🎉 这道错题已在不同的日子里连续答对 ' + S().settings.graduate + ' 次，攻克！'; }
    if (rec.errChange === 'progress') { session.counts.progress++; a.notice = `错题攻克进度 ${rec.err.clear}/${S().settings.graduate}（需在不同的日子答对）`; }
    if (!r.ok || unsure) scheduleRetry(q, !r.ok);
    renderPractice();
  }

  function scheduleRetry(q, wrong) {
    const set = S().settings;
    const notes = [];
    // 变式检验：同题组另一道题，紧接着出现
    if (wrong && set.variant && !session.tags[session.i]?.startsWith('变式')) {
      const exclude = new Set(session.queue);
      const v = E.variantFor(q, exclude);
      if (v) { session.queue.splice(session.i + 1, 0, v.id); shiftTags(session.i + 1); session.tags[session.i + 1] = '变式检验'; notes.push('下一题是同类变式题，检验是否真正理解'); }
    }
    // 原题当天不再出现（刚看过答案，再做只是在背答案），从明天开始滚动
    notes.push('本题明天起进入错题滚动，今天不再重复');
    const a = session.ans[q.id + '#' + session.i];
    if (notes.length) a.notice = (a.notice ? a.notice + '；' : '') + notes.join('；');
  }
  function shiftTags(from) {
    const nt = {}; for (const k in session.tags) { const i = +k; nt[i >= from ? i + 1 : i] = session.tags[k]; } session.tags = nt;
    const na = {};
    for (const k in session.ans) { const [id, idx] = k.split('#'); const i = +idx; na[id + '#' + (i >= from ? i + 1 : i)] = session.ans[k]; }
    session.ans = na;
  }

  function nextQ() {
    session.i++;
    if (session.i >= session.queue.length) return finishSession();
    renderPractice(); window.scrollTo(0, 0);
  }

  function finishSession() {
    session.done = true; session.end = Date.now();
    if (window.Sync) Sync.flush(); // 做完一组马上同步
    go('#/result');
  }

  routes.result = function () {
    if (!session) { go('#/home'); return; }
    const r = session.results;
    const first = {}; for (const x of r) if (!(x.id in first) && x.tag !== '回炉') first[x.id] = x;
    const firstList = Object.values(first);
    const okN = firstList.filter(x => x.ok).length;
    const wrongIds = [...new Set(r.filter(x => !x.rawOk).map(x => x.id))];
    const stillWrong = wrongIds.filter(id => { const last = r.filter(x => x.id === id).pop(); return !last.rawOk; });
    const mins = Math.round(((session.end || Date.now()) - session.start) / 60000);
    const byKp = {};
    for (const x of firstList) { const q = E.byId[x.id]; const k = E.kpKey(q); (byKp[k] = byKp[k] || { n: 0, ok: 0, kp: q.kp }).n++; if (x.ok) byKp[k].ok++; }
    let h = `<h1>${esc(session.title)} · 完成</h1>
      <div class="grid g4" style="margin-bottom:14px">
        <div class="stat"><div class="v">${firstList.length ? pct(okN / firstList.length) : '—'}</div><div class="k">首答正确率（${okN}/${firstList.length}）</div></div>
        <div class="stat"><div class="v">${mins}<span class="sub"> 分钟</span></div><div class="k">用时</div></div>
        <div class="stat"><div class="v">${session.counts.newErr}</div><div class="k">新进错题池</div></div>
        <div class="stat"><div class="v">${session.counts.done}</div><div class="k">本次攻克错题</div></div></div>`;
    const cc = session.courseId && E.courseById(session.courseId);
    if (cc && firstList.length && !(session.rest && session.rest.length)) {
      const acc = okN / firstList.length; const cs = E.courseSt()[cc.id] || {};
      const mode = E.courseMode(cc, E.coursePlan());
      let tip;
      if (cc.sub === '自学') tip = acc >= 0.85 ? '这个考点掌握得不错，标记学完，后面交给复习。' : '错的题回去看一遍推送的小卡，明天“今日学习”会再出现。';
      else if (acc >= 0.85) tip = mode === 'deep' ? '首答正确率很高。这节如果还没看，可以改成 2 倍速快看，只看错题对应的部分。' : '首答正确率 ≥85%：<b>这节可以不看视频</b>，读 15 分钟背书版就够了。';
      else if (acc >= 0.6) tip = '有一部分没掌握：看视频时重点看错题对应的部分（2 倍速即可），看完再点“复习本节真题”。';
      else tip = '正确率偏低，这节值得认真看：1.5 倍速，课上的题暂停自己做。';
      h += `<div class="card"><h2>${esc(cc.sub === '自学' ? '自学 · ' + cc.title : cc.sub + ' 第 ' + cc.n + ' 讲 · ' + cc.title)}</h2><p style="margin-top:0">${tip}</p>
        <div class="row">${cs.done ? '<span class="badge ok">已学完</span>' : `<button class="btn pri" data-act="course-done" data-id="${cc.id}" data-go="course">标记本节已学完</button>`}<a class="btn" href="#/course">回课程表</a></div></div>`;
    }
    h += '<div class="row" style="margin-bottom:14px">';
    if (session.rest && session.rest.length) h += `<button class="btn pri big" data-act="continue-rest">继续下一组（剩 ${session.rest.length} 题）</button>`;
    h += `<a class="btn" href="#/home">回首页</a></div>`;
    if (wrongIds.length) h += `<p class="sub" style="margin-top:-6px">本组做错 / 不确定的题已进错题池，<b>明天起</b>按滚动规则再出现（今天刚看过答案，马上重做只是在背答案）。</p>`;
    h += `<div class="card"><h2>本组各考点表现</h2><table class="t"><tr><th>考点</th><th class="right">首答正确</th></tr>${Object.entries(byKp).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).map(([k, v]) => `<tr><td><a href="${kpLink(k)}">${esc(v.kp)}</a></td><td class="right num">${v.ok}/${v.n}</td></tr>`).join('')}</table></div>`;
    if (wrongIds.length) h += `<div class="card"><h2>本组做错的题</h2>${wrongIds.map(id => listItem(E.byId[id])).join('')}</div>`;
    $('#view').innerHTML = h;
    session._stillWrong = stillWrong;
  };

  function listItem(q, extra) {
    return `<div class="list-q" data-act="show-q" data-q="${q.id}"><div class="row between"><span class="sub">${esc(q.kp)} · ${esc(q.qtype)} · ${q.year || ''}</span>${extra || ''}</div><div class="s">${esc(q.stem)}</div></div>`;
  }

  /* ---------- 限时模考 ---------- */
  let timerId = null;
  function renderExam() {
    const s = session;
    if (s.submitted) return renderExamReview();
    const q = curQ();
    const a = s.ans[q.id] || (s.ans[q.id] = { picked: [] });
    const answered = s.queue.filter(id => (s.ans[id] && s.ans[id].picked.length)).length;
    let h = `<div class="row between" style="margin-bottom:8px"><b>${esc(s.title)}</b><span class="row"><span class="badge warn num" id="timer"></span><button class="btn sm pri" data-act="exam-submit">交卷</button></span></div>
      <div class="q-prog"><i style="width:${(answered / s.queue.length * 100).toFixed(1)}%"></i></div>
      <div class="card"><div class="q-top"><b class="num">第 ${s.i + 1} 题</b><span class="badge">${esc(q.qtype)}</span></div>`;
    if (q.mat && E.bank.materials[q.mat]) h += `<div class="mat">${esc(E.bank.materials[q.mat])}</div>`;
    h += `<div class="stem">${esc(q.stem)}</div><div class="opts">`;
    q.options.forEach((o, i) => { const ch = L[i]; h += `<button class="opt ${a.picked.includes(ch) ? 'sel' : ''}" data-act="pick" data-c="${ch}"><span class="L">${ch}</span><span>${esc(o)}</span></button>`; });
    h += `</div><div class="q-actions"><button class="btn" data-act="exam-prev" ${s.i ? '' : 'disabled'}>上一题</button><button class="btn pri" data-act="exam-next">${s.i < s.queue.length - 1 ? '下一题' : '到答题卡'}</button>
      <label class="sub row" style="gap:4px"><input type="checkbox" data-act="exam-flag" ${a.unsure ? 'checked' : ''}> 不确定（交卷后计入错题池复查）</label></div></div>
      <div class="card"><div class="row between"><h3>答题卡</h3><span class="sub">已答 ${answered}/${s.queue.length}</span></div><div class="sheet">${s.queue.map((id, i) => `<button data-act="exam-jump" data-i="${i}" class="${s.ans[id] && s.ans[id].picked.length ? 'done' : ''} ${i === s.i ? 'cur' : ''}">${i + 1}</button>`).join('')}</div></div>`;
    $('#view').innerHTML = h;
    tickTimer();
    clearInterval(timerId); timerId = setInterval(tickTimer, 1000);
  }
  function tickTimer() {
    if (!session || session.mode !== 'exam' || session.submitted) { clearInterval(timerId); return; }
    const left = session.deadline - Date.now();
    const el = $('#timer');
    if (left <= 0) { clearInterval(timerId); App.toast('时间到，已自动交卷'); submitExam(); return; }
    if (el) { const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000); el.textContent = `剩余 ${m}:${String(s).padStart(2, '0')}`; }
  }
  function submitExam(force) {
    const s = session;
    const unanswered = s.queue.filter(id => !(s.ans[id] && s.ans[id].picked.length)).length;
    if (!force && unanswered && Date.now() < s.deadline && !confirm(`还有 ${unanswered} 题未作答，确定交卷？`)) return;
    clearInterval(timerId);
    s.submitted = true; s.done = true; s.end = Date.now();
    const per = (s.end - s.start) / s.queue.length;
    const byType = {}; let ok = 0;
    for (const id of s.queue) {
      const q = E.byId[id]; const a = s.ans[id] || { picked: [] };
      const r = a.picked.length ? E.grade(q, a.picked) : { ok: false };
      a.res = r;
      (byType[q.qtype] = byType[q.qtype] || { n: 0, ok: 0 }).n++;
      if (r.ok) { ok++; byType[q.qtype].ok++; }
      const rec = E.record(q, { ok: !!r.ok, unsure: !!a.unsure, partial: r.partial }, per, 'exam');
      if (rec.errChange === 'new' || rec.errChange === 'back') s.counts.newErr++;
      s.results.push({ id, ok: r.ok && !a.unsure, rawOk: !!r.ok });
    }
    const sc = E.scoreOf(s.queue.map(id => E.byId[id]), q => s.ans[q.id] && s.ans[q.id].res && s.ans[q.id].res.ok);
    s.score = sc;
    S().mocks.push({ t: s.end, title: s.title, examId: s.examId, n: s.queue.length, ok, byType, mins: Math.round((s.end - s.start) / 60000), pts: Math.round(sc.pct100 * 10) / 10 });
    Store.save(true);
    s.i = 0; render();
  }
  function renderExamReview() {
    const s = session;
    const ok = s.queue.filter(id => s.ans[id] && s.ans[id].res && s.ans[id].res.ok).length;
    const byType = {};
    for (const id of s.queue) { const q = E.byId[id]; (byType[q.qtype] = byType[q.qtype] || { n: 0, ok: 0 }).n++; if (s.ans[id] && s.ans[id].res && s.ans[id].res.ok) byType[q.qtype].ok++; }
    const filter = s.reviewFilter || 'wrong';
    let h = `<h1>${esc(s.title)} · 成绩</h1><div class="grid g4" style="margin-bottom:14px">
      <div class="stat"><div class="v">${s.score ? s.score.pct100.toFixed(1) : '—'}<span class="sub"> 分</span></div><div class="k">估分（百分制，按 2025 分值）</div></div>
      <div class="stat"><div class="v">${pct(ok / s.queue.length, 1)}</div><div class="k">正确率（${ok}/${s.queue.length}）· ${Math.round((s.end - s.start) / 60000)} 分钟</div></div>
      <div class="stat"><div class="v">${s.counts.newErr}</div><div class="k">进入错题池</div></div>
      <div class="stat"><div class="v">${pct(E.allStats(true).score)}</div><div class="k">当前预测得分率</div></div></div>
      <div class="card"><table class="t"><tr><th>题型</th><th class="right">正确</th><th class="right">正确率</th></tr>${Object.entries(byType).map(([t, v]) => `<tr><td>${esc(t)}</td><td class="right num">${v.ok}/${v.n}</td><td class="right num">${pct(v.ok / v.n)}</td></tr>`).join('')}</table>
      <p class="sub" style="margin-bottom:0">做错和标了“不确定”的题已自动进入错题池，<b>明天起</b>按滚动训练规则安排复习（今天看完解析就好，不用马上重做）。</p></div>
      <div class="row" style="margin-bottom:10px"><div class="tabs" style="margin:0">${[['wrong', '只看错题'], ['all', '全部']].map(([k, n]) => `<button class="${filter === k ? 'on' : ''}" data-act="review-filter" data-f="${k}">${n}</button>`).join('')}</div>
      <a class="btn" href="#/exams">返回</a></div>`;
    s.queue.forEach((id, i) => {
      const q = E.byId[id]; const a = s.ans[id] || { picked: [] }; const r = a.res || {};
      if (filter === 'wrong' && r.ok) return;
      h += `<div class="card"><div class="q-top"><b>第 ${i + 1} 题</b>${qBadges(q)}<span class="badge ${r.ok ? 'ok' : 'bad'}">${r.ok ? '正确' : a.picked.length ? '错误' : '未答'}</span></div>`;
      if (q.mat && E.bank.materials[q.mat]) h += `<div class="mat">${esc(E.bank.materials[q.mat])}</div>`;
      h += `<div class="stem" style="font-size:15px">${esc(q.stem)}</div><div class="opts">`;
      q.options.forEach((o, j) => { const ch = L[j]; const inA = q.answer.includes(ch), p = a.picked.includes(ch); h += `<div class="opt ${inA && p ? 'right' : !inA && p ? 'wrong' : inA ? 'right miss' : ''}"><span class="L">${ch}</span><span>${esc(o)}</span></div>`; });
      h += `</div><div class="expl sub" style="margin-top:8px">${esc(q.expl || '')}</div></div>`;
    });
    $('#view').innerHTML = h;
  }

  /* ================= 错题本 ================= */
  routes.errors = function (arg) {
    const st = S();
    const all = Object.keys(st.err).filter(id => E.byId[id]);
    const open = all.filter(id => !st.err[id].done);
    const done = all.filter(id => st.err[id].done);
    const due = E.errorList('due');
    const f = arg || 'open';
    const causeCount = {}; for (const id of open) for (const c in st.err[id].causes) causeCount[c] = (causeCount[c] || 0) + 1;
    let h = `<h1>错题滚动训练</h1>
      <div class="grid g3" style="margin-bottom:14px">
        <div class="stat"><div class="v">${due.length}</div><div class="k">今日到期</div></div>
        <div class="stat"><div class="v">${open.length}</div><div class="k">未攻克</div></div>
        <div class="stat"><div class="v">${done.length}</div><div class="k">已攻克</div></div></div>
      <div class="card"><div class="row"><button class="btn pri" data-act="err-train" data-f="due" ${due.length ? '' : 'disabled'}>滚动训练：今日到期（${due.length}）</button>
        <button class="btn" data-act="err-train" data-f="all" ${open.length ? '' : 'disabled'}>全部未攻克重练（${open.length}）</button></div>
        <p class="sub" style="margin-bottom:0">规则：做错（或蒙对）→ 看懂解析和小卡，${st.settings.variant ? '紧接着做一道同类变式题检验理解，' : ''}原题<b>当天不再重复</b> → 次日再现（每天凌晨 1:00 换日，0 点到 1 点做的题仍算前一天） → 按 FSRS 间隔拉长；在<b>不同的日子里连续答对 ${st.settings.graduate} 次</b>才移入“已攻克”，期间再错则清零重来。已攻克的题仍会按记忆曲线安排复习。</p></div>`;
    h += `<div class="tabs"><button class="${f === 'open' ? 'on' : ''}" data-href="#/errors/open">未攻克</button><button class="${f === 'done' ? 'on' : ''}" data-href="#/errors/done">已攻克</button>${Object.keys(causeCount).map(c => `<button class="${f === 'c:' + c ? 'on' : ''}" data-href="#/errors/${encodeURIComponent('c:' + c)}">${esc(c)} ${causeCount[c]}</button>`).join('')}</div>`;
    let ids = f === 'done' ? done : open;
    if (f.startsWith('c:')) { const c = f.slice(2); ids = open.filter(id => st.err[id].causes[c]); }
    if (f.startsWith('c:') && ids.length) h += `<div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="err-train" data-f="${esc(f)}">练这类错因（${ids.length}）</button></div>`;
    const groups = {};
    for (const id of ids) { const q = E.byId[id]; (groups[E.kpKey(q)] = groups[E.kpKey(q)] || []).push(q); }
    const entries = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
    if (!entries.length) h += `<div class="card muted">${f === 'done' ? '还没有攻克的错题。' : '这里还空着——做题时答错或标“不确定”的题会自动进来。'}</div>`;
    for (const [k, list] of entries) {
      h += `<div class="card"><div class="row between"><h3><a href="${kpLink(k)}">${esc(list[0].kp)}</a></h3><span class="row"><span class="sub">${list.length} 题</span>${f !== 'done' ? `<button class="btn sm" data-act="err-train" data-f="kp:${esc(k)}">练这个考点</button>` : ''}</span></div>`;
      for (const q of list) {
        const e = st.err[q.id]; const g = st.settings.graduate;
        const dots = `<span class="dots" title="攻克进度">${'●'.repeat(Math.min(e.clear, g))}<span class="o">${'●'.repeat(Math.max(0, g - e.clear))}</span></span>`;
        const c = st.cards[q.id];
        const dueTxt = c ? (c.due <= E.endOfToday() ? '<span class="badge bad">今日到期</span>' : `<span class="badge">${Math.ceil((c.due - Date.now()) / 86400000)} 天后</span>`) : '';
        h += listItem(q, `<span class="row" style="gap:6px">${Object.keys(e.causes).map(x => `<span class="badge warn">${esc(x)}</span>`).join('')}<span class="badge bad">错 ${e.n}</span>${e.done ? '<span class="badge ok">已攻克</span>' : dots + dueTxt}</span>`);
      }
      h += '</div>';
    }
    $('#view').innerHTML = h;
  };

  /* ================= 模考 ================= */
  routes.exams = function () {
    const st = S();
    const best = {};
    for (const m of st.mocks) if (m.examId) best[m.examId] = Math.max(best[m.examId] || 0, m.ok / m.n);
    let h = `<h1>真题与模考</h1>
      <div class="grid g2 stack">
        <div class="card"><h2>智能模考</h2><p class="sub">按 2025 年起的题型结构（判断 30 + 单选 50 + 多选 10 + 不定项 8 = 98 题），按近年考频抽题，优先抽你没做过或记得不牢的题。限时 120 分钟。</p><button class="btn pri" data-act="mock">开始智能模考</button></div>
        <div class="card"><h2>案例分析专项</h2><p class="sub">不定项共 8 题、每题 2 分，合计 16 分，全对才得分，最容易拉开差距。每次练 3 段材料（约 6–9 题），优先没做过的近年材料，共 ${E.caseCount()} 段。</p><button class="btn pri" data-act="cases">练 3 段材料</button></div>
        <div class="card"><h2>摸底测评</h2><p class="sub">约 40 道各考点代表题，不限时。用来估计起点，或隔几周复测看进步。</p><button class="btn" data-act="diag">开始摸底测评</button></div></div>`;
    if (st.mocks.length) {
      const recent = st.mocks.slice(-12);
      const sc = m => m.pts != null ? m.pts : m.ok / m.n * 100;
      h += `<div class="card"><h2>模考记录 <span class="sub">估分（百分制）</span></h2><div class="vbars">${recent.map(m => `<div><em>${Math.round(sc(m))}</em><i style="height:${sc(m).toFixed(0)}%"></i><span>${new Date(m.t).getMonth() + 1}/${new Date(m.t).getDate()}</span></div>`).join('')}</div>
        <table class="t" style="margin-top:10px"><tr><th>时间</th><th>试卷</th><th class="right">估分</th><th class="right">正确率</th><th class="right">用时</th></tr>${st.mocks.slice(-8).reverse().map(m => `<tr><td class="num">${new Date(m.t).toLocaleDateString()}</td><td>${esc(m.title)}</td><td class="right num">${sc(m).toFixed(1)}</td><td class="right num">${pct(m.ok / m.n, 1)}</td><td class="right num">${m.mins} 分</td></tr>`).join('')}</table></div>`;
    }
    const exams = E.bank.exams.slice().sort((a, b) => (b.date || b.id).localeCompare(a.date || a.id));
    h += `<div class="card"><h2>历年真题整卷</h2><table class="t"><tr><th>考试</th><th class="right">题数</th><th class="right">最好成绩</th><th></th></tr>
      ${exams.map(e => { const n = (E.byExam[e.id] || []).filter(E.answerable).length; const rv = E.reservedSet().has(e.id); const when = rv && Object.entries(E.mockPapers()).find(([d, id]) => id === e.id); return `<tr><td>${esc(e.label || e.id)}${rv ? ` <span class="badge acc">留作全真模拟${when ? ' · ' + when[0].slice(5) : ''}</span>` : ''}</td><td class="right num">${n}</td><td class="right num">${best[e.id] != null ? pct(best[e.id], 1) : '—'}</td><td class="right" style="white-space:nowrap">${rv ? '' : `<button class="btn sm" data-act="paper" data-e="${esc(e.id)}" data-m="practice">练习</button> `}<button class="btn sm${rv ? ' pri' : ''}" data-act="paper" data-e="${esc(e.id)}" data-m="exam">${rv ? '全真模拟' : '限时'}</button></td></tr>`; }).join('')}</table></div>`;
    $('#view').innerHTML = h;
  };

  /* ================= 统计 ================= */
  routes.stats = function () {
    const st = S(); const stats = E.allStats(true);
    // 近 16 周热力图
    const days = []; const t = new Date(E.today() + 'T12:00:00');
    const start = new Date(t); start.setDate(start.getDate() - (7 * 16 - 1) - start.getDay());
    for (let d = new Date(start); d <= t; d.setDate(d.getDate() + 1)) days.push(E.today(d));
    const lvl = n => !n ? '' : n < 20 ? 'l1' : n < 50 ? 'l2' : n < 100 ? 'l3' : 'l4';
    const fc = E.forecast(14);
    const fmax = Math.max(1, ...fc);
    const cal = E.calibration();
    const totalMin = Math.round(Object.values(st.days).reduce((a, d) => a + d.ms, 0) / 60000);
    const totalN = Object.values(st.days).reduce((a, d) => a + d.n, 0);
    const causeCount = {}; for (const id in st.err) for (const c in st.err[id].causes) causeCount[c] = (causeCount[c] || 0) + 1;
    let h = `<h1>学习统计</h1><div class="grid g4" style="margin-bottom:14px">
      <div class="stat"><div class="v">${pct(stats.score)}</div><div class="k">预测得分率</div></div>
      <div class="stat"><div class="v">${stats.mastered}</div><div class="k">稳固掌握的题（R≥90%）</div></div>
      <div class="stat"><div class="v">${totalN}</div><div class="k">累计作答</div></div>
      <div class="stat"><div class="v">${Math.floor(totalMin / 60)}<span class="sub">h</span>${totalMin % 60}<span class="sub">m</span></div><div class="k">累计用时</div></div></div>`;
    h += Trend.html();
    h += `<div class="card"><h2>各模块掌握度</h2>${E.modules.map(m => { let ms = 0, mw = 0; for (const k of m.kps) { ms += k.w * stats.kp[k.key].mastery; mw += k.w; } const v = mw ? ms / mw : 0; return `<div class="kp-row" style="cursor:default"><div><div class="nm">${esc(m.name)}</div><div class="meta">考频占比 ${pct(m.w)}</div></div>${bar(v)}<div class="pct">${pct(v)}</div></div>`; }).join('')}</div>`;
    h += `<div class="card"><h2>未来 14 天复习量</h2><div class="vbars">${fc.map((n, i) => `<div><em>${n || ''}</em><i style="height:${(n / fmax * 100).toFixed(0)}%"></i><span>${i === 0 ? '今' : i}</span></div>`).join('')}</div><p class="sub" style="margin-bottom:0">含今天及之前积压的到期题。</p></div>`;
    h += `<div class="card"><h2>学习日历</h2><div class="heat">${days.map(d => { const v = st.days[d]; return `<i class="${lvl(v && v.n)}" title="${d}：${v ? v.n : 0} 题"></i>`; }).join('')}</div></div>`;
    h += `<div class="grid g2 stack"><div class="card"><h2>信心校准</h2><p class="sub">“确定”时的正确率应明显高于“不确定”时。若两者接近，说明你对自己的判断不够准，更要多标“不确定”。</p>
      <table class="t"><tr><td>标“确定”的作答</td><td class="right num">${cal.sure} 次</td><td class="right num">正确率 ${pct(cal.sureAcc)}</td></tr><tr><td>标“不确定”的作答</td><td class="right num">${cal.unsure} 次</td><td class="right num">正确率 ${pct(cal.unsureAcc)}</td></tr></table></div>
      <div class="card"><h2>错因分布</h2>${Object.keys(causeCount).length ? `<table class="t">${Object.entries(causeCount).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<tr><td>${esc(c)}</td><td class="right num">${n}</td></tr>`).join('')}</table>` : '<p class="muted">做错题后标注错因，这里会显示你最常见的失分原因。</p>'}</div></div>`;
    $('#view').innerHTML = h;
    Trend.mount();
  };

  /* ================= 搜索 ================= */
  routes.search = function (kw) {
    let h = `<h1>搜索</h1><input type="search" id="kw" placeholder="输入关键词，多个词用空格分隔，如：最近发展区 维果茨基" value="${esc(kw || '')}"><div id="sr" style="margin-top:14px"></div>`;
    $('#view').innerHTML = h;
    const run = () => {
      const k = $('#kw').value; const r = E.search(k, 100);
      $('#sr').innerHTML = k.trim() ? `<p class="sub">${r.length >= 100 ? '前 100 条' : r.length + ' 条'}结果</p><div class="card">${r.map(q => listItem(q)).join('') || '<span class="muted">无结果</span>'}</div>` : '';
    };
    $('#kw').addEventListener('input', () => { clearTimeout(App._st); App._st = setTimeout(run, 200); });
    run(); $('#kw').focus();
  };

  /* ================= 设置 ================= */
  /* ---------- 多设备同步 ---------- */
  function syncLine() {
    if (!window.Sync || !Sync.on()) return '';
    const s = Sync.status();
    const t = s.at ? new Date(s.at) : null;
    const when = t ? (E.today(t) === E.today() ? t.toTimeString().slice(0, 5) : `${t.getMonth() + 1}/${t.getDate()} ${t.toTimeString().slice(0, 5)}`) : '—';
    if (s.busy) return '☁ 正在同步…';
    if (s.err && s.errKind === 'net') return `<span class="sub">☁ 暂时没同步上（上次成功 ${when}）：${esc(s.err)}</span>`;
    return s.err ? `<span style="color:var(--bad)">☁ 同步失败：${esc(s.err)}</span>` : `☁ 已同步 ${when}`;
  }
  function syncCardHtml() {
    if (!window.Sync) return '';
    if (Sync.on()) return `<div class="card"><h2>多设备同步 <span class="badge ok">已开启</span></h2>
      <p class="sub" id="sync-line" style="margin-top:0">${syncLine()}</p>
      <p class="sub">iPhone、iPad、电脑上的做题记录、错题、复习进度、课程打勾和设置会自动合并：打开网页、做完一组题、切到别的 App 时都会同步，页面开着时每 3 分钟也会检查一次。两台设备同一天都学了也不会互相覆盖。</p>
      <div class="row"><button class="btn pri" data-act="sync-now">立即同步</button><button class="btn warn" data-act="sync-off">在本设备关闭同步</button></div></div>`;
    return `<div class="card"><h2>多设备同步 <span class="sub">iPhone · iPad · 电脑</span></h2>
      <p class="sub" style="margin-top:0">进度存到你自己 GitHub 账号下的一个私密 Gist 里（不公开、不会被搜索到，但拿到链接的人能看到内容，内容只有做题进度）。每台设备填一次同一个令牌就行，之后自动同步。</p>
      <ol class="sub" style="padding-left:20px;line-height:1.9;margin:0 0 10px">
        <li>打开 <a href="https://github.com/settings/tokens/new?scopes=gist&description=%E6%95%99%E5%9F%BA%E5%A4%87%E8%80%83%E5%90%8C%E6%AD%A5" target="_blank" rel="noopener">GitHub 新建令牌页面</a>（已自动勾好 <b>gist</b> 权限，只勾这一项）。“Expiration” 选 <b>90 days</b>（覆盖到考试），拉到最下面点 <b>Generate token</b>。</li>
        <li>复制生成的令牌（以 <code>ghp_</code> 开头，只显示一次，可以存进备忘录），粘到下面点“连接”。</li>
        <li>在 iPhone、iPad 等其他设备上打开本网页 → 设置 → 粘贴同一个令牌 → 连接。已经有进度的设备会自动合并，不会丢。</li></ol>
      <div class="row"><input type="password" id="sync-token" placeholder="粘贴令牌 ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-width:200px"><button class="btn pri" data-act="sync-connect">连接</button></div>
      <p class="sub" style="margin-bottom:0">令牌只保存在这台设备的浏览器里，不会进入同步内容。不想用了可以随时在 GitHub 的令牌页面删除它。</p></div>`;
  }
  App.onSynced = function () {
    E.touch();
    const h = location.hash; const view = $('#view'); const act = document.activeElement;
    // 正在输入（搜索、设置等）时不重画，免得清掉没保存的内容；下次切换页面自然是新数据
    const typing = act && view.contains(act) && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName);
    if (!h.startsWith('#/quiz') && !typing) {
      // 重画后停在原来的位置，折叠块也保持原样
      const x = window.scrollX, y = window.scrollY;
      const open = [...view.querySelectorAll('details')].map(d => d.open);
      render();
      const ds = [...view.querySelectorAll('details')];
      if (ds.length === open.length) ds.forEach((d, i) => { d.open = open[i]; });
      window.scrollTo(x, y);
    }
    App.toast('已合并其他设备的学习进度', 2500);
  };
  if (window.Sync) Sync.onChange(() => { const el = document.getElementById('sync-line'); if (el) el.innerHTML = syncLine(); const f = document.getElementById('sync-foot'); if (f) f.innerHTML = syncLine(); });

  routes.settings = function () {
    const s = S().settings; const b = E.bank;
    let h = `<h1>设置</h1><div class="card"><h2>备考计划</h2>
      <div class="field"><div>考试日期<div class="hint">以当期招聘公告为准；会影响每日配额、复习间隔上限和备考阶段</div></div><div class="row"><input type="date" id="s-date" value="${esc(s.examDate)}"><label class="sub row" style="gap:4px"><input type="checkbox" id="s-conf" ${s.examDateConfirmed ? 'checked' : ''}>已确认</label></div></div>
      <div class="field"><div>每日新题<div class="hint">冲刺计划开启时由计划决定，此项不生效。0 = 自动。距考试 ≤60 天：未学题组数 ÷ (天数 − 7)，先保证每个题组过一遍；更长：剩余新题 ÷ (天数 − 21)</div></div><div class="row"><input type="number" id="s-new" min="0" max="300" value="${s.newPerDay}" style="width:90px"><span class="sub">当前自动值 ${E.newQuota()}</span></div></div>
      <div class="field"><div>目标记忆保持率<div class="hint">越高复习越频繁；考前 14 天自动提到 ≥93%</div></div><div class="row"><input type="range" id="s-ret" min="0.80" max="0.97" step="0.01" value="${s.retention}"><b id="s-ret-v">${pct(s.retention)}</b></div></div>
      <div class="field"><div>每组题量</div><div><input type="number" id="s-chunk" min="10" max="200" value="${s.chunk}" style="width:90px"></div></div>
      <div class="field"><div>错题攻克标准<div class="hint">在不同的日子里连续答对几次才算攻克</div></div><div><select id="s-grad">${[2, 3, 4, 5].map(n => `<option ${s.graduate === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      <div class="field"><div>变式检验</div><label class="row" style="gap:6px"><input type="checkbox" id="s-var" ${s.variant ? 'checked' : ''}> 做错后推送同类题组的另一道题</label></div>
      <div class="field"><div>先学后练</div><label class="row" style="gap:6px"><input type="checkbox" id="s-learn" ${s.learnFirst ? 'checked' : ''}> 每天开始做题前，先花几分钟速览今日新考点的知识框架</label></div>
      <div class="field"><div>冲刺计划<div class="hint">距考试 ≤60 天时，按题组倒排每日任务</div></div><label class="row" style="gap:6px"><input type="checkbox" id="s-sprint" ${s.sprint !== false ? 'checked' : ''}> 启用</label></div>
      <div class="field"><div>网课课程表<div class="hint">按“课程”页的日程安排新课，冲刺的新题组顺序跟着课程走</div></div><label class="row" style="gap:6px"><input type="checkbox" id="s-course" ${s.course !== false ? 'checked' : ''}> 启用</label></div>
      <div class="field"><div>每天可用时间<div class="hint">课程表据此排课：80% 给看课和本讲真题，20% 给错题和复习</div></div><div class="row"><span class="sub">工作日</span><input type="number" id="s-mwd" min="60" max="900" step="10" value="${s.minWd}" style="width:80px"><span class="sub">周末</span><input type="number" id="s-mwe" min="60" max="900" step="10" value="${s.minWe}" style="width:80px"><span class="sub">分钟</span></div></div>
      <div class="field"><div>冲刺范围<div class="hint">精简：“常规覆盖”档也只学高频题组，每日任务约少三成</div></div><div><select id="s-scope"><option value="full" ${s.sprintScope !== 'lean' ? 'selected' : ''}>完整（2018 年以来全部题组）</option><option value="lean" ${s.sprintScope === 'lean' ? 'selected' : ''}>精简（时间紧时用）</option></select></div></div>
      <div class="field"><div>只用四川统考卷<div class="hint">剔除 2014 年地市自命题、旧科目试卷</div></div><label class="row" style="gap:6px"><input type="checkbox" id="s-sc" ${s.scOnly !== false ? 'checked' : ''}> 启用${E.bank.dropped ? `（已剔除 ${E.bank.dropped} 题）` : ''}</label></div>
      <div class="field"><div>外观</div><div><select id="s-theme">${[['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']].map(([v, n]) => `<option value="${v}" ${s.theme === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
      </div>
      <div class="card"><h2>题库</h2><p>当前：<b>${b.source === 'sample' ? '原创示例题' : '四川公招真题库'}</b>，${b.questions.length} 道题、${b.exams.length} 场考试、${E.kps.length} 个考点${b.meta && b.meta.importedAt ? `，导入于 ${new Date(b.meta.importedAt).toLocaleString()}` : ''}。</p>
        <div class="row"><button class="btn pri" data-act="fetch-bank">从网络获取四川真题库</button><label class="btn">从文件导入<input type="file" id="bank-file" accept=".js,.json,text/javascript,application/json" hidden></label>${b.source !== 'sample' ? '<button class="btn warn" data-act="drop-bank">切回示例题</button>' : ''}</div>
        <p class="sub" style="margin-bottom:0">真题数据来自开源项目 <a href="https://github.com/XianFeiXia/sc-jiaoyu-gongji" target="_blank" rel="noopener">XianFeiXia/sc-jiaoyu-gongji</a>（2014–2026 年 26 场、2280 题，含题组与考点标注）。数据只缓存在你的浏览器里，不会随本项目发布。题目 ID 保持不变，更新题库不会丢失学习记录。</p></div>
      ${syncCardHtml()}
      <div class="card"><h2>备份与迁移</h2><p class="sub">学习记录保存在本浏览器。换设备或清理浏览器前请导出备份。</p>
        <div class="row" style="margin-bottom:8px"><button class="btn" data-act="copy-backup">复制备份文字</button><button class="btn" data-act="paste-backup">粘贴导入</button><span class="sub">没开同步时也可以这样手动迁移：一边复制，微信或备忘录发过去，另一边粘贴</span></div>
        <div class="row"><button class="btn" data-act="export">导出备份</button><label class="btn">导入备份<input type="file" id="backup-file" accept=".json,application/json" hidden></label><button class="btn warn" data-act="reset">清空学习记录</button></div></div>`;
    $('#view').innerHTML = h;
    const bind = (id, fn) => { const el = $('#' + id); el && el.addEventListener('change', () => { fn(el); Store.save(); E.touch(); }); };
    bind('s-date', el => { s.examDate = el.value; });
    bind('s-conf', el => { s.examDateConfirmed = el.checked; });
    bind('s-new', el => { s.newPerDay = Math.max(0, +el.value || 0); });
    bind('s-chunk', el => { s.chunk = Math.max(10, +el.value || 30); });
    bind('s-grad', el => { s.graduate = +el.value; });
    bind('s-var', el => { s.variant = el.checked; });
    bind('s-learn', el => { s.learnFirst = el.checked; });
    bind('s-theme', el => { s.theme = el.value; applyTheme(); });
    bind('s-sprint', el => { s.sprint = el.checked; S().sprintDay = null; });
    bind('s-scope', el => { s.sprintScope = el.value; S().sprintDay = null; });
    bind('s-course', el => { s.course = el.checked; S().sprintDay = null; });
    bind('s-mwd', el => { s.minWd = Math.max(60, Math.min(900, +el.value || 240)); });
    bind('s-mwe', el => { s.minWe = Math.max(60, Math.min(900, +el.value || 480)); });
    bind('s-sc', el => { s.scOnly = el.checked; S().sprintDay = null; E.init(E.rawBank); render(); });
    bind('s-date', el => { S().sprintDay = null; });
    $('#s-ret').addEventListener('input', e => { s.retention = +e.target.value; $('#s-ret-v').textContent = pct(s.retention); Store.save(); });
    $('#bank-file').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const bank = Store.parseBankText(await f.text()); bank.source = 'file'; await useBank(bank, true); App.toast(`已导入 ${bank.questions.length} 道题`); render(); }
      catch (err) { alert('导入失败：' + err.message); }
    });
    $('#backup-file').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      if (!confirm('导入备份会覆盖当前学习记录，继续？')) return;
      try { Store.importJSON(await f.text()); E.touch(); applyTheme(); App.toast('备份已恢复'); render(); } catch (err) { alert('导入失败：' + err.message); }
    });
  };

  /* ================= 题库加载 ================= */
  async function useBank(bank, persist) {
    if (persist) { try { await Store.bankPut(bank); } catch (e) { console.warn(e); App.toast('题库缓存失败，本次仍可使用'); } }
    E.init(bank);
  }
  async function fetchBank() {
    App.toast('正在下载题库（约 4 MB）…', 8000);
    let lastErr;
    for (const url of REMOTE) {
      try {
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const bank = Store.parseBankText(await r.text());
        bank.source = 'sc-jiaoyu-gongji';
        bank.meta.from = url;
        await useBank(bank, true);
        App.toast(`已载入 ${bank.questions.length} 道四川真题 ✓`);
        render(); return;
      } catch (e) { lastErr = e; console.warn(url, e); }
    }
    alert('下载失败：' + (lastErr && lastErr.message) + '\n可以手动下载 data.js 后在“设置 → 从文件导入”。');
  }

  /* ================= 今日学习入口与“今日速览” ================= */
  function startToday(skipPreview) {
    const st = S();
    const t = E.buildToday();
    if (!t.list.length) { App.toast('今天没有待做的题了'); return; }
    // 每天第一次：先速览今日新考点的知识框架，再做题
    if (!skipPreview && st.settings.learnFirst && st.previewDay !== E.today()) {
      const keys = [...new Set(t.list.filter(q => !st.cards[q.id]).map(q => E.kpKey(q)))].filter(k => (window.CARDS || {})[k]);
      if (keys.length) { App._previewKeys = keys; go('#/preview'); return; }
    }
    const n = st.settings.chunk;
    startSession({ title: '今日学习', kind: 'today', list: t.list.slice(0, n), rest: t.list.slice(n) });
  }
  routes.preview = function () {
    const keys = App._previewKeys || [];
    if (!keys.length) { go('#/home'); return; }
    let h = `<h1>今日速览 <span class="sub">约 5 分钟</span></h1>
      <div class="banner info" style="font-size:14px">先扫一眼今天要学的考点框架，<b>不用背</b>，知道有哪些知识点、各自叫什么就行。做题时遇到卡住的地方，系统会把对应的那张小卡推给你。<b>先做题、错了再看卡</b>，比一上来就背记得更牢。</div>`;
    for (const k of keys) {
      const kp = E.kpMap[k]; const cs = (window.CARDS || {})[k] || [];
      h += `<div class="card"><div class="row between"><h2>${esc(kp ? kp.kp : k)} ${kp ? tierBadge(kp) : ''}</h2><a class="sub" href="${kpLink(k)}">展开全部小卡 →</a></div>
        <div class="pv">${cs.map(c => {
          const sk = (c.tbl ? c.tbl.r.map(r => r[0]) : (c.rows || []).map(r => r[0])).map(x => String(x).replace(/\*\*/g, '')).filter(x => x && !/^\d+$/.test(x)).slice(0, 8);
          return `<div class="pv-i"><b>${esc(c.t)}</b><span>${md(c.one || '')}${sk.length ? `<span class="pv-sk">${sk.map(x => `<i>${esc(x)}</i>`).join('')}</span>` : ''}</span></div>`;
        }).join('')}</div></div>`;
    }
    h += `<div class="row" style="margin:6px 0 30px"><button class="btn pri big" data-act="preview-done">看完了，开始做题</button></div>`;
    $('#view').innerHTML = h;
  };

  /* ================= 事件 ================= */
  document.addEventListener('change', e => {
    const el = e.target.closest('[data-chg]'); if (!el) return;
    if (el.dataset.chg === 'course-mode') {
      const cs = E.courseSt(); const id = el.dataset.id;
      cs[id] = cs[id] || {};
      if (el.value) cs[id].mode = el.value; else delete cs[id].mode;
      Store.save(); E.touch(); render();
    }
  });
  document.addEventListener('click', async e => {
    const nav = e.target.closest('[data-href]');
    if (nav && !e.target.closest('[data-act]')) { go(nav.dataset.href); return; }
    const el = e.target.closest('[data-act]'); if (!el) return;
    const act = el.dataset.act;
    const st = S();
    switch (act) {
      case 'close-modal': closeModal(); break;
      case 'fetch-bank': fetchBank(); break;
      case 'drop-bank': if (confirm('切回示例题？已缓存的真题库将被删除（学习记录保留）。')) { await Store.bankClear(); E.init(Store.normalizeBank(window.SAMPLE_BANK)); E.bank.source = 'sample'; render(); } break;
      case 'resume': go('#/quiz'); break;
      case 'start-today': {
        startToday(false);
        break;
      }
      case 'continue-rest': {
        const rest = session.rest.map(id => E.byId[id]).filter(Boolean); const n = st.settings.chunk;
        startSession({ title: session.title, kind: session.kind, list: rest.slice(0, n), rest: rest.slice(n), courseId: session.courseId });
        break;
      }
      case 'redo-wrong': startSession({ title: '错题回炉', kind: 'redo', list: (session._stillWrong || []).map(id => E.byId[id]) }); break;
      case 'redo-wrong-exam': startSession({ title: '模考错题回炉', kind: 'redo', list: session.queue.filter(id => !(session.ans[id] && session.ans[id].res && session.ans[id].res.ok)).map(id => E.byId[id]) }); break;
      case 'mm-toggle': { const id = el.dataset.id; if (mmOpen.has(id)) mmOpen.delete(id); else mmOpen.add(id); mmSave(); rerenderMap(); break; }
      case 'mm-more': { const id = el.dataset.id; if (mmMore.has(id)) mmMore.delete(id); else mmMore.add(id); rerenderMap(); break; }
      case 'mm-expand': mmExpand(el.dataset.m); rerenderMap(); break;
      case 'mm-hide': mmHideGood = el.checked; mmSave(); rerenderMap(); break;
      case 'mm-zoom': mmZoom = Math.max(0.5, Math.min(1.6, Math.round((mmZoom + (+el.dataset.z) * 0.1) * 10) / 10)); mmSave(); rerenderMap(); break;
      case 'mm-leaf': {
        const g = el.dataset.g; const k = E.kpMap[el.dataset.k]; const gs = E.groupStat(g); const gst = E.gStat[g];
        const lv = E.level(gs.mastery);
        const qs = (E.byGroup[g] || []).map(id => E.byId[id]).filter(Boolean).sort((a, b) => b.year - a.year);
        const years = [...new Set(qs.map(q => q.year))].sort();
        modal(`<div class="sub">${esc(k ? k.kp : '')}</div><h2>${esc(E.groupName[g] || '知识点')} <span class="badge ${{ good: 'ok', mid: 'warn', bad: 'bad', none: '' }[lv]}">${LV_NAME[lv]}${gs.mastery != null ? ' ' + Math.round(gs.mastery * 100) + '%' : ''}</span></h2>
          <p class="sub">共 ${gs.n} 道真题（已做 ${gs.seen}）${gs.errs ? ` · <span style="color:var(--bad)">未攻克错题 ${gs.errs}</span>` : ''} · 2018 年以来考过 ${gst.since18} 场 · 考过的年份：${years.join('、')}</p>
          ${(() => { const c = E.cardsFor(qs.find(E.gradable) || qs[0], 1)[0]; return c ? cardHtml(c, { stat: true }) : ''; })()}
          <details style="margin:10px 0"><summary class="sub" style="cursor:pointer">看一道最近的真题</summary><div class="card" style="margin:8px 0 0">${qStatic(qs[0], true)}</div></details>
          <div class="q-actions"><button class="btn pri" data-act="group-practice" data-g="${esc(g)}">练这个知识点（${qs.filter(E.gradable).length} 题）</button><a class="btn" href="#/group/${encodeURIComponent(g)}" data-act="close-modal-go">看全部同类题</a>${k ? `<a class="btn ghost" href="${kpLink(k.key)}" data-act="close-modal-go">考点要点卡</a>` : ''}</div>`);
        break;
      }
      case 'mm-weak-train': {
        const list = [];
        for (const k of E.kps) for (const g of E.kpGroups(k.key)) { const gs = E.groupStat(g); if (E.level(gs.mastery) === 'bad') { const qs = (E.byGroup[g] || []).map(id => E.byId[id]).filter(q => q && E.gradable(q) && !q.mat); const pick = qs.find(q => !S().cards[q.id]) || qs[0]; if (pick && !list.includes(pick)) list.push(pick); } }
        const n = st.settings.chunk;
        const il = E.interleave(list);
        startSession({ title: '薄弱知识点专练', kind: 'weak', list: il.slice(0, n), rest: il.slice(n) });
        break;
      }
      case 'pdf': Files.open(el.dataset.k, el.dataset.t); break;
      case 'pdf-clear': if (confirm('清除本设备上已导入的全部课件？（不影响学习记录，之后可以重新导入）')) { await Files.clear(); App.toast('已清除'); render(); } break;
      case 'course-quiz': {
        const c = E.courseById(el.dataset.id); if (!c) break;
        const r = E.courseQuiz(c);
        if (!r.list.length) { App.toast('本节暂无可练的真题'); break; }
        let n = st.settings.chunk || 30;
        const list = r.fresh ? r.list : E.interleave(r.list);
        while (n < list.length && list[n].mat && list[n].mat === list[n - 1].mat) n++; // 不拆开同一份材料
        startSession({ title: (c.sub === '自学' ? '自学 · ' : c.sub + c.n + ' · ') + c.title + (r.fresh ? '' : ' · 复习'), kind: 'course', list: list.slice(0, n), rest: list.slice(n), courseId: c.id });
        break;
      }
      case 'course-done': {
        const id = el.dataset.id; const on = el.type === 'checkbox' ? el.checked : true;
        const c = E.courseById(id);
        E.courseDone(id, on, c ? E.courseMode(c, E.coursePlan()) : undefined);
        App.toast(on ? '已标记学完，课程表和冲刺计划会自动重排' : '已取消');
        if (el.dataset.go) go('#/' + el.dataset.go); else render();
        break;
      }
      case 'cases': startSession({ title: '案例分析专项', kind: 'case', list: E.caseSets(3) }); break;
      case 'copy-backup': {
        const txt = Store.exportJSON();
        try { await navigator.clipboard.writeText(txt); App.toast('备份已复制，可粘贴到微信/备忘录发给另一台设备'); }
        catch (err) { modal(`<h2>复制备份</h2><p class="sub">自动复制失败，请全选下面的文字手动复制。</p><textarea style="min-height:200px">${esc(txt)}</textarea>`); }
        break;
      }
      case 'paste-backup': modal(`<h2>粘贴备份</h2><p class="sub">把另一台设备“复制备份”得到的整段文字粘贴进来。会覆盖本设备的学习记录。</p><textarea id="paste-txt" style="min-height:160px"></textarea><div class="q-actions"><button class="btn pri" data-act="do-paste">导入</button></div>`); break;
      case 'do-paste': {
        try { Store.importJSON($('#paste-txt').value); E.touch(); applyTheme(); closeModal(); App.toast('已导入'); render(); }
        catch (err) { alert('导入失败：' + err.message); }
        break;
      }
      case 'diag': startSession({ title: '摸底测评', kind: 'diag', list: E.buildDiagnostic(40) }); break;
      case 'mock': {
        const list = E.buildMock();
        if (list.length < 20) { App.toast('题库太小，无法组卷，请先导入真题库'); break; }
        startSession({ title: '智能模考', kind: 'exam', mode: 'exam', list, timeLimit: 120 });
        break;
      }
      case 'paper': {
        const ex = E.bank.exams.find(x => x.id === el.dataset.e);
        const list = (E.byExam[el.dataset.e] || []).filter(E.answerable);
        const rv = E.reservedSet().has(el.dataset.e);
        if (rv && el.dataset.m !== 'exam') { App.toast('这套卷留作全真模拟，请用“限时”整套做'); break; }
        if (rv) { const when = Object.entries(E.mockPapers()).find(([d, id]) => id === el.dataset.e); if (when && when[0] > E.today() && !confirm(`这套卷原定 ${when[0].slice(5)} 做全真模拟，现在就做吗？做过之后它的题会进入正常复习。`)) break; }
        startSession({ title: ex ? (ex.label || ex.id) : '真题', kind: el.dataset.m === 'exam' ? 'exam' : 'paper', mode: el.dataset.m, list, timeLimit: 120, examId: el.dataset.e });
        break;
      }
      case 'kp-practice': {
        const key = el.dataset.k; const m = el.dataset.m;
        const list = E.kpList(key, m); const k = E.kpMap[key];
        const n = st.settings.chunk;
        startSession({ title: k.kp + (m === 'new' ? ' · 新题' : m === 'weak' ? ' · 巩固' : ' · 全刷'), kind: 'kp', list: list.slice(0, n), rest: list.slice(n) });
        break;
      }
      case 'group-practice': startSession({ title: E.groupName[el.dataset.g] || '题组练习', kind: 'group', list: (E.byGroup[el.dataset.g] || []).map(id => E.byId[id]).filter(E.gradable) }); break;
      case 'final-go': Final.start(el.dataset.b); break;
      case 'err-train': {
        const f = el.dataset.f; let list;
        if (f === 'due') list = E.errorList('due');
        else if (f === 'all') list = E.errorList();
        else if (f.startsWith('kp:')) list = E.errorList().filter(q => E.kpKey(q) === f.slice(3));
        else if (f.startsWith('c:')) list = E.errorList().filter(q => st.err[q.id].causes[f.slice(2)]);
        const tdy = E.today(); const all0 = list.length;
        list = E.interleave(list.filter(q => E.gradable(q) && st.err[q.id].lastDay !== tdy)); // 今天刚错的明天再练
        if (!list.length && all0) { App.toast('这些都是今天刚错的题，明天再练效果更好'); break; }
        const n = st.settings.chunk;
        startSession({ title: '错题滚动训练', kind: 'err', list: list.slice(0, n), rest: list.slice(n) });
        break;
      }
      case 'quit':
        if (session.results.length && !confirm('结束本组练习？已作答的题已保存。')) break;
        finishSession(); break;
      case 'pick': {
        const q = curQ(); if (!q) break;
        const key = session.mode === 'exam' ? q.id : q.id + '#' + session.i;
        const a = session.ans[key]; if (!a || (session.mode !== 'exam' && a.state !== 'ask')) break;
        const ch = el.dataset.c;
        if (E.isMulti(q)) { const i = a.picked.indexOf(ch); if (i >= 0) a.picked.splice(i, 1); else a.picked.push(ch); }
        else a.picked = [ch];
        session.mode === 'exam' ? renderExam() : renderPractice();
        break;
      }
      case 'submit': submitPractice(false); break;
      case 'submit-unsure': submitPractice(true); break;
      case 'next': nextQ(); break;
      case 'reveal': { const q = curQ(); session.ans[q.id + '#' + session.i].state = 'self'; renderPractice(); break; }
      case 'self': {
        const q = curQ(); const a = session.ans[q.id + '#' + session.i];
        const ok = el.dataset.v === '1';
        E.record(q, { ok }, 0, session.kind); session.results.push({ id: q.id, ok, rawOk: ok });
        a.state = 'done'; nextQ(); break;
      }
      case 'cause': { const q = curQ(); const e2 = st.err[q.id]; if (!e2) break; const c = el.dataset.c; E.setCause(q.id, c, !e2.causes[c]); el.classList.toggle('on'); break; }
      case 'fav': { const id = el.dataset.q; if (st.fav[id]) delete st.fav[id]; else st.fav[id] = Date.now(); Store.save(); el.textContent = st.fav[id] ? '★ 已收藏' : '☆ 收藏'; break; }
      case 'kc-reveal': { el.classList.remove('recall'); el.removeAttribute('data-act'); const hint = el.querySelector('.kc-hint'); if (hint) hint.remove(); break; }
      case 'kc-recall': {
        st.settings.recall = el.checked; Store.save();
        const box = $('#kp-cards'); if (box) box.innerHTML = kpCardsHtml(decodeURIComponent(location.hash.slice(5)), el.checked);
        break;
      }
      case 'preview-done': st.previewDay = E.today(); Store.save(); startToday(true); break;
      case 'peek-note': modal(`<h2>${esc(E.kpMap[el.dataset.k].kp)} · 要点</h2>${noteHtml(el.dataset.k)}<div class="q-actions"><button class="btn pri" data-act="close-modal">看完了，开始做题</button></div>`); st.kpRead[el.dataset.k] = Date.now(); Store.save(); break;
      case 'show-q': { const q = E.byId[el.dataset.q]; modal(qStatic(q, true) + `<div class="q-actions"><a class="btn sm" href="${kpLink(E.kpKey(q))}" data-act="close-modal-go">去考点</a></div>`); break; }
      case 'close-modal-go': closeModal(); break;
      case 'exam-next': if (session.i < session.queue.length - 1) { session.i++; renderExam(); window.scrollTo(0, 0); } else { $('.sheet') && $('.sheet').scrollIntoView({ behavior: 'smooth' }); } break;
      case 'exam-prev': if (session.i > 0) { session.i--; renderExam(); } break;
      case 'exam-jump': session.i = +el.dataset.i; renderExam(); window.scrollTo(0, 0); break;
      case 'exam-flag': { const q = curQ(); session.ans[q.id] = session.ans[q.id] || { picked: [] }; session.ans[q.id].unsure = el.checked; break; }
      case 'exam-submit': submitExam(); break;
      case 'review-filter': session.reviewFilter = el.dataset.f; renderExamReview(); break;
      case 'export': {
        const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `教基备考-备份-${E.today()}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000); break;
      }
      case 'sync-connect': {
        const tok = ($('#sync-token') || {}).value || '';
        el.disabled = true; App.toast('正在连接…', 15000);
        try {
          const r = await Sync.connect(tok);
          App.toast(r === 'created' ? '同步已开启。在其他设备上填同一个令牌即可' : '已连接，并合并了云端的学习进度', 4000);
          E.touch(); render();
        } catch (err) { el.disabled = false; alert('连接失败：' + (err && err.message || err)); }
        break;
      }
      case 'sync-now': { await Sync.run('manual'); const s = Sync.status(); App.toast(s.err ? (s.errKind === 'net' ? '暂时没同步上：' : '同步失败：') + s.err : '已同步', 4000); render(); break; }
      case 'sync-off': if (confirm('在这台设备上关闭同步？本机的学习记录会保留，云端的也不会删除。')) { Sync.disconnect(); render(); } break;
      case 'reset': if (confirm('清空全部学习记录（做题记录、错题、设置）？此操作不可撤销，建议先导出备份。')) { Store.reset(); E.touch(); render(); App.toast('已清空'); } break;
    }
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (!$('#modal').classList.contains('hidden')) { if (e.key === 'Escape' || e.key === 'Enter') closeModal(); return; }
    if (!session || !location.hash.startsWith('#/quiz') || e.ctrlKey || e.metaKey || e.altKey) return;
    const q = curQ(); if (!q) return;
    const k = e.key.toUpperCase();
    let idx = L.indexOf(k); if (/^[1-8]$/.test(e.key)) idx = +e.key - 1;
    if (session.mode === 'exam') {
      if (idx >= 0 && idx < q.options.length) { const b = document.querySelector(`[data-act="pick"][data-c="${L[idx]}"]`); b && b.click(); }
      else if (e.key === 'ArrowRight') { $('[data-act="exam-next"]').click(); }
      else if (e.key === 'ArrowLeft') { $('[data-act="exam-prev"]').click(); }
      return;
    }
    const a = session.ans[q.id + '#' + session.i];
    if (!a) return;
    if (a.state === 'ask') {
      if (idx >= 0 && idx < q.options.length && E.answerable(q)) { e.preventDefault(); const b = document.querySelector(`[data-act="pick"][data-c="${L[idx]}"]`); b && b.click(); }
      else if (e.key === 'Enter') { e.preventDefault(); submitPractice(false); }
      else if (e.key === '?' || e.key === '/') { e.preventDefault(); submitPractice(true); }
    } else if (a.state === 'fb' && (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === ' ')) { e.preventDefault(); nextQ(); }
  });

  /* ================= 启动 ================= */
  async function boot() {
    Store.load(); applyTheme();
    let bank = null;
    if (window.BANK) { try { bank = Store.normalizeBank(window.BANK); bank.source = 'local-file'; } catch (e) { console.warn(e); } }
    if (!bank) bank = await Store.bankGet();
    if (!bank) { bank = Store.normalizeBank(window.SAMPLE_BANK); bank.source = 'sample'; }
    E.init(bank);
    if (window.Files) { try { await Files.init(); } catch (e) { console.warn(e); } }
    render();
    if (window.Sync && Sync.on()) Sync.run('boot');
  }
  boot();
})();
