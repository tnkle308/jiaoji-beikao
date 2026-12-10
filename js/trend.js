/* 每日学习趋势图：实际（柱 / 线）对照目标（紫色虚线）。
 * 目标不另外存储，全部由做题记录回放算出来，所以换设备、同步后结果一致，每天自动跟着进度变：
 *   做题量目标 = 当天到期的复习 + 新题（还没做的真题 ÷ 剩下的学习日）；模考日 = 一套卷 + 复习；考前 7 天起只算复习。
 *   正确率目标 = 85%（冲 85+）；学习时长目标 = 设置里的每天可用时间。
 */
(function (global) {
  'use strict';
  const T = global.Trend = {};
  const E = Engine, DAY = FSRS.DAY;
  const ACC_GOAL = 0.85, PAPER = 98, REV_CAP = 160; // REV_CAP 与“今日学习”一次最多安排的复习量一致（错题 40 + 复习 120）
  const WD = '日一二三四五六';
  let range = 14, sel = null;

  const noon = d => new Date(d + 'T12:00:00');
  const addDay = (d, n) => { const x = noon(d); x.setDate(x.getDate() + n); return E.today(x); };
  const daysTo = (a, b) => Math.round((noon(b) - noon(a)) / DAY);
  const dayType = r => r <= 0 ? null : r <= 2 ? 'final' : (r === 17 || r === 10 || r === 6 || r === 3) ? 'mock' : r <= 7 ? 'consolidate' : 'learn';

  /** 从第一次做题那天到今天，每天一条 */
  T.data = function () {
    const st = Store.s, set = st.settings, today = E.today(), exam = set.examDate;
    const log = (st.log || []).slice().sort((a, b) => a[0] - b[0]);
    const byDay = {}; for (const l of log) { const d = E.today(l[0]); (byDay[d] = byDay[d] || []).push(l); }
    const courseDone = {}; for (const c of E.courseList()) { const s = (st.course || {})[c.id]; if (s && s.done) (courseDone[s.done] = courseDone[s.done] || []).push(c); }
    const plan = new Set();
    if (E.courseOn()) for (const c of E.courseList()) for (const q of E.courseQs(c)) plan.add(q.id);
    if (!plan.size) for (const q of E.bank.questions) if (E.gradable(q)) plan.add(q.id);

    const cards = {}; let unseen = plan.size;
    const first = Object.keys(byDay).sort()[0] || today;
    const out = [];
    for (let d = first, guard = 0; d <= today && guard++ < 800; d = addDay(d, 1)) {
      const r = daysTo(d, exam), type = dayType(r);
      // 当天开始时的任务
      const end = FSRS.startOfDay(noon(d).getTime()) + DAY - 1;
      let due = 0; for (const id in cards) if (cards[id].due <= end) due++;
      due = Math.min(due, REV_CAP);
      let left = 0; for (let x = 8; x <= r; x++) if (x !== 10 && x !== 17) left++;
      const nw = type === 'learn' ? Math.ceil(unseen / Math.max(1, left)) : 0;
      const goalN = type ? nw + due + (type === 'mock' ? PAPER : 0) : null;
      // 回放当天的作答
      const ls = byDay[d] || []; let ok = 0, ms = 0, newN = 0;
      const ret = r >= 0 && r <= 14 ? Math.max(set.retention || 0.9, 0.93) : (set.retention || 0.9);
      const maxDue = r < 5 ? null : new Date(exam + 'T00:00:00').getTime() - 3 * DAY + 4 * 3600000;
      for (const l of ls) {
        const good = l[2] === 1 || l[2] === 2; if (good) ok++;
        ms += Math.min(l[3] || 0, 300000);
        const q = E.byId[l[1]], prev = cards[l[1]];
        if (!prev) { newN++; if (plan.has(l[1])) unseen--; }
        if (!q || E.isReserved(q)) { if (!prev) cards[l[1]] = { due: Infinity }; continue; }
        const fast = q.qtype === '判断' ? 6000 : E.isMulti(q) ? 20000 : 10000;
        const g = !good ? 1 : l[2] === 2 ? 2 : prev && prev.reps > 0 && l[3] > 0 && l[3] < fast ? 4 : 3;
        const c = FSRS.review(prev && prev.state ? prev : null, g, { now: l[0], retention: ret, maxDue });
        if (g === 1) c.due = Math.max(c.due, FSRS.startOfDay(l[0]) + DAY + 3 * 3600000);
        cards[l[1]] = c;
      }
      const cs = courseDone[d] || [];
      const vid = cs.reduce((a, c) => a + E.courseMins(c, st.course[c.id].mode || c.mode), 0);
      out.push({ d, type, n: ls.length, ok, newN, acc: ls.length ? ok / ls.length : null, quiz: Math.round(ms / 60000), vid, min: Math.round(ms / 60000) + vid, cs: cs.length,
        goalN, goalNew: nw, goalRev: due, goalMin: type ? E.dayStudyMin(noon(d)) : null });
    }
    return out;
  };

  const lab = x => x.d === E.today() ? '今天' : +x.d.slice(5, 7) + '/' + +x.d.slice(8);
  const full = x => `${x.d.slice(5)} 周${WD[noon(x.d).getDay()]}`;
  const hm = m => m >= 60 ? `${Math.floor(m / 60)} 小时${m % 60 ? ' ' + m % 60 + ' 分' : ''}` : `${m} 分钟`;
  const pc = v => v == null ? '—' : Math.round(v * 100) + '%';
  /** 取整的坐标轴上限 */
  function nice(v) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v)))); for (const k of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) if (k * p >= v) return k * p; return 10 * p; }

  function tile(name, val, goalTxt, ratio, gap, cmp) {
    const hit = ratio != null && ratio >= 1;
    return `<div class="tr-tile"><div class="k">${name}</div><div class="v">${val}<span class="sub"> / 目标 ${goalTxt}</span></div>
      <div class="tr-meter${hit ? ' hit' : ''}"><i style="width:${Math.min(100, (ratio || 0) * 100).toFixed(0)}%"></i></div>
      <div class="tr-gap">${hit ? '<b>✓ 达标</b>' : gap}<span class="sub">${cmp}</span></div></div>`;
  }
  function tilesHtml(all, i) {
    const x = all[i], isT = x.d === E.today();
    const prev = all.slice(Math.max(0, i - 7), i), k = prev.length;
    const avgN = k ? Math.round(prev.reduce((a, p) => a + p.n, 0) / k) : null;
    const pn = prev.reduce((a, p) => a + p.n, 0), avgA = pn ? prev.reduce((a, p) => a + p.ok, 0) / pn : null;
    const avgM = k ? Math.round(prev.reduce((a, p) => a + p.min, 0) / k) : null;
    const pre = k ? (k < 7 ? `前 ${k} 天` : '前 7 天') : '';
    const diff = (v, a, unit) => a == null ? '' : `${pre}平均 ${a}${unit}，${v === a ? '持平' : v > a ? `↑ 多 ${v - a}` : `↓ 少 ${a - v}`}`;
    const typeName = { learn: '学习日', mock: '模考日', consolidate: '巩固日', final: '考前回顾' }[x.type] || '';
    const need = isT ? '还差' : '差';
    return `<div class="tr-day"><b>${isT ? '今天 ' : ''}${full(x)}</b><span class="sub">${typeName}${x.goalN != null ? `　做题目标 = ${x.type === 'learn' ? `新题 ${x.goalNew} + ` : x.type === 'mock' ? `模考 ${PAPER} + ` : ''}到期复习 ${x.goalRev}` : ''}</span>${isT ? '' : '<button class="btn sm" data-tr="today">回到今天</button>'}</div>
      <div class="tr-tiles">${
      tile('做题量', x.n + ' 题', x.goalN == null ? '—' : x.goalN + ' 题', x.goalN == null ? null : x.goalN ? x.n / x.goalN : 1, x.goalN == null ? '' : `${need} ${x.goalN - x.n} 题`, diff(x.n, avgN, ' 题'))}${
      tile('正确率', pc(x.acc), '85%', x.acc == null ? null : x.acc / ACC_GOAL, x.acc == null ? (isT ? '还没做题' : '没做题') : `差 ${Math.max(1, Math.round((ACC_GOAL - x.acc) * 100))} 个百分点`, avgA == null ? '' : `${pre}平均 ${pc(avgA)}`)}${
      tile('学习时长', hm(x.min), x.goalMin == null ? '—' : hm(x.goalMin), x.goalMin ? x.min / x.goalMin : null, x.goalMin == null ? '' : `${need} ${hm(x.goalMin - x.min)}`, `做题 ${x.quiz} 分${x.vid ? ` + 网课 ${x.cs} 节约 ${x.vid} 分` : ''}${avgM == null ? '' : `，${pre}平均 ${avgM} 分`}`)}</div>`;
  }

  function panel(list, cur, W, o) {
    const H = o.h, l = 34, r = 8, top = 18, bot = o.axis ? 22 : 6;
    const iw = (W - l - r) / list.length, bw = Math.max(3, Math.min(24, iw * .62));
    const goals = list.map(o.goal).filter(v => v != null);
    const gmax = Math.max(0, ...goals), vmax = Math.max(1, ...list.map(x => o.val(x) || 0));
    const lo = o.lo != null ? Math.min(o.lo, ...list.map(x => o.val(x)).filter(v => v != null).map(v => Math.floor(v / 10) * 10)) : 0;
    const hi = o.hi || nice(gmax ? Math.min(Math.max(vmax, gmax), gmax * 2) * 1.04 : vmax);
    const y = v => top + (H - top - bot) * (1 - (Math.min(v, hi) - lo) / (hi - lo));
    const cx = i => l + iw * (i + .5);
    let s = '';
    s += `<rect class="tr-sel" x="${l + iw * cur}" y="0" width="${iw}" height="${H - (o.axis ? 0 : 0)}"/>`;
    for (const t of [lo, (lo + hi) / 2, hi]) s += `<line class="tr-grid" x1="${l}" x2="${W - r}" y1="${y(t)}" y2="${y(t)}"/><text class="tr-tx" x="${l - 5}" y="${y(t) + 3.5}" text-anchor="end">${Math.round(t)}${o.pct ? '%' : ''}</text>`;
    if (o.line) {
      let pts = [], path = '';
      const flush = () => { if (pts.length > 1) path += 'M' + pts.join('L'); pts = []; };
      list.forEach((x, i) => { const v = o.val(x); if (v == null) flush(); else pts.push(cx(i).toFixed(1) + ',' + y(v).toFixed(1)); }); flush();
      s += `<path class="tr-line" d="${path}"/>`;
    } else list.forEach((x, i) => {
      const v = o.val(x); if (!v) return;
      const h = Math.max(2, y(0) - y(v)), rr = Math.min(4, bw / 2, h), x0 = cx(i) - bw / 2, y0 = y(0) - h, g = o.goal(x);
      s += `<path class="tr-bar${g != null && v >= g ? ' hit' : ''}" d="M${x0},${y(0)}V${y0 + rr}Q${x0},${y0} ${x0 + rr},${y0}H${x0 + bw - rr}Q${x0 + bw},${y0} ${x0 + bw},${y0 + rr}V${y(0)}Z"/>`;
      if (v > hi) s += `<text class="tr-tx on" x="${cx(i)}" y="${y0 + 12}" text-anchor="middle" style="fill:var(--brand-ink)">↑</text>`;
    });
    // 目标：阶梯虚线
    let gp = ''; list.forEach((x, i) => { const g = o.goal(x); if (g == null) return; const a = l + iw * i, b = a + iw; gp += (i && o.goal(list[i - 1]) != null ? `V${y(g)}` : `M${a},${y(g)}`) + `H${b}`; });
    if (gp) s += `<path class="tr-goal" d="${gp}"/>`;
    if (o.line) list.forEach((x, i) => { const v = o.val(x); if (v != null) s += `<circle class="tr-dot${v >= o.goal(x) ? ' hit' : ''}" cx="${cx(i)}" cy="${y(v)}" r="${list.length > 40 ? 3 : 4.5}"/>`; });
    // 只标选中那天的数值
    const cv = o.val(list[cur]);
    if (cv != null && (cv || !o.line)) s += `<text class="tr-tx on" x="${Math.max(l + 12, Math.min(W - r - 12, cx(cur)))}" y="${Math.max(11, y(cv) - 8)}" text-anchor="middle">${Math.round(cv)}${o.pct ? '%' : ''}</text>`;
    if (o.axis) { const step = Math.ceil(list.length / Math.max(1, Math.floor((W - l) / 44)));
      list.forEach((x, i) => { if ((list.length - 1 - i) % step === 0) s += `<text class="tr-tx${x.d === E.today() ? ' on' : ''}" x="${Math.min(cx(i), W - 14)}" y="${H - 6}" text-anchor="middle">${lab(x)}</text>`; }); }
    list.forEach((x, i) => { s += `<rect class="tr-hit" data-i="${i}" x="${l + iw * i}" y="0" width="${iw}" height="${H}"><title>${full(x)}：${x.n} 题（目标 ${x.goalN == null ? '—' : x.goalN}），正确率 ${pc(x.acc)}，${hm(x.min)}</title></rect>`; });
    return `<div class="tr-cap">${o.name}</div><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.name}">${s}</svg>`;
  }

  function verdict(list) {
    const past = list.filter(x => x.d !== E.today() && x.goalN != null).slice(-7);
    if (!past.length) return '';
    const n = past.filter(x => x.n >= x.goalN).length, a = past.filter(x => x.acc != null && x.acc >= ACC_GOAL).length, m = past.filter(x => x.goalMin && x.min >= x.goalMin).length;
    return `今天之前的${past.length < 7 ? '' : '最近'} ${past.length} 天里：做题量达标 <b>${n}</b> 天，正确率达标 <b>${a}</b> 天，时长达标 <b>${m}</b> 天。`;
  }

  function draw(box) {
    const all = T.data(); const list = range ? all.slice(-range) : all;
    // 记录不满一周时在左边补空白日，免得一两根柱子撑满整张图
    while (list.length < 7) list.unshift({ d: addDay(list[0].d, -1), type: null, n: 0, ok: 0, newN: 0, acc: null, quiz: 0, vid: 0, min: 0, cs: 0, goalN: null, goalNew: 0, goalRev: 0, goalMin: null });
    let cur = list.findIndex(x => x.d === sel); if (cur < 0) cur = list.length - 1;
    const src = all.some(x => x.d === list[cur].d) ? all : list;
    box.innerHTML = `<div class="row between"><h2 style="margin:0">每日学习趋势</h2><div class="tr-range">${[[7, '7 天'], [14, '14 天'], [30, '30 天'], [0, '全部']].map(([k, t]) => `<button class="${range === k ? 'on' : ''}" data-tr="r${k}">${t}</button>`).join('')}</div></div>
      ${tilesHtml(src, src.findIndex(x => x.d === list[cur].d))}
      <div class="tr-legend sub"><span><i class="a"></i>实际（未达标）</span><span><i class="b"></i>实际（达标）</span><span><i class="g"></i>应达到的目标</span><span>点某一天看详情</span></div><div class="tr-plots"></div>
      <p class="sub" style="margin:8px 0 0">${verdict(list)}</p>
      <details style="margin-top:6px"><summary class="sub">目标怎么算的 · 数据表</summary>
        <p class="sub">做题量：把没做过的真题平均分到剩下的学习日，再加当天到期的复习（每天最多算 ${REV_CAP} 道）；某天少做，没做完的会摊到后面，目标就会升高。模考日不排新题，改为一套卷 ${PAPER} 题；考前 7 天起只算复习。正确率：冲 85 分要保持在 85%。时长：设置里的每天可用时间；实际时长 = 做题计时 + 当天打勾的网课估算时长，所以看完课记得打勾。</p>
        <div style="overflow-x:auto"><table class="t"><tr><th>日期</th><th class="right">做题 / 目标</th><th class="right">正确率</th><th class="right">分钟 / 目标</th></tr>${list.slice().reverse().filter(x => x.goalN != null || x.n).map(x => `<tr><td>${full(x)}</td><td class="right num">${x.n} / ${x.goalN == null ? '—' : x.goalN}</td><td class="right num">${pc(x.acc)}</td><td class="right num">${x.min} / ${x.goalMin == null ? '—' : x.goalMin}</td></tr>`).join('')}</table></div></details>`;
    const p = box.querySelector('.tr-plots'); const W = Math.max(260, Math.floor(p.clientWidth));
    p.innerHTML = panel(list, cur, W, { name: '做题量（题）', h: 150, val: x => x.n, goal: x => x.goalN })
      + panel(list, cur, W, { name: '正确率', h: 110, val: x => x.acc == null ? null : x.acc * 100, goal: x => x.goalN == null ? null : ACC_GOAL * 100, lo: 50, hi: 100, pct: true, line: true })
      + panel(list, cur, W, { name: '学习时长（分钟）', h: 140, val: x => x.min, goal: x => x.goalMin, axis: true });
    box._list = list; box._w = p.clientWidth;
  }

  T.html = () => '<div class="card trend" data-trend></div>';
  T.mount = function () {
    const box = document.querySelector('[data-trend]'); if (!box) return;
    draw(box);
    box.onclick = e => {
      const b = e.target.closest('[data-tr]'), hit = e.target.closest('.tr-hit');
      if (b) { if (b.dataset.tr === 'today') sel = null; else range = +b.dataset.tr.slice(1); }
      else if (hit) { const x = box._list[+hit.dataset.i]; sel = x.d === E.today() ? null : x.d; }
      else return;
      draw(box);
    };
  };
  let rt; global.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const b = document.querySelector('[data-trend]'); const p = b && b.querySelector('.tr-plots'); if (p && p.clientWidth !== b._w) draw(b); }, 150); });
  // 页面一直开着跨过了换日时间：切回来时重画
  let day = null;
  document.addEventListener('visibilitychange', () => { if (document.hidden) day = E.today(); else if (day && day !== E.today()) { sel = null; T.mount(); } });
})(window);
