/* plugin-organizer · project intro — deterministic frame renderer.
   Every visual value is a pure function of the time passed to window.__seek(t).
   No keyframes, no transitions, no clocks: the renderer is the only player. */
(function () {
  'use strict';

  var W = 1920, H = 1080, SAFE = 950;

  /* ---------------- timeline ---------------- */
  var SCENE_IDS = ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10'];
  var UNIT = 13000;
  var FALLBACK = SCENE_IDS.map(function (id, i) {
    return { id: id, start: i * UNIT, duration: UNIT };
  });
  var timeline = FALLBACK.slice();
  var total = UNIT * SCENE_IDS.length;

  /* ---------------- math ---------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function prog(t, a, b) { if (b <= a) return t >= b ? 1 : 0; return clamp((t - a) / (b - a), 0, 1); }
  function ss(t, a, b) { var p = prog(t, a, b); return p * p * (3 - 2 * p); }
  function eo(t, a, b) { var p = prog(t, a, b); return 1 - Math.pow(1 - p, 3); }
  function eio(t, a, b) { var p = prog(t, a, b); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function px(v) { return (Math.round(v * 100) / 100) + 'px'; }
  function op(v) { return clamp(v, 0, 1).toFixed(4); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------------- dom ---------------- */
  function h(tag, cls, extra) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (extra) e.innerHTML = extra;
    return e;
  }
  function abs(e, x, y, w, hh) {
    e.style.position = 'absolute';
    e.style.left = px(x); e.style.top = px(y);
    if (w != null) e.style.width = px(w);
    if (hh != null) e.style.height = px(hh);
    return e;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  var root = document.getElementById('scenes');
  var scenes = [];

  function sceneEl(id) {
    var r = h('div', 'scene');
    r.id = id;
    var cam = h('div', 'cam');
    r.appendChild(cam);
    root.appendChild(r);
    return { root: r, cam: cam };
  }

  /* ---------------- real registration ledger ----------------
     Exactly the 15 rows of test-organizer.mjs SECTION_FIXTURE. */
  var FIXTURE = [
    { id: 'account', reg: '@deepseek-ai/dsh-client-ui-settings-account', order: -10 },
    { id: 'general', reg: '@deepseek-ai/dsh-client-ui-settings-general', order: 0 },
    { id: 'models', reg: '@deepseek-ai/dsh-client-ui-settings-models', order: 10 },
    { id: 'plugins', reg: '@deepseek-ai/dsh-client-ui-settings-plugins', order: 15 },
    { id: 'workbuddy-ai', reg: '@bushizhanghan/dsh-workmate', order: 16 },
    { id: 'agent-presets', reg: '@deepseek-ai/dsh-client-ui-agent-preset', order: 20 },
    { id: 'archived-sessions', reg: '@linxin666/dsh-session-archive', order: 25 },
    { id: 'dshp-vision-bridge', reg: '@dshp/vision-bridge', order: 25 },
    { id: 'im-assistant', reg: '@michengai/dsh-im-connect', order: 40 },
    { id: 'web-ui-plugins', reg: '@linxin666/dsh-client-ui-web-ui-settings', order: 110 },
    { id: 'skin-center', reg: '@linxin666/dsh-client-ui-skin-center', order: 120 },
    { id: 'pet', reg: '@linxin666/dsh-pet', order: 130 },
    { id: 'market', reg: '@linxin666/dsh-client-ui-market', order: 150 },
    { id: 'dsh-usage', reg: '@linxin666/dsh-usage', order: 151 },
    { id: 'plugin-settings', reg: 'dsh-qoder-connect', order: 900 }
  ];

  /* Mirrors planNav() in client.js: order asc, registration index as tie-break. */
  function planRows() {
    var rows = FIXTURE.map(function (r, i) {
      return { id: r.id, reg: r.reg, order: r.order, at: i, third: r.reg.indexOf('@deepseek-ai/') !== 0 };
    });
    rows.sort(function (a, b) { return (a.order - b.order) || (a.at - b.at); });
    var pluginPositions = [], firstPluginPosition = 0, builtInCount = 0;
    rows.forEach(function (r, i) {
      if (r.third) {
        pluginPositions.push(i + 1);
        if (firstPluginPosition === 0) firstPluginPosition = i + 1;
      } else { builtInCount += 1; }
    });
    return {
      rows: rows,
      pluginPositions: pluginPositions,
      firstPluginPosition: firstPluginPosition,
      builtInCount: builtInCount,
      pluginCount: pluginPositions.length
    };
  }
  var PLAN = planRows();
  var PLUGIN_SET = {};
  PLAN.pluginPositions.forEach(function (p) { PLUGIN_SET[p] = true; });

  /* ---------------- source excerpt ------------------------------------
     CODE is injected verbatim from client.js by the build script; every
     string below is a char-for-char copy of a line in that file. */
  var CODE = {"isThirdParty":[[30,"    function isThirdParty(entry) {"],[31,"      const options = optionsOf(entry);"],[32,"      const registrant = options.registrant;"],[33,"      if (typeof registrant === 'string' && registrant.length > 0) {"],[34,"        // Shipped client packages live under the @deepseek-ai scope; anything the"],[35,"        // user installed into the profile arrives under its own scope or bare name."],[36,"        return registrant.indexOf('@deepseek-ai/') !== 0;"],[37,"      }"],[38,"      return SHIPPED_SECTION_IDS.indexOf(options.id) === -1;"],[39,"    }"]],"planNav":[[62,"      rows.sort((a, b) => (a.order - b.order) || (a.registeredAt - b.registeredAt));"],[63,"      const pluginPositions = [];"],[64,"      let firstPluginPosition = 0;"],[65,"      let builtInCount = 0;"],[66,"      for (let i = 0; i < rows.length; i += 1) {"],[67,"        if (rows[i].thirdParty) {"],[68,"          pluginPositions.push(i + 1);"],[69,"          if (firstPluginPosition === 0) firstPluginPosition = i + 1;"],[70,"        } else {"],[71,"          builtInCount += 1;"],[72,"        }"],[73,"      }"]],"buildCss":[[117,"        first + '::before{' + ["],[118,"          'content:\"' + cssString(label) + '\"',"],[119,"          'position:absolute',"],[120,"          'left:12px',"],[121,"          'top:-20px',"],[122,"          'right:12px',"],[123,"          'color:var(--dsw-alias-label-tertiary)',"],[124,"          'font-size:11px',"],[125,"          'line-height:16px',"],[126,"          'letter-spacing:0.02em',"],[127,"          'white-space:nowrap',"],[128,"          'overflow:hidden',"],[129,"          'text-overflow:ellipsis',"],[130,"          'pointer-events:none'"],[131,"        ].join(';') + '}'"],[132,"      ].join('\\n');"]]};

  /* ---------------- tokenizer ---------------- */
  var KEYWORDS = {
    const: 1, let: 1, var: 1, function: 1, return: 1, if: 1, else: 1, for: 1, while: 1,
    new: 1, typeof: 1, undefined: 1, null: 1, true: 1, false: 1, class: 1, export: 1,
    import: 1, of: 1, in: 1, instanceof: 1, this: 1, void: 1, delete: 1, continue: 1,
    break: 1, try: 1, catch: 1, finally: 1, case: 1, switch: 1, default: 1, do: 1
  };

  function tokenize(src) {
    var out = [], i = 0, n = src.length;
    function isIdStart(c) { return /[A-Za-z_$]/.test(c); }
    function isId(c) { return /[A-Za-z0-9_$]/.test(c); }
    while (i < n) {
      var c = src.charAt(i);
      if (c === '/' && src.charAt(i + 1) === '/') {
        var e1 = src.indexOf('\n', i); if (e1 < 0) e1 = n;
        out.push(['cmt', src.slice(i, e1)]); i = e1; continue;
      }
      if (c === '/' && src.charAt(i + 1) === '*') {
        var e2 = src.indexOf('*/', i + 2); e2 = e2 < 0 ? n : e2 + 2;
        out.push(['cmt', src.slice(i, e2)]); i = e2; continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        var j = i + 1;
        while (j < n) {
          var cj = src.charAt(j);
          if (cj === '\\') { j += 2; continue; }
          j += 1;
          if (cj === c) break;
        }
        out.push(['str', src.slice(i, j)]); i = j; continue;
      }
      if (/[0-9]/.test(c)) {
        var k = i;
        while (k < n && /[0-9a-fA-FxX._]/.test(src.charAt(k))) k += 1;
        out.push(['num', src.slice(i, k)]); i = k; continue;
      }
      if (isIdStart(c)) {
        var m = i;
        while (m < n && isId(src.charAt(m))) m += 1;
        var word = src.slice(i, m);
        if (KEYWORDS[word]) { out.push(['kw', word]); }
        else {
          var q = m;
          while (q < n && src.charAt(q) === ' ') q += 1;
          out.push([src.charAt(q) === ':' ? 'prop' : 'id', word]);
        }
        i = m; continue;
      }
      if (c === ' ' || c === '\t') { out.push(['ws', c]); i += 1; continue; }
      out.push(['punc', c]); i += 1;
    }
    return out;
  }

  function highlight(src) {
    return tokenize(src).map(function (tk) {
      if (tk[0] === 'ws') return esc(tk[1]);
      return '<span class="k-' + tk[0] + '">' + esc(tk[1]) + '</span>';
    }).join('');
  }

  function codePanel(o) {
    var panel = h('div', 'codepanel');
    abs(panel, o.x, o.y, o.w, o.h);
    panel.innerHTML = '<div class="bar"><i></i><i></i><i></i><span>' + esc(o.file) + '</span></div>';
    var body = h('div', 'body');
    body.style.padding = '0';
    panel.appendChild(body);
    var lineH = o.lineH || 34;
    var nodes = [];
    o.lines.forEach(function (pair, i) {
      var ln = h('div', 'cl base');
      ln.style.top = px(14 + i * lineH);
      ln.style.height = px(lineH);
      ln.innerHTML = '<span class="ln" style="font-size:' + (o.lnSize || 15) + 'px">' + pair[0] +
        '</span><span class="src" style="font-size:' + (o.font || 22) + 'px">' + highlight(pair[1]) + '</span>';
      body.appendChild(ln);
      nodes.push(ln);
    });
    return { el: panel, lines: nodes, lineH: lineH, top: 14 };
  }

  /* ---------------- nav row widget ---------------- */
  function navRow(row, idx, width) {
    var r = h('div', 'row ' + (row.third ? 'plugin' : 'official'));
    r.style.width = px(width);
    r.style.height = '42px';
    r.innerHTML = '<span class="rg">' + pad2(idx) + '</span>' +
      '<span class="rid">' + esc(row.id) + '</span>' +
      '<span class="rreg">' + esc(row.reg) + '</span>' +
      '<span class="rbadge">' + (row.third ? '插件' : '官方') + '</span>';
    return r;
  }

  /* ================= s01 · 开场 ================= */
  function buildS01() {
    var sc = sceneEl('s01');
    var cam = sc.cam;

    var halo = h('div', 'halo');
    abs(halo, 960 - 380, 330 - 380, 760, 760);
    cam.appendChild(halo);

    var ring = h('div', 'orbits');
    abs(ring, 960 - 300, 330 - 300, 600, 600);
    ring.innerHTML = '<svg width="600" height="600" viewBox="0 0 600 600" fill="none">' +
      '<circle cx="300" cy="300" r="208" stroke="rgba(143,179,232,0.13)" stroke-width="1" stroke-dasharray="2 12"/>' +
      '<circle cx="300" cy="300" r="268" stroke="rgba(61,123,217,0.20)" stroke-width="1" stroke-dasharray="1 26"/>' +
      '</svg>';
    cam.appendChild(ring);

    var arc = h('div', 'orbits');
    abs(arc, 960 - 300, 330 - 300, 600, 600);
    arc.innerHTML = '<svg width="600" height="600" viewBox="0 0 600 600" fill="none">' +
      '<path d="M300 92 A208 208 0 0 1 448 150" stroke="rgba(143,179,232,0.50)" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M300 568 A268 268 0 0 1 68 380" stroke="rgba(61,123,217,0.44)" stroke-width="1.4" stroke-linecap="round"/>' +
      '</svg>';
    cam.appendChild(arc);

    var icon = h('div', 'iconwrap');
    abs(icon, 960 - 130, 330 - 130, 260, 260);
    icon.innerHTML = '<svg width="260" height="260" viewBox="0 0 64 64">' +
      '<g class="b0"><rect x="10" y="14" width="44" height="12" rx="4" fill="#3d7bd9"/></g>' +
      '<g class="b1"><rect x="10" y="30" width="30" height="8" rx="3" fill="#8fb3e8"/></g>' +
      '<g class="b2"><rect x="10" y="42" width="22" height="8" rx="3" fill="#c4d7f2"/></g>' +
      '</svg>';
    cam.appendChild(icon);
    var bars = [icon.querySelector('.b0'), icon.querySelector('.b1'), icon.querySelector('.b2')];

    var title = h('div', 's01title');
    title.style.top = '490px';
    var chars = [];
    '插件设置收纳'.split('').forEach(function (ch) {
      var s = h('span');
      s.textContent = ch;
      title.appendChild(s);
      chars.push(s);
    });
    cam.appendChild(title);

    var en = h('div', 's01en', 'plugin-organizer');
    en.style.top = px(632);
    cam.appendChild(en);

    var rule = h('div', 'rule');
    abs(rule, 960 - 300, 700, 600, 1);
    rule.style.transformOrigin = '50% 50%';
    rule.style.background = 'linear-gradient(90deg, rgba(143,179,232,0), rgba(143,179,232,.72) 50%, rgba(143,179,232,0))';
    cam.appendChild(rule);

    var tag = h('div', 's01tag', '把插件添加的设置入口，收纳到官方设置之下');
    tag.style.top = px(726);
    cam.appendChild(tag);

    var meta = h('div', 's01meta', '<b>0.2.x</b> WEB &nbsp;·&nbsp; <b>209</b> LINES &nbsp;·&nbsp; <b>MIT</b> LICENSE');
    meta.style.top = px(806);
    cam.appendChild(meta);

    function setBar(g, tx, ty, rot, o) {
      g.setAttribute('transform', 'translate(' + (Math.round(tx * 100) / 100) + ' ' + (Math.round(ty * 100) / 100) +
        ') rotate(' + (Math.round(rot * 100) / 100) + ' 32 32)');
      g.setAttribute('opacity', o.toFixed(3));
    }

    return {
      id: 's01', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'scale(' + (1 + 0.026 * p).toFixed(4) + ')';

        var hp = ss(lt, 120, 2200);
        halo.style.opacity = (0.42 + 0.58 * hp).toFixed(3);
        halo.style.transform = 'scale(' + (0.84 + 0.16 * hp + 0.018 * Math.sin(lt / 1500)).toFixed(4) + ')';

        ring.style.transform = 'rotate(' + (lt * 0.004).toFixed(3) + 'deg)';
        ring.style.opacity = op(0.9 * ss(lt, 0, 1400));
        arc.style.transform = 'rotate(' + (-18 + lt * 0.012).toFixed(3) + 'deg)';
        arc.style.opacity = op(0.95 * ss(lt, 400, 2400));

        var k0 = prog(lt, 150, 1600), k1 = prog(lt, 280, 1780), k2 = prog(lt, 420, 1980);
        var e0 = eo(lt, 150, 1600), e1 = eo(lt, 280, 1780), e2 = eo(lt, 420, 1980);
        var w0 = Math.sin(k0 * Math.PI * 2.2) * Math.exp(-4 * k0) * 10;
        var w1 = Math.sin(k1 * Math.PI * 2.2) * Math.exp(-4 * k1) * 9;
        var w2 = Math.sin(k2 * Math.PI * 2.2) * Math.exp(-4 * k2) * 8;
        setBar(bars[0], lerp(-116, 0, e0) + w0, lerp(-30, 0, e0), lerp(-8, 0, e0), 0.34 + 0.66 * ss(lt, 0, 1100));
        setBar(bars[1], lerp(104, 0, e1) + w1, lerp(-16, 0, e1), lerp(7, 0, e1), 0.34 + 0.66 * ss(lt, 120, 1250));
        setBar(bars[2], lerp(-84, 0, e2) + w2, lerp(44, 0, e2), lerp(-6, 0, e2), 0.34 + 0.66 * ss(lt, 240, 1400));

        var iconS = 0.86 + 0.14 * eo(lt, 300, 2200);
        icon.style.transform = 'scale(' + iconS.toFixed(4) + ')';

        for (var i = 0; i < chars.length; i++) {
          var q = eo(lt, 2350 + i * 110, 3150 + i * 110);
          chars[i].style.opacity = op(q);
          chars[i].style.transform = 'translateY(' + px((1 - q) * 46) + ') scale(' + (0.9 + 0.1 * q).toFixed(4) + ')';
        }

        var ep = eo(lt, 3450, 4300);
        en.style.opacity = op(ep);
        en.style.transform = 'translateY(' + px((1 - ep) * 26) + ')';
        en.style.letterSpacing = lerp(0.34, 0.20, eo(lt, 3450, 5600)).toFixed(3) + 'em';

        var rp = eo(lt, 3750, 5000);
        rule.style.transform = 'scaleX(' + rp.toFixed(4) + ')';
        rule.style.opacity = op(rp);

        var tp = eo(lt, 4200, 5200);
        tag.style.opacity = op(tp);
        tag.style.transform = 'translateY(' + px((1 - tp) * 22) + ')';

        var mp = eo(lt, 5000, 6000);
        meta.style.opacity = op(0.9 * mp);
        meta.style.letterSpacing = lerp(0.34, 0.22, eo(lt, 5000, 7000)).toFixed(3) + 'em';
      }
    };
  }
  scenes.push(buildS01());

  /* ================= s02 · 问题 ================= */
  function buildS02() {
    var sc = sceneEl('s02');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">02</span>问题');
    abs(eb, 150, 92, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '十五行设置，<span style="color:#8fb3e8">没有分组</span>');
    abs(title, 150, 120, 1100, 80);
    title.style.fontSize = '62px';
    cam.appendChild(title);

    var sub = h('div', 'mono dim');
    abs(sub, 152, 202, 1000, 30);
    sub.style.fontSize = '20px';
    sub.style.color = 'rgba(139,155,180,.86)';
    sub.textContent = "slots.entries('settings.section')  ·  5 shipped / 10 installed";
    cam.appendChild(sub);

    var list = h('div', 'navlist');
    abs(list, 150, 250, 1090, 694);
    cam.appendChild(list);

    var rows = [];
    PLAN.rows.forEach(function (row, i) {
      var r = navRow(row, i + 1, 1090);
      r.style.left = '0px';
      r.style.top = px(i * 46 + (row.third ? ((i % 3) - 1) * 2 : 0));
      r.style.opacity = '0';
      list.appendChild(r);
      rows.push(r);
    });

    var divider = h('div', 'rule');
    abs(divider, 1280, 250, 1, 650);
    divider.style.width = '1px';
    divider.style.height = '650px';
    divider.style.background = 'linear-gradient(180deg, rgba(139,155,180,.28), rgba(139,155,180,.04))';
    cam.appendChild(divider);

    var s1 = h('div', 'stat official');
    abs(s1, 1320, 268, 460, 130);
    s1.innerHTML = '<div class="v">00</div><div class="k">官方自带 · @deepseek-ai/*</div>';
    cam.appendChild(s1);

    var s2 = h('div', 'stat plugin');
    abs(s2, 1320, 434, 460, 130);
    s2.innerHTML = '<div class="v">00</div><div class="k">插件提供 · 用户安装</div>';
    cam.appendChild(s2);

    var s3 = h('div', 'stat total');
    abs(s3, 1320, 600, 460, 130);
    s3.innerHTML = '<div class="v">00</div><div class="k">总计注册行</div>';
    cam.appendChild(s3);

    var note = h('div');
    abs(note, 1322, 762, 470, 140);
    note.style.fontSize = '21px';
    note.style.lineHeight = '1.65';
    note.style.color = 'rgba(139,155,180,.94)';
    note.innerHTML = '它们按注册顺序交织在一起。<br>问题不是功能缺失，<br>而是<b style="color:#dfa3a9;font-weight:500">缺少一条分组线</b>。';
    cam.appendChild(note);

    var v1 = s1.querySelector('.v'), v2 = s2.querySelector('.v'), v3 = s3.querySelector('.v');

    return {
      id: 's02', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'translateY(' + px(-14 * p) + ') scale(' + (1 + 0.012 * p).toFixed(4) + ')';

        eb.style.opacity = op(ss(lt, 0, 700));
        title.style.opacity = op(eo(lt, 100, 900));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 100, 900)) * 18) + ')';
        sub.style.opacity = op(eo(lt, 500, 1300));

        for (var i = 0; i < rows.length; i++) {
          var q = eo(lt, 720 + i * 215, 1240 + i * 215);
          var third = PLAN.rows[i].third;
          rows[i].style.opacity = op(q);
          rows[i].style.transform = 'translateX(' + px((1 - q) * -34 + (third ? 12 : 0)) + ')';
        }

        v1.textContent = pad2(Math.round(5 * eio(lt, 2500, 4200)));
        v2.textContent = pad2(Math.round(10 * eio(lt, 2900, 5000)));
        v3.textContent = pad2(Math.round(15 * eio(lt, 3400, 5600)));
        s1.style.opacity = op(ss(lt, 2300, 3100));
        s2.style.opacity = op(ss(lt, 2750, 3550));
        s3.style.opacity = op(ss(lt, 3200, 4000));
        divider.style.opacity = op(ss(lt, 2200, 3200));
        note.style.opacity = op(eo(lt, 5600, 6800));
        note.style.transform = 'translateY(' + px((1 - eo(lt, 5600, 6800)) * 16) + ')';
      }
    };
  }
  scenes.push(buildS02());

  /* ================= s03 · 方案 ================= */
  function buildS03() {
    var sc = sceneEl('s03');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">03</span>方案');
    abs(eb, 150, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '只追加<span style="color:#8fb3e8">一份样式表</span>');
    abs(title, 150, 110, 1000, 74);
    title.style.fontSize = '58px';
    cam.appendChild(title);

    var aside = h('div', 'mono');
    abs(aside, 1226, 138, 540, 28);
    aside.style.fontSize = '20px';
    aside.style.textAlign = 'right';
    aside.style.color = 'rgba(139,155,180,.86)';
    aside.innerHTML = '4 条规则 &nbsp;·&nbsp; 一个 &lt;style&gt; &nbsp;·&nbsp; 零 DOM 插入';
    cam.appendChild(aside);

    var list = h('div', 'navlist');
    abs(list, 190, 196, 1090, 740);
    cam.appendChild(list);

    var PITCH = 46, GAP = 52, LISTY = 196;
    var beforeY = [], afterY = [], ghosts = [], rows = [], rgEls = [];
    var shippedRank = 0, pluginRank = 0;
    PLAN.rows.forEach(function (row, i) {
      beforeY[i] = i * PITCH;
      if (row.third) {
        afterY[i] = 5 * PITCH + GAP + pluginRank * PITCH;
        pluginRank += 1;
      } else {
        afterY[i] = shippedRank * PITCH;
        shippedRank += 1;
      }
      var g = h('div', 'ghost');
      g.style.width = '1090px';
      g.style.top = px(beforeY[i]);
      g.style.opacity = '0';
      list.appendChild(g);
      ghosts.push(g);

      var r = navRow(row, i + 1, 1090);
      r.style.top = px(beforeY[i]);
      r.style.opacity = '0';
      list.appendChild(r);
      rows.push(r);
      rgEls.push(r.querySelector('.rg'));
    });

    var splitY = LISTY + 5 * PITCH + GAP - 22;
    var divider = h('div', 'divider');
    abs(divider, 210, splitY, 1050, 1);
    divider.style.transformOrigin = '50% 50%';
    divider.style.background = 'linear-gradient(90deg, rgba(143,179,232,.10), rgba(143,179,232,.80) 22%, rgba(143,179,232,.80) 78%, rgba(143,179,232,.10))';
    cam.appendChild(divider);

    var cap = h('div', 'caption', '插件提供 · 10');
    abs(cap, 220, splitY - 34, 320, 24);
    cam.appendChild(cap);

    var before = h('div', 'pill');
    abs(before, 1178, 78, 140, 44);
    before.style.padding = '7px 22px';
    before.style.fontSize = '18px';
    before.textContent = '之前';
    cam.appendChild(before);

    var after = h('div', 'pill on');
    abs(after, 1330, 78, 140, 44);
    after.style.padding = '7px 22px';
    after.style.fontSize = '18px';
    after.textContent = '之后';
    cam.appendChild(after);

    var mark = h('div', 'mono');
    abs(mark, 1226, 172, 540, 26);
    mark.style.fontSize = '18px';
    mark.style.textAlign = 'right';
    mark.style.color = 'rgba(139,155,180,.86)';
    mark.innerHTML = 'order:1 &nbsp;<span style="color:rgba(139,155,180,.5)">→</span>&nbsp; 官方行 &nbsp;&nbsp;&nbsp; order:2 &nbsp;<span style="color:rgba(139,155,180,.5)">→</span>&nbsp; 插件行';
    cam.appendChild(mark);

    return {
      id: 's03', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'translateY(' + px(-10 * p) + ')';

        eb.style.opacity = op(ss(lt, 0, 600));
        title.style.opacity = op(eo(lt, 80, 850));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 80, 850)) * 16) + ')';
        aside.style.opacity = op(eo(lt, 600, 1400));

        before.style.opacity = op(ss(lt, 400, 1100) * (1 - ss(lt, 2500, 3100)));
        after.style.opacity = op(ss(lt, 3300, 4100));

        for (var i = 0; i < rows.length; i++) {
          var third = PLAN.rows[i].third;
          var delay = (third ? (PLAN.pluginPositions.indexOf(i + 1) * 60) : (i * 34));
          var q = eio(lt, 2550 + delay, 2550 + delay + 1900);
          var y = lerp(beforeY[i], afterY[i], q);
          var enter = eo(lt, 550 + i * 105, 1150 + i * 105);
          rows[i].style.top = px(y);
          rows[i].style.opacity = op(Math.min(enter, 1));
          rows[i].style.transform = 'translateX(' + px((1 - enter) * -26) + ')';
          ghosts[i].style.opacity = op(0.9 * ss(lt, 1700, 2400) * (1 - ss(lt, 2900, 4200)));
        }
        var rank = rows.map(function (r, k) { return { k: k, y: parseFloat(r.style.top) }; });
        rank.sort(function (a, b) { return a.y - b.y; });
        rank.forEach(function (o, n2) { rgEls[o.k].textContent = pad2(n2 + 1); });

        var dp = eo(lt, 3250, 4350);
        divider.style.transform = 'scaleX(' + dp.toFixed(4) + ')';
        divider.style.opacity = op(dp);
        cap.style.opacity = op(eo(lt, 3820, 4700));
        cap.style.transform = 'translateY(' + px((1 - eo(lt, 3820, 4700)) * 10) + ')';

        mark.style.opacity = op(eo(lt, 5200, 6200));
      }
    };
  }
  scenes.push(buildS03());

  /* ================= s04 · 架构 ================= */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    return e;
  }

  function buildS04() {
    var sc = sceneEl('s04');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">04</span>架构');
    abs(eb, 150, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '两半：<span style="color:#8fb3e8">占位与自注册</span>');
    abs(title, 150, 110, 520, 64);
    title.style.fontSize = '46px';
    cam.appendChild(title);

    var svg = svgEl('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'wires' });
    cam.appendChild(svg);

    function mkNode(x, y, w, hh, nt, nd, nc) {
      var n = h('div', 'node');
      abs(n, x, y, w, hh);
      n.innerHTML = '<div class="nt">' + nt + '</div>' +
        (nd ? '<div class="nd">' + nd + '</div>' : '') +
        (nc ? '<div class="nc">' + nc + '</div>' : '');
      cam.appendChild(n);
      return n;
    }

    var n1 = mkNode(700, 112, 520, 116, 'package.json', '&quot;dsh&quot;: { &quot;bundle&quot;: { &quot;patch&quot;: &quot;./cordis.patch.yml&quot; },&quot;client&quot;: { &quot;platform&quot;: &quot;web&quot;, &quot;immediately&quot;: true } }');
    var n2 = mkNode(700, 290, 520, 116, 'cordis.patch.yml', '- insert: id: plugin-organizer / name: dsh-plugin-organizer', 'Loader 插入一行');
    var n3 = mkNode(200, 470, 430, 116, 'index.js', 'export function apply() {}', '宿主侧：2 行占位');
    var n4 = mkNode(1130, 470, 560, 116, 'client.js', '__ModuleLoader__.load({ id, factory })', '浏览器侧：209 行');
    var n5a = mkNode(1130, 656, 250, 110, 'slots', 'settings.section', '插槽账本');
    var n5b = mkNode(1440, 656, 250, 110, 'locale', 'zh / en', '多语言');
    var n6 = mkNode(620, 800, 700, 92, '&lt;style data-plugin-organizer=&quot;nav-groups&quot;&gt;', '运行时生成 · 单个样式节点 · 零 DOM 侵入');
    [n1, n2, n3, n4, n5a, n5b, n6].forEach(function (n) { n.style.opacity = '0'; });

    var wires = [];
    function mkWire(d, cls, tri) {
      var p = svgEl('path', { d: d, class: cls || 'wire' });
      svg.appendChild(p);
      var len = p.getTotalLength();
      p.setAttribute('stroke-dasharray', len + ' ' + len);
      p.setAttribute('stroke-dashoffset', len);
      p.style.opacity = '0';
      var head = null;
      if (tri) {
        head = svgEl('polygon', { points: tri, class: 'arrowhead' });
        svg.appendChild(head);
        head.style.opacity = '0';
      }
      wires.push({ el: p, len: len, head: head });
      return wires.length - 1;
    }

    var W1 = mkWire('M960 230 L960 286', 'wire', '952 278 968 278 960 290');
    var W2a = mkWire('M960 408 C960 442 415 440 415 464', 'wire', '407 456 423 456 415 468');
    var W2b = mkWire('M960 408 C960 442 1410 440 1410 464', 'wire', '1402 456 1418 456 1410 468');
    var W3a = mkWire('M1255 588 L1255 648', 'wire', '1247 640 1263 640 1255 652');
    var W3b = mkWire('M1565 588 L1565 648', 'wire', '1557 640 1573 640 1565 652');
    var W4a = mkWire('M1255 768 C1255 786 900 776 900 794', 'wire', '892 786 908 786 900 798');
    var W4b = mkWire('M1565 768 C1565 786 1100 776 1100 794', 'wire', '1092 786 1108 786 1100 798');

    var cap = h('div');
    abs(cap, 260, 906, 1400, 30);
    cap.style.textAlign = 'center';
    cap.style.fontSize = '21px';
    cap.style.color = 'rgba(139,155,180,.92)';
    cap.innerHTML = '装配时注册字典、注入样式、订阅变化 &nbsp;—&nbsp; 全部写进这一个节点';
    cap.style.opacity = '0';
    cam.appendChild(cap);

    function wireAt(idx, p) {
      var w = wires[idx];
      w.el.setAttribute('stroke-dashoffset', String((w.len * (1 - p)).toFixed(2)));
      w.el.style.opacity = op(p > 0.001 ? 1 : 0);
      if (w.head) w.head.style.opacity = op(ss(p, 0.72, 1));
    }
    function glow(n, p, base) {
      n.style.opacity = op(base);
      n.classList.toggle('hot', p > 0.02);
      var s = 1 + 0.012 * p;
      n.style.transform = 'scale(' + s.toFixed(4) + ')';
      n.style.boxShadow = p > 0.02
        ? '0 0 0 1px rgba(61,123,217,' + (0.34 * p).toFixed(3) + '), 0 0 ' + (54 * p).toFixed(1) + 'px -12px rgba(61,123,217,' + (0.75 * p).toFixed(3) + '), inset 0 1px 0 rgba(196,215,242,.08)'
        : 'none';
    }

    return {
      id: 's04', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'scale(' + (1 + 0.018 * p).toFixed(4) + ') translateY(' + px(-8 * p) + ')';

        eb.style.opacity = op(ss(lt, 0, 600));
        title.style.opacity = op(eo(lt, 60, 800));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 60, 800)) * 16) + ')';

        glow(n1, ss(lt, 700, 1300) * (1 - 0.45 * ss(lt, 1600, 2400)), ss(lt, 500, 1200));
        wireAt(W1, eio(lt, 1150, 1900));
        glow(n2, ss(lt, 1700, 2300) * (1 - 0.45 * ss(lt, 2500, 3300)), ss(lt, 1600, 2200));

        var w2 = eio(lt, 2350, 3250);
        wireAt(W2a, w2); wireAt(W2b, eio(lt, 2500, 3400));
        glow(n3, ss(lt, 3050, 3600) * (1 - 0.5 * ss(lt, 9000, 12000)), ss(lt, 2950, 3500));
        glow(n4, ss(lt, 3150, 3700) * (1 - 0.35 * ss(lt, 9000, 12000)), ss(lt, 3050, 3600));

        wireAt(W3a, eio(lt, 3900, 4600)); wireAt(W3b, eio(lt, 3980, 4680));
        glow(n5a, ss(lt, 4520, 5050) * (1 - 0.4 * ss(lt, 9000, 12000)), ss(lt, 4420, 4950));
        glow(n5b, ss(lt, 4620, 5150) * (1 - 0.4 * ss(lt, 9000, 12000)), ss(lt, 4520, 5050));

        wireAt(W4a, eio(lt, 5150, 5950)); wireAt(W4b, eio(lt, 5250, 6050));
        var np = ss(lt, 5850, 6650) * (1 - 0.30 * ss(lt, 10000, 12500));
        glow(n6, np, ss(lt, 5750, 6350));
        n6.style.borderColor = 'rgba(143,179,232,' + (0.18 + 0.42 * np).toFixed(3) + ')';

        cap.style.opacity = op(eo(lt, 7200, 8400));
      }
    };
  }
  scenes.push(buildS04());

  /* ================= s05 · 来源判定 ================= */
  function buildS05() {
    var sc = sceneEl('s05');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">05</span>来源判定');
    abs(eb, 120, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '看<span style="color:#8fb3e8">注册包名</span>，不看 id 猜测');
    abs(title, 120, 110, 900, 70);
    title.style.fontSize = '50px';
    cam.appendChild(title);

    var cp = codePanel({ x: 120, y: 210, w: 880, h: 400, file: 'client.js · 30–39', lines: CODE.isThirdParty, font: 21, lnSize: 15, lineH: 33 });
    cam.appendChild(cp.el);

    var wl = h('div');
    abs(wl, 122, 646, 878, 96);
    wl.style.borderLeft = '2px solid rgba(61,123,217,.55)';
    wl.style.paddingLeft = '20px';
    wl.style.opacity = '0';
    wl.innerHTML = '<div style="font-family:\'Noto Sans Mono CJK SC\',monospace;font-size:19px;color:rgba(143,179,232,.95)">SHIPPED_SECTION_IDS</div>' +
      '<div style="font-family:\'Noto Sans Mono CJK SC\',monospace;font-size:20px;color:rgba(197,212,233,.9);margin-top:6px">account · general · models · plugins · agent-presets</div>';
    cam.appendChild(wl);

    var scan = h('div');
    abs(scan, 0, 0, 880, 44);
    scan.style.background = 'linear-gradient(180deg, rgba(61,123,217,0), rgba(61,123,217,.20) 45%, rgba(61,123,217,0))';
    scan.style.opacity = '0';
    cp.el.querySelector('.body').appendChild(scan);

    var svg = svgEl('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'wires' });
    cam.appendChild(svg);

    function br(x, y, w, hh, q, c) {
      var b = h('div', 'branch');
      abs(b, x, y, w, hh);
      b.innerHTML = '<div class="q">' + q + '</div>' + (c ? '<div class="c">' + c + '</div>' : '');
      cam.appendChild(b);
      return b;
    }
    function oc(x, y, w, hh, txt, cls) {
      var o = h('div', 'outcome ' + cls);
      abs(o, x, y, w, hh);
      o.textContent = txt;
      cam.appendChild(o);
      return o;
    }

    var A = br(1150, 176, 380, 76, '读取一条注册项', 'options.registrant');
    var B = br(1150, 288, 380, 76, 'registrant 是字符串？', 'typeof === &quot;string&quot; && length &gt; 0');
    var C = br(1150, 400, 380, 76, '以 @deepseek-ai/ 开头？', 'indexOf(...) !== 0');
    var D = br(1150, 642, 380, 76, '白名单回退', 'SHIPPED_SECTION_IDS');
    var O1 = oc(1580, 398, 270, 62, '官方 · 发行自带', 'ok');
    var O2 = oc(1580, 472, 270, 62, '插件 · 用户安装', 'no');
    var O3 = oc(1580, 642, 270, 58, '官方 id', 'ok');
    var O4 = oc(1580, 712, 270, 58, '第三方 id', 'no');

    [A, B, C, D, O1, O2, O3, O4].forEach(function (n) { n.style.opacity = '0'; });

    var paths = [];
    function P(d, cls) {
      var p = svgEl('path', { d: d, class: cls || 'wire' });
      svg.appendChild(p);
      var len = p.getTotalLength();
      p.setAttribute('stroke-dasharray', len + ' ' + len);
      p.setAttribute('stroke-dashoffset', len);
      p.style.opacity = '0';
      paths.push({ el: p, len: len });
      return paths.length - 1;
    }
    function pathAt(i, v) {
      var q = paths[i];
      q.el.setAttribute('stroke-dashoffset', String((q.len * (1 - v)).toFixed(2)));
      q.el.style.opacity = op(v > 0.001 ? 1 : 0);
    }

    var P1 = P('M1340 252 L1340 284');
    var P2 = P('M1340 364 L1340 396');
    var P3 = P('M1340 476 L1340 638', 'wire-dash');
    var P4 = P('M1530 424 L1554 424 L1554 429 L1576 429');
    var P5 = P('M1530 448 L1554 448 L1554 503 L1576 503');
    var P6 = P('M1530 676 L1554 676 L1554 671 L1576 671');
    var P7 = P('M1530 690 L1554 690 L1554 741 L1576 741');

    var tYes = h('div', 'tag', '是');
    abs(tYes, 1352, 366, 30, 22);
    cam.appendChild(tYes);
    var tNo = h('div', 'tag', '缺失');
    abs(tNo, 1352, 574, 80, 22);
    cam.appendChild(tNo);

    function lit(n, v) {
      n.style.opacity = op(v);
      n.classList.toggle('on', v > 0.02);
      n.style.transform = 'translateY(' + px((1 - Math.min(1, v * 2)) * 14) + ')';
      n.style.borderColor = v > 0.02 ? 'rgba(143,179,232,' + (0.17 + 0.41 * v).toFixed(3) + ')' : 'rgba(139,155,180,.17)';
    }

    return {
      id: 's05', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'translateY(' + px(-10 * p) + ') scale(' + (1 + 0.014 * p).toFixed(4) + ')';

        eb.style.opacity = op(ss(lt, 0, 600));
        title.style.opacity = op(eo(lt, 60, 800));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 60, 800)) * 16) + ')';

        cp.el.style.opacity = op(ss(lt, 300, 1100));
        for (var i = 0; i < cp.lines.length; i++) {
          var q = eo(lt, 450 + i * 135, 950 + i * 135);
          cp.lines[i].style.opacity = op(q);
          cp.lines[i].style.transform = 'translateX(' + px((1 - q) * -14) + ')';
          var hot = ss(lt, 900 + i * 300, 1300 + i * 300) * (1 - ss(lt, 1400 + i * 300, 2000 + i * 300));
          cp.lines[i].classList.toggle('hl', i === 3 || i === 6 || i === 8 ? hot > 0.1 : hot > 0.55);
        }

        var sp = prog(lt, 900, 3400);
        scan.style.transform = 'translateY(' + px(14 + sp * (10 * 33)) + ')';
        scan.style.opacity = op(0.9 * ss(lt, 700, 1200) * (1 - ss(lt, 3100, 4000)));

        lit(A, ss(lt, 800, 1400));
        pathAt(P1, eio(lt, 1250, 1750)); lit(B, ss(lt, 1650, 2250));
        tYes.style.opacity = op(ss(lt, 2000, 2400));
        pathAt(P2, eio(lt, 2100, 2600)); lit(C, ss(lt, 2500, 3100));
        pathAt(P4, eio(lt, 3000, 3500)); lit(O1, ss(lt, 3380, 3900));
        pathAt(P5, eio(lt, 3300, 3800)); lit(O2, ss(lt, 3680, 4200));

        tNo.style.opacity = op(ss(lt, 4600, 5000));
        pathAt(P3, eio(lt, 4700, 5400)); lit(D, ss(lt, 5250, 5900));
        pathAt(P6, eio(lt, 5700, 6200)); lit(O3, ss(lt, 6080, 6600));
        pathAt(P7, eio(lt, 5980, 6480)); lit(O4, ss(lt, 6360, 6900));

        tYes.style.color = 'rgba(143,179,232,' + (0.85 * ss(lt, 2000, 2400)).toFixed(3) + ')';
        wl.style.opacity = op(eo(lt, 5600, 6600));
        wl.style.transform = 'translateY(' + px((1 - eo(lt, 5600, 6600)) * 12) + ')';
      }
    };
  }
  scenes.push(buildS05());

  /* ================= s06 · 位次计算 ================= */
  function buildS06() {
    var sc = sceneEl('s06');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">06</span>位次计算');
    abs(eb, 70, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '算出每一行真正的<span style="color:#8fb3e8">渲染位置</span>');
    abs(title, 70, 108, 1200, 70);
    title.style.fontSize = '48px';
    cam.appendChild(title);

    var cp = codePanel({ x: 70, y: 190, w: 1100, h: 486, file: 'client.js · 62–73', lines: CODE.planNav, font: 20, lnSize: 14, lineH: 34 });
    cam.appendChild(cp.el);

    var TY = 196;
    var thead = h('div', 'thead');
    abs(thead, 1212, TY, 640, 38);
    thead.innerHTML = '<span style="width:64px">order</span><span style="width:246px">id</span><span style="width:96px">注册序</span><span style="width:110px">nth-child</span>';
    cam.appendChild(thead);

    var rows = [], posEls = [];
    PLAN.rows.forEach(function (row, i) {
      var t = h('div', 'trow' + (row.third ? ' pl' : ''));
      t.style.width = '640px';
      t.style.left = '1212px';
      t.innerHTML = '<span class="c1">' + row.order + '</span>' +
        '<span class="c2">' + esc(row.id) + '</span>' +
        '<span class="c3">' + pad2(row.at + 1) + '</span>' +
        '<span class="c4"><i class="pv" style="font-style:normal;color:rgba(139,155,180,.55)">—</i></span>';
      t.style.top = px(TY + 44 + i * 38);
      t.style.opacity = '0';
      cam.appendChild(t);
      rows.push(t);
      posEls.push(t.querySelector('.pv'));
    });

    var sweep = h('div');
    abs(sweep, 1212, TY + 40, 640, 38);
    sweep.style.borderRadius = '8px';
    sweep.style.border = '1px solid rgba(143,179,232,.50)';
    sweep.style.background = 'rgba(61,123,217,.10)';
    sweep.style.opacity = '0';
    cam.appendChild(sweep);

    var foot = h('div', 'mono');
    abs(foot, 1212, 830, 660, 32);
    foot.style.fontSize = '17px';
    foot.style.color = 'rgba(139,155,180,.90)';
    foot.innerHTML = "pluginPositions = [5,7,8,9,10,11,12,13,14,15]";
    cam.appendChild(foot);

    return {
      id: 's06', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'translateY(' + px(-10 * p) + ')';

        eb.style.opacity = op(ss(lt, 0, 600));
        title.style.opacity = op(eo(lt, 60, 800));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 60, 800)) * 16) + ')';

        cp.el.style.opacity = op(ss(lt, 250, 1000));
        for (var i = 0; i < cp.lines.length; i++) {
          var q = eo(lt, 400 + i * 130, 900 + i * 130);
          cp.lines[i].style.opacity = op(q);
          cp.lines[i].style.transform = 'translateX(' + px((1 - q) * -14) + ')';
          var hot = ss(lt, 1600 + i * 120, 2000 + i * 120) * (1 - ss(lt, 2800 + i * 120, 3400 + i * 120));
          cp.lines[i].classList.toggle('hl', hot > 0.15);
        }

        thead.style.opacity = op(ss(lt, 900, 1500));

        for (var j = 0; j < rows.length; j++) {
          var r = rows[j];
          var enter = eo(lt, 1200 + j * 90, 1750 + j * 90);
          var settle = eio(lt, 1300 + j * 90, 2100 + j * 90);
          var wob = (1 - settle) * ((j % 3) - 1) * 16;
          r.style.opacity = op(enter);
          r.style.top = px(TY + 44 + j * 38 + wob);
          r.style.transform = 'translateX(' + px((1 - enter) * 22) + ')';

          var isPlugin = PLAN.rows[j].third;
          var v = ss(lt, 2300 + (isPlugin ? PLAN.pluginPositions.indexOf(j + 1) * 520 : 0), 2750 + (isPlugin ? PLAN.pluginPositions.indexOf(j + 1) * 520 : 0));
          posEls[j].textContent = v > 0.02 ? String(j + 1) : '—';
          posEls[j].style.color = isPlugin ? 'rgba(196,215,242,.98)' : 'rgba(139,155,180,.62)';
          posEls[j].style.fontSize = (16 + 2 * v).toFixed(1) + 'px';
          r.classList.toggle('lit', isPlugin && v > 0.35);
        }

        var sp = prog(lt, 2200, 8200);
        sweep.style.opacity = op(0.95 * ss(lt, 1900, 2500) * (1 - ss(lt, 7600, 8400)));
        sweep.style.transform = 'translateY(' + px(sp * (14 * 38)) + ')';

        foot.style.opacity = op(eo(lt, 8600, 9600));
        foot.style.transform = 'translateY(' + px((1 - eo(lt, 8600, 9600)) * 12) + ')';
      }
    };
  }
  scenes.push(buildS06());

  /* ================= s07 · 引擎细节 ================= */
  function buildS07() {
    var sc = sceneEl('s07');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">07</span>引擎细节');
    abs(eb, 110, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '分割线不能做成<span style="color:#dfa3a9">独立伪元素</span>');
    abs(title, 110, 108, 800, 66);
    title.style.fontSize = '44px';
    cam.appendChild(title);

    var glowA = h('div', 'focusGlow');
    abs(glowA, 110 - 80, 520 - 150, 920, 400);
    glowA.style.opacity = '0';
    cam.appendChild(glowA);

    var bad = h('div', 'badcard');
    abs(bad, 110, 182, 720, 118);
    bad.innerHTML = '<div class="lb">被否掉的写法</div>' +
      '<div class="cd">[class*=&quot;navList&quot;]::after { order: 2 }</div>';
    cam.appendChild(bad);

    var strike = h('div', 'strike');
    abs(strike, 132, 252, 480, 2);
    strike.style.transformOrigin = '0 50%';
    cam.appendChild(strike);

    var reason = h('div');
    abs(reason, 626, 244, 320, 60);
    reason.style.fontSize = '17px';
    reason.style.lineHeight = '1.45';
    reason.style.color = 'rgba(224,102,111,.95)';
    reason.innerHTML = 'Chromium 忽略<br>容器 ::after 的 order';
    reason.style.opacity = '0';
    cam.appendChild(reason);

    var svg = svgEl('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'wires' });
    cam.appendChild(svg);
    var arrow = svgEl('path', { d: 'M470 318 L470 362', class: 'wire' });
    svg.appendChild(arrow);
    var arrowLen = arrow.getTotalLength();
    arrow.setAttribute('stroke-dasharray', arrowLen + ' ' + arrowLen);
    arrow.setAttribute('stroke-dashoffset', arrowLen);
    arrow.style.opacity = '0';
    var head = svgEl('polygon', { points: '462 354 478 354 470 366', class: 'arrowhead' });
    svg.appendChild(head);
    head.style.opacity = '0';

    var good = h('div', 'goodcard');
    abs(good, 110, 386, 720, 148);
    good.innerHTML = '<div class="lb">实际采用的写法</div>' +
      '<div class="cd">画在<span style="color:#c4d7f2">第一条插件行</span>上<br>+ <span style="color:#c4d7f2">::before</span> 绝对定位</div>';
    cam.appendChild(good);

    var specData = [
      ['margin-top: 34px', '把插件行整体下移，留出线位'],
      ['border-top: 0.5px', '发丝线，只画在这一个元素上'],
      ['top: -20px', '标题被抬到线的上方'],
      ['font-size: 11px', '跟随宿主的次要标签字号']
    ];
    var specs = [];
    specData.forEach(function (d, i) {
      var s = h('div', 'spec');
      abs(s, 110 + (i % 2) * 360, 560 + Math.floor(i / 2) * 100, 350, 88);
      s.innerHTML = '<div class="s1">' + d[0] + '</div><div class="s2">' + d[1] + '</div>';
      s.style.opacity = '0';
      cam.appendChild(s);
      specs.push(s);
    });

    var cp = codePanel({ x: 900, y: 150, w: 930, h: 596, file: 'client.js · 117–132', lines: CODE.buildCss, font: 21, lnSize: 14, lineH: 33 });
    cam.appendChild(cp.el);

    var quote = h('div', 'quote');
    abs(quote, 900, 766, 930, 110);
    quote.innerHTML = 'The divider is drawn on the FIRST plugin row: Chromium ignores &grave;order&grave; on a<br>' +
      "flex container's generated &grave;::after&grave;, so a pseudo item cannot be sorted<br>" +
      'between the two bands.';
    quote.style.opacity = '0';
    cam.appendChild(quote);

    return {
      id: 's07', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        var zoom = eio(lt, 3600, 10200);
        cam.style.transform = 'scale(' + (1 + 0.055 * zoom).toFixed(4) + ') translateY(' + px(-10 * zoom) + ')';

        eb.style.opacity = op(ss(lt, 0, 500));
        title.style.opacity = op(eo(lt, 50, 750));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 50, 750)) * 14) + ')';

        var bp = ss(lt, 600, 1300);
        bad.style.opacity = op(bp);
        bad.style.transform = 'translateX(' + px((1 - bp) * -20) + ')';
        bad.style.borderColor = 'rgba(217,138,146,' + (0.34 - 0.10 * ss(lt, 1500, 2500)).toFixed(3) + ')';

        var sp = eio(lt, 1500, 2400);
        strike.style.transform = 'scaleX(' + sp.toFixed(4) + ')';
        strike.style.opacity = op(sp);

        reason.style.opacity = op(eo(lt, 2000, 2700));
        reason.style.transform = 'translateY(' + px((1 - eo(lt, 2000, 2700)) * 10) + ')';

        var ap = eio(lt, 1600, 2200);
        arrow.setAttribute('stroke-dashoffset', String((arrowLen * (1 - ap)).toFixed(2)));
        arrow.style.opacity = op(ap > 0.01 ? 1 : 0);
        head.style.opacity = op(ss(ap, 0.7, 1));

        var gp = ss(lt, 2600, 3300);
        good.style.opacity = op(gp);
        good.style.transform = 'translateY(' + px((1 - gp) * 18) + ')';
        good.style.boxShadow = '0 0 0 1px rgba(61,123,217,' + (0.20 + 0.30 * ss(lt, 3900, 5200)).toFixed(3) +
          '), 0 26px 70px -34px rgba(61,123,217,' + (0.55 + 0.35 * ss(lt, 3900, 5200)).toFixed(3) + ')';

        cp.el.style.opacity = op(ss(lt, 900, 1500));
        for (var i = 0; i < cp.lines.length; i++) {
          var q = eo(lt, 900 + i * 95, 1350 + i * 95);
          cp.lines[i].style.opacity = op(q);
          cp.lines[i].style.transform = 'translateX(' + px((1 - q) * -16) + ')';
          var hot = ss(lt, 2900 + i * 80, 3250 + i * 80) * (1 - ss(lt, 3900 + i * 80, 4500 + i * 80));
          cp.lines[i].classList.toggle('hl', hot > 0.15);
        }

        glowA.style.opacity = op(0.78 * ss(lt, 4000, 5600) * (1 - 0.30 * p));
        for (var k = 0; k < specs.length; k++) {
          var v = eo(lt, 3800 + k * 200, 4400 + k * 200);
          specs[k].style.opacity = op(v);
          specs[k].style.transform = 'translateY(' + px((1 - v) * 20) + ') scale(' + (0.97 + 0.03 * v).toFixed(3) + ')';
          specs[k].style.borderColor = 'rgba(143,179,232,' + (0.16 + 0.30 * v).toFixed(3) + ')';
        }

        quote.style.opacity = op(eo(lt, 5600, 6500));
        quote.style.transform = 'translateY(' + px((1 - eo(lt, 5600, 6500)) * 12) + ')';
      }
    };
  }
  scenes.push(buildS07());

  /* ================= s08 · 实时与双语 ================= */
  function buildS08() {
    var sc = sceneEl('s08');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">08</span>实时与双语');
    abs(eb, 110, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '订阅变化，<span style="color:#8fb3e8">重算一遍样式</span>');
    abs(title, 110, 108, 900, 70);
    title.style.fontSize = '50px';
    cam.appendChild(title);

    var svg = svgEl('svg', { width: 1920, height: 1080, viewBox: '0 0 1920 1080', class: 'wires' });
    cam.appendChild(svg);

    var flows = [];
    [
      [110, 186, "ctx.slots.subscribe('settings.section', rebuild)", '插槽账本变化'],
      [110, 292, 'ctx.locale.subscribe(rebuild)', '界面语言切换'],
      [110, 452, 'rebuild()', 'planNav → caption → buildCss'],
      [110, 580, 'style.textContent = buildCss(plan, caption(plan))', '单个样式节点被整体替换']
    ].forEach(function (d) {
      var f = h('div', 'flow');
      abs(f, d[0], d[1], 820, d[2].indexOf('textContent') > -1 ? 92 : 78);
      f.innerHTML = '<div class="fc">' + esc(d[2]) + '</div><div class="fm">' + d[3] + '</div>';
      f.style.opacity = '0';
      cam.appendChild(f);
      flows.push(f);
    });
    var flowCode = flows.map(function (f) { return f.querySelector('.fc'); });
    flowCode.forEach(function (c) { c.style.fontFamily = '"Noto Sans Mono CJK SC",monospace'; c.style.fontSize = '19px'; c.style.color = '#dbe6f6'; });
    var flowSub = flows.map(function (f) { return f.querySelector('.fm'); });

    var segs = [];
    function seg(d) {
      var p = svgEl('path', { d: d, class: 'wire soft' });
      svg.appendChild(p);
      var len = p.getTotalLength();
      p.setAttribute('stroke-dasharray', len + ' ' + len);
      p.setAttribute('stroke-dashoffset', len);
      p.style.opacity = '0';
      segs.push({ el: p, len: len, node: p });
      return segs.length - 1;
    }
    var S1 = seg('M930 225 L962 225 L962 491 L934 491');
    var S2 = seg('M930 331 L962 331 L962 491');
    var S3 = seg('M520 530 L520 576');

    var pulses = [];
    [S1, S2].forEach(function (idx) {
      for (var i = 0; i < 2; i++) {
        var d = h('div', 'pulse');
        d.style.opacity = '0';
        cam.appendChild(d);
        pulses.push({ el: d, seg: idx, phase: i * 0.5 });
      }
    });

    var card = h('div', 'card');
    abs(card, 1000, 176, 810, 352);
    cam.appendChild(card);

    var miniRows = [];
    for (var i = 0; i < 5; i++) {
      var m = h('div', 'minirow');
      abs(m, 24, 26 + i * 30, 380, 20);
      m.style.background = 'rgba(61,123,217,' + (0.19 - i * 0.012).toFixed(3) + ')';
      card.appendChild(m);
      miniRows.push(m);
    }
    var divLine = h('div', 'divider');
    abs(divLine, 24, 26 + 5 * 30 + 6, 420, 1);
    divLine.style.transformOrigin = '0 50%';
    card.appendChild(divLine);

    var capZh = h('div', 'caption');
    abs(capZh, 26, 26 + 5 * 30 - 32, 380, 24);
    card.appendChild(capZh);

    var miniPlugin = [];
    for (var j = 0; j < 4; j++) {
      var mp = h('div', 'minirow p');
      abs(mp, 24, 26 + 5 * 30 + 34 + j * 30, 380, 20);
      card.appendChild(mp);
      miniPlugin.push(mp);
    }

    var bigZh = h('div');
    abs(bigZh, 1000, 562, 810, 60);
    bigZh.style.fontFamily = '"Noto Sans Mono CJK SC",monospace';
    bigZh.style.fontSize = '40px';
    bigZh.style.letterSpacing = '.06em';
    bigZh.style.color = '#dbe8fb';
    bigZh.style.whiteSpace = 'nowrap';
    cam.appendChild(bigZh);

    var bigEn = h('div');
    abs(bigEn, 1000, 562, 810, 60);
    bigEn.style.fontFamily = '"Noto Sans Mono CJK SC",monospace';
    bigEn.style.fontSize = '40px';
    bigEn.style.letterSpacing = '.06em';
    bigEn.style.color = '#dbe8fb';
    bigEn.style.whiteSpace = 'nowrap';
    bigEn.textContent = 'From plugins · 11';
    bigEn.style.opacity = '0';
    cam.appendChild(bigEn);

    var sub = h('div');
    abs(sub, 1000, 648, 810, 30);
    sub.style.fontSize = '21px';
    sub.style.color = 'rgba(139,155,180,.94)';
    sub.innerHTML = '{count} 模板注入计数 &nbsp;·&nbsp; zh / en 共用同一组键';
    cam.appendChild(sub);

    var cleanLabel = h('div');
    abs(cleanLabel, 1000, 700, 500, 26);
    cleanLabel.style.fontSize = '19px';
    cleanLabel.style.letterSpacing = '.20em';
    cleanLabel.style.color = 'rgba(139,155,180,.92)';
    cleanLabel.textContent = '卸载清理三件事';
    cam.appendChild(cleanLabel);

    var pills = [];
    [['退订 subscribe', 1000, 290], ['清定时器 setTimeout ×2', 1310, 340], ['移除 <style>', 1670, 215]].forEach(function (d, i) {
      var p2 = h('div', 'pill');
      abs(p2, d[1], 742, d[2], 52);
      p2.style.padding = '9px 22px';
      p2.style.fontSize = '19px';
      p2.textContent = d[0];
      p2.style.opacity = '0';
      cam.appendChild(p2);
      pills.push(p2);
    });

    return {
      id: 's08', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'scale(' + (1 + 0.016 * p).toFixed(4) + ') translateY(' + px(-8 * p) + ')';

        eb.style.opacity = op(ss(lt, 0, 500));
        title.style.opacity = op(eo(lt, 50, 750));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 50, 750)) * 14) + ')';

        for (var i = 0; i < flows.length; i++) {
          var q = eo(lt, 500 + i * 420, 1050 + i * 420);
          flows[i].style.opacity = op(q);
          flows[i].style.transform = 'translateY(' + px((1 - q) * 16) + ')';
          flows[i].style.borderColor = 'rgba(139,155,180,' + (0.18 + 0.22 * ss(lt, 1200 + i * 420, 1700 + i * 420)).toFixed(3) + ')';
        }

        var drawAt = [1150, 1750, 2450];
        for (var s = 0; s < segs.length; s++) {
          var v = eio(lt, drawAt[s], drawAt[s] + 700);
          segs[s].el.setAttribute('stroke-dashoffset', String((segs[s].len * (1 - v)).toFixed(2)));
          segs[s].el.style.opacity = op(v > 0.01 ? 1 : 0);
        }

        for (var k = 0; k < pulses.length; k++) {
          var pu = pulses[k];
          var t0 = 2000 + (k % 2) * 700;
          var cyc = (lt - t0) / 1600;
          var on = lt > t0 && lt < 9000;
          var fpos = cyc - Math.floor(cyc);
          if (on) {
            var pt = segs[pu.seg].node.getPointAtLength(segs[pu.seg].len * clamp(fpos, 0, 1));
            pu.el.style.left = px(520 - 4.5 + (pt.x - 520));
            pu.el.style.top = px(pt.y - 4.5);
          }
          pu.el.style.opacity = op(on ? 0.9 * Math.sin(Math.PI * clamp(fpos, 0, 1)) * ss(lt, t0, t0 + 300) * (1 - ss(lt, 8600, 9400)) : 0);
        }

        card.style.opacity = op(ss(lt, 900, 1600));
        card.style.transform = 'translateX(' + px((1 - ss(lt, 900, 1600)) * 24) + ')';

        var dp = eio(lt, 2400, 3300);
        divLine.style.transform = 'scaleX(' + dp.toFixed(4) + ')';
        divLine.style.opacity = op(dp);

        var count = 10 + (eio(lt, 3500, 4300) > 0.5 ? 1 : 0);
        capZh.textContent = '插件提供 · ' + count;
        capZh.style.opacity = op(ss(lt, 2700, 3400));
        miniPlugin.forEach(function (m, i) {
          m.style.opacity = op(ss(lt, 3600 + i * 120, 4100 + i * 120));
        });
        card.style.boxShadow = '0 0 0 1px rgba(61,123,217,' + (0.22 * ss(lt, 3500, 4600)).toFixed(3) + '), 0 24px 60px -30px rgba(0,0,0,.9)';

        bigZh.textContent = '插件提供 · ' + count;
        bigZh.style.opacity = op(ss(lt, 3400, 4200) * (1 - ss(lt, 5450, 6050)));
        bigEn.style.opacity = op(ss(lt, 5550, 6200));
        bigEn.style.transform = 'translateY(' + px((1 - ss(lt, 5550, 6200)) * 12) + ')';
        sub.style.opacity = op(eo(lt, 6100, 6900));

        cleanLabel.style.opacity = op(eo(lt, 6250, 6900));
        for (var m2 = 0; m2 < pills.length; m2++) {
          var pv = eo(lt, 6430 + m2 * 300, 7030 + m2 * 300);
          pills[m2].style.opacity = op(pv);
          pills[m2].style.transform = 'translateY(' + px((1 - pv) * 18) + ')';
        }
      }
    };
  }
  scenes.push(buildS08());

  /* ================= s09 · 质量 ================= */
  var ASSERTIONS = [
    'reads the real options wrapper',
    'accepts a bare options object',
    'shipped package is not third-party',
    'installed package is third-party',
    'bare-name installed package is third-party',
    'missing registrant falls back to the shipped id list',
    '15 rows planned',
    '5 shipped rows',
    '10 plugin rows',
    'shipped rows keep their registration order',
    'plugin positions are 1-based nth-child values',
    'first plugin row is the divider anchor',
    'no row is lost',
    'band 1 is exactly the five shipped rows, in order',
    'band 2 is exactly the ten plugin rows, in order',
    'every shipped row is above every plugin row',
    'scoped to the settings dialog',
    'every plugin position is banded',
    'the band rule covers the whole plugin set',
    'shipped rows are never banded',
    'divider rides the first plugin row',
    'divider caption sits above that row',
    'no container ::after is used (its order is ignored)',
    'hairline and caption use theme tokens',
    'caption escaping keeps the CSS valid',
    'nothing to split means no rules',
    'registers its dictionaries',
    'two effects installed (dictionary + styles)',
    'style element appended',
    'stylesheet written on mount',
    'subscribes to the section ledger',
    'subscribes to the locale revision',
    'zh and en share one key set',
    'a newly installed plugin re-plans the stylesheet'
  ];

  function buildS09() {
    var sc = sceneEl('s09');
    var cam = sc.cam;

    var eb = h('div', 'eyebrow', '<span class="num">09</span>质量');
    abs(eb, 110, 84, 700, 24);
    cam.appendChild(eb);

    var title = h('div', 'h-title', '<span style="color:#8fb3e8">34</span> 条断言，跑在真实注册数据上');
    abs(title, 110, 108, 1100, 66);
    title.style.fontSize = '44px';
    cam.appendChild(title);

    var term = h('div', 'term');
    abs(term, 110, 176, 1180, 640);
    term.innerHTML = '<div class="bar"><i></i><i></i><i></i><span>node test-organizer.mjs &nbsp;—&nbsp; plugin-organizer</span></div>';
    var scr = h('div', 'scr');
    term.appendChild(scr);
    var inner = h('div', 'inner');
    scr.appendChild(inner);
    cam.appendChild(term);

    var seq = [];
    seq.push({ t: 'cmd', s: '$ node test-organizer.mjs' });
    seq.push({ t: 'blk', s: '' });
    function section(name, from, to) {
      seq.push({ t: 'blk', s: '' });
      seq.push({ t: 'sec', s: name });
      for (var i = from; i <= to; i++) seq.push({ t: 'ok', s: ASSERTIONS[i - 1] });
    }
    section('1) entry shape and origin split', 1, 6);
    section('2) nav plan against the real orders', 7, 16);
    section('3) generated stylesheet', 17, 26);
    section('4) live wiring', 27, 34);
    seq.push({ t: 'blk', s: '' });
    seq.push({ t: 'pass', s: 'all assertions passed' });

    var lineEls = [];
    seq.forEach(function (L) {
      var d = h('div', 'tl' + (L.t === 'pass' ? ' pass' : ''));
      if (L.t === 'ok') d.innerHTML = '  <span class="ok">ok</span>   <span class="nm">' + esc(L.s) + '</span>';
      else if (L.t === 'sec') { d.textContent = L.s; d.style.color = 'rgba(143,179,232,.92)'; }
      else if (L.t === 'cmd') d.innerHTML = '<span style="color:rgba(143,179,232,.92)">$</span> node test-organizer.mjs';
      else if (L.t === 'pass') d.innerHTML = '<span style="color:#8fb3e8">all assertions passed</span>';
      else d.textContent = ' ';
      d.style.opacity = '0';
      inner.appendChild(d);
      lineEls.push(d);
    });

    var kpi = h('div', 'kpi');
    abs(kpi, 1330, 180, 470, 150);
    kpi.innerHTML = '<div class="n">00<span style="font-size:34px;color:rgba(139,155,180,.72)"> / 34</span></div>' +
      '<div class="l">断言执行中</div>';
    cam.appendChild(kpi);
    var kpiN = kpi.querySelector('.n');
    var kpiL = kpi.querySelector('.l');

    var chips = [];
    ['来源判定', '位次计算', '样式内容', '自动重算'].forEach(function (s, i) {
      var c = h('div', 'pill');
      abs(c, 1330 + (i % 2) * 246, 348 + Math.floor(i / 2) * 62, 228, 52);
      c.style.padding = '10px 0';
      c.style.textAlign = 'center';
      c.style.fontSize = '19px';
      c.textContent = s;
      c.style.opacity = '0';
      cam.appendChild(c);
      chips.push(c);
    });

    var cards = [
      ['209', '行 client.js'],
      ['0', '运行时依赖'],
      ['MIT', '开源许可']
    ].map(function (d, i) {
      var c = h('div', 'datacard');
      abs(c, 1330, 470 + i * 100, 470, 88);
      c.innerHTML = '<div class="d1">' + d[0] + '</div><div class="d2">' + d[1] + '</div>';
      c.style.opacity = '0';
      cam.appendChild(c);
      return c;
    });

    var PRINT_START = 700, PRINT_STEP = 148;

    return {
      id: 's09', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'translateY(' + px(-8 * p) + ')';

        eb.style.opacity = op(ss(lt, 0, 500));
        title.style.opacity = op(eo(lt, 50, 750));
        title.style.transform = 'translateY(' + px((1 - eo(lt, 50, 750)) * 14) + ')';

        term.style.opacity = op(ss(lt, 150, 900));
        term.style.transform = 'translateY(' + px((1 - ss(lt, 150, 900)) * 22) + ')';

        var printed = clamp(Math.floor((lt - PRINT_START) / PRINT_STEP) + 1, 0, seq.length);
        for (var i = 0; i < lineEls.length; i++) {
          lineEls[i].style.opacity = op(i < printed ? 1 : 0);
        }
        var vis = 17;
        var off = Math.max(0, printed - vis) * 31;
        inner.style.transform = 'translateY(' + px(-off) + ')';

        var okShown = 0;
        for (var j = 0; j < printed; j++) if (seq[j].t === 'ok') okShown += 1;
        kpiN.innerHTML = pad2(okShown) + '<span style="font-size:34px;color:rgba(139,155,180,.72)"> / 34</span>';

        kpi.style.opacity = op(ss(lt, 900, 1600));
        for (var k = 0; k < chips.length; k++) {
          var v = eo(lt, 1200 + k * 180, 1750 + k * 180);
          chips[k].style.opacity = op(v);
          chips[k].style.transform = 'translateY(' + px((1 - v) * 14) + ')';
        }
        for (var m = 0; m < cards.length; m++) {
          var cv = eo(lt, 2200 + m * 220, 2800 + m * 220);
          cards[m].style.opacity = op(cv);
          cards[m].style.transform = 'translateX(' + px((1 - cv) * 20) + ')';
        }
        var done = ss(lt, PRINT_START + seq.length * PRINT_STEP, PRINT_START + seq.length * PRINT_STEP + 700);
        var finished = printed >= seq.length;
        kpiL.textContent = finished ? '断言全部通过' : '断言执行中';
        kpiL.style.color = finished ? '#8fb3e8' : 'rgba(139,155,180,.8)';
        kpi.style.boxShadow = 'none';
        kpiN.style.textShadow = '0 0 ' + (34 * done).toFixed(1) + 'px rgba(143,179,232,' + (0.75 * done).toFixed(3) + ')';
      }
    };
  }
  scenes.push(buildS09());

  /* ================= s10 · 结尾 ================= */
  function buildS10() {
    var sc = sceneEl('s10');
    var cam = sc.cam;

    var glow = h('div', 'endglow');
    abs(glow, 960 - 600, 430 - 500, 1200, 1000);
    cam.appendChild(glow);

    var icon = h('div', 'iconwrap');
    abs(icon, 960 - 60, 214, 120, 120);
    icon.innerHTML = '<svg width="120" height="120" viewBox="0 0 64 64">' +
      '<rect x="10" y="14" width="44" height="12" rx="4" fill="#3d7bd9"/>' +
      '<rect x="10" y="30" width="30" height="8" rx="3" fill="#8fb3e8"/>' +
      '<rect x="10" y="42" width="22" height="8" rx="3" fill="#c4d7f2"/>' +
      '</svg>';
    cam.appendChild(icon);

    var title = h('div', 's10title');
    title.style.top = px(344);
    var chars = [];
    '插件设置收纳'.split('').forEach(function (ch) {
      var s = h('span');
      s.textContent = ch;
      s.style.display = 'inline-block';
      title.appendChild(s);
      chars.push(s);
    });
    cam.appendChild(title);

    var en = h('div', 's10en', 'plugin-organizer');
    en.style.top = px(508);
    cam.appendChild(en);

    var rule = h('div');
    abs(rule, 960 - 260, 580, 520, 1);
    rule.style.transformOrigin = '50% 50%';
    rule.style.background = 'linear-gradient(90deg, rgba(143,179,232,0), rgba(143,179,232,.66) 50%, rgba(143,179,232,0))';
    cam.appendChild(rule);

    var urlCard = h('div', 'card');
    abs(urlCard, 960 - 460, 616, 920, 78);
    cam.appendChild(urlCard);
    var url = h('div', 'url');
    abs(url, 960 - 440, 640, 880, 36);
    url.style.width = '880px';
    url.style.textAlign = 'center';
    url.style.fontSize = '25px';
    url.textContent = 'https://github.com/liyutongzuishuai/plugin-organizer';
    cam.appendChild(url);

    var lic = h('div', 'license');
    abs(lic, 960 - 62, 732, 124, 44);
    lic.style.textAlign = 'center';
    lic.textContent = 'MIT';
    cam.appendChild(lic);

    var cap = h('div');
    abs(cap, 260, 816, 1400, 34);
    cap.style.textAlign = 'center';
    cap.style.fontSize = '26px';
    cap.style.color = 'rgba(139,155,180,.95)';
    cap.textContent = '把复杂度留在样式表里，把简单留给用户。';
    cam.appendChild(cap);

    return {
      id: 's10', root: sc.root, cam: cam,
      render: function (lt, dur) {
        var p = lt / dur;
        cam.style.transform = 'scale(' + (1 + 0.012 * p).toFixed(4) + ')';

        var gp = ss(lt, 200, 2200);
        glow.style.opacity = (0.28 + 0.60 * gp).toFixed(3);
        glow.style.transform = 'scale(' + (0.90 + 0.10 * gp + 0.012 * Math.sin(lt / 1700)).toFixed(4) + ')';

        var ip = eo(lt, 250, 1300);
        icon.style.opacity = op(ip);
        icon.style.transform = 'scale(' + (0.86 + 0.14 * ip).toFixed(4) + ')';
        icon.style.top = px(214 - 10 * p);

        for (var i = 0; i < chars.length; i++) {
          var q = eo(lt, 900 + i * 150, 1650 + i * 150);
          chars[i].style.opacity = op(q);
          chars[i].style.transform = 'translateY(' + px((1 - q) * 38) + ')';
        }

        en.style.opacity = op(eo(lt, 1900, 2700));
        en.style.letterSpacing = lerp(0.40, 0.26, eo(lt, 1900, 4200)).toFixed(3) + 'em';

        var rp = eo(lt, 2300, 3500);
        rule.style.transform = 'scaleX(' + rp.toFixed(4) + ')';
        rule.style.opacity = op(rp);

        var up = ss(lt, 2800, 3800);
        urlCard.style.opacity = op(up);
        urlCard.style.transform = 'translateY(' + px((1 - up) * 18) + ')';
        url.style.opacity = op(eo(lt, 3000, 3900));
        url.style.transform = 'translateY(' + px((1 - eo(lt, 3000, 3900)) * 14) + ')';

        var lp = eo(lt, 3600, 4400);
        lic.style.opacity = op(lp);
        lic.style.transform = 'translateY(' + px((1 - lp) * 14) + ')';

        cap.style.opacity = op(eo(lt, 4400, 5400) * (1 - 0.10 * p));
        cap.style.transform = 'translateY(' + px((1 - eo(lt, 4400, 5400)) * 14) + ')';
      }
    };
  }
  scenes.push(buildS10());

  /* ================= engine ================= */
  var XF = 90, LEAD = 1000;
  var hudIdx = document.getElementById('chIdx');
  var progBar = document.getElementById('prog').querySelector('i');
  var wipe = document.getElementById('wipe');
  var wipeBand = wipe.querySelector('i');
  var wipeLine = document.createElement('u');
  wipe.appendChild(wipeLine);

  function windowOf(i) {
    var it = timeline[i];
    return { s: it.start, d: it.duration, e: it.start + it.duration };
  }

  function render(t) {
    var n = scenes.length, i;
    for (i = 0; i < n; i++) {
      var w = windowOf(i);
      var a = (i === 0) ? 1 : ss(t, w.s - XF, w.s + XF);
      var b = (i === n - 1) ? 1 : 1 - ss(t, w.e - XF, w.e + XF + 0.001);
      var o = Math.min(a, b);
      var el = scenes[i].root;
      if (o <= 0.002) {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = 'visible';
      el.style.opacity = o.toFixed(4);
      el.style.transform = 'translateY(' + px((1 - a) * 72 - (1 - b) * 64) + ') scale(' +
        (0.994 + 0.006 * a).toFixed(4) + ')';
      /* every scene but the first runs a pre-roll, so the incoming frame already
         carries content on the cut instead of fading in empty. */
      scenes[i].render(clamp(t - (w.s - (i === 0 ? 0 : LEAD)), 0, w.d), w.d);
    }

    /* crossfade light band on scene boundaries */
    var wp = -1, band = 0;
    for (i = 1; i < n; i++) {
      var bs = windowOf(i).s;
      var q = prog(t, bs - 430, bs + 430);
      if (q > 0 && q < 1) { wp = q; band = 1; }
    }
    if (band) {
      wipe.style.opacity = op(0.95 * Math.sin(Math.PI * wp));
      wipeBand.style.transform = 'translateX(' + px(lerp(-460, 1920, wp)) + ')';
      wipeLine.style.transform = 'translateX(' + px(lerp(-460, 1920, wp) + 208) + ')';
      wipeLine.style.opacity = op(0.85 * Math.sin(Math.PI * wp));
    } else {
      wipe.style.opacity = '0';
    }

    /* chrome */
    var cur = 0;
    for (i = 0; i < n; i++) { if (t >= windowOf(i).s) cur = i; }
    hudIdx.textContent = pad2(cur + 1);
    progBar.style.width = px(total <= 0 ? 0 : (t / total) * W);
  }

  window.__seek = function (tMs) {
    var t = Number(tMs);
    if (!isFinite(t)) t = 0;
    render(clamp(t, 0, total));
  };

  /* ---------------- boot ---------------- */
  function loadTimings() {
    return new Promise(function (resolve) {
      var settled = false;
      function done(v) { if (!settled) { settled = true; resolve(v); } }
      var guard = setTimeout(function () { done(null); }, 900);
      try {
        fetch('./timings.json', { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error('status ' + r.status);
          return r.json();
        }).then(function (data) {
          clearTimeout(guard);
          done(data);
        }).catch(function () {
          clearTimeout(guard);
          done(null);
        });
      } catch (e) {
        clearTimeout(guard);
        done(null);
      }
    });
  }

  function applyTimings(data) {
    if (!Array.isArray(data) || data.length === 0) return;
    var map = {};
    data.forEach(function (d) { if (d && typeof d.id === 'string') map[d.id] = d; });
    timeline = SCENE_IDS.map(function (id, i) {
      var d = map[id];
      if (!d) return { id: id, start: i * UNIT, duration: UNIT };
      var s = Number(d.start), du = Number(d.duration);
      if (!isFinite(s) || !isFinite(du) || du <= 0) return { id: id, start: i * UNIT, duration: UNIT };
      return { id: id, start: Math.max(0, s), duration: du };
    });
    total = timeline.reduce(function (m, x) { return Math.max(m, x.start + x.duration); }, 0);
    window.__duration = total;
    window.__timeline = timeline;
  }

  window.__duration = total;
  window.__timeline = timeline;

  loadTimings().then(function (data) {
    applyTimings(data);
    var fonts = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    return fonts.catch(function () {}).then(function () {
      render(0);
      document.body.getBoundingClientRect();
      window.__seek(0);
      document.body.getBoundingClientRect();
      window.__ready = true;
      if (/[?&]preview/.test(location.search)) startPreview();
    });
  });

  function startPreview() {
    var t0 = null;
    function tick(now) {
      if (t0 === null) t0 = now;
      var t = (now - t0) % total;
      window.__seek(t);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  window.__sceneMid = function (id) {
    for (var i = 0; i < timeline.length; i++) {
      if (timeline[i].id === id) return timeline[i].start + timeline[i].duration * 0.5;
    }
    return 0;
  };
})();
