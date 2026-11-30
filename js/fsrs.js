/* FSRS-5 记忆调度算法（Free Spaced Repetition Scheduler）
 * 参考 open-spaced-repetition/fsrs4anki 公开的 FSRS-5 公式，使用官方默认参数。
 * 每道题维护：稳定性 S（记忆可保持的天数尺度）、难度 D（1~10）、上次复习时间。
 * 可提取概率 R(t) = (1 + F·t/S)^C，复习间隔按“目标记忆保持率”反推。
 */
(function (global) {
  'use strict';
  const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
    1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
  const DECAY = -0.5;
  const FACTOR = 19 / 81; // 使 R(S)=0.9
  const DAY = 86400000;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // 评分：1=忘了(错) 2=困难(对但不确定/蒙) 3=良好(对) 4=简单(又快又准)
  function initS(g) { return Math.max(0.1, W[g - 1]); }
  function initD(g) { return clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10); }
  function retrievability(elapsedDays, s) {
    if (!s || s <= 0) return 0;
    return Math.pow(1 + FACTOR * Math.max(0, elapsedDays) / s, DECAY);
  }
  function intervalFor(s, retention) {
    return (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  }
  function nextD(d, g) {
    const delta = -W[6] * (g - 3);
    const d1 = d + delta * (10 - d) / 9; // 线性阻尼
    return clamp(W[7] * initD(4) + (1 - W[7]) * d1, 1, 10); // 均值回归
  }
  function recallS(d, s, r, g) {
    const hard = g === 2 ? W[15] : 1;
    const easy = g === 4 ? W[16] : 1;
    return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
  }
  function forgetS(d, s, r) {
    const sf = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
    return Math.min(sf, s);
  }
  function shortTermS(s, g) { return s * Math.exp(W[17] * (g - 3 + W[18])); }

  // 学习日从凌晨 1:00 开始：0:00–0:59 仍算前一天（熬夜学完不会被切成两天）
  const DAY_START_H = 1, DAY_START = DAY_START_H * 3600000;
  /** 某时刻所在学习日的开始时间（那天的 1:00） */
  function startOfDay(t) { const d = new Date(t - DAY_START); d.setHours(0, 0, 0, 0); return d.getTime() + DAY_START; }

  /**
   * 对一张卡片应用一次作答评分，返回新卡片（不修改原对象）。
   * card: {state:'new'|'learning'|'review'|'relearning', s, d, last, due, reps, lapses}
   * opts: {now, retention, maxDue(可选，考试日前的复习截止时间戳)}
   */
  function review(card, g, opts) {
    const now = opts.now || Date.now();
    const retention = opts.retention || 0.9;
    const c = Object.assign({ state: 'new', s: 0, d: 0, last: 0, due: 0, reps: 0, lapses: 0 }, card);
    const elapsed = c.last ? (now - c.last) / DAY : 0;
    const sameDay = c.last && startOfDay(c.last) === startOfDay(now);

    if (c.state === 'new' || !c.s) {
      c.s = initS(g); c.d = initD(g);
    } else if (sameDay) {
      c.s = Math.max(0.1, shortTermS(c.s, g)); c.d = nextD(c.d, g);
    } else {
      const r = retrievability(elapsed, c.s);
      c.s = g === 1 ? forgetS(c.d, c.s, r) : recallS(c.d, c.s, r, g);
      c.d = nextD(c.d, g);
    }
    c.reps += 1;

    if (g === 1) {
      // 错了：进入（重）学习，10 分钟后在本轮内回炉；跨天未回炉则次日出现
      if (c.state === 'review') c.lapses += 1;
      c.state = c.state === 'new' || c.state === 'learning' ? 'learning' : 'relearning';
      c.due = now + 10 * 60000;
    } else {
      c.state = 'review';
      let days = Math.max(1, Math.round(intervalFor(c.s, retention)));
      if (g === 2) days = Math.max(1, Math.min(days, Math.round(intervalFor(c.s, retention) * 0.8)));
      let due = startOfDay(now) + days * DAY + 3 * 3600000; // 到期那天凌晨 4 点后到期（学习日 1:00 开始）
      if (opts.maxDue && due > opts.maxDue) due = Math.max(startOfDay(now) + DAY, opts.maxDue);
      c.due = due;
    }
    c.last = now;
    return c;
  }

  function cardR(card, now) {
    if (!card || card.state === 'new' || !card.s) return 0;
    return retrievability(((now || Date.now()) - card.last) / DAY, card.s);
  }

  global.FSRS = { review, retrievability, intervalFor, cardR, startOfDay, DAY, DAY_START, W };
})(window);
