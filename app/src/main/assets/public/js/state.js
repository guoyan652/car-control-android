/* ============================================================
   state.js — 全局状态管理与本地持久化
   说明：本应用为纯前端演示，所有"车控指令"只修改本地状态并写入
   localStorage，模拟与车端 T-BOX 通信的结果。真实项目中此处应
   替换为调用后端车控 API（如 /api/vehicle/command）。
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'zhixing_carcontrol_v1';

  // 默认车辆状态
  var defaultState = {
    carName: '智行 P7',
    online: true,
    locked: true,          // 车门锁
    battery: 78,           // 电量 %
    rangeKm: 412,          // 续航（公里）
    mileageKm: 12480,      // 累计里程
    location: '上海市浦东新区 · 张江高科技园区',
    climate: { on: false, temp: 22, mode: 'auto' }, // auto/cool/heat/defrost
    windows: { fl: 0, fr: 0, rl: 0, rr: 0 },         // 0=全关 100=全开
    lights: { headlight: 'auto', hazard: false },    // off/auto/on/high
    trunk: false,
    findCar: false,
    engine: false,        // 远程启动
    seatHeat: { left: 0, right: 0 }, // 0-3 档
    unit: 'km',           // km / mi
    // —— 真实连接相关（接入奇瑞云端 SDK 后使用）——
    mode: 'demo',         // demo 演示 / real 真实连接
    vin: '',              // 当前选中车辆 VIN
    phone: '',            // 登录手机号
    vehicleInfo: null,    // qqVehicles 返回的车辆原始记录
    rawState: null,       // 最近一次 NTSP 原始车况 JSON（用于详情展示）
    lastUpdate: '',       // 车况上报时间
    logs: []              // 操作日志 {time, text}
  };

  // 当前状态（从 localStorage 恢复，失败则用默认）
  var state = load();

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(defaultState);
      var parsed = JSON.parse(raw);
      // 浅合并，保证新增字段有默认值
      return Object.assign(clone(defaultState), parsed);
    } catch (e) {
      return clone(defaultState);
    }
  }

  function save() {
    try {
      // 日志最多保留 50 条，避免存储膨胀
      if (state.logs.length > 50) state.logs = state.logs.slice(0, 50);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) { /* 忽略存储异常 */ }
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // 暴露给其它模块的 API
  global.CarState = {
    get: function () { return state; },
    /** 批量更新状态并持久化，返回新状态 */
    set: function (patch) {
      Object.assign(state, patch);
      save();
      return state;
    },
    reset: function () {
      state = clone(defaultState);
      save();
      return state;
    },
    /** 追加一条操作日志 */
    log: function (text) {
      var now = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      var time = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
      state.logs.unshift({ time: time, text: text });
      if (state.logs.length > 50) state.logs.pop();
      save();
    },
    clearLogs: function () {
      state.logs = [];
      save();
    }
  };
})(window);
