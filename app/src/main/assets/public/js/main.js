/* ============================================================
   main.js — 应用入口：Toast 组件、弹窗管理、事件绑定
   把 DOM 交互映射到 CarActions，并在状态变化后刷新界面。
   ============================================================ */
(function () {
  'use strict';

  // ============ Toast 组件 ============
  var Toast = {
    show: function (msg, type) {
      type = type || 'info';
      var wrap = document.getElementById('toastWrap');
      var el = document.createElement('div');
      el.className = 'toast ' + type;
      var icon = { ok: '✓', warn: '!', err: '✕', info: 'ⓘ' }[type] || 'ⓘ';
      el.innerHTML = '<span class="t-icon">' + icon + '</span><span>' + msg + '</span>';
      wrap.appendChild(el);
      setTimeout(function () {
        el.classList.add('out');
        setTimeout(function () { el.remove(); }, 300);
      }, 2200);
    }
  };
  window.Toast = Toast;

  // ============ 弹窗管理 ============
  function openModal(id) {
    var m = document.getElementById(id);
    if (m) m.hidden = false;
  }
  function closeModal(m) {
    if (m) m.hidden = true;
  }
  // 点击遮罩或带 data-close 的元素关闭弹窗
  document.addEventListener('click', function (e) {
    var closer = e.target.closest('[data-close]');
    if (closer) {
      var modal = closer.closest('.modal');
      closeModal(modal);
    }
  });

  // ============ 打开弹窗时，把控件同步到当前状态 ============
  function syncClimateModal() {
    var s = CarState.get();
    document.getElementById('tempVal').textContent = s.climate.temp;
    document.querySelectorAll('#climateModes button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.mode === s.climate.mode);
    });
    var toggle = document.getElementById('climateToggle');
    toggle.textContent = s.climate.on ? '关闭空调' : '开启空调';
    toggle.classList.toggle('btn-primary', !s.climate.on);
    toggle.classList.toggle('btn-ghost', s.climate.on);
  }

  function syncWindowModal() {
    var s = CarState.get();
    var names = { fl: '左前', fr: '右前', rl: '左后', rr: '右后' };
    var grid = document.getElementById('windowGrid');
    grid.innerHTML = Object.keys(names).map(function (k) {
      return '' +
        '<div class="window-item">' +
          '<div class="w-name"><span>' + names[k] + '窗</span><span data-val="' + k + '">' + s.windows[k] + '%</span></div>' +
          '<input type="range" min="0" max="100" step="10" value="' + s.windows[k] + '" data-win="' + k + '" />' +
        '</div>';
    }).join('');
  }

  function syncLightModal() {
    var s = CarState.get();
    document.querySelectorAll('#headlightSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.val === s.lights.headlight);
    });
    document.getElementById('hazardSwitch').checked = s.lights.hazard;
  }

  function syncSettingsModal() {
    var s = CarState.get();
    document.querySelectorAll('#unitSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.val === s.unit);
    });
    document.getElementById('carNameInput').value = s.carName;
    // 连接模式：演示 / 真实
    document.querySelectorAll('#modeSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.val === s.mode);
    });
  }

  // 把车况原始 JSON 填入详情弹窗
  function fillStateRaw() {
    var el = document.getElementById('stateRaw');
    var raw = CarState.get().rawState;
    el.textContent = raw ? JSON.stringify(raw, null, 2) : '暂无数据（演示模式无真实车况）';
  }

  // ============ 事件绑定 ============
  function bind() {
    // 控制卡片：事件委托
    document.getElementById('controlGrid').addEventListener('click', function (e) {
      var card = e.target.closest('.ctrl-card');
      if (!card) return;
      var key = card.dataset.key;
      switch (key) {
        case 'lock': CarActions.toggleLock(); break;
        case 'trunk': CarActions.toggleTrunk(); break;
        case 'find': CarActions.findCar(); break;
        case 'climate': syncClimateModal(); openModal('climateModal'); break;
        case 'window': syncWindowModal(); openModal('windowModal'); break;
        case 'light': syncLightModal(); openModal('lightModal'); break;
      }
    });

    // 远程启动
    document.getElementById('engineBtn').addEventListener('click', CarActions.toggleEngine);

    // 设置按钮
    document.getElementById('settingsBtn').addEventListener('click', function () {
      syncSettingsModal(); openModal('settingsModal');
    });

    // 空调弹窗
    document.getElementById('tempUp').addEventListener('click', function () {
      CarActions.setTemp(1); syncClimateModal();
    });
    document.getElementById('tempDown').addEventListener('click', function () {
      CarActions.setTemp(-1); syncClimateModal();
    });
    document.getElementById('climateModes').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-mode]');
      if (b) { CarActions.setMode(b.dataset.mode); syncClimateModal(); }
    });
    document.getElementById('climateToggle').addEventListener('click', function () {
      CarActions.toggleClimateOn(); syncClimateModal();
    });

    // 车窗弹窗（事件委托：滑块 input）
    document.getElementById('windowGrid').addEventListener('input', function (e) {
      var r = e.target.closest('input[data-win]');
      if (!r) return;
      CarActions.setWindow(r.dataset.win, parseInt(r.value, 10));
      var label = document.querySelector('#windowGrid [data-val="' + r.dataset.win + '"]');
      if (label) label.textContent = r.value + '%';
    });
    document.getElementById('winAllOpen').addEventListener('click', function () {
      CarActions.openAllWindows(); syncWindowModal();
    });
    document.getElementById('winAllClose').addEventListener('click', function () {
      CarActions.closeAllWindows(); syncWindowModal();
    });
    document.getElementById('winAllVent').addEventListener('click', function () {
      CarActions.ventAllWindows(); syncWindowModal();
    });

    // 灯光弹窗
    document.getElementById('headlightSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-val]');
      if (b) { CarActions.setHeadlight(b.dataset.val); syncLightModal(); }
    });
    document.getElementById('hazardSwitch').addEventListener('change', function (e) {
      CarActions.toggleHazard(e.target.checked);
    });

    // 设置弹窗
    document.getElementById('unitSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-val]');
      if (b) { CarActions.setUnit(b.dataset.val); syncSettingsModal(); }
    });
    document.getElementById('modeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-val]');
      if (b && typeof RealUI !== 'undefined') RealUI.setMode(b.dataset.val);
    });
    document.getElementById('carNameInput').addEventListener('input', function (e) {
      CarActions.setCarName(e.target.value);
    });

    // 清空日志
    document.getElementById('clearLogBtn').addEventListener('click', function () {
      CarState.clearLogs();
      CarRender.renderAll();
      Toast.show('日志已清空', 'ok');
    });

    // 车况详情：查看原始数据 + 刷新车况
    document.getElementById('viewStateBtn').addEventListener('click', function () {
      fillStateRaw();
      openModal('stateModal');
    });
    document.getElementById('refreshStateBtn').addEventListener('click', function () {
      var vin = CarState.get().vin;
      if (!vin) { Toast.show('尚未连接车辆', 'warn'); return; }
      if (typeof RealCar !== 'undefined') {
        RealCar.refresh(vin).then(function () {
          fillStateRaw();
          Toast.show('车况已刷新', 'ok');
        }).catch(function (e) { Toast.show('刷新失败：' + e.message, 'err'); });
      }
    });

    // 真实连接登录遮罩（仅在 SDK 可用时绑定）
    if (typeof RealUI !== 'undefined') {
      document.getElementById('btnGetImage').addEventListener('click', RealUI.stepGetImage);
      document.getElementById('btnSendSms').addEventListener('click', RealUI.stepSendSms);
      document.getElementById('btnLogin').addEventListener('click', RealUI.stepLogin);
      document.getElementById('btnUseVin').addEventListener('click', RealUI.useManualVin);
      document.getElementById('btnCancelLogin').addEventListener('click', function () {
        document.getElementById('loginOverlay').hidden = true;
        // 未连接车辆则回到演示模式
        if (!CarState.get().vin) RealUI.setMode('demo');
      });
    }
  }

  // ============ 启动 ============
  document.addEventListener('DOMContentLoaded', function () {
    CarRender.renderAll();
    bind();
    // 由 sdk.js 的 RealUI 决定启动行为：
    //   演示模式 -> 提示已连接；真实模式 -> 恢复登录会话 / 拉取车况 / 弹出登录
    if (typeof RealUI !== 'undefined') {
      RealUI.bootstrap();
    } else {
      setTimeout(function () { Toast.show('已连接车辆 · ' + CarState.get().carName, 'ok'); }, 400);
    }
  });
})();
