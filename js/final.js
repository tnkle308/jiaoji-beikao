/* 考前冲刺页：把“最近一次仍做错”的题按时段分好块，一块一个按钮。
 * 只读做题记录、只负责挑题；作答仍走原来的练习页和 E.record，不新增存储字段。
 */
(function (global) {
  'use strict';
  const F = global.Final = {};
  const E = Engine;
  const PLAN_DAY = '2026-12-26', MOCK = '2026-1'; // 时间表只在这一天显示
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kps = o => q => o.includes(q.kp);
  const isMulti = q => E.isMulti(q);

  const BLOCKS = [
    { id: 'motive', t: '17:00–17:30', name: '学习动机', n: 18, kp: ['学习动机'], tip: '动机分类、归因理论、成就动机' },
    { id: 'moral', t: '17:30–17:50', name: '品德发展', n: 12, kp: ['品德心理与道德发展'], tip: '科尔伯格的三水平六阶段、品德的心理结构' },
    { id: 'law1', t: '18:50–19:15', name: '法规概述 · 法律关系', n: 18, kp: ['教育法规概述与教育行政执法', '教育法律关系'], tip: '法律规范的结构和类型、法律关系三要素' },
    { id: 'law2', t: '19:15–19:40', name: '伤害事故 · 教师法', n: 12, kp: ['学生伤害事故与其他法规', '《教师法》与教师权利义务'], tip: '谁担责、教育惩戒、教师的权利和义务' },
    { id: 'cog', t: '19:50–20:15', name: '认知与建构主义', n: 15, kp: ['认知与建构主义学习理论'], tip: '支架式教学、布鲁纳、上位和下位学习' },
    { id: 'strategy', t: '20:15–20:35', name: '学习策略', n: 10, kp: ['学习策略与问题解决'], tip: '认知、元认知、资源管理三类策略' },
    { id: 'class', t: '20:45–21:05', name: '班级管理', n: 12, kp: ['班级管理与班主任工作'], tip: '非正式群体、管理方式、班主任工作' },
    { id: 'teacher', t: '21:05–21:25', name: '教师与学生', n: 12, kp: ['教师与学生'], tip: '师生关系、专业发展阶段' },
    { id: 'multi', t: '21:35–22:10', name: '多选专练', n: 20, f: q => isMulti(q) && !q.mat, tip: '每个选项单独判断，只选了 2 项的回头再查一遍' },
    { id: 'judge', t: '机动', name: '判断专练', n: 20, f: q => q.qtype === '判断', tip: '对错混着出，先找“只、都、必须、决定”和偷换的概念' }
  ];
  F.BLOCKS = BLOCKS;

  /** 每道题最近一次作答：id → 作答记录 */
  function lastMap() { const m = {}; for (const l of Store.s.log) m[l[1]] = l; return m; }
  const isOk = r => r === 1 || r === 2;
  const day = l => E.today(l[0]);
  const value = q => {
    const g = E.gStat[q.group] || {}, e = Store.s.err[q.id] || {};
    return (q.year >= 2018 ? 6 : 0) + Math.min(g.since18 || 0, 10) + 2 * Math.min(e.n || 0, 4);
  };

  /** 某一块还没解决的题：最近一次仍错、且不是今天刚错的；近年和常考的在前 */
  F.pool = function (b, last) {
    last = last || lastMap(); const t = E.today(); const hit = b.f || kps(b.kp);
    return E.bank.questions.filter(q => last[q.id] && !isOk(last[q.id][2]) && day(last[q.id]) !== t && E.gradable(q) && hit(q))
      .sort((a, c) => value(c) - value(a) || c.year - a.year);
  };
  /** 今天做错、还没改对的题（含模考） */
  F.todayWrong = function (last) {
    last = last || lastMap(); const t = E.today();
    return Object.keys(last).filter(id => !isOk(last[id][2]) && day(last[id]) === t && E.byId[id] && E.gradable(E.byId[id]))
      .sort((a, b) => last[a][0] - last[b][0]).map(id => E.byId[id]);
  };

  F.start = function (id) {
    const s = App.session && App.session();
    if (s && s.mode === 'exam' && !s.submitted && !confirm('你有一套模考还没交卷，开始新练习会丢掉这套卷的作答。确定吗？')) return;
    if (id === 'today') {
      const l = F.todayWrong();
      return App.startSession({ title: '今天的错题重做', kind: 'final', list: l.slice(0, 20), rest: l.slice(20) });
    }
    const b = BLOCKS.find(x => x.id === id); if (!b) return;
    const l = F.pool(b);
    App.startSession({ title: '考前冲刺 · ' + b.name, kind: 'final', list: l.slice(0, b.n), rest: l.slice(b.n) });
  };

  F.show = () => { const d = E.daysLeft(); return E.bank.source !== 'sample' && d !== null && d >= -1 && d <= 3 && Store.s.log.length > 0; };
  F.banner = () => F.show() ? `<div class="banner info"><b>考前冲刺</b>：只练你最近仍做错的题，按时段分好了。<a class="btn sm pri" href="#/final" style="margin-left:8px">打开</a></div>` : '';

  F.html = function () {
    const last = lastMap(), t = E.today(), sched = t === PLAN_DAY;
    const doneIn = b => { const hit = b.f || kps(b.kp); return Object.values(last).filter(l => day(l) === t && E.byId[l[1]] && hit(E.byId[l[1]])).length; };
    const time = x => sched ? `<span class="badge">${x}</span> ` : '';
    const row = (tm, name, meta, btns) => `<div class="fin-row"><div class="fin-m"><div>${time(tm)}<b>${esc(name)}</b></div><div class="sub">${meta}</div></div><div class="row fin-b">${btns}</div></div>`;
    const mock = (Store.s.mocks || []).filter(m => m.examId === MOCK).pop();
    const tw = F.todayWrong(last);
    let h = `<h1>考前冲刺</h1><p class="sub">只出你<b>最近一次仍做错</b>的题，近年考过、常考、错得多的排在前面；做对后自动从这里消失。</p><div class="card">`;
    if (E.byExam[MOCK]) h += row('14:00–15:45', '全真模拟：2026 年第一次统考卷', mock ? `已完成，${mock.pts} 分，用时 ${mock.mins} 分钟` : '一次做完，中途不要刷新或关闭页面',
      mock ? '' : `<button class="btn sm pri" data-act="paper" data-e="${MOCK}" data-m="exam">开始模考</button>`);
    h += row('16:00–16:50 / 22:10', '今天的错题重做', tw.length ? `今天做错、还没改对的有 ${tw.length} 题，每组 20 题` : '今天还没有没改对的题',
      `<button class="btn sm pri" data-act="final-go" data-b="today" ${tw.length ? '' : 'disabled'}>重做</button>`);
    for (const b of BLOCKS) {
      const n = F.pool(b, last).length, dn = doneIn(b);
      const cards = (b.kp || []).map(k => E.kps.find(x => x.kp === k)).filter(Boolean)
        .map((k, i, a) => `<a class="btn sm" href="#/kp/${encodeURIComponent(k.key)}">看小卡${a.length > 1 ? i + 1 : ''}</a>`).join('');
      h += row(b.t, b.name, `${esc(b.tip)}<br>仍错 ${n} 题，这一段做 ${Math.min(b.n, n)} 题${dn ? ` · 今天已练 ${dn} 题` : ''}`,
        `${cards}<button class="btn sm pri" data-act="final-go" data-b="${b.id}" ${n ? '' : 'disabled'}>开始</button>`);
    }
    return h + '</div>';
  };
})(window);
