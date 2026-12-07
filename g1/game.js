/* ===== 星球风 H5 小游戏 · 共用工具层 =====
   暴露 window.GS，供各游戏 game.js 调用。
   含：DOM 快捷方式、toast、最佳成绩存储、随机洗牌、广告位接入点、埋点钩子。 */
(function (global) {
  "use strict";

  var GS = {};

  /* ---------- DOM ---------- */
  GS.$ = function (id) {
    return document.getElementById(id);
  };

  GS.on = function (node, type, fn, opts) {
    if (!node) return;
    node.addEventListener(type, fn, opts || false);
  };

  /* ---------- 随机 ---------- */
  GS.rand = function (min, max) {
    return min + Math.random() * (max - min);
  };

  GS.randInt = function (min, max) {
    return Math.floor(min + Math.random() * (max - min + 1));
  };

  GS.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  };

  GS.pick = function (arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  };

  /* ---------- toast ---------- */
  var toastTimer = null;
  GS.toast = function (msg, ms) {
    var el = GS.$("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("is-on");
    }, ms || 1300);
  };

  /* ---------- 最佳成绩（localStorage 不可用时自动降级为内存） ---------- */
  var memoryStore = {};
  var storeOK = (function () {
    try {
      var k = "__gs_probe__";
      global.localStorage.setItem(k, "1");
      global.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  })();

  GS.store = {
    available: storeOK,
    get: function (key, fallback) {
      try {
        var raw = storeOK
          ? global.localStorage.getItem(key)
          : (Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null);
        if (raw === null || raw === undefined) return fallback;
        var n = parseInt(raw, 10);
        return isNaN(n) ? fallback : n;
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        if (storeOK) global.localStorage.setItem(key, String(value));
        else memoryStore[key] = String(value);
      } catch (e) {
        memoryStore[key] = String(value);
      }
    }
  };

  /* ---------- 埋点钩子 ----------
     约定：宿主接入时覆盖 window.__GAME_TRACK__ = function(event, data){}，
     未接入时调用为空操作，不影响游戏运行。 */
  GS.track = function (event, data) {
    try {
      if (typeof global.__GAME_TRACK__ === "function") {
        global.__GAME_TRACK__(event, data || {});
      }
    } catch (e) {
      /* 埋点异常不得影响游戏 */
    }
  };

  /* ---------- 广告位接入点预留 ----------
     约定（宿主接入广告 SDK 时实现）：
       window.__GAME_ADS__.fill(slotId, htmlOrNode)  往指定广告位填素材
       window.__GAME_ADS__.show(slotId)              展示指定广告位
       window.__GAME_ADS__.reward(slotId)            激励视频，返回 Promise<boolean>（看完给奖励）
     未接入时：fill 会把容器标记为已填充，reward 返回 Promise.resolve(false)。 */
  GS.ads = {
    slots: [],
    register: function (slotId, node) {
      GS.ads.slots.push({ id: slotId, node: node, filled: false });
    },
    fill: function (slotId, htmlOrNode) {
      for (var i = 0; i < GS.ads.slots.length; i++) {
        var s = GS.ads.slots[i];
        if (s.id !== slotId) continue;
        if (typeof htmlOrNode === "string") s.node.innerHTML = htmlOrNode;
        else if (htmlOrNode && htmlOrNode.nodeType) s.node.innerHTML = "";
        if (htmlOrNode && htmlOrNode.nodeType) s.node.appendChild(htmlOrNode);
        s.filled = true;
        s.node.classList.add("is-filled");
        s.node.setAttribute("data-ad-state", "filled");
        GS.track("ad_fill", { slot: slotId });
        return true;
      }
      return false;
    },
    show: function (slotId) {
      for (var i = 0; i < GS.ads.slots.length; i++) {
        if (GS.ads.slots[i].id === slotId) {
          GS.ads.slots[i].node.classList.remove("is-hidden");
          GS.track("ad_show", { slot: slotId });
          return true;
        }
      }
      return false;
    },
    hide: function (slotId) {
      for (var i = 0; i < GS.ads.slots.length; i++) {
        if (GS.ads.slots[i].id === slotId) GS.ads.slots[i].node.classList.add("is-hidden");
      }
    },
    reward: function (slotId) {
      /* 运行时查找宿主实现；若宿主就是默认实现本身（未接广告 SDK），直接返回 false，
         避免 default → host → default 的自引用递归。 */
      var impl = global.__GAME_ADS__;
      if (impl && impl !== GS.ads && typeof impl.reward === "function") {
        try {
          return Promise.resolve(impl.reward(slotId));
        } catch (e) {
          return Promise.resolve(false);
        }
      }
      return Promise.resolve(false);
    }
  };

  /* 宿主若已注入广告实现，保留其实现（不覆盖），仅在其上补齐缺省方法 */
  if (global.__GAME_ADS__ && typeof global.__GAME_ADS__ === "object") {
    var host = global.__GAME_ADS__;
    ["fill", "show", "hide"].forEach(function (k) {
      if (typeof host[k] !== "function") host[k] = GS.ads[k].bind(GS.ads);
    });
    /* 注意：reward 不得回填为 GS.ads.reward 本身，否则会再次形成自引用递归 */
    if (typeof host.reward !== "function") {
      host.reward = function () { return Promise.resolve(false); };
    }
  } else {
    global.__GAME_ADS__ = GS.ads;
  }

  /* ---------- 覆盖层控制 ---------- */
  GS.hideVeil = function (id) {
    var el = GS.$(id);
    if (el) el.classList.add("is-hidden");
  };

  GS.showVeil = function (id) {
    var el = GS.$(id);
    if (el) el.classList.remove("is-hidden");
  };

  /* ---------- 统一输入：鼠标 + 触摸走同一套 pointer 事件 ---------- */
  GS.onTap = function (node, fn) {
    if (!node) return;
    node.addEventListener("pointerdown", function (ev) {
      ev.preventDefault();
      fn(ev);
    }, { passive: false });
  };

  /* ---------- 视口尺寸（处理移动端地址栏高度变化） ---------- */
  GS.viewport = function () {
    return {
      w: global.innerWidth,
      h: global.innerHeight,
      dvh: global.innerHeight
    };
  };

  /* ---------- 音频层：背景音乐 + 音效，全部现场合成 ----------
     - 不请求任何外部音频文件 / CDN：旋律用振荡器，打击与撞击用噪声 + 包络，实时算出来；
     - 浏览器不支持 WebAudio、AudioContext 创建失败、或系统策略拦下时，所有调用静默返回，
       不抛错、不阻塞玩法、不改变任何计分与判定；
     - 首次用户手势（pointer / touch / key）才创建并解锁 AudioContext，符合移动端自动播放策略；
     - 页面隐藏自动挂起，回到前台自动恢复；开关状态写入本地存储（不可用时降级为内存）。 */
  GS.sfx = (function () {
    var AC = global.AudioContext || global.webkitAudioContext;
    var MUTE_KEY = "gs.sound.muted";
    var supported = !!AC;
    var ctx = null, master = null, musicBus = null, fxBus = null;
    var unlocked = false, enabled = true;
    var musicTimer = 0, musicOn = false, musicNext = 0, musicStep = 0, track = null;
    var noiseBuf = null, bound = false;

    try {
      enabled = GS.store.get(MUTE_KEY, 0) !== 1;
    } catch (e) {
      enabled = true;
    }

    function midi(n) {
      return 440 * Math.pow(2, (n - 69) / 12);
    }

    function ensure() {
      if (!supported) return null;
      if (ctx) return ctx;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = enabled ? 1 : 0;
        master.connect(ctx.destination);
        musicBus = ctx.createGain();
        musicBus.gain.value = 0.42;
        musicBus.connect(master);
        fxBus = ctx.createGain();
        fxBus.gain.value = 1;
        fxBus.connect(master);
      } catch (e) {
        supported = false;
        ctx = null;
        return null;
      }
      return ctx;
    }

    function resume() {
      if (!ctx) return;
      try {
        if (ctx.state === "suspended" && ctx.resume) {
          var p = ctx.resume();
          if (p && p.catch) p.catch(function () {});
        }
      } catch (e) { /* 解锁失败按未解锁处理 */ }
    }

    /* 首次手势解锁：pointerdown / touchstart / keydown 任一即可 */
    function unlock() {
      if (unlocked) return;
      if (!supported) return;
      if (!ensure()) return;
      unlocked = true;
      resume();
      if (musicOn && enabled && track) startScheduler();
    }

    function bindGesture() {
      if (bound) return;
      bound = true;
      var types = ["pointerdown", "touchstart", "keydown"];
      for (var i = 0; i < types.length; i++) {
        global.addEventListener(types[i], unlock, { passive: true });
      }
    }

    /* ---------- 单音（带包络，可选扫频） ---------- */
    function tone(opt) {
      if (!ctx || !enabled) return;
      try {
        var t = opt.t || ctx.currentTime;
        var dur = opt.dur || 0.2;
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = opt.wave || "sine";
        if (opt.freqEnd) {
          osc.frequency.setValueAtTime(Math.max(20, opt.freq), t);
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, opt.freqEnd), t + dur);
        } else {
          osc.frequency.setValueAtTime(Math.max(20, opt.freq), t);
        }
        var v = opt.gain == undefined ? 0.2 : opt.gain;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + (opt.attack || 0.012));
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g);
        g.connect(opt.bus || fxBus || master);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      } catch (e) { /* 单个音失败不影响其它 */ }
    }

    /* ---------- 噪声（撞击、落地、打击垫） ---------- */
    function noise(t, dur, gain, bus) {
      if (!ctx || !enabled) return;
      try {
        if (!noiseBuf) {
          var n = Math.floor(ctx.sampleRate * 0.25);
          noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
          var d = noiseBuf.getChannelData(0);
          for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        }
        var src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        var g = ctx.createGain();
        g.gain.setValueAtTime(Math.max(0.0002, gain), t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(g);
        g.connect(bus || fxBus || master);
        src.start(t);
        src.stop(t + dur + 0.02);
      } catch (e) { /* 忽略 */ }
    }

    /* ---------- 曲目：旋律 / 低音 / 打击，均为 MIDI 音高，0 表示休止 ---------- */
    var TRACKS = {
      /* 手速点红点：轻快太空波尔卡 */
      tapred: {
        bpm: 132, div: 2, wave: "triangle", gain: 0.19,
        melody: [72, 76, 79, 76, 72, 76, 79, 81, 79, 76, 72, 76, 74, 72, 69, 0],
        bass: [48, 0, 0, 0, 53, 0, 0, 0, 55, 0, 0, 0, 53, 0, 0, 0],
        kick: 4
      },
      /* 记忆翻牌：安静、留白多，方便思考 */
      memory: {
        bpm: 92, div: 2, wave: "sine", gain: 0.16,
        melody: [64, 0, 67, 71, 0, 67, 64, 0, 72, 71, 67, 0, 64, 62, 64, 0],
        bass: [48, 0, 0, 0, 52, 0, 0, 0, 55, 0, 0, 0, 52, 0, 0, 0],
        kick: 8
      },
      /* 合成升级：跳跃的木琴感 */
      merge: {
        bpm: 108, div: 2, wave: "triangle", gain: 0.18,
        melody: [67, 69, 72, 74, 76, 74, 72, 69, 67, 72, 69, 67, 64, 67, 69, 72],
        bass: [55, 0, 0, 0, 55, 0, 0, 0, 52, 0, 0, 0, 47, 0, 0, 0],
        kick: 4
      },
      /* 跑酷：推进感强、低音下沉 */
      runner: {
        bpm: 146, div: 2, wave: "square", gain: 0.13,
        melody: [60, 64, 67, 72, 71, 67, 64, 60, 62, 65, 69, 74, 72, 69, 65, 62],
        bass: [45, 0, 0, 0, 50, 0, 0, 0, 47, 0, 0, 0, 52, 0, 0, 0],
        kick: 4
      },
      /* 节奏点击：稳定四拍，和判定节奏同族 */
      rhythm: {
        bpm: 120, div: 2, wave: "sine", gain: 0.17,
        melody: [60, 64, 67, 72, 71, 67, 64, 60, 62, 67, 71, 74, 72, 67, 62, 59],
        bass: [48, 0, 0, 0, 48, 0, 0, 0, 55, 0, 0, 0, 53, 0, 0, 0],
        kick: 4
      }
    };

    function playStep(i, t, step) {
      var tr = track;
      if (!tr) return;
      var m = tr.melody[i % tr.melody.length];
      if (m) tone({ t: t, freq: midi(m), dur: step * 1.05, wave: tr.wave, gain: tr.gain, bus: musicBus });
      var b = tr.bass[i % tr.bass.length];
      if (b) tone({ t: t, freq: midi(b), dur: step * 1.9, wave: "sine", gain: tr.gain * 1.1, bus: musicBus });
      if (tr.kick && i % tr.kick === 0) {
        tone({ t: t, freq: 132, freqEnd: 54, dur: 0.12, wave: "sine", gain: 0.11, bus: musicBus });
      }
      if (i % 4 === 2) noise(t, 0.05, 0.045, musicBus);
    }

    function startScheduler() {
      if (!ctx || !musicOn || !enabled || !track) return;
      if (musicTimer) return;
      if (musicNext < ctx.currentTime - 0.2) musicNext = ctx.currentTime + 0.02;
      var tick = function () {
        if (!ctx || !musicOn || !enabled || !track) { musicTimer = 0; return; }
        try {
          var step = 60 / track.bpm / track.div;
          var ahead = ctx.currentTime + 0.6;
          while (musicNext < ahead) {
            playStep(musicStep, musicNext, step);
            musicNext += step;
            musicStep = (musicStep + 1) % track.melody.length;
          }
        } catch (e) { /* 调度异常时停止本轮，下一轮自愈 */ }
        musicTimer = setTimeout(tick, 220);
      };
      musicTimer = setTimeout(tick, 0);
    }

    function stopScheduler() {
      if (musicTimer) {
        clearTimeout(musicTimer);
        musicTimer = 0;
      }
    }

    /* ---------- 对外接口 ---------- */
    var api = {
      supported: function () { return supported; },
      ready: function () { return !!ctx && ctx.state === "running"; },
      isOn: function () { return enabled; },
      /* 首次进入页面时调用一次，挂上手势解锁监听 */
      init: function () {
        bindGesture();
        return api;
      },
      unlock: function () { unlock(); return api; },
      setOn: function (on) {
        enabled = !!on;
        if (enabled) {
          if (!ctx) ensure();
          resume();
        }
        try {
          if (master) master.gain.setTargetAtTime(enabled ? 1 : 0, ctx.currentTime, 0.06);
        } catch (e) { /* 忽略 */ }
        if (enabled) {
          if (musicOn && track) startScheduler();
        } else {
          stopScheduler();
        }
        try { GS.store.set(MUTE_KEY, enabled ? 0 : 1); } catch (e) { /* 忽略 */ }
        return api;
      },
      toggle: function () { return api.setOn(!enabled); },
      /* 背景音乐：start(id) 起播、stop() 停播 */
      music: function (id) {
        if (!supported) return api;
        if (!ensure()) return api;
        var tr = TRACKS[id];
        if (!tr) return api;
        if (musicOn && track === tr && musicTimer) return api;
        track = tr;
        musicOn = true;
        musicStep = 0;
        musicNext = ctx.currentTime + 0.06;
        stopScheduler();
        startScheduler();
        return api;
      },
      stopMusic: function () {
        musicOn = false;
        stopScheduler();
        return api;
      },
      /* 音效：名字见下，opts 可带 combo / value 调整音高 */
      play: function (name, opts) {
        if (!enabled || !supported) return api;
        if (!ensure()) return api;
        if (ctx.state === "suspended") resume();
        var t = ctx.currentTime + 0.01;
        var o = opts || {};
        try {
          switch (name) {
            /* 界面 */
            case "click":
              tone({ t: t, freq: 620, dur: 0.06, wave: "triangle", gain: 0.1 });
              break;
            case "start":
              tone({ t: t, freq: midi(67), dur: 0.14, wave: "triangle", gain: 0.16 });
              tone({ t: t + 0.13, freq: midi(72), dur: 0.16, wave: "triangle", gain: 0.16 });
              tone({ t: t + 0.28, freq: midi(76), dur: 0.24, wave: "triangle", gain: 0.14 });
              break;
            case "over":
              tone({ t: t, freq: midi(67), dur: 0.2, wave: "triangle", gain: 0.15 });
              tone({ t: t + 0.18, freq: midi(64), dur: 0.22, wave: "triangle", gain: 0.15 });
              tone({ t: t + 0.38, freq: midi(60), dur: 0.34, wave: "triangle", gain: 0.13 });
              break;
            case "win":
            case "levelup":
              tone({ t: t, freq: midi(72), dur: 0.16, wave: "triangle", gain: 0.17 });
              tone({ t: t + 0.14, freq: midi(76), dur: 0.16, wave: "triangle", gain: 0.17 });
              tone({ t: t + 0.28, freq: midi(79), dur: 0.18, wave: "triangle", gain: 0.17 });
              tone({ t: t + 0.46, freq: midi(84), dur: 0.4, wave: "triangle", gain: 0.15 });
              break;

            /* 命中 / 连击 */
            case "hit": {
              var c = Math.min(10, Math.max(0, o.combo || 0));
              tone({ t: t, freq: 520 + c * 55, dur: 0.09, wave: "triangle", gain: 0.16 });
              tone({ t: t, freq: 1040 + c * 110, dur: 0.06, wave: "sine", gain: 0.07 });
              break;
            }
            case "miss":
              tone({ t: t, freq: 210, freqEnd: 120, dur: 0.16, wave: "sawtooth", gain: 0.11 });
              noise(t, 0.1, 0.05, fxBus);
              break;

            /* 记忆翻牌 */
            case "flip":
              tone({ t: t, freq: 780, freqEnd: 620, dur: 0.07, wave: "triangle", gain: 0.12 });
              break;
            case "match":
              tone({ t: t, freq: midi(76), dur: 0.12, wave: "sine", gain: 0.17 });
              tone({ t: t + 0.1, freq: midi(81), dur: 0.22, wave: "sine", gain: 0.15 });
              break;

            /* 合成升级 */
            case "select":
              tone({ t: t, freq: 700, dur: 0.05, wave: "triangle", gain: 0.1 });
              break;
            case "merge": {
              var v = o.value || 2;
              var stepn = Math.min(5, Math.log(v) / Math.LN2);
              tone({ t: t, freq: 300 + stepn * 90, dur: 0.13, wave: "triangle", gain: 0.17 });
              tone({ t: t + 0.1, freq: 460 + stepn * 120, dur: 0.2, wave: "sine", gain: 0.12 });
              break;
            }
            case "hint":
              tone({ t: t, freq: midi(79), dur: 0.1, wave: "sine", gain: 0.12 });
              tone({ t: t + 0.12, freq: midi(84), dur: 0.12, wave: "sine", gain: 0.1 });
              break;

            /* 跑酷 */
            case "jump":
              tone({ t: t, freq: 320, freqEnd: 700, dur: 0.14, wave: "triangle", gain: 0.15 });
              break;
            case "land":
              tone({ t: t, freq: 150, freqEnd: 90, dur: 0.09, wave: "sine", gain: 0.1 });
              noise(t, 0.06, 0.04, fxBus);
              break;
            case "star":
              tone({ t: t, freq: midi(88), dur: 0.08, wave: "sine", gain: 0.16 });
              tone({ t: t + 0.06, freq: midi(93), dur: 0.16, wave: "sine", gain: 0.13 });
              break;
            case "crash":
              noise(t, 0.28, 0.16, fxBus);
              tone({ t: t, freq: 180, freqEnd: 60, dur: 0.3, wave: "sawtooth", gain: 0.14 });
              break;

            /* 节奏点击（沿用 PERFECT / GOOD / OK / MISS 四档） */
            case "perfect":
              tone({ t: t, freq: midi(84), dur: 0.1, wave: "sine", gain: 0.18 });
              tone({ t: t + 0.07, freq: midi(88), dur: 0.16, wave: "sine", gain: 0.14 });
              break;
            case "good":
              tone({ t: t, freq: midi(79), dur: 0.11, wave: "sine", gain: 0.16 });
              break;
            case "ok":
              tone({ t: t, freq: midi(74), dur: 0.11, wave: "sine", gain: 0.12 });
              break;
            default:
              break;
          }
        } catch (e) { /* 音效失败不影响玩法 */ }
        return api;
      },
      /* 把开关按钮接上：自动改文案，点一下切一次 */
      attach: function (btn, onText, offText) {
        if (!btn) return api;
        var label = function () {
          btn.textContent = enabled ? (onText || "音效开") : (offText || "音效关");
          btn.setAttribute("aria-pressed", enabled ? "true" : "false");
        };
        label();
        GS.on(btn, "click", function (ev) {
          if (ev && ev.stopPropagation) ev.stopPropagation();
          api.toggle();
          label();
        });
        return api;
      }
    };

    /* 页面隐藏挂起、回前台恢复，省电且不丢状态 */
    GS.on(document, "visibilitychange", function () {
      if (!ctx) return;
      try {
        if (document.hidden) {
          stopScheduler();
          if (ctx.suspend) ctx.suspend();
        } else if (unlocked && enabled) {
          resume();
          if (musicOn && track) startScheduler();
        }
      } catch (e) { /* 忽略 */ }
    });

    bindGesture();
    return api;
  })();

  global.GS = GS;
})(window);

/* ===== 游戏 5 · 节奏点击 · 星球节拍 =====
   玩法：星球从顶部落下，进入判定圈瞬间点屏幕；连击越长分数越高，一局 60 秒。
   判定：点击时星球与判定圈中心的距离差决定 PERFECT / GOOD / OK / MISS。
   节奏：随剩余时间递减间隔，越到后面越密。 */

(function () {
  "use strict";

  var GAME_LEN = 60;            /* 一局秒数 */
  var STORE_KEY = "rhythm-planet.best";
  /* 判定窗按“时间差”定义，比按像素更贴近玩家手感：
     星球当前位置与判定圈中心的时间差 = |Δy| / 速度（秒） */
  var WIN = { perfect: 0.20, good: 0.42, ok: 0.75 };
  var TAP_WIN = 1.15;           /* 点击容错：超过这个时间差视为“还没进圈” */

  var stage, ctx, elScore, elCombo, elTime, elAcc, bestLine;
  var btnStart, btnAgain, btnRestart, btnShare, btnSound, manualCopy;

  var state = {
    phase: "idle",       /* idle | playing | over */
    score: 0,
    combo: 0,
    maxCombo: 0,
    timeLeft: GAME_LEN,
    hits: 0,
    miss: 0,
    perfect: 0,
    best: 0,
    notes: [],
    spawnTimer: 0,
    spawnGap: 1.15,
    raf: 0,
    lastTs: 0,
    judgeFlash: null,
    judgeFlashT: 0,
    sound: true,
    dpr: 1,
    w: 0,
    h: 0
  };

  /* ---------- 尺寸 ---------- */
  function measure() {
    var box = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
    var w = box && box.width > 0 ? box.width : 0;
    var h = box && box.height > 0 ? box.height : 0;
    if (w < 200) w = Math.min(420, window.innerWidth || 420) - 28;
    if (h < 200) h = 360;
    state.dpr = Math.min(2, window.devicePixelRatio || 1);
    state.w = w;
    state.h = h;
    stage.width = Math.round(w * state.dpr);
    stage.height = Math.round(h * state.dpr);
    ctx = stage.getContext("2d");
    if (ctx && ctx.setTransform) ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    return { w: w, h: h };
  }

  function circle() {
    return {
      x: state.w / 2,
      y: state.h - Math.max(72, Math.min(110, state.h * 0.2)),
      r: Math.max(46, Math.min(78, state.w * 0.19))
    };
  }

  /* ---------- 音效与背景音乐：统一走共用层 GS.sfx（全部现场合成，无外部素材） ---------- */
  function beep(kind) {
    GS.sfx.play(kind === "perfect" ? "perfect" : kind === "good" ? "good" : kind === "ok" ? "ok" : "miss");
  }

  /* ---------- 判定 ---------- */
  function mult() {
    return 1 + Math.min(20, state.combo) * 0.05;
  }

  function resetCombo() {
    state.combo = 0;
    elCombo.textContent = "0";
    elCombo.classList.remove("hot");
  }

  function refreshStats() {
    elScore.textContent = String(state.score);
    elCombo.textContent = String(state.combo);
    elTime.textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
    var judged = state.hits + state.miss;
    elAcc.textContent = judged === 0 ? "100%" : Math.round((state.hits / judged) * 100) + "%";
    if (state.combo >= 5) elCombo.classList.add("hot");
    else elCombo.classList.remove("hot");
  }

  function judgeLabel(kind) {
    return kind === "perfect" ? "PERFECT" : kind === "good" ? "GOOD" : kind === "ok" ? "OK" : "MISS";
  }

  function flash(kind) {
    state.judgeFlash = kind;
    state.judgeFlashT = 0.55;
  }

  /* 点击判定：找离判定圈中心最近的一颗未判定星球 */
  function tap() {
    if (state.phase !== "playing") return;
    var c = circle();
    var best = null, bestD = Infinity, bestDt = Infinity;
    for (var i = 0; i < state.notes.length; i++) {
      var n = state.notes[i];
      if (n.judged) continue;
      var d = Math.abs(n.y - c.y);
      if (d < bestD) { bestD = d; best = n; bestDt = d / Math.max(60, n.v); }
    }
    if (!best || bestDt > TAP_WIN) {
      /* 点了空处：只提示，不算漏（漏由星球过圈自动判定） */
      GS.toast("还没进圈，等星球落下");
      return;
    }
    var kind;
    if (bestDt <= WIN.perfect) kind = "perfect";
    else if (bestDt <= WIN.good) kind = "good";
    else if (bestDt <= WIN.ok) kind = "ok";
    else kind = "miss";

    best.judged = true;
    best.hitKind = kind;
    if (kind === "miss") {
      state.miss += 1;
      resetCombo();
      flash("miss");
      beep("miss");
      GS.toast("差一点，连击断了");
    } else {
      var base = kind === "perfect" ? 100 : kind === "good" ? 60 : 25;
      state.score += Math.round(base * mult());
      state.combo += 1;
      state.hits += 1;
      if (kind === "perfect") state.perfect += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      flash(kind);
      beep(kind);
      best.popT = 0.35;
    }
    refreshStats();
    GS.track("hit", { game: "rhythm", kind: kind, combo: state.combo });
  }

  /* ---------- 生成与推进 ---------- */
  function spawn() {
    var c = circle();
    /* 速度按「落点到判定圈的距离 / 1.5 秒」定，保证手机与电脑下落手感一致；
       越是后段越快（+35%），形成节奏递进。 */
    var travel = c.y + c.r * 0.9;
    var prog = 1 - state.timeLeft / GAME_LEN;
    var v = (travel / 1.5) * (1 + 0.35 * Math.max(0, prog));
    state.notes.push({
      y: -c.r * 0.9,
      r: Math.max(13, c.r * 0.31),
      v: v,
      judged: false,
      hitKind: null,
      popT: 0,
      seed: Math.random()
    });
  }

  function missCheck() {
    var c = circle();
    for (var i = 0; i < state.notes.length; i++) {
      var n = state.notes[i];
      if (n.judged) continue;
      if (n.y - c.y > c.r * 1.35) {
        n.judged = true;
        n.hitKind = "miss";
        state.miss += 1;
        resetCombo();
        flash("miss");
      }
    }
  }

  function step(dt) {
    if (state.phase !== "playing") return;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      refreshStats();
      gameOver();
      return;
    }
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawn();
      var prog = 1 - state.timeLeft / GAME_LEN;            /* 0 → 1 */
      state.spawnGap = 1.15 - 0.75 * prog;                  /* 1.15s → 0.40s */
      state.spawnTimer = state.spawnGap;
    }
    var c = circle();
    for (var i = state.notes.length - 1; i >= 0; i--) {
      var n = state.notes[i];
      if (!n.judged) n.y += n.v * dt;
      if (n.popT > 0) n.popT -= dt;
      if (n.judged && n.popT <= 0 && n.y > c.y + c.r * 0.4) state.notes.splice(i, 1);
    }
    missCheck();
    if (state.judgeFlashT > 0) state.judgeFlashT -= dt;
    refreshStats();
  }

  /* ---------- 绘制 ---------- */
  function draw() {
    if (!ctx) return;
    var w = state.w, h = state.h;
    var c = circle();

    ctx.clearRect(0, 0, w, h);

    /* 轨道虚线 */
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(c.x, 6);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    ctx.restore();

    /* 判定圈外环 */
    ctx.save();
    ctx.strokeStyle = "rgba(127,227,196,0.30)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r * 1.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    /* 判定圈主环 */
    ctx.save();
    var grad = ctx.createRadialGradient ? ctx.createRadialGradient(c.x, c.y, c.r * 0.55, c.x, c.y, c.r + 6) : null;
    if (grad) {
      grad.addColorStop(0, "rgba(127,227,196,0.030)");
      grad.addColorStop(0.75, "rgba(127,227,196,0.10)");
      grad.addColorStop(1, "rgba(127,227,196,0.20)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = state.judgeFlash ? "rgba(255,255,255,0.95)" : "rgba(127,227,196,0.85)";
    ctx.lineWidth = state.judgeFlash ? 4 : 2.6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    /* 中心十字 */
    ctx.save();
    ctx.strokeStyle = "rgba(127,227,196,0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c.x - 6, c.y); ctx.lineTo(c.x + 6, c.y);
    ctx.moveTo(c.x, c.y - 6); ctx.lineTo(c.x, c.y + 6);
    ctx.stroke();
    ctx.restore();

    /* 落下的星球 */
    for (var i = 0; i < state.notes.length; i++) {
      var n = state.notes[i];
      var r = n.r;
      if (n.popT > 0) r = n.r * (1 + (1 - n.popT / 0.35) * 0.35);
      ctx.save();
      var col1 = "#FFE6B0", col2 = "#FFC964", edge = "#FFEBC2";
      if (n.judged && n.hitKind === "perfect") { col1 = "#DDF8EC"; col2 = "#7FE3C4"; edge = "#EAFFF7"; }
      else if (n.judged && n.hitKind === "good") { col1 = "#E6DBFF"; col2 = "#A78BFA"; edge = "#F2ECFF"; }
      else if (n.judged) { col1 = "#FFDACC"; col2 = "#FF8264"; edge = "#FFE3D8"; }
      var g = ctx.createRadialGradient ? ctx.createRadialGradient(c.x - r * 0.35, n.y - r * 0.35, r * 0.15, c.x, n.y, r) : null;
      if (g) {
        g.addColorStop(0, col1);
        g.addColorStop(0.65, col2);
        g.addColorStop(1, col2);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = col2;
      }
      ctx.globalAlpha = n.judged ? 0.75 : 1;
      ctx.beginPath();
      ctx.arc(c.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    /* 判定文字 */
    if (state.judgeFlashT > 0 && state.judgeFlash) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.judgeFlashT / 0.35);
      ctx.font = "800 " + Math.round(c.r * 0.40) + "px Nunito, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = state.judgeFlash === "perfect" ? "#7FE3C4"
        : state.judgeFlash === "good" ? "#A78BFA"
        : state.judgeFlash === "ok" ? "#FFC964" : "#FF8264";
      ctx.fillText(judgeLabel(state.judgeFlash), c.x, c.y - c.r * 1.5);
      ctx.restore();
    }

    /* 连击数字 */
    if (state.combo >= 2) {
      ctx.save();
      ctx.font = "800 " + Math.round(c.r * 0.28) + "px Nunito, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,201,100,0.9)";
      ctx.fillText("×" + state.combo, c.x, c.y + c.r * 2.0);
      ctx.restore();
    }
  }

  function loop(ts) {
    if (!state.lastTs) state.lastTs = ts;
    var dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;
    step(dt);
    draw();
    if (state.phase === "playing") state.raf = window.requestAnimationFrame(loop);
  }

  function startLoop() {
    state.lastTs = 0;
    state.raf = window.requestAnimationFrame(loop);
  }

  function stopLoop() {
    if (state.raf) window.cancelAnimationFrame(state.raf);
    state.raf = 0;
  }

  /* ---------- 开局 / 结算 ---------- */
  function startGame() {
    stopLoop();
    measure();
    state.phase = "playing";
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.timeLeft = GAME_LEN;
    state.hits = 0;
    state.miss = 0;
    state.perfect = 0;
    state.notes = [];
    state.spawnTimer = 0.45;
    state.spawnGap = 1.15;
    state.judgeFlash = null;
    state.judgeFlashT = 0;
    refreshStats();
    GS.hideVeil("startScreen");
    GS.hideVeil("resultScreen");
    if (manualCopy) manualCopy.hidden = true;
    GS.toast("开始，跟着节奏点");
    GS.track("game_start", { game: "rhythm" });
    GS.sfx.play("start");
    GS.sfx.music("rhythm");
    startLoop();
  }

  function gameOver() {
    state.phase = "over";
    stopLoop();
    measure();
    draw();
    var judged = state.hits + state.miss;
    var acc = judged === 0 ? 0 : Math.round((state.hits / judged) * 100);
    var isBest = state.score > state.best;
    if (isBest) {
      state.best = state.score;
      GS.store.set(STORE_KEY, state.best);
      bestLine.textContent = "最好成绩：" + state.best + " 分";
    }
    GS.$("resultKicker").textContent = isBest ? "新纪录" : "本局结束";
    GS.$("resultTitle").textContent = "得分 " + state.score;
    GS.$("resultLead").innerHTML = "最高连击 <b>" + state.maxCombo + "</b> · 准确率 <b>" + acc + "%</b>" +
      (isBest ? "<br>刷新了你的最好成绩！" : "<br>最好成绩：" + state.best + " 分");
    GS.showVeil("resultScreen");
    GS.sfx.stopMusic();
    GS.sfx.play("over");
    GS.track("game_over", { game: "rhythm", score: state.score, maxCombo: state.maxCombo });
  }

  /* ---------- 分享（四级降级：navigator.share → clipboard → execCommand → 手动长按面板） ---------- */
  function shareScore() {
    var text = "我在《节奏点击·星球节拍》拿了 " + state.score + " 分，最高连击 " + state.maxCombo + "，来比比节奏感？";
    if (navigator.share) {
      navigator.share({ title: "节奏点击·星球节拍", text: text, url: location.href }).then(function () {
        GS.toast("已调起系统分享");
      }).catch(function () {
        copyPath(text);
      });
      return;
    }
    copyPath(text);
  }

  function copyPath(text) {
    var fallback = function () {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand && document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) { GS.toast("成绩已复制，去粘贴给朋友"); return; }
      } catch (e) { /* 走手动面板 */ }
      if (manualCopy) {
        manualCopy.hidden = false;
        manualCopy.textContent = text + "（长按复制）";
        GS.toast("长按上面的文字复制");
      } else {
        GS.toast("分享不可用，截图发朋友吧");
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        GS.toast("成绩已复制，去粘贴给朋友");
      }).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 初始化 ---------- */
  function init() {
    stage = GS.$("stage");
    elScore = GS.$("statScore");
    elCombo = GS.$("statCombo");
    elTime = GS.$("statTime");
    elAcc = GS.$("statAcc");
    bestLine = GS.$("bestLine");
    btnStart = GS.$("btnStart");
    btnAgain = GS.$("btnAgain");
    btnRestart = GS.$("btnRestart");
    btnShare = GS.$("btnShare");
    btnSound = GS.$("btnSound");
    manualCopy = GS.$("manualCopy");

    state.best = GS.store.get(STORE_KEY, 0);
    bestLine.textContent = "最好成绩：" + state.best + " 分";

    GS.ads.register("banner_bottom", GS.$("adSlot"));

    measure();
    draw();

    GS.on(btnStart, "click", startGame);
    GS.on(btnAgain, "click", startGame);
    GS.on(btnRestart, "click", startGame);
    GS.on(btnShare, "click", shareScore);
    GS.sfx.init().attach(btnSound, "音效开", "音效关");

    /* 判定区：鼠标 / 触摸同一套 pointer 事件 */
    GS.on(stage, "pointerdown", function (ev) {
      ev.preventDefault();
      tap();
    }, { passive: false });
    GS.on(document.getElementById("startScreen"), "pointerup", function (ev) {
      if (ev.target && ev.target.id === "btnStart") startGame();
    });

    var resizeTimer = null;
    GS.on(window, "resize", function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        measure();
        draw();
      }, 120);
    });

    /* 键盘：空格也能打点，方便电脑端 */
    GS.on(document, "keydown", function (ev) {
      if (ev.code === "Space" || ev.key === " ") {
        ev.preventDefault();
        if (state.phase === "playing") tap();
        else startGame();
      }
    });

    if (window.location.search.indexOf("play=1") > -1) startGame();

    /* 自动化验收用的最小调试接口（不影响正常玩法） */
    window.__RHYTHM_TEST__ = {
      start: startGame,
      tap: tap,
      state: function () {
        return {
          phase: state.phase,
          score: state.score,
          combo: state.combo,
          maxCombo: state.maxCombo,
          timeLeft: state.timeLeft,
          hits: state.hits,
          miss: state.miss,
          perfect: state.perfect,
          notes: state.notes.length
        };
      },
      /* 清空场上所有球，用于判定档位的确定性测试 */
      clearNotes: function () {
        state.notes = [];
        return window.__RHYTHM_TEST__.state();
      },
      /* 按“时间偏移(秒)”在判定圈附近放一颗并立即点击：
         dtSec=0 → PERFECT，0.3 → GOOD，0.6 → OK，1.0 → 超窗(miss) */
      hitIn: function (dtSec) {
        var c = circle();
        var v = 190;
        state.notes.push({
          y: c.y + (dtSec || 0) * v,
          r: Math.max(13, c.r * 0.31),
          v: v,
          judged: false,
          hitKind: null,
          popT: 0,
          seed: 0.5
        });
        tap();
        return window.__RHYTHM_TEST__.state();
      },
      /* 兼容旧调用：等价 hitIn(0) */
      hitNow: function () { return window.__RHYTHM_TEST__.hitIn(0); },
      /* 强制造一次“漏球”：把球放到圈下方 1.4r，跑一次漏球检查 */
      missNow: function () {
        var c = circle();
        state.notes.push({
          y: c.y + c.r * 1.4,
          r: Math.max(13, c.r * 0.31),
          v: 190,
          judged: false,
          hitKind: null,
          popT: 0,
          seed: 0.9
        });
        missCheck();
        refreshStats();
        return window.__RHYTHM_TEST__.state();
      },
      /* 以固定步长推进模拟时间（同时驱动真实 rAF 之外的分支） */
      advance: function (sec) {
        var n = Math.floor(((sec || 1)) / 0.05);
        for (var i = 0; i < n && state.phase === "playing"; i++) step(0.05);
        draw();
        return window.__RHYTHM_TEST__.state();
      },
      /* 兼容旧调用：快进到结算 */
      fastForward: function (sec) {
        state.timeLeft = Math.max(0, state.timeLeft - (sec || 0));
        return window.__RHYTHM_TEST__.state();
      },
      /* 当前未判定星球的 y 坐标，用于断言“球真的在下落” */
      noteYs: function () {
        var ys = [];
        for (var i = 0; i < state.notes.length; i++) {
          if (!state.notes[i].judged) ys.push(Math.round(state.notes[i].y * 10) / 10);
        }
        return ys;
      },
      circle: circle,
      measure: measure
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
