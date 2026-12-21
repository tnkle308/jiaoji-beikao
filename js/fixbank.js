/* 题库纠错：原题库是从扫描试卷识别出来的，有一些识别错误。每次加载题库时自动修正（不改动缓存里的原始数据，可重复执行）。
 * 能按规则修好的：
 *   ① 几个选项粘成了一个（如“B 管理者，C.引导者 D.建设者”）→ 按选项字母拆开；E 被识别成 I 的也认；
 *   ② ①②③④ 被识别成 0、2、3、D 等 → 还原成圈码；题干里的圈码序号重复（①②③④③）→ 按顺序改正；
 *   ③ 选项末尾混进了下一题的题干 → 截掉；
 *   ④ 案例材料混在上一题的 E 选项里（“……根据资料回答 3、4 题 + 材料”）→ 拆出来，挂到对应的两道题上；
 *   ⑤ 案例题没挂上材料、但上一题的材料就是它的 → 补上；
 *   ⑥ 题干和选项末尾的页码、来源、零宽字符等杂质 → 删掉。
 * 修不好的（缺图、缺材料、缺正确选项）：标成 broken，不进任何刷题、复习、模考，题目页显示原因。
 */
(function (global) {
  'use strict';
  const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
  const BROKEN = {
    '2020-2-051': '这道题的四个选项是图片，题库里没有图',
    '2023-2-082': '题库缺少这道题的案例材料（张鑫、陈老师那段），现在挂的是另一个案例',
    '2023-2-083': '题库缺少这道题的案例材料（张鑫、陈老师那段），现在挂的是另一个案例',
    '2025-1-086': '题库里 D 项的文字丢了（和 C 项粘在一起），答案又包含 D，没法作答',
    '2025-1-091': '题库里 D 项的文字丢了（和 C 项粘在一起），答案又包含 D，没法作答',
    '2025-2-043': '题干中间缺了一段，正确选项 D 也缺失'
  };
  // 案例题没挂材料：用同一案例前一题的材料
  const RELINK = { '2014-4-084': '2014-4-083', '2015-1-089': '2015-1-088' };

  const clean = s => {
    s = String(s == null ? '' : s).replace(/[​﻿]/g, '');
    if (s.includes('「') !== s.includes('」')) s = s.replace(/[「」]/g, ''); // 落单的直角引号是识别杂质
    return s;
  };
  const numOf = q => +String(q.id).split('-').pop();

  /** ① 把粘在一起的选项按字母拆开 */
  function splitOptions(q) {
    if (q.qtype === '判断' || !Array.isArray(q.options)) return false;
    const need = Math.max(4, ...String(q.answer || '').split('').map(c => c.charCodeAt(0) - 64));
    if (q.options.length >= need) return false;
    const out = [];
    for (let o of q.options) {
      for (;;) {
        const L = String.fromCharCode(66 + out.length); // 当前这段之后应出现的下一个字母
        const alias = L === 'E' ? 'E|e|I|l' : L + '|' + L.toLowerCase();
        const re = new RegExp('(^|[\\s，,；;。]|[^A-Za-z])(' + alias + ')\\s*[\\.．、,，:：]\\s*');
        const m = o.slice(1).match(re);
        if (!m) break;
        const at = 1 + m.index + m[1].length;
        out.push(o.slice(0, at).replace(/[\s，,；;]+$/, ''));
        o = o.slice(at + m[0].length - m[1].length);
      }
      out.push(o);
    }
    if (out.length <= q.options.length || out.some(x => !x.trim())) return false;
    q.options = out.map(x => x.trim());
    return true;
  }
  /** ② 圈码 */
  function fixCircled(q) {
    let ch = false;
    const seq = q.stem.match(/[①-⑩]/g) || [];
    if (seq.length >= 3 && seq[0] === '①' && seq.some((c, i) => c !== CIRC[i])) {
      let k = 0; q.stem = q.stem.replace(/[①-⑩]/g, () => CIRC[k++] || '');
      ch = true;
    }
    if (!/[①-⑩]/.test(q.stem)) return ch;
    q.options = q.options.map(o => {
      if (!/^[\s0-9①-⑩DOo、,，]+$/.test(o) || !/[0-9DOo]/.test(o)) return o;
      const v = o.replace(/[\s、,，]/g, '').replace(/[DOo01]/g, '①').replace(/[2-9]/g, d => CIRC[+d - 1]);
      if (new Set(v).size !== v.length) return o;
      ch = true; return v;
    });
    return ch;
  }
  /** ⑥ 题干末尾的页码、来源等 */
  function cleanStem(s) {
    return s.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '')
      .replace(/\s*\d{4}年\d{1,2}月\d{1,2}日四川省教师招聘考试《教育公共基础》题\s*$/, '')
      .replace(/([）)。？?])\s*\d{1,2}\s*$/, '$1');
  }

  function fixBank(bank) {
    if (!bank || !Array.isArray(bank.questions) || bank._fixed) return bank;
    bank._fixed = 1;
    const mats = bank.materials = bank.materials || {};
    const byExam = {}; const byId = {};
    for (const q of bank.questions) { byId[q.id] = q; (byExam[q.exam] = byExam[q.exam] || []).push(q); }
    const log = {};
    // 材料开头的“目。”（上一句“……回答问题/题目”的残尾）、夹在中间的来源行
    for (const k in mats) {
      const t0 = mats[k]; if (typeof t0 !== 'string') continue;
      const t = clean(t0).replace(/^目。/, '').replace(/\d{4}年\d{1,2}月\d{1,2}日四川省教师招聘考试《教育公共基础》题/g, '');
      if (t !== t0) { mats[k] = t; (log['材料 ' + k] = log['材料 ' + k] || []).push('材料杂质'); }
    }
    const note = (q, what) => { (log[q.id] = log[q.id] || []).push(what); };
    for (const ex in byExam) {
      const qs = byExam[ex].sort((a, b) => numOf(a) - numOf(b));
      // 整套卷的选项末尾都带了题号（如“认知体验12”）
      const tailNum = qs.reduce((a, q) => a + (q.options || []).filter(o => /[一-龥]\d{1,2}$/.test(o)).length, 0) >= 3;
      qs.forEach((q, i) => {
        if (q.num !== numOf(q) && numOf(q)) q.num = numOf(q);
        const st0 = q.stem; q.stem = cleanStem(clean(q.stem)); if (q.stem !== st0) note(q, '题干杂质');
        q.options = (q.options || []).map(o => clean(o));
        if (tailNum) q.options = q.options.map(o => o.replace(/([一-龥])\d{1,2}$/, '$1'));
        if (splitOptions(q)) note(q, '拆开粘连的选项');
        if (fixCircled(q)) note(q, '还原圈码');
        // ④ 材料混在选项里
        q.options = q.options.map(o => {
          const m = o.match(/^([\s\S]*?)\s*根据(?:资料|材料)回答\s*\d+\s*[、,，]\s*\d+\s*题\s*([\s\S]*)$/);
          if (!m) return o;
          const mid = 'FX:' + q.id;
          if (m[2].length > 30) { mats[mid] = m[2].replace(/^[\s。，,.：:]+/, ''); qs.slice(i + 1, i + 3).forEach(n => { if (n.qtype !== '判断') { n.mat = mid; note(n, '补上案例材料'); } }); }
          note(q, '选项里拆出下一题的材料');
          return m[1];
        });
        // ③ 选项末尾混进了下一题的题干
        const next = qs[i + 1];
        if (next && next.stem) {
          const ns = next.stem.replace(/\s/g, '');
          q.options = q.options.map(o => {
            if (o.length < 30) return o;
            for (let k = 4; k + 14 <= o.length; k++) if (ns.includes(o.slice(k, k + 14).replace(/\s/g, ''))) { note(q, '截掉混进来的下一题'); return o.slice(0, k).trim(); }
            return o;
          });
        }
      });
    }
    for (const id in RELINK) { const q = byId[id], p = byId[RELINK[id]]; if (q && p && !q.mat && p.mat) { q.mat = p.mat; note(q, '补上案例材料'); } }
    for (const id in BROKEN) if (byId[id]) byId[id].broken = BROKEN[id];
    bank._fixLog = log;
    return bank;
  }
  global.FixBank = { fix: fixBank, BROKEN };
})(window);
