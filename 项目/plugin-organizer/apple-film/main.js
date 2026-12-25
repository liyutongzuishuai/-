/* ==========================================================================
   插件设置收纳 · Apple 风短片 — 时间驱动层
   所有视觉量 = f(t)。没有任何 CSS transition，截图即真相。
   ========================================================================== */
(() => {
  'use strict';

  const is916 = window.innerWidth < window.innerHeight;
  document.body.classList.toggle('a916', is916);

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------------- 时间轴（毫秒） ---------------- */
  const TL = {
    total: 26000,
    s1: [0, 3400],
    s2: [3400, 7600],
    s3: [7600, 11000],
    s4: [11000, 15600],
    s5: [15600, 19400],
    s6: [19400, 23000],
    s7: [23000, 26000],
    blackouts: [                // 黑场交叉：[亮→黑起, 全黑, 黑→亮止]
      [0, 0, 640],
      [15320, 15720, 16200],
      [19020, 19420, 19920],
      [25620, 25820, 26000],
    ],
  };

  /* ---------------- 缓动 ---------------- */
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const P = (t, start, dur) => clamp((t - start) / dur);
  const outQuint = (x) => 1 - Math.pow(1 - x, 5);
  const outExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
  const outCubic = (x) => 1 - Math.pow(1 - x, 3);
  const inOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const smooth = (x) => x * x * (3 - 2 * x);
  const spring = (x, damp = 7.2, freq = 11) =>
    x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-damp * x) * Math.cos(freq * x);
  const lerp = (a, b, x) => a + (b - a) * x;

  /* ---------------- 布局 ---------------- */
  const W = window.innerWidth;
  const H = window.innerHeight;
  const CX = W / 2;
  const CY = H / 2;

  const cssNum = (name, def) => {
    const v = getComputedStyle(document.body).getPropertyValue(name);
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : def;
  };
  const ROWS_TOP = cssNum('--rowsTop', 100);

  const LAY = is916
    ? { ebGap: -586, bigY: -128, pnY: -80, pcGap: 170, markY: -232, kwY: 250, tailY: 350,
        pitchA: 68, pitchB: 56, shift: 36, rowH: 56 }
    : { ebGap: -394, bigY: -72, pnY: -44, pcGap: 138, markY: -170, kwY: 132, tailY: 200,
        pitchA: 46, pitchB: 38, shift: 26, rowH: 36 };

  /* ---------------- 文案数据 ---------------- */
  const ROWS = [
    { t: '账号与余额', third: false },
    { t: '通用设置',   third: false },
    { t: '模型',       third: false },
    { t: '内置插件',   third: false },
    { t: 'Agent 预设', third: false },
    { t: 'WorkBuddy',  third: true },
    { t: '视觉模型',   third: true },
    { t: '已归档会话', third: true },
    { t: '深度搜索',   third: true },
    { t: '日报订阅',   third: true },
    { t: '聊天导出',   third: true },
    { t: '主题商店',   third: true },
    { t: '快捷键',     third: true },
  ];
  const THIRD_COUNT = ROWS.filter((r) => r.third).length; // 8

  const SUBS = [
    { a: 4300,  b: 7280,  text: '插件装得越多，设置越乱。' },
    { a: 12360, b: 15240, text: '一条线，把插件提供的收到一起。' },
    { a: 16420, b: 18980, text: '零改动宿主，只加一层样式。' },
  ];

  /* ---------------- DOM ---------------- */
  const el = {
    fade: $('#fade'),
    grids: $('#grids'),
    blobs: [$('.blob.b1'), $('.blob.b2'), $('.blob.b3')],
    s1: $('#s1'),
    logoWrap: $('#logoWrap'),
    bars: [$('#bar1'), $('#bar2'), $('#bar3')],
    baseline: $('#baseline'),

    panelLayer: $('#panelLayer'),
    pEyebrow: $('#pEyebrow'),
    ebState: $('#ebState'),
    panel: $('#panel'),
    pRows: $('#pRows'),
    pDivider: $('#pDivider'),
    pTag: $('#pTag'),
    pCount: $('#pCount'),
    pFoot: $('#pFoot'),
    bigTitle: $('#bigTitle'),

    glassLayer: $('#glassLayer'),
    gCard: $('#gCard'),
    gBlobs: [$('#gb1'), $('#gb2'), $('#gb3')],
    sheen: $('#sheen'),

    s6: $('#s6'),
    pmark: $('#pmark'),
    pname: $('#pname'),
    pcode: $('#pcode'),

    s7: $('#s7'),
    kwRow: $('#kwRow'),
    kws: [$('#kw1'), $('#kw2'), $('#kw3')],
    dots: $$('#kwRow .dot'),
    tail: $('#tail'),

    sub0: $('#sub0'),
    wipe: $('#wipe'),
  };

  /* ---------------- 构建行 ---------------- */
  const rowEls = [];
  ROWS.forEach((r, i) => {
    const d = document.createElement('div');
    d.className = 'pRow' + (r.third ? ' third' : '');
    d.innerHTML =
      '<span class="ic"></span><span class="tx"></span><span class="chev"></span>';
    d.querySelector('.tx').textContent = r.t;
    el.pRows.appendChild(d);
    rowEls.push(d);
  });

  /* ---------------- 逐字拆分 ---------------- */
  function splitChars(node, text) {
    node.textContent = '';
    const out = [];
    for (const ch of Array.from(text)) {
      const wrap = document.createElement('span');
      wrap.className = 'ch';
      const inner = document.createElement('i');
      inner.textContent = ch;
      wrap.appendChild(inner);
      node.appendChild(wrap);
      out.push(inner);
    }
    return out;
  }
  const bigChars = splitChars(el.bigTitle, '该分组了。');
  const nameChars = splitChars(el.pname, '插件设置收纳');

  /* ---------------- 渲染 ---------------- */
  const px = (v) => v.toFixed(2) + 'px';

  function renderBlackout(t) {
    let o = 0;
    for (const [inStart, full, outEnd] of TL.blackouts) {
      if (t < inStart || t > outEnd) continue;
      if (t <= full) {
        // 亮 → 黑
        const p = inStart === full ? 1 : inOutCubic(P(t, inStart, full - inStart));
        o = p;
      } else {
        // 黑 → 亮
        o = 1 - inOutCubic(P(t, full, outEnd - full));
      }
      o = clamp(o) * 1;
      break;
    }
    el.fade.style.opacity = o.toFixed(3);
  }

  function renderBlobs(t) {
    // 底色光晕：随场景移动，S5 时让位给特写光斑
    const s5f = P(t, 15200, 900);
    const s6f = P(t, 19400, 1400);
    const base = 1 - s5f * 0.86;
    const lift = 1 + s6f * 0.22;

    // 呼吸：周期 6.5s，与配乐 4 拍对齐
    const br = 0.5 + 0.5 * Math.sin((t / 6500) * Math.PI * 2);

    const pos = [
      { x: CX - W * 0.20, y: CY - H * 0.10, o: 0.50 },
      { x: CX + W * 0.22, y: CY + H * 0.06, o: 0.34 },
      { x: CX - W * 0.02, y: CY + H * 0.24, o: 0.22 },
    ];
    el.blobs.forEach((b, i) => {
      const drift = is916 ? 46 : 78;
      const ph = i * 2.1;
      const dx = Math.sin(t / 5200 + ph) * drift;
      const dy = Math.cos(t / 6300 + ph) * drift * 0.7;
      const sc = 0.94 + 0.10 * br + i * 0.015;
      b.style.transform =
        `translate(-50%,-50%) translate3d(${px(pos[i].x + dx)},${px(pos[i].y + dy)},0) scale(${sc.toFixed(3)})`;
      b.style.opacity = ((pos[i].o + 0.06 * br) * base * lift).toFixed(3);
    });

    // 网格：只在"看清单"时出现，其余全隐
    const gridIn = Math.max(
      P(t, 3500, 700) * (1 - P(t, 14200, 900)),
      0.20 * P(t, 22600, 1200) * (1 - P(t, 25300, 700))
    );
    el.grids.style.opacity = (gridIn * (is916 ? 0.85 : 1)).toFixed(3);
  }

  function renderS1(t) {
    const [a, b] = TL.s1;
    const out = 1 - P(t, b - 560, 560); // 尾段淡出
    el.s1.style.opacity = P(t, 260, 460).toFixed(3);

    const gap = lerp(46, 27, outQuint(P(t, 420, 1150)));
    const tops = [-gap, 0, gap];

    el.bars.forEach((bar, i) => {
      const st = 380 + i * 92;
      const p = P(t, st, 880);
      const e = outQuint(p);
      const clip = clamp(1 - e); // 0 → 1 → 从中间长出来
      bar.style.clipPath = `inset(0 ${(clip * 50).toFixed(2)}% 0 ${(clip * 50).toFixed(2)}%)`;
      bar.style.transform = `translateY(${px(tops[i])})`;
      bar.style.opacity = (e * (0.55 + 0.45 * e)).toFixed(3);
      bar.style.filter = `blur(${(1 - e) * 3}px)`;
    });

    const bp = P(t, 1360, 720);
    el.baseline.style.transform = `scaleX(${outQuint(bp).toFixed(3)})`;
    el.baseline.style.opacity = (bp * (1 - P(t, 2300, 500)) * 0.9).toFixed(3);

    // 尾段：整体上浮 + 隐去
    el.logoWrap.style.transform =
      `translate(-50%,-50%) translateY(${px(-18 * (1 - out))})`;
    el.logoWrap.style.opacity = out.toFixed(3);
  }

  /* 面板：贯穿 S2/S3/S4 的单一对象 */
  function panelState(t) {
    // S2 落位
    const enter = spring(P(t, 3380, 1050));
    // S3 下沉失焦
    const sink = inOutCubic(P(t, 7600, 900));
    // S4 复位对焦
    const back = inOutCubic(P(t, 11000, 720));

    const y = (1 - enter) * 78 + sink * 118 - back * 118;
    const sc = lerp(0.955, 1, enter) * (1 - sink * 0.055) + back * (0.945 * 0.055);
    const blur = sink * 9.2 - back * 9.2;
    const bright = 1 - sink * 0.70 + back * 0.70;

    return { enter, y, sc: sc - (1 - enter) * 0.0, blur: Math.max(0, blur), bright };
  }

  function renderPanel(t) {
    const on = clamp(P(t, 3300, 420) * (1 - P(t, 15300, 620)));
    el.panelLayer.style.opacity = on.toFixed(3);
    // 不可见时彻底移出合成树：S1/S5/S6/S7 不必为一块看不见的玻璃付渲染成本
    el.panelLayer.style.visibility = on > 0.002 ? 'visible' : 'hidden';
    if (on <= 0.001) return;

    const st = panelState(t);
    el.panel.style.transform =
      `translate(-50%,-50%) translateY(${px(st.y)}) scale(${st.sc.toFixed(4)})`;
    el.panel.style.filter =
      `blur(${st.blur.toFixed(2)}px) brightness(${st.bright.toFixed(3)})`;

    // 整个面板层的缓慢推近（S4 镜头）
    const push = P(t, 11000, 4600);
    el.panelLayer.style.transform = `scale(${(1 + 0.032 * outCubic(push)).toFixed(4)})`;

    // eyebrow
    const eb = outCubic(P(t, 3620, 620));
    el.pEyebrow.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.ebGap + (1 - eb) * 10)})`;
    el.pEyebrow.style.opacity = eb.toFixed(3);

    // ---- 行：stagger 入场 + 分组位移 ----
    const group = spring(P(t, 11380, 980));       // 0 → 1，轻微过冲
    const pitch = lerp(LAY.pitchA, LAY.pitchB, inOutCubic(P(t, 11150, 1250)));
    const squeeze = P(t, 6400, 1100);              // S2 尾段再挤一点

    rowEls.forEach((d, i) => {
      const t0 = 3880 + i * 58;
      const p = P(t, t0, 560);
      const e = outQuint(p);
      const isThird = i >= 5;

      const baseY = i * pitch + (isThird ? LAY.shift * group : 0);
      // 最后三行在 S2 尾段轻微重叠，制造"塞不下"的观感
      const overlap = i >= 10 ? (i - 9) * -2.4 * squeeze : 0;
      const y = baseY + overlap;
      const x = (1 - e) * (is916 ? -34 : -26);

      d.style.transform = `translate3d(${px(x)},${px(y)},0)`;
      d.style.opacity = (e * (isThird ? 0.98 : 1)).toFixed(3);
      d.style.filter = `blur(${((1 - e) * 3.2).toFixed(2)}px)`;
    });

    // ---- 分隔线 ----
    const lineP = outCubic(P(t, 11820, 780));
    const dividerY = ROWS_TOP + 5 * pitch - 6 + (LAY.shift * group) / 2;
    el.pDivider.style.top = px(dividerY);
    el.pDivider.style.opacity = lineP.toFixed(3);
    el.pDivider.style.transform = `scaleX(${lineP.toFixed(4)})`;
    // 一次呼吸的高光
    const glow = 0.35 + 0.30 * Math.sin(clamp(P(t, 11820, 2400)) * Math.PI);
    el.pDivider.style.boxShadow = `0 0 ${px(10 + 14 * glow)} rgba(160,190,255,${(0.18 + 0.30 * glow).toFixed(3)})`;

    // ---- 计数胶囊 ----
    const tagP = outCubic(P(t, 12240, 640));
    el.pTag.style.opacity = tagP.toFixed(3);
    el.pTag.style.transform =
      `translate(-50%,-50%) scale(${(0.90 + 0.10 * tagP).toFixed(3)})`;
    const num = Math.round(outExpo(P(t, 11980, 980)) * THIRD_COUNT);
    if (el.pCount.textContent !== String(num)) el.pCount.textContent = String(num);

    // ---- 底部"已分组" ----
    const footP = outCubic(P(t, 12780, 620));
    el.pFoot.style.opacity = footP.toFixed(3);
    el.pFoot.style.transform = `translateY(${px((1 - footP) * 8)})`;

    // ---- S3 大字 ----
    const titleOn = P(t, 8180, 200) * (1 - P(t, 9760, 520));
    el.bigTitle.style.opacity = titleOn.toFixed(3);
    el.bigTitle.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.bigY - 18 * (1 - P(t, 9760, 520)))})`;
    bigChars.forEach((c, i) => {
      const p = P(t, 8200 + i * 74, 660);
      const e = outQuint(p);
      c.style.transform = `translateY(${((1 - e) * 108).toFixed(2)}%)`;
      c.style.opacity = (0.25 + 0.75 * e).toFixed(3);
    });

    // eyebrow 文案状态
    const stateTxt = t >= 11380 ? 'AFTER' : 'BEFORE';
    if (el.ebState.textContent !== stateTxt) el.ebState.textContent = stateTxt;
  }

  function renderGlass(t) {
    const on = P(t, 15920, 520) * (1 - P(t, 18960, 560));
    el.glassLayer.style.opacity = on.toFixed(3);
    el.glassLayer.style.visibility = on > 0.002 ? 'visible' : 'hidden';
    if (on <= 0.001) return;

    // 卡片：立体斜入 → 回正
    const p = outQuint(P(t, 15960, 1250));
    const ry = lerp(7.4, 0, p);
    const rx = lerp(-4.6, 0, p);
    const sc = lerp(0.925, 1.028, outCubic(P(t, 15960, 4200)));
    el.gCard.style.transform =
      `translate(-50%,-50%) perspective(1500px) rotateY(${ry.toFixed(2)}deg)` +
      ` rotateX(${rx.toFixed(2)}deg) scale(${sc.toFixed(4)})`;

    // 卡片内高光呼吸
    const br = 0.5 + 0.5 * Math.sin((t / 3800) * Math.PI * 2);
    el.gCard.style.boxShadow =
      `0 60px 120px rgba(0,0,0,.62),` +
      ` 0 6px 22px rgba(0,0,0,.40),` +
      ` inset 0 0 0 1px rgba(255,255,255,.12),` +
      ` inset 0 34px 70px rgba(255,255,255,.055),` +
      ` inset 0 1px 0 rgba(255,255,255,${(0.42 + 0.18 * br).toFixed(3)}),` +
      ` inset 0 -1px 0 rgba(255,255,255,.08)`;

    // 三个光斑在玻璃背后缓慢漂移
    // 三个光斑骑在卡片边界上：颜色在卡片内外连续，玻璃才"透"而不是"自己发光"
    const gpos = [
      { x: CX - W * 0.265, y: CY - H * 0.175, s: 1.10, ph: 0.0 },
      { x: CX + W * 0.275, y: CY + H * 0.115, s: 0.98, ph: 2.2 },
      { x: CX - W * 0.015, y: CY + H * 0.315, s: 0.88, ph: 4.1 },
    ];
    el.gBlobs.forEach((b, i) => {
      const d = is916 ? 54 : 88;
      const dx = Math.sin(t / 4600 + gpos[i].ph) * d;
      const dy = Math.cos(t / 5900 + gpos[i].ph) * d * 0.8;
      b.style.transform =
        `translate(-50%,-50%) translate3d(${px(gpos[i].x + dx)},${px(gpos[i].y + dy)},0)` +
        ` scale(${(gpos[i].s * (1 + 0.04 * Math.sin(t / 3100 + i))).toFixed(3)})`;
      b.style.opacity = (0.55 + 0.10 * Math.sin(t / 2700 + i * 1.7)).toFixed(3);
    });

    // 一道高光斜扫
    const sp = P(t, 17500, 1500);
    const sx = lerp(-80, 170, sp);
    el.sheen.style.transform = `translateX(${sx.toFixed(2)}%)`;
    el.sheen.style.opacity = (Math.sin(clamp(sp) * Math.PI) * 0.95).toFixed(3);
  }

  function renderS6(t) {
    const on = P(t, 19520, 620) * (1 - P(t, 25600, 420));
    el.s6.style.opacity = on.toFixed(3);
    if (on <= 0.001) return;

    // 标题在 S7 期间上移，给下方关键词腾位
    const up = inOutCubic(P(t, 22650, 900));
    el.pname.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.pnY - 26 * up)})`;

    const mk = outCubic(P(t, 19980, 760));
    el.pmark.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.markY - 26 * up + (1 - mk) * 12)})`;
    el.pmark.style.opacity = (mk * 0.88).toFixed(3);

    nameChars.forEach((c, i) => {
      const p = P(t, 19620 + i * 82, 780);
      const e = outQuint(p);
      c.style.transform = `translateY(${((1 - e) * 112).toFixed(2)}%)`;
      c.style.opacity = (0.2 + 0.8 * e).toFixed(3);
    });

    const pc = outCubic(P(t, 20420, 900));
    el.pcode.style.opacity = (pc * 0.95).toFixed(3);
    el.pcode.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.pcGap - 26 * up + (1 - pc) * 10)})`;
    el.pcode.style.letterSpacing = `${lerp(0.44, 0.30, pc).toFixed(3)}em`;
  }

  function renderS7(t) {
    const on = P(t, 22700, 520) * (1 - P(t, 25500, 500));
    el.s7.style.opacity = on.toFixed(3);
    if (on <= 0.001) return;

    el.kwRow.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.kwY)})`;
    [22860, 23120, 23380].forEach((st, i) => {
      const p = P(t, st, 620);
      const e = outQuint(p);
      el.kws[i].style.opacity = e.toFixed(3);
      el.kws[i].style.transform = `translateY(${px((1 - e) * 14)})`;
      if (el.dots[i]) el.dots[i].style.opacity = (P(t, st + 90, 620) * 0.9).toFixed(3);
    });

    const tp = outCubic(P(t, 23620, 700));
    el.tail.style.opacity = (tp * 0.95).toFixed(3);
    el.tail.style.transform =
      `translate(-50%,-50%) translateY(${px(LAY.tailY + (1 - tp) * 10)})`;
  }

  function renderSubs(t) {
    const cur = SUBS.find((s) => t >= s.a - 260 && t <= s.b + 300);
    if (!cur) {
      el.sub0.style.opacity = '0';
      return;
    }
    if (el.sub0.dataset.txt !== cur.text) {
      el.sub0.textContent = cur.text;
      el.sub0.dataset.txt = cur.text;
    }
    const inP = outCubic(P(t, cur.a, 420));
    const outP = 1 - inOutCubic(P(t, cur.b, 340));
    const k = clamp(Math.min(inP, outP));
    el.sub0.style.opacity = k.toFixed(3);
    el.sub0.style.transform = `translateY(${px((1 - inP) * 13 - (1 - outP) * 6)})`;
    el.sub0.style.filter = `blur(${((1 - inP) * 7).toFixed(2)}px)`;
  }

  function render(t) {
    renderBlackout(t);
    renderBlobs(t);
    renderS1(t);
    renderPanel(t);
    renderGlass(t);
    renderS6(t);
    renderS7(t);
    renderSubs(t);
  }

  /* ---------------- 对外接口 ---------------- */
  let cur = 0;
  window.__seek = (t) => {
    cur = clamp(Number(t) || 0, 0, TL.total);
    render(cur);
    return cur;
  };
  window.__duration = TL.total;
  window.__timeline = TL;
  window.__sceneMid = (id) => {
    const span = TL[id === 'panel' ? 's3' : id];
    return span ? (span[0] + span[1]) / 2 : 0;
  };
  window.__fonts = {};

  /* ---------------- 启动 ---------------- */
  (async () => {
    try {
      await Promise.all([
        document.fonts.load('700 120px InterD'),
        document.fonts.load('600 40px InterD'),
        document.fonts.load('300 40px InterD'),
        document.fonts.load('400 32px InterV'),
        document.fonts.load('500 20px InterV'),
      ]);
      await document.fonts.ready;
    } catch (e) {
      console.warn('font load issue', e);
    }

    window.__fonts = {
      interD700: document.fonts.check('700 120px InterD'),
      interD600: document.fonts.check('600 40px InterD'),
      interV400: document.fonts.check('400 20px InterV'),
      cjk: document.fonts.check('400 20px "Noto Sans CJK SC"'),
    };

    render(0);
    window.__seek(0);
    // 两帧后再报 ready，确保 backdrop-filter 已完成首次合成
    requestAnimationFrame(() => requestAnimationFrame(() => {
      window.__ready = true;
    }));
  })();
})();
