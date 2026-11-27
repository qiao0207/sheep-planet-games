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


  /* ---------- 分享：三级降级 navigator.share → clipboard.writeText → execCommand ----------
     GS.share.share({title,text,url}) → Promise<{ok, via, reason}>
       via: "native" | "clipboard" | "execCommand" | ""
     纯前端实现，不依赖宿主注入。第三级失败时返回 ok=false，调用方负责给手动复制兜底文案。 */
  GS.share = (function () {
    function execCopy(text) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.left = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        if (ta.setSelectionRange) ta.setSelectionRange(0, ta.value.length);
        var ok = false;
        try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
        document.body.removeChild(ta);
        return Promise.resolve({ ok: ok, via: ok ? "execCommand" : "", reason: ok ? "" : "execCommand_failed" });
      } catch (e) {
        return Promise.resolve({ ok: false, via: "", reason: "execCommand_error" });
      }
    }

    function viaClipboard(text) {
      try {
        var nav = global.navigator;
        if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
          return nav.clipboard.writeText(text).then(
            function () { return { ok: true, via: "clipboard", reason: "" }; },
            function (err) {
              return execCopy(text).then(function (r) {
                if (!r.ok) r.reason = "clipboard_failed:" + ((err && err.name) || "unknown") + "/" + (r.reason || "");
                return r;
              });
            }
          );
        }
      } catch (e) { /* 落到第三级 */ }
      return execCopy(text);
    }

    function share(opts) {
      var o = opts || {};
      var url = o.url || "";
      var text = o.text || "";
      var full = text ? (url ? text + " " + url : text) : url;
      var payload = { title: o.title || document.title || "", text: text, url: url };
      var nav = global.navigator;
      if (nav && typeof nav.share === "function") {
        try {
          /* 原生分享也先把链接写进剪贴板：用户取消或系统面板不可用时，链接仍然被复制出去 */
          var primer = viaClipboard(full);
          return Promise.resolve(nav.share(payload)).then(
            function () {
              return { ok: true, via: "native", reason: "" };
            },
            function (err) {
              return primer.then(function (r) {
                r.reason = "native_rejected:" + ((err && err.name) || "unknown") + "/" + (r.reason || "");
                return r;
              });
            }
          );
        } catch (e) { /* 落到剪贴板 */ }
      }
      return viaClipboard(full);
    }

    return { share: share, copy: viaClipboard, execCopy: execCopy };
  })();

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

/* ===== 游戏 4 · 记忆翻牌 · 星球版 =====
   玩法：翻开两张牌记住位置，配对成功定住、配错自动盖回；每过一关多两张牌。 */
(function () {
  "use strict";

  var STORE_KEY = "memory-planet.best";
  var ICONS = ["i-star", "i-moon", "i-planet", "i-comet", "i-rocket", "i-sat", "i-ufo", "i-asteroid"];
  var FLIP_BACK_MS = 700;

  var grid, elLevel, elMoves, elTime, elPair, bestLine;
  var resultKicker, resultTitle, resultLevel, resultLead, btnNext, btnAgain, btnRestart, btnStart;

  var state = {
    playing: false,
    level: 1,
    moves: 0,
    matched: 0,
    pairs: 8,
    cards: [],
    flipped: [],
    locked: false,
    best: 1,
    startAt: 0,
    elapsed: 0,
    rafId: 0
  };

  function pairsForLevel(level) {
    return Math.min(12, 8 + (level - 1));
  }

  function colsFor(pairs) {
    var total = pairs * 2;
    return total > 16 ? 4 : 4;
  }

  function updateStats() {
    elLevel.textContent = String(state.level);
    elMoves.textContent = String(state.moves);
    elTime.textContent = state.elapsed + '"';
    elPair.textContent = state.matched + "/" + state.pairs;
  }

  function buildDeck(pairs) {
    var picks = [];
    for (var i = 0; i < pairs; i++) picks.push(ICONS[i % ICONS.length]);
    var deck = picks.concat(picks);
    return GS.shuffle(deck);
  }

  function renderBoard() {
    grid.innerHTML = "";
    grid.style.setProperty("--cols", String(colsFor(state.pairs)));
    state.cards.forEach(function (icon, idx) {
      var card = document.createElement("div");
      card.className = "mcard";
      card.dataset.idx = String(idx);
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "卡片 " + (idx + 1));

      var inner = document.createElement("div");
      inner.className = "mcard__inner";

      var back = document.createElement("div");
      back.className = "mcard__face mcard__back";

      var front = document.createElement("div");
      front.className = "mcard__face mcard__front";
      front.innerHTML = '<svg viewBox="0 0 24 24"><use href="#' + icon + '"></use></svg>';

      inner.appendChild(back);
      inner.appendChild(front);
      card.appendChild(inner);
      grid.appendChild(card);

      GS.onTap(card, function () {
        onFlip(card);
      });
    });
  }

  function onFlip(card) {
    if (!state.playing || state.locked) return;
    if (card.classList.contains("is-open") || card.classList.contains("is-matched")) return;
    if (state.flipped.length >= 2) return;

    card.classList.add("is-open");
    GS.sfx.play("flip");
    state.flipped.push(card);

    if (state.flipped.length === 1) {
      updateStats();
      return;
    }

    state.moves += 1;
    updateStats();

    var a = state.flipped[0];
    var b = state.flipped[1];
    var same = a.dataset.idx !== b.dataset.idx &&
      a.querySelector("use").getAttribute("href") === b.querySelector("use").getAttribute("href");

    if (same) {
      a.classList.add("is-matched");
      b.classList.add("is-matched");
      a.classList.add("is-locked");
      b.classList.add("is-locked");
      state.matched += 1;
      state.flipped = [];
      GS.sfx.play("match");
      updateStats();
      GS.track("card_match", { level: state.level, matched: state.matched });
      if (state.matched >= state.pairs) {
        setTimeout(winLevel, 420);
      }
      return;
    }

    state.locked = true;
    setTimeout(function () {
      a.classList.remove("is-open");
      b.classList.remove("is-open");
      state.flipped = [];
      state.locked = false;
      GS.sfx.play("miss");
      GS.track("card_miss", { level: state.level });
    }, FLIP_BACK_MS);
  }

  function tick() {
    if (!state.playing) return;
    state.elapsed = Math.floor((Date.now() - state.startAt) / 1000);
    updateStats();
    state.rafId = requestAnimationFrame(tick);
  }

  function startLevel(level) {
    state.level = level;
    state.pairs = pairsForLevel(level);
    state.moves = 0;
    state.matched = 0;
    state.cards = buildDeck(state.pairs);
    state.flipped = [];
    state.locked = false;
    state.elapsed = 0;
    state.startAt = Date.now();
    renderBoard();
    updateStats();
    if (!state.playing) {
      state.playing = true;
      state.rafId = requestAnimationFrame(tick);
    }
    GS.sfx.music("memory");
    GS.track("level_start", { game: "memory", level: level, pairs: state.pairs });
  }

  function winLevel() {
    state.playing = false;
    cancelAnimationFrame(state.rafId);
    var cleared = state.level;
    if (cleared + 1 > state.best) {
      state.best = cleared + 1;
      GS.store.set(STORE_KEY, state.best);
      bestLine.textContent = "最好成绩：第 " + state.best + " 关";
    }
    resultKicker.textContent = "配对完成";
    resultLevel.textContent = String(cleared);
    resultTitle.innerHTML = "第 " + cleared + " 关通过";
    resultLead.innerHTML =
      "用时 <b>" + state.elapsed + "</b> 秒，翻了 <b>" + state.moves + "</b> 步。" +
      "<br>下一关多两张牌，共 " + (pairsForLevel(cleared + 1) * 2) + " 张。";
    GS.showVeil("resultScreen");
    GS.sfx.stopMusic();
    GS.sfx.play("levelup");
    GS.track("level_clear", { game: "memory", level: cleared, moves: state.moves, seconds: state.elapsed });
  }

  function init() {
    grid = GS.$("grid");
    elLevel = GS.$("statLevel");
    elMoves = GS.$("statMoves");
    elTime = GS.$("statTime");
    elPair = GS.$("statPair");
    bestLine = GS.$("bestLine");
    resultKicker = GS.$("resultKicker");
    resultTitle = GS.$("resultTitle");
    resultLevel = GS.$("resultLevel");
    resultLead = GS.$("resultLead");
    btnNext = GS.$("btnNext");
    btnAgain = GS.$("btnAgain");
    btnRestart = GS.$("btnRestart");
    btnStart = GS.$("btnStart");

    state.best = GS.store.get(STORE_KEY, 1);
    bestLine.textContent = "最好成绩：第 " + state.best + " 关";

    GS.ads.register("banner_bottom", GS.$("adSlot"));
    GS.sfx.init().attach(GS.$("btnSound"), "音效开", "音效关");

    GS.on(btnStart, "click", function () {
      GS.hideVeil("startScreen");
      GS.hideVeil("resultScreen");
      startLevel(1);
    });
    GS.on(btnNext, "click", function () {
      GS.hideVeil("resultScreen");
      startLevel(state.level + 1);
    });
    GS.on(btnAgain, "click", function () {
      GS.hideVeil("resultScreen");
      startLevel(state.level);
    });
    GS.on(btnRestart, "click", function () {
      GS.hideVeil("resultScreen");
      startLevel(state.level);
    });
    GS.on(document.getElementById("startScreen"), "pointerup", function (ev) {
      if (ev.target && ev.target.id === "btnStart") {
        GS.hideVeil("startScreen");
        startLevel(1);
      }
    });

    startLevel(1);
    state.playing = false;
    cancelAnimationFrame(state.rafId);

    if (window.location.search.indexOf("play=1") > -1) {
      GS.hideVeil("startScreen");
      startLevel(1);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();


/* ===== 分享入口补做（2026-11-27）——只做结算页按钮的 DOM 绑定，不改玩法与计分 =====
   依赖共用层 GS.share 的三级降级：navigator.share → clipboard.writeText → execCommand('copy')。 */
(function () {
  "use strict";
  var SHARE_URL = "https://my.feishu.cn/page/LhmBmfalxdtxujaUM6ecPrbIni6";
  var SHARE_TITLE = "记忆翻牌·星球版";

  function setStatus(text) {
    var el = document.getElementById("shareStatus");
    if (el) el.textContent = text;
  }

  function bind() {
    var btn = document.getElementById("btnShareLink");
    if (!btn || btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";

    btn.addEventListener("click", function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      var url = SHARE_URL;
      var text = "我在玩「" + SHARE_TITLE + "」，你也来试试：";
      var res;
      if (window.GS && GS.share) {
        res = GS.share.share({ title: SHARE_TITLE, text: text, url: url });
      } else {
        res = Promise.resolve({ ok: false, via: "", reason: "share_unavailable" });
      }
      setStatus("正在分享…");
      Promise.resolve(res).then(function (r) {
        var ok = !!(r && r.ok);
        var via = (r && r.via) || "";
        var msg;
        if (ok && via === "native") {
          msg = "已唤起系统分享 · " + url;
        } else if (ok && via === "clipboard") {
          msg = "复制成功（剪贴板）· " + url;
        } else if (ok && via === "execCommand") {
          msg = "复制成功（execCommand）· " + url;
        } else {
          msg = "自动复制未成功，请长按手动复制 · " + url;
        }
        setStatus(msg);
        if (window.GS && GS.toast) {
          GS.toast(ok ? (via === "native" ? "已唤起系统分享" : "链接已复制，发给好友吧") : "请长按手动复制链接", ok ? 1600 : 3200);
        }
        if (window.GS && GS.track) {
          GS.track("share", { ok: ok, channel: via || "none", url: url, reason: (r && r.reason) || "" });
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }
})();
