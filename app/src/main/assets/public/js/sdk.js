/* ============================================================
   sdk.js — 奇瑞云端车辆 SDK 的前端封装（QQ 平台）
   通过 window.CheryBridge（由 Android 原生注入）调用 Kotlin 层，
   Kotlin 再调用 SDK 完成登录/车辆列表/车况/车控。
   - SDK.call(method, ...args) 返回 Promise
   - RealCar.applyState(raw) 把 NTSP 原始车况 JSON 映射到 CarState
   - RealActions  真实模式下的车控动作
   - RealUI       登录流程与启动引导
   在非 Android 环境（如直接双击 index.html）下，SDK 不可用，应用保持演示模式。
   ============================================================ */
(function (global) {
  'use strict';

  // ---------- 1. Promise 化的桥接调用 ----------
  var nextId = 1;
  var pending = {};

  // Kotlin 侧通过 evaluateJavascript 回调此函数
  global.__cheryCb = function (id, payload) {
    var p = pending[id];
    if (!p) return;
    delete pending[id];
    if (payload && payload.ok) p.resolve(payload.data);
    else p.reject(new Error((payload && payload.error) || '调用失败'));
  };

  function available() {
    return !!global.CheryBridge && typeof global.CheryBridge.invoke === 'function';
  }

  function call(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    return new Promise(function (resolve, reject) {
      if (!available()) { reject(new Error('未检测到车控 SDK（请在安卓 APP 内使用真实连接）')); return; }
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      try {
        global.CheryBridge.invoke(id, method, JSON.stringify(args));
      } catch (e) {
        delete pending[id];
        reject(e);
      }
    });
  }

  // ---------- 2. 车况映射：NTSP 原始 JSON -> CarState ----------
  function num(v) {
    if (v === null || v === undefined || v === '' || v === 'unknown') return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }

  function applyState(raw) {
    if (!raw) return;
    var s = CarState.get();
    var patch = { rawState: raw };
    // 电量（动力电池 SOC）
    var b = num(raw.electricitySurplus);
    if (b !== null) patch.battery = Math.round(b);
    // 续航：纯电续航优先，其次剩余续航
    var r = num(raw.electricitymileage);
    if (r === null) r = num(raw.mileageSurplus);
    if (r !== null) patch.rangeKm = Math.round(r);
    // 累计里程
    var m = num(raw.odometer);
    if (m !== null) patch.mileageKm = Math.round(m);
    // 门锁（奇瑞通用摘要：0=锁，1=解锁）
    if (raw.doorLock === 0 || raw.doorLock === '0') patch.locked = true;
    else if (raw.doorLock === 1 || raw.doorLock === '1') patch.locked = false;
    // 空调（奇瑞通用摘要：0=开，1=关）
    if (raw.airState === 0 || raw.airState === '0') patch.climate = Object.assign({}, s.climate, { on: true });
    else if (raw.airState === 1 || raw.airState === '1') patch.climate = Object.assign({}, s.climate, { on: false });
    // 发动机（0=关，1=开）
    if (raw.engineState === 1 || raw.engineState === '1') patch.engine = true;
    else if (raw.engineState === 0 || raw.engineState === '0') patch.engine = false;
    // 位置
    if (raw.lat != null && raw.lon != null) patch.location = '坐标 ' + raw.lat + ', ' + raw.lon;
    // 上报时间
    if (raw.time) patch.lastUpdate = raw.time;
    CarState.set(patch);
  }

  global.RealCar = {
    available: available,
    call: call,
    applyState: applyState,
    /** 拉取车况 -> 映射 -> 刷新 UI，返回原始 JSON */
    refresh: function (vin) {
      return call('readNtspState', vin).then(function (raw) {
        applyState(raw);
        if (global.CarRender) global.CarRender.renderAll();
        return raw;
      });
    }
  };

  // ---------- 3. 真实模式车控动作 ----------
  function toast(msg, type) { if (global.Toast) global.Toast.show(msg, type); }

  /** 下发 qqControl 并等待回执，成功后刷新车况 */
  function control(action) {
    var s = CarState.get();
    if (!s.vin) { toast('未选择车辆', 'err'); return Promise.reject(new Error('no vin')); }
    toast('正在下发：' + action + ' …', 'info');
    return call('qqControl', s.vin, action)
      .then(function (res) {
        var ok = res && res.succeeded;
        if (ok) {
          toast('指令执行成功', 'ok');
          CarState.log(action + ' · 成功');
        } else {
          var msg = (res && res.message) ||
            (res && res.reasons && res.reasons.length ? res.reasons.join(',') : '执行失败');
          toast('失败：' + msg, 'err');
          CarState.log(action + ' · 失败：' + msg);
        }
        return RealCar.refresh(s.vin).catch(function () { return res; });
      })
      .catch(function (e) {
        toast('下发失败：' + e.message, 'err');
        throw e;
      });
  }

  global.RealActions = {
    toggleLock: function () { var s = CarState.get(); return control(s.locked ? 'unlock' : 'lock'); },
    toggleClimate: function () { var s = CarState.get(); return control(s.climate.on ? 'air_off' : 'air_on'); },
    windowOpen: function () { return control('window_open'); },
    windowClose: function () { return control('window_close'); },
    windowVent: function () { return control('window_vent'); },
    // QQ qqControl 不支持的动作（SDK 文档：鸣笛闪灯返回 A08980 无权限；远程启动/尾门/灯光未封装）
    notSupported: function (name) { toast('奇瑞 QQ 暂不支持' + name, 'warn'); }
  };

  // ---------- 4. 登录 UI 流程 ----------
  var UI = {
    show: function (id) { var el = document.getElementById(id); if (el) el.hidden = false; },
    hide: function (id) { var el = document.getElementById(id); if (el) el.hidden = true; },
    msg: function (text, type) {
      var el = document.getElementById('loginMsg');
      if (!el) return;
      el.textContent = text || '';
      el.className = 'login-msg ' + (type || '');
    }
  };

  function openLogin() {
    UI.show('loginOverlay');
    UI.hide('captchaBox'); UI.hide('smsBox');
    UI.msg('');
    var phone = CarState.get().phone || '';
    var p = document.getElementById('loginPhone'); if (p) p.value = phone;
    var vinEl = document.getElementById('vinInput'); if (vinEl) vinEl.value = '';
  }
  function closeLogin() { UI.hide('loginOverlay'); }

  // 步骤1：取图片验证码
  function stepGetImage() {
    var phone = (document.getElementById('loginPhone').value || '').trim();
    if (!/^\d{11}$/.test(phone)) { UI.msg('请输入 11 位手机号', 'err'); return; }
    UI.msg('正在获取验证码图片…');
    call('qqImageChallenge', phone).then(function (b64) {
      var img = document.getElementById('captchaImg');
      img.src = 'data:image/png;base64,' + b64;
      UI.show('captchaBox');
      document.getElementById('imageAnswer').value = '';
      UI.msg('请输入图片中的字符');
    }).catch(function (e) { UI.msg('获取验证码失败：' + e.message, 'err'); });
  }

  // 步骤2：用图片答案发送短信
  function stepSendSms() {
    var phone = (document.getElementById('loginPhone').value || '').trim();
    var ans = (document.getElementById('imageAnswer').value || '').trim();
    if (!ans) { UI.msg('请输入图片验证码', 'err'); return; }
    UI.msg('正在发送短信…');
    call('sendQQSMS', phone, ans).then(function () {
      UI.show('smsBox'); UI.hide('captchaBox');
      document.getElementById('smsCode').value = '';
      UI.msg('短信已发送，请查收');
    }).catch(function (e) { UI.msg('发送失败：' + e.message + '（图片答案可能错误，可重新获取）', 'err'); });
  }

  // 步骤3：短信验证码登录 -> 选车 -> 刷新
  function stepLogin() {
    var phone = (document.getElementById('loginPhone').value || '').trim();
    var code = (document.getElementById('smsCode').value || '').trim();
    if (!/^\d{4,8}$/.test(code)) { UI.msg('请输入 4-8 位短信验证码', 'err'); return; }
    UI.msg('正在登录…');
    call('loginQQSMS', phone, code).then(function () {
      CarState.set({ phone: phone, mode: 'real' });
      UI.msg('登录成功，正在获取车辆…');
      return pickVehicle();
    }).then(function () {
      closeLogin();
      toast('已连接奇瑞 QQ', 'ok');
      updateConnBadge();
      if (global.CarRender) global.CarRender.renderAll();
    }).catch(function (e) { UI.msg('登录失败：' + e.message, 'err'); });
  }

  // 选择车辆：自动选唯一一辆，多辆则让用户选，空列表提示手动填 VIN
  function pickVehicle() {
    return call('qqVehicles').then(function (list) {
      if (!list || !list.length) {
        // 授权账号可能列表为空，提示手动输入 VIN
        var box = document.getElementById('manualVinBox');
        if (box) box.hidden = false;
        UI.msg('未发现车辆。若你是授权账号，请手动输入车辆 VIN：', 'warn');
        throw new Error('需要手动 VIN');
      }
      if (list.length === 1) {
        return useVehicle(list[0]);
      }
      // 多辆：渲染选择列表
      return chooseVehicle(list);
    });
  }

  function useVehicle(car) {
    var vin = car.vinCode || car.vin;
    var name = car.carName || car.carModel || vin;
    CarState.set({ vin: vin, vehicleInfo: car, carName: name });
    return RealCar.refresh(vin);
  }

  function chooseVehicle(list) {
    return new Promise(function (resolve) {
      var box = document.getElementById('vehiclePickBox');
      var listEl = document.getElementById('vehiclePickList');
      if (!box || !listEl) { resolve(useVehicle(list[0])); return; }
      listEl.innerHTML = list.map(function (c, i) {
        return '<button class="veh-item" data-i="' + i + '">' +
          '<b>' + (c.carName || c.carModel || '车辆') + '</b>' +
          '<span>VIN: ' + (c.vinCode || c.vin || '—') + '</span></button>';
      }).join('');
      box.hidden = false;
      listEl.onclick = function (e) {
        var b = e.target.closest('.veh-item');
        if (!b) return;
        var i = parseInt(b.dataset.i, 10);
        box.hidden = true;
        resolve(useVehicle(list[i]));
      };
    });
  }

  // 手动 VIN（授权账号列表为空时）
  function useManualVin() {
    var vin = (document.getElementById('vinInput').value || '').trim().toUpperCase();
    if (vin.length < 11) { UI.msg('VIN 长度不正确', 'err'); return; }
    CarState.set({ vin: vin, mode: 'real' });
    UI.msg('正在读取车况…');
    RealCar.refresh(vin).then(function () {
      closeLogin(); toast('已连接（手动 VIN）', 'ok'); updateConnBadge();
      if (global.CarRender) global.CarRender.renderAll();
    }).catch(function (e) { UI.msg('读取失败：' + e.message, 'err'); });
  }

  function logout() {
    try { if (available()) global.CheryBridge.logout(); } catch (e) {}
    CarState.set({ mode: 'demo', vin: '', phone: '', vehicleInfo: null, rawState: null });
    if (global.CarRender) global.CarRender.renderAll();
    updateConnBadge();
    toast('已退出真实连接，回到演示模式', 'ok');
  }

  // 顶部连接徽标
  function updateConnBadge() {
    var el = document.getElementById('connBadge');
    if (!el) return;
    var s = CarState.get();
    if (s.mode === 'real') {
      el.textContent = '真实连接 · ' + (s.phone ? s.phone.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2') : 'QQ');
      el.className = 'conn-badge real';
      el.title = '点击退出';
      el.onclick = logout;
    } else {
      el.textContent = '演示模式';
      el.className = 'conn-badge demo';
      el.title = '在设置中切换到真实连接';
      el.onclick = null;
    }
  }

  // 切换模式
  function setMode(mode) {
    if (mode === 'real') {
      if (!available()) { toast('当前环境无车控 SDK，请在安卓 APP 中使用', 'err'); return; }
      CarState.set({ mode: 'real' });
      if (global.CheryBridge.isLoggedIn()) {
        pickVehicle().then(function () { updateConnBadge(); if (global.CarRender) global.CarRender.renderAll(); })
          .catch(function () { openLogin(); });
      } else {
        openLogin();
      }
    } else {
      CarState.set({ mode: 'demo' });
      updateConnBadge();
      if (global.CarRender) global.CarRender.renderAll();
      toast('已切换到演示模式', 'ok');
    }
  }

  // 启动引导
  function bootstrap() {
    var s = CarState.get();
    if (s.mode === 'real' && available()) {
      if (global.CheryBridge.isLoggedIn() && s.vin) {
        RealCar.refresh(s.vin).then(function () { updateConnBadge(); })
          .catch(function () { openLogin(); });
      } else if (global.CheryBridge.isLoggedIn()) {
        pickVehicle().then(function () { updateConnBadge(); }).catch(function () { openLogin(); });
      } else {
        openLogin();
      }
    } else {
      // 演示模式
      setTimeout(function () { toast('已连接车辆 · ' + CarState.get().carName + '（演示模式）', 'ok'); }, 400);
    }
    updateConnBadge();
  }

  global.RealUI = {
    openLogin: openLogin,
    bootstrap: bootstrap,
    setMode: setMode,
    logout: logout,
    useManualVin: useManualVin,
    stepGetImage: stepGetImage,
    stepSendSms: stepSendSms,
    stepLogin: stepLogin,
    updateConnBadge: updateConnBadge
  };
})(window);
