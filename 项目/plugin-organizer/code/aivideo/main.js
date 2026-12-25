/* 快节奏版 · 12 s / 8 硬切 / 30 拍
   所有视觉量 = f(t)，同参数重渲得到同帧。 */
(() => {
  'use strict';

  const is916 = innerWidth < innerHeight;
  document.body.classList.toggle('a916', is916);
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const W = innerWidth, H = innerHeight, CX = W / 2, CY = H / 2;
  const cssN = (n, d) => { const v = parseFloat(getComputedStyle(document.body).getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
  const ROWS_TOP = is916 ? 104 : 64;     // 面板内起点，给 13 行留足空间
  const ROWH = cssN('--rowH', is916 ? 60 : 40);

  /* ---------- 时间轴 ---------- */
  const TOTAL = 12000;
  const CUTS = [
    { id: 'c1', a: 0,    b: 1600 },
    { id: 'c2', a: 1600, b: 3200 },
    { id: 'c3', a: 3200, b: 4800 },
    { id: 'c4', a: 4800, b: 6400 },
    { id: 'c5', a: 6400, b: 8000 },  // 玻璃特写：音效表把它写在 8.15s，见下方对齐说明
    { id: 'c6', a: 8000, b: 9600 },
    { id: 'c7', a: 9600, b: 10800 },
    { id: 'c8', a: 10800, b: 12000 },
  ];
  // 音效表的 8 个 kick 落在 0/1.6/3.2/4.8/6.4/8.0/9.6/10.8 —— 与 CUTS 起点一一对应。
  const BEAT = 400;

  const SUBS = [
    { a: 100,   b: 1500,  text: '插件装多了，设置乱成一团' },
    { a: 1700,  b: 3100,  text: '13 项交织在一起' },
    { a: 3300,  b: 4700,  text: '官方 5 项 · 插件 8 项' },
    { a: 4900,  b: 6300,  text: '一条线，插件项整组归位' },
    { a: 6500,  b: 7900,  text: '不改宿主 DOM · 只加一层样式' },
    { a: 8100,  b: 9500,  text: '零侵入 / 自动计数 / 跟随语言' },
    { a: 9700,  b: 10700, text: '插件设置收纳' },
  ];

  /* ---------- 缓动 ---------- */
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const P = (t, a, d) => clamp((t - a) / d);
  const outQ = (x) => 1 - Math.pow(1 - x, 5);
  const outE = (x) => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  const outC = (x) => 1 - Math.pow(1 - x, 3);
  const inOutC = (x) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const lerp = (a, b, x) => a + (b - a) * x;
  const px = (v) => v.toFixed(2) + 'px';

  /* ---------- DOM ---------- */
  const el = {
    cuts: CUTS.map((c) => document.getElementById(c.id)),
    blobs: [$$('.blob')[0], $$('.blob')[1], $$('.blob')[2]],
    grids: $('#grids'),
    logo: $('.logo'), c1text: $('.c1text'),
    fastRows: $('#fastRows'), groupRows: $('#groupRows'),
    fastPanel: $('#fastPanel'), groupPanel: $('#groupPanel'),
    hugeMess: $('#hugeMess'), hugeTitle: $('#hugeTitle'), flashline: $('.flashline'),
    gDivider: $('.gDivider'), gTag: $('.gTag'), gCount: $('#gCount'), countNum: $('#countNum'),
    gCard: $('#gCard'), gSpots: $$('.gSpots i'), sheen: $('#sheen'),
    kws: [$('#kw1'), $('#kw2'), $('#kw3')],
    finale: $('#finale'), finaleSub: $('#finaleSub'),
    endMark: $('.endMark'), endUrl: $('#endUrl'),
    punch: $('#punch'), sub: $('#sub'), fade: $('#fade'),
  };

  const ROWS = [
    ['账号与余额', 0], ['通用设置', 0], ['模型', 0], ['内置插件', 0], ['Agent 预设', 0],
    ['WorkBuddy', 1], ['视觉模型', 1], ['已归档会话', 1], ['深度搜索', 1],
    ['日报订阅', 1], ['聊天导出', 1], ['主题商店', 1], ['快捷键', 1],
  ];

  function buildRows(host, cls) {
    return ROWS.map(([t, third], i) => {
      const d = document.createElement('div');
      d.className = 'fRow' + (third ? ' third' : '');
      d.innerHTML = '<span class="ic"></span><span class="tx"></span><span class="chev"></span>';
      d.querySelector('.tx').textContent = t;
      host.appendChild(d);
      return { el: d, i, third };
    });
  }
  const fastRowEls = buildRows(el.fastRows);
  const groupRowEls = buildRows(el.groupRows);

  /* ---------- 氛围：随拍点跳动 ---------- */
  function renderAtmos(t) {
    const beat = t / BEAT;
    const pulse = Math.pow(1 - (beat % 1), 3);          // 每拍一次能量峰值
    const half = Math.pow(1 - ((beat * 2) % 1), 4);     // 反拍次级
    const br = 0.35 + 0.5 * pulse + 0.2 * half;

    const pos = [
      { x: CX - W * .22, y: CY - H * .12, o: .5 },
      { x: CX + W * .24, y: CY + H * .08, o: .34 },
      { x: CX - W * .02, y: CY + H * .26, o: .24 },
    ];
    el.blobs.forEach((b, i) => {
      const dx = Math.sin(t / 900 + i * 2.1) * 60;
      const dy = Math.cos(t / 1100 + i * 2.1) * 44;
      const sc = 0.92 + 0.14 * br + i * .02;
      b.style.transform = `translate(-50%,-50%) translate3d(${px(pos[i].x + dx)},${px(pos[i].y + dy)},0) scale(${sc.toFixed(3)})`;
      b.style.opacity = (pos[i].o * (0.75 + 0.5 * br)).toFixed(3);
    });
    el.grids.style.opacity = (0.28 + 0.42 * pulse).toFixed(3);
    // 每个硬切后网格轻微旋一下，制造"跳切"的视觉重音
    el.grids.style.transform = `rotate(${(Math.floor(t / 1600) * 0.6).toFixed(2)}deg)`;
  }

  /* ---------- 卡点闪白 ---------- */
  function renderPunch(t) {
    let o = 0;
    // 硬切瞬间：强闪；C5→C6 底色都暗，额外加一档让切点读得出来
    for (const c of CUTS) {
      const d = t - c.a;
      if (d >= 0 && d < 130) {
        const boost = c.id === 'c6' ? 0.82 : 0.5;
        o = Math.max(o, boost * (1 - d / 130));
      }
    }
    // 拍点：弱闪
    const bp = (t % BEAT) / BEAT;
    if (bp < 0.09) o = Math.max(o, 0.14 * (1 - bp / 0.09));
    el.punch.style.opacity = o.toFixed(3);
  }

  /* ---------- 当前镜头 ---------- */
  function activeCut(t) {
    for (let i = 0; i < CUTS.length; i += 1) {
      if (t >= CUTS[i].a && t < CUTS[i].b) return i;
    }
    return CUTS.length - 1;
  }

  function renderCut(i, t) {
    el.cuts.forEach((c, k) => c.classList.toggle('on', k === i));
    const c = CUTS[i];
    const lt = t - c.a;                    // 镜头内时间
    const d = c.b - c.a;
    // 每个镜头都有 0→1 的推进感：轻微推近
    const push = 1 + 0.055 * outC(lt / d);
    const cam = el.cuts[i];
    cam.style.transform = `scale(${push.toFixed(4)})`;
    // 入镜第一帧的快速位移
    const kick = (1 - outQ(P(lt, 0, 180))) * 26;
    cam.style.setProperty('--kick', px(kick));

    switch (c.id) {
      case 'c1': return renderC1(lt, kick);
      case 'c2': return renderC2(lt, kick);
      case 'c3': return renderC3(lt, kick);
      case 'c4': return renderC4(lt, kick);
      case 'c5': return renderC5(lt, kick);
      case 'c6': return renderC6(lt, kick);
      case 'c7': return renderC7(lt, kick);
      case 'c8': return renderC8(lt, kick);
      default: return undefined;
    }
  }

  function renderC1(lt, kick) {
    el.logo.style.transform = `translate(-50%,-50%) translateY(${px(-kick)}) scale(${(1 + 0.05 * outQ(P(lt, 0, 300))).toFixed(3)})`;
    el.logo.style.opacity = P(lt, 0, 120).toFixed(3);
    el.c1text.style.transform = `translateX(-50%) translateY(${px(kick)})`;
    el.c1text.style.opacity = outC(P(lt, 120, 320)).toFixed(3);
    el.c1text.style.letterSpacing = `${lerp(0.22, 0.02, outQ(P(lt, 120, 500))).toFixed(3)}em`;
  }

  function layoutRows(rows, lt, grouped) {
    // 13 行必须完整落在面板内：16:9 面板高 600、9:16 高 1000
    const pitch = is916 ? 61 : 36;
    const shift = grouped ? (is916 ? 20 : 16) : 0;
    const stagger = 24;                       // 每行 24ms，13 行共 312ms —— 快
    rows.forEach(({ el: d, i, third }) => {
      const e = outQ(P(lt, 60 + i * stagger, 260));
      const y = ROWS_TOP + i * pitch + (third ? shift : 0);
      d.style.transform = `translate3d(${px((1 - e) * (is916 ? -40 : -30))},${px(y)},0)`;
      d.style.opacity = e.toFixed(3);
      d.style.filter = `blur(${((1 - e) * 3).toFixed(2)}px)`;
    });
  }

  function renderC2(lt, kick) {
    el.fastPanel.style.transform = `translate(-50%,-50%) translateY(${px(-kick)})`;
    layoutRows(fastRowEls, lt, false);
    // 「乱」字随拍点抖动
    const beat = Math.floor(lt / BEAT);
    const jx = (beat % 2 ? 1 : -1) * 6 * Math.pow(1 - (lt % BEAT) / BEAT, 2);
    // 竖屏 CSS 用 bottom + translateX(-50%) 居中；横屏用 top:50% + translateY(-50%)。
    // 这里必须按画幅选，否则会把竖屏的水平居中覆盖掉。
    const base = is916 ? 'translateX(-50%)' : 'translateY(-50%)';
    el.hugeMess.style.transform = `${base} translateX(${px(jx)}) scale(${(1 + 0.06 * outE(P(lt, 60, 400))).toFixed(3)})`;
    el.hugeMess.style.opacity = outE(P(lt, 0, 200)).toFixed(3);
  }

  function renderC3(lt, kick) {
    el.flashline.style.transform = `scaleX(${outC(P(lt, 0, 220)).toFixed(3)})`;
    el.flashline.style.opacity = (1 - P(lt, 900, 500)).toFixed(3);
    // 逐字：用整体 scale + 位移代替，速度更快
    const e = outQ(P(lt, 90, 300));
    el.hugeTitle.style.transform = `translate(-50%,-50%) translateY(${px((1 - e) * 60 - kick)}) scale(${(0.86 + 0.14 * e).toFixed(3)})`;
    el.hugeTitle.style.opacity = e.toFixed(3);
  }

  function renderC4(lt, kick) {
    el.groupPanel.style.transform = `translate(-50%,-50%) translateY(${px(-kick)})`;
    layoutRows(groupRowEls, lt, true);
    const lp = outC(P(lt, 220, 300));
    const divY = ROWS_TOP + 5 * (is916 ? 61 : 36) - 6 + (is916 ? 10 : 8);
    el.gDivider.style.top = px(divY);
    el.gDivider.style.opacity = lp.toFixed(3);
    el.gDivider.style.transform = `scaleX(${lp.toFixed(3)})`;
    const n = Math.round(outE(P(lt, 180, 620)) * 8);
    if (el.gCount.textContent !== String(n)) el.gCount.textContent = String(n);
    el.gTag.style.opacity = outC(P(lt, 260, 240)).toFixed(3);
    // 大数字从 8 弹到 1 再回到位，纯节奏重音
    const ce = outE(P(lt, 120, 520));
    const base = is916 ? 'translateX(-50%)' : 'translateY(-50%)';
    el.countNum.style.transform = `${base} scale(${(0.7 + 0.3 * ce).toFixed(3)})`;
    el.countNum.style.opacity = (0.35 + 0.65 * ce).toFixed(3);
  }

  function renderC5(lt, kick) {
    const e = outQ(P(lt, 0, 260));
    el.gCard.style.transform = `translate(-50%,-50%) perspective(1400px) rotateY(${lerp(6, 0, e).toFixed(2)}deg) scale(${(0.94 + 0.06 * e).toFixed(3)})`;
    const gp = [
      { x: CX - W * .27, y: CY - H * .18, ph: 0 },
      { x: CX + W * .27, y: CY + H * .12, ph: 2.2 },
      { x: CX - W * .02, y: CY + H * .32, ph: 4.1 },
    ];
    el.gSpots.forEach((b, i) => {
      const dx = Math.sin(lt / 300 + gp[i].ph) * 70;
      const dy = Math.cos(lt / 380 + gp[i].ph) * 50;
      b.style.transform = `translate(-50%,-50%) translate3d(${px(gp[i].x + dx)},${px(gp[i].y + dy)},0) scale(${(1 + 0.1 * Math.sin(lt / 220 + i)).toFixed(3)})`;
    });
    // 高光扫两次
    const sp = P(lt, 100, 1300);
    const s2 = (sp * 2) % 1;
    el.sheen.style.transform = `translateX(${lerp(-80, 170, s2).toFixed(2)}%)`;
    el.sheen.style.opacity = (Math.sin(s2 * Math.PI) * 0.95).toFixed(3);
  }

  function renderC6(lt, kick) {
    [80, 260, 440].forEach((st, i) => {
      const e = outQ(P(lt, st, 240));
      el.kws[i].style.transform = `translateX(-50%) translateY(${px((1 - e) * 30 + kick)}) scale(${(0.94 + 0.06 * e).toFixed(3)})`;
      el.kws[i].style.opacity = e.toFixed(3);
    });
  }

  function renderC7(lt, kick) {
    const e = outQ(P(lt, 40, 300));
    el.finale.style.transform = `translate(-50%,-50%) translateY(${px(-kick)}) scale(${(0.9 + 0.1 * e).toFixed(3)})`;
    el.finale.style.opacity = e.toFixed(3);
    el.finale.style.letterSpacing = `${lerp(0.16, 0.004, e).toFixed(3)}em`;
    el.finaleSub.style.opacity = outC(P(lt, 220, 320)).toFixed(3);
  }

  function renderC8(lt, kick) {
    el.endMark.style.transform = `translate(-50%,-50%) translateY(${px(-kick)})`;
    el.endMark.style.opacity = outQ(P(lt, 0, 200)).toFixed(3);
    el.endUrl.style.opacity = outC(P(lt, 180, 360)).toFixed(3);
    el.endUrl.style.transform = `translateX(-50%) translateY(${px(kick)})`;
  }

  /* ---------- 字幕 ---------- */
  function renderSub(t) {
    const s = SUBS.find((x) => t >= x.a && t <= x.b);
    if (!s) { el.sub.style.opacity = '0'; return; }
    if (el.sub.dataset.txt !== s.text) { el.sub.textContent = s.text; el.sub.dataset.txt = s.text; }
    const i = outQ(P(t, s.a, 140));
    const o = 1 - inOutC(P(t, s.b - 160, 160));
    el.sub.style.opacity = Math.min(i, o).toFixed(3);
    el.sub.style.transform = `translateY(${px((1 - i) * 12)}) scale(${(0.96 + 0.04 * i).toFixed(3)})`;
  }

  /* ---------- 淡出 ---------- */
  function renderFade(t) {
    let o = 0;
    if (t < 260) o = 1 - outC(P(t, 0, 260));
    if (t > 11600) o = inOutC(P(t, 11600, 400));
    el.fade.style.opacity = o.toFixed(3);
  }

  function render(t) {
    renderAtmos(t);
    renderPunch(t);
    renderCut(activeCut(t), t);
    renderSub(t);
    renderFade(t);
  }

  /* ---------- 对外 ---------- */
  window.__seek = (t) => {
    const v = clamp(Number(t) || 0, 0, TOTAL);
    render(v);
    return v;
  };
  window.__duration = TOTAL;
  window.__timeline = { total: TOTAL, cuts: CUTS, beat: BEAT, subs: SUBS };
  window.__fonts = {};

  (async () => {
    try {
      await Promise.all([
        document.fonts.load('700 120px InterD'),
        document.fonts.load('500 40px InterD'),
        document.fonts.load('400 32px InterV'),
      ]);
      await document.fonts.ready;
    } catch (e) { console.warn('font:', e); }
    window.__fonts = {
      bold: document.fonts.check('700 120px InterD'),
      med: document.fonts.check('500 40px InterD'),
      cjk: document.fonts.check('400 20px "Noto Sans CJK SC"'),
    };
    render(0);
    requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
  })();
})();
