/* ============================================================
   render.js — 界面渲染层
   职责：根据 CarState 把数据画到 DOM 上，包括控制卡片网格、
   车辆 SVG 示意图、电量环、状态文字等。不处理用户交互逻辑。
   ============================================================ */
(function (global) {
  'use strict';

  // SVG 车辆俯视图（纯内联，无外部图片依赖）
  // 状态会驱动：前大灯、尾灯、车窗颜色、车身高亮
  function carSVG(s) {
    var hlOn = s.lights.headlight === 'on' || s.lights.headlight === 'high';
    var beam = s.lights.headlight === 'high' ? 1 : 0.55;
    var anyWindowOpen = s.windows.fl + s.windows.fr + s.windows.rl + s.windows.rr > 0;
    var hazard = s.lights.hazard;
    var running = s.engine;

    return '' +
      '<svg viewBox="0 0 300 160" xmlns="http://www.w3.org/2000/svg">' +
        '<defs>' +
          '<linearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="' + (running ? '#1b3a4a' : '#1a2632') + '"/>' +
            '<stop offset="1" stop-color="#0d151d"/>' +
          '</linearGradient>' +
          '<linearGradient id="beamGrad" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="#ffe27a" stop-opacity="' + beam + '"/>' +
            '<stop offset="1" stop-color="#ffe27a" stop-opacity="0"/>' +
          '</linearGradient>' +
        '</defs>' +

        // 前大灯光束
        '<g class="headlight-beam ' + (hlOn ? 'on' : '') + '">' +
          '<polygon points="40,58 -30,40 -30,120 40,102" fill="url(#beamGrad)"/>' +
        '</g>' +

        // 车身
        '<path d="M50 30 Q60 18 90 16 L210 16 Q240 18 250 30 L262 60 Q266 80 262 100 L250 130 Q240 142 210 144 L90 144 Q60 142 50 130 L38 100 Q34 80 38 60 Z" ' +
          'fill="url(#bodyGrad)" stroke="#2a3a4a" stroke-width="1.5"/>' +

        // 前挡风 + 车窗（颜色随开启度变深/变蓝）
        '<path d="M92 28 L120 22 L120 60 L92 55 Z" fill="' + glassColor(s.windows.fl) + '"/>' +
        '<path d="M180 22 L208 28 L208 55 L180 60 Z" fill="' + glassColor(s.windows.fr) + '"/>' +
        '<path d="M120 22 L180 22 L180 60 L120 60 Z" fill="#1c2a38" opacity=".9"/>' +
        '<path d="M92 105 L120 100 L120 138 L92 132 Z" fill="' + glassColor(s.windows.rl) + '"/>' +
        '<path d="M180 100 L208 105 L208 132 L180 138 Z" fill="' + glassColor(s.windows.rr) + '"/>' +
        '<path d="M120 100 L180 100 L180 138 L120 138 Z" fill="#1c2a38" opacity=".9"/>' +

        // 车顶
        '<rect x="120" y="60" width="60" height="40" rx="4" fill="#0a1016" stroke="#223040" stroke-width="1"/>' +

        // 前大灯（左右）
        '<ellipse class="headlight-lamp ' + (hlOn ? 'on' : '') + '" cx="44" cy="55" rx="7" ry="5"/>' +
        '<ellipse class="headlight-lamp ' + (hlOn ? 'on' : '') + '" cx="44" cy="105" rx="7" ry="5"/>' +

        // 尾灯（含双闪）
        '<ellipse class="taillight ' + (running || hazard ? 'on' : '') + '" cx="256" cy="55" rx="6" ry="4"/>' +
        '<ellipse class="taillight ' + (running || hazard ? 'on' : '') + '" cx="256" cy="105" rx="6" ry="4"/>' +

        // 双闪指示灯（车内）
        (hazard ? '<circle cx="150" cy="80" r="4" fill="#f59e0b"><animate attributeName="opacity" values="1;.2;1" dur=".8s" repeatCount="indefinite"/></circle>' : '') +

        // 车轮
        '<rect x="70" y="8" width="34" height="12" rx="4" fill="#0a0f14" stroke="#2a3a4a"/>' +
        '<rect x="196" y="8" width="34" height="12" rx="4" fill="#0a0f14" stroke="#2a3a4a"/>' +
        '<rect x="70" y="140" width="34" height="12" rx="4" fill="#0a0f14" stroke="#2a3a4a"/>' +
        '<rect x="196" y="140" width="34" height="12" rx="4" fill="#0a0f14" stroke="#2a3a4a"/>' +

        // 状态角标
        '<text x="150" y="158" text-anchor="middle" font-size="10" fill="#566577">' +
          (anyWindowOpen ? '车窗未关 · ' : '') + (s.locked ? '已上锁' : '未上锁') +
        '</text>' +
      '</svg>';
  }

  // 车窗玻璃颜色：开启越多越偏透明蓝
  function glassColor(openPct) {
    var t = openPct / 100;
    if (t <= 0) return '#13202c';
    if (t < 0.5) return '#16314a';
    return '#1b4a6b';
  }

  // 控制卡片定义：每个卡片的 key、图标、名称、状态派生、动作
  // 图标来自内联 SVG（stroke 风格，与界面统一）
  var CONTROLS = [
    {
      key: 'lock',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
      name: '车门锁',
      stateText: function (s) { return s.locked ? '已上锁' : '已解锁'; },
      active: function (s) { return s.locked; }
    },
    {
      key: 'climate',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1"/></svg>',
      name: '空调',
      stateText: function (s) { return s.climate.on ? (s.climate.temp + '°C · ' + modeText(s.climate.mode)) : '已关闭'; },
      active: function (s) { return s.climate.on; }
    },
    {
      key: 'window',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 14h18"/></svg>',
      name: '车窗',
      stateText: function (s) {
        var open = (s.windows.fl + s.windows.fr + s.windows.rl + s.windows.rr) > 0;
        return open ? '有车窗开启' : '全部关闭';
      },
      active: function (s) { return (s.windows.fl + s.windows.fr + s.windows.rl + s.windows.rr) > 0; }
    },
    {
      key: 'light',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>',
      name: '灯光',
      stateText: function (s) { return headlightText(s.lights.headlight) + (s.lights.hazard ? ' · 双闪' : ''); },
      active: function (s) { return s.lights.headlight !== 'off' || s.lights.hazard; }
    },
    {
      key: 'trunk',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l2-3h14l2 3M3 7v13h18V7M3 12h18"/></svg>',
      name: '后备箱',
      stateText: function (s) { return s.trunk ? '已开启' : '已关闭'; },
      active: function (s) { return s.trunk; }
    },
    {
      key: 'find',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
      name: '寻车',
      stateText: function (s) { return s.findCar ? '鸣笛闪灯中' : '点击寻车'; },
      active: function (s) { return s.findCar; }
    }
  ];

  function modeText(m) {
    return { auto: '自动', cool: '制冷', heat: '制热', defrost: '除霜' }[m] || '自动';
  }
  function headlightText(h) {
    return { off: '关闭', auto: '自动', on: '近光', high: '远光' }[h] || '自动';
  }

  // 渲染控制卡片网格
  function renderControls(s) {
    var grid = document.getElementById('controlGrid');
    grid.innerHTML = CONTROLS.map(function (c) {
      var active = c.active(s);
      return '' +
        '<button class="ctrl-card' + (active ? ' active' : '') + '" data-key="' + c.key + '">' +
          '<div class="ctrl-top">' +
            '<span class="ctrl-icon">' + c.icon + '</span>' +
            '<span class="ctrl-state">' + c.stateText(s) + '</span>' +
          '</div>' +
          '<span class="ctrl-name">' + c.name + '</span>' +
          '<span class="ctrl-action">' + (active ? '点击管理' : '点击操作') + '</span>' +
        '</button>';
    }).join('');
  }

  // 渲染车辆 SVG 图
  function renderCar(s) {
    document.getElementById('carVisual').innerHTML = carSVG(s);
  }

  // 渲染电量环、续航、里程（处理单位换算）
  function renderStats(s) {
    var toMi = s.unit === 'mi';
    var range = toMi ? Math.round(s.rangeKm * 0.621371) : s.rangeKm;
    var mileage = toMi ? Math.round(s.mileageKm * 0.621371) : s.mileageKm;
    var unit = toMi ? 'mi' : 'km';

    document.getElementById('batteryPct').textContent = s.battery + '%';
    // 圆环周长 = 2πr = 2*π*52 ≈ 326.7
    var C = 326.7;
    var fg = document.getElementById('batteryFg');
    fg.style.strokeDashoffset = String(C * (1 - s.battery / 100));
    // 电量低时变红
    fg.style.stroke = s.battery <= 20 ? 'var(--bad)' : 'var(--accent)';

    document.getElementById('rangeVal').textContent = range.toLocaleString();
    document.getElementById('rangeUnit').textContent = unit;
    document.getElementById('mileageVal').textContent = mileage.toLocaleString();
    document.getElementById('mileageUnit').textContent = unit;

    // 在线状态
    var dot = document.getElementById('onlineDot');
    var txt = document.getElementById('onlineText');
    if (s.online) { dot.classList.remove('offline'); txt.textContent = '车辆在线'; }
    else { dot.classList.add('offline'); txt.textContent = '车辆离线'; }

    document.getElementById('carName').textContent = s.carName;
    document.getElementById('locationText').textContent = s.location;

    // 远程启动按钮状态
    var btn = document.getElementById('engineBtn');
    btn.classList.toggle('running', s.engine);
    document.getElementById('engineLabel').textContent = s.engine ? '已启动' : '远程启动';
    document.getElementById('engineSub').textContent = s.engine ? '点击熄火' : '车辆已熄火';
  }

  // 渲染日志
  function renderLogs(s) {
    var list = document.getElementById('logList');
    if (!s.logs.length) {
      list.innerHTML = '<li class="empty">暂无操作记录</li>';
      return;
    }
    list.innerHTML = s.logs.map(function (l) {
      return '<li><span>' + l.text + '</span><span class="log-time">' + l.time + '</span></li>';
    }).join('');
  }

  // 全量重渲染
  function renderAll() {
    var s = CarState.get();
    renderStats(s);
    renderCar(s);
    renderControls(s);
    renderLogs(s);
  }

  global.CarRender = {
    renderAll: renderAll,
    headlightText: headlightText,
    modeText: modeText
  };
})(window);
