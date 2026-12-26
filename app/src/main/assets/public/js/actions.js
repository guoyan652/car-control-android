/* ============================================================
   actions.js — 车控指令动作层
   演示模式：模拟"发送指令 → 车端执行 → 返回结果"（约 500ms 延迟），
            用 Toast 反馈并写入操作日志。
   真实模式：route 到 sdk.js 的 RealActions，由 Kotlin 桥接层调用
            奇瑞云端 SDK 下发真实车控指令。
   真实模式下 QQ 平台不支持的动作（远程启动 / 寻车 / 尾门 / 灯光 /
   单窗 / 空调调温模式）会提示"暂不支持"，不执行演示逻辑。
   ============================================================ */
(function (global) {
  'use strict';

  // ---- 内部工具 ----
  function refresh() { CarRender.renderAll(); }

  function toast(msg, type) {
    if (!global.Toast) return;
    global.Toast.show(msg, type);
  }

  // 当前是否为真实连接模式
  function isReal() { return CarState.get().mode === 'real'; }

  // 模拟车端通信延迟
  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // 包装一个异步指令：先提示"发送中"，延迟后执行修改并提示结果
  async function runCommand(sendingText, okText, mutator) {
    toast(sendingText, 'info');
    await delay(500);
    mutator();
    toast(okText, 'ok');
    refresh();
  }

  // ---- 各车控动作 ----
  var Actions = {

    /* 车门锁：解锁 / 上锁 */
    toggleLock: function () {
      if (isReal()) { return RealActions.toggleLock(); }
      var s = CarState.get();
      if (s.locked) {
        runCommand('正在解锁车门…', '车门已解锁', function () {
          CarState.set({ locked: false });
          CarState.log('解锁车门');
        });
      } else {
        runCommand('正在上锁车门…', '车门已上锁', function () {
          CarState.set({ locked: true });
          CarState.log('上锁车门');
        });
      }
    },

    /* 后备箱 */
    toggleTrunk: function () {
      if (isReal()) { RealActions.notSupported('后备箱控制'); return; }
      var s = CarState.get();
      if (s.trunk) {
        runCommand('正在关闭后备箱…', '后备箱已关闭', function () {
          CarState.set({ trunk: false });
          CarState.log('关闭后备箱');
        });
      } else {
        // 后备箱开启前若锁车需先解锁（安全校验示例）
        if (s.locked) {
          toast('请先解锁车辆', 'warn');
          return;
        }
        runCommand('正在开启后备箱…', '后备箱已开启', function () {
          CarState.set({ trunk: true });
          CarState.log('开启后备箱');
        });
      }
    },

    /* 远程启动 / 熄火 */
    toggleEngine: function () {
      if (isReal()) { RealActions.notSupported('远程启动'); return; }
      var s = CarState.get();
      if (s.engine) {
        runCommand('正在熄火…', '车辆已熄火', function () {
          CarState.set({ engine: false });
          // 熄火后空调自动关闭
          var c = CarState.get().climate;
          CarState.set({ climate: { on: false, temp: c.temp, mode: c.mode } });
          CarState.log('远程熄火');
        });
      } else {
        runCommand('正在远程启动…', '车辆已启动', function () {
          CarState.set({ engine: true });
          CarState.log('远程启动车辆');
        });
      }
    },

    /* 寻车：鸣笛 + 闪灯，8 秒后自动停止 */
    findCar: function () {
      if (isReal()) { RealActions.notSupported('寻车鸣笛闪灯'); return; }
      var s = CarState.get();
      if (s.findCar) return;
      runCommand('正在寻车…', '车辆鸣笛闪灯中', function () {
        CarState.set({ findCar: true, lights: { headlight: 'on', hazard: true } });
        CarState.log('寻车（鸣笛闪灯）');
      });
      setTimeout(function () {
        if (CarState.get().findCar) {
          CarState.set({ findCar: false, lights: { headlight: 'auto', hazard: false } });
          CarState.log('寻车结束');
          toast('寻车已结束', 'ok');
          refresh();
        }
      }, 8000);
    },

    /* 空调：开关 */
    toggleClimateOn: function () {
      if (isReal()) { return RealActions.toggleClimate(); }
      var s = CarState.get();
      if (s.climate.on) {
        runCommand('正在关闭空调…', '空调已关闭', function () {
          var c = CarState.get().climate;
          CarState.set({ climate: { on: false, temp: c.temp, mode: c.mode } });
          CarState.log('关闭空调');
        });
      } else {
        runCommand('正在启动空调…', '空调已开启', function () {
          var c = CarState.get().climate;
          CarState.set({ climate: { on: true, temp: c.temp, mode: c.mode } });
          CarState.log('开启空调 ' + c.temp + '°C');
        });
      }
    },
    /* 空调：调温（立即响应，轻量交互） */
    setTemp: function (delta) {
      if (isReal()) { RealActions.notSupported('空调调温'); return; }
      var c = CarState.get().climate;
      var t = Math.min(32, Math.max(16, c.temp + delta));
      CarState.set({ climate: { on: c.on, temp: t, mode: c.mode } });
      if (c.on) CarState.log('空调调至 ' + t + '°C');
      refresh();
    },
    /* 空调：模式 */
    setMode: function (mode) {
      if (isReal()) { RealActions.notSupported('空调模式'); return; }
      var c = CarState.get().climate;
      CarState.set({ climate: { on: c.on, temp: c.temp, mode: mode } });
      CarState.log('空调模式：' + CarRender.modeText(mode));
      refresh();
    },

    /* 车窗：单个调节（0-100） */
    setWindow: function (key, value) {
      if (isReal()) { RealActions.notSupported('单独车窗调节'); return; }
      var s = CarState.get();
      var w = Object.assign({}, s.windows);
      w[key] = value;
      CarState.set({ windows: w });
      refresh();
    },
    openAllWindows: function () {
      if (isReal()) { return RealActions.windowOpen(); }
      CarState.set({ windows: { fl: 100, fr: 100, rl: 100, rr: 100 } });
      CarState.log('全部车窗开启');
      toast('全部车窗已开启', 'ok');
      refresh();
    },
    closeAllWindows: function () {
      if (isReal()) { return RealActions.windowClose(); }
      CarState.set({ windows: { fl: 0, fr: 0, rl: 0, rr: 0 } });
      CarState.log('全部车窗关闭');
      toast('全部车窗已关闭', 'ok');
      refresh();
    },
    /* 车窗留缝（通风）：真实模式下发 window_vent；演示模式置为 20% */
    ventAllWindows: function () {
      if (isReal()) { return RealActions.windowVent(); }
      CarState.set({ windows: { fl: 20, fr: 20, rl: 20, rr: 20 } });
      CarState.log('车窗留缝通风');
      toast('车窗已留缝', 'ok');
      refresh();
    },

    /* 灯光：大灯模式 */
    setHeadlight: function (val) {
      if (isReal()) { RealActions.notSupported('大灯控制'); return; }
      var s = CarState.get();
      CarState.set({ lights: { headlight: val, hazard: s.lights.hazard } });
      CarState.log('大灯：' + CarRender.headlightText(val));
      refresh();
    },
    toggleHazard: function (on) {
      if (isReal()) { RealActions.notSupported('危险报警闪光灯'); return; }
      var s = CarState.get();
      CarState.set({ lights: { headlight: s.lights.headlight, hazard: on } });
      CarState.log((on ? '开启' : '关闭') + '危险报警闪光灯');
      refresh();
    },

    /* 设置：单位（本地设置，两种模式均可） */
    setUnit: function (unit) {
      CarState.set({ unit: unit });
      toast('单位已切换为 ' + (unit === 'km' ? '公制 km' : '英制 mi'), 'ok');
      refresh();
    },
    /* 设置：车辆名称（本地设置，两种模式均可） */
    setCarName: function (name) {
      name = (name || '').trim() || '我的爱车';
      CarState.set({ carName: name });
      refresh();
    }
  };

  global.CarActions = Actions;
})(window);
