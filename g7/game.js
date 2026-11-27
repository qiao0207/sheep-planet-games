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

/* ===== 游戏 7 · 星球跳跃·跑酷 =====
   玩法：点击屏幕 / 空格键起跳，越过陨石坑，顺手捡星星，60 秒一局。
   依赖共用层 window.GS（DOM、toast、最佳成绩、埋点钩子、广告接入点）。 */
(function () {
  "use strict";

  var GS = window.GS;
  if (!GS) return;

  var canvas = GS.$("canvas");
  var ctx = canvas.getContext("2d");
  var elScore = GS.$("statScore");
  var elStar = GS.$("statStar");
  var elTime = GS.$("statTime");
  var elHint = GS.$("stageHint");
  var elBest = GS.$("bestLine");
  var elKicker = GS.$("resultKicker");
  var elResultScore = GS.$("resultScore");
  var elLead = GS.$("resultLead");

  var ROUND_SEC = 60;
  var REVIVE_SEC = 8;
  var BEST_KEY = "runner-planet.best";
  var GROUND_H = 46;
  var GRAVITY = 0.72;
  var JUMP_V = -13.4;

  var W = 360, H = 260, groundY = 214;
  var dpr = 1;

  var state = {
    phase: "idle", // idle | playing | over
    score: 0,
    stars: 0,
    timeLeft: ROUND_SEC,
    elapsed: 0,
    speed: 4.2,
    dist: 0,
    spawnDist: 0,
    gap: 200,
    jumpCount: 0,
    crashed: false,
    revived: false,
    best: 0,
    rafId: 0,
    lastFrame: 0
  };

  var player = { x: 0, y: 0, vy: 0, w: 24, h: 30, onGround: true, squash: 1 };
  var meteors = [];
  var pickups = [];
  var parts = [];
  var backdrop = [];

  /* ---------- 画布尺寸 ---------- */
  function resize() {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(260, Math.round(rect.width || 360));
    var h = Math.max(200, Math.round(rect.height || 260));
    var d = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width === w * d && canvas.height === h * d && dpr === d) return;
    dpr = d;
    W = w;
    H = h;
    canvas.width = w * d;
    canvas.height = h * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    groundY = H - GROUND_H;
    player.x = W * 0.24;
    buildBackdrop();
  }

  function buildBackdrop() {
    backdrop = [];
    var n = 46;
    for (var i = 0; i < n; i++) {
      backdrop.push({
        x: Math.random() * W,
        y: Math.random() * (groundY - 30),
        r: Math.random() * 1.4 + 0.4,
        a: Math.random() * 0.5 + 0.2,
        sp: Math.random() * 0.35 + 0.08
      });
    }
  }

  /* ---------- 状态与界面 ---------- */
  function updateStats() {
    elScore.textContent = String(Math.floor(state.score));
    elStar.textContent = String(state.stars);
    elTime.textContent = String(Math.max(0, Math.ceil(state.timeLeft)));
    if (state.timeLeft <= 10 && state.phase === "playing") {
      elTime.parentNode.classList.add("is-low");
    } else {
      elTime.parentNode.classList.remove("is-low");
    }
    if (state.stars > 0) elStar.classList.add("hot");
  }

  function showHint(on) {
    if (!elHint) return;
    if (on) elHint.classList.remove("is-hidden");
    else elHint.classList.add("is-hidden");
  }

  function resetRound() {
    state.score = 0;
    state.stars = 0;
    state.timeLeft = ROUND_SEC;
    state.elapsed = 0;
    state.speed = 4.2;
    state.dist = 0;
    state.spawnDist = 0;
    state.gap = 210;
    state.jumpCount = 0;
    state.crashed = false;
    meteors = [];
    pickups = [];
    parts = [];
    player.y = groundY - player.h;
    player.vy = 0;
    player.onGround = true;
    player.squash = 1;
    updateStats();
  }

  function startGame() {
    resetRound();
    state.phase = "playing";
    state.lastFrame = 0;
    GS.hideVeil("startScreen");
    GS.hideVeil("resultScreen");
    showHint(false);
    GS.ads.show("banner_bottom");
    GS.sfx.play("start");
    GS.sfx.music("runner");
    GS.track("game_start", { game: "planet_jump" });
    state.rafId = requestAnimationFrame(frame);
  }

  function endGame(reason) {
    state.phase = "over";
    state.crashed = reason === "crash";
    var isBest = state.score > state.best;
    if (isBest) {
      state.best = Math.floor(state.score);
      GS.store.set(BEST_KEY, state.best);
    }
    elKicker.textContent = reason === "crash" ? "撞到陨石" : "跑完全程";
    elResultScore.textContent = String(Math.floor(state.score));
    elLead.innerHTML =
      "捡到 <b>" + state.stars + "</b> 颗星星，跳了 <b>" + state.jumpCount + "</b> 次。" +
      (isBest ? "<br>新纪录，刷新了最高分！" : "<br>最高纪录：" + state.best + " 分。");
    elBest.textContent = "最高纪录：" + state.best + " 分";
    GS.showVeil("resultScreen");
    showHint(true);
    GS.sfx.stopMusic();
    GS.sfx.play(reason === "crash" ? "over" : "win");
    GS.track(reason === "crash" ? "game_over" : "game_finish", {
      game: "planet_jump",
      score: Math.floor(state.score),
      stars: state.stars,
      jumps: state.jumpCount
    });
  }

  /* ---------- 复活 ---------- */
  function revive() {
    if (state.phase !== "over" || state.revived) return;
    GS.ads.reward("revive").then(function (ok) {
      if (!ok) {
        GS.toast("未接入广告 SDK，按演示模式复活");
      }
      state.revived = true;
      state.timeLeft = REVIVE_SEC;
      state.elapsed = ROUND_SEC - REVIVE_SEC;
      state.phase = "playing";
      player.y = groundY - player.h - 6;
      player.vy = 0;
      player.onGround = false;
      // 清掉身边 340px 内的陨石，给复活留出安全区
      meteors = meteors.filter(function (m) { return m.x - player.x > 340; });
      state.spawnDist = 0;
      state.lastFrame = 0;
      GS.hideVeil("resultScreen");
      showHint(false);
      GS.sfx.play("start");
      GS.sfx.music("runner");
      updateStats();
      GS.track("revive", { game: "planet_jump" });
      state.rafId = requestAnimationFrame(frame);
    });
  }

  /* ---------- 输入 ---------- */
  function jump() {
    if (state.phase !== "playing") return;
    if (!player.onGround) return;
    player.vy = JUMP_V;
    player.onGround = false;
    state.jumpCount++;
    GS.sfx.play("jump");
    GS.track("jump", { game: "planet_jump" });
  }

  /* ---------- 生成 ---------- */
  function spawn() {
    var roll = Math.random();
    if (roll < 0.68) {
      var r = 16 + Math.random() * 9;
      meteors.push({
        x: W + r + 10,
        y: groundY - r - Math.random() * 8,
        r: r,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.06
      });
    } else {
      pickups.push({
        x: W + 20,
        y: groundY - 52 - Math.random() * 62,
        r: 11,
        rot: 0,
        taken: false
      });
    }
  }

  function burst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      parts.push({
        x: x, y: y,
        vx: (Math.random() - 0.5) * 5,
        vy: -Math.random() * 4.5 - 0.6,
        life: 1,
        c: color,
        s: Math.random() * 2.6 + 1.2
      });
    }
  }

  /* ---------- 碰撞 ---------- */
  function hitsCircle(rx, ry, rw, rh, cx, cy, cr) {
    var nx = Math.max(rx, Math.min(cx, rx + rw));
    var ny = Math.max(ry, Math.min(cy, ry + rh));
    var dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy <= cr * cr;
  }

  /* ---------- 主循环 ---------- */
  function frame(ts) {
    if (state.phase !== "playing") return;
    if (!state.lastFrame) state.lastFrame = ts;
    var dt = Math.min(3, (ts - state.lastFrame) / 16.667);
    state.lastFrame = ts;

    // 时间
    state.timeLeft -= dt / 60;
    state.elapsed += dt / 60;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateStats();
      endGame("finish");
      return;
    }

    // 速度随时间提升
    state.speed = 4.2 + 5.4 * Math.min(1, state.elapsed / ROUND_SEC);
    var dx = state.speed * dt;
    state.dist += dx;

    // 生成间距按速度换算，保证反应时间恒定（0.8s 左右）
    state.gap = Math.max(170, state.speed * 46);
    state.spawnDist += dx;
    if (state.spawnDist >= state.gap) {
      state.spawnDist = 0;
      spawn();
    }

    // 玩家物理
    player.vy += GRAVITY * dt;
    player.y += player.vy * dt;
    if (player.y >= groundY - player.h) {
      if (!player.onGround) {
        player.squash = 0.72;
        burst(player.x + player.w / 2, groundY - 2, "rgba(127,227,196,.75)", 5);
        GS.sfx.play("land");
      }
      player.y = groundY - player.h;
      player.vy = 0;
      player.onGround = true;
    }
    player.squash += (1 - player.squash) * 0.18;

    // 陨石
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i];
      m.x -= dx;
      m.rot += m.vr * dt;
      if (m.x < -60) { meteors.splice(i, 1); continue; }
      if (hitsCircle(player.x, player.y, player.w, player.h, m.x, m.y, m.r - 3)) {
        burst(player.x + player.w / 2, player.y + player.h / 2, "rgba(255,138,110,.9)", 14);
        GS.sfx.play("crash");
        endGame("crash");
        return;
      }
    }

    // 星星
    for (var j = pickups.length - 1; j >= 0; j--) {
      var s = pickups[j];
      s.x -= dx;
      s.rot += 0.06 * dt;
      if (s.x < -40) { pickups.splice(j, 1); continue; }
      if (!s.taken && hitsCircle(player.x, player.y, player.w, player.h, s.x, s.y, s.r + 2)) {
        s.taken = true;
        pickups.splice(j, 1);
        state.stars++;
        state.score += 20;
        burst(s.x, s.y, "rgba(255,201,100,.95)", 8);
        GS.sfx.play("star");
        GS.track("star_collect", { game: "planet_jump", total: state.stars });
      }
    }

    // 距离得分
    state.score += dx * 0.34;

    // 粒子
    for (var k = parts.length - 1; k >= 0; k--) {
      var p = parts[k];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 0.18 * dt;
      p.life -= 0.035 * dt;
      if (p.life <= 0) parts.splice(k, 1);
    }

    updateStats();
    draw(dx);
    state.rafId = requestAnimationFrame(frame);
  }

  /* ---------- 绘制 ---------- */
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // 远景星空（视差滚动）
    for (var i = 0; i < backdrop.length; i++) {
      var b = backdrop[i];
      b.x -= b.sp * 0.6;
      if (b.x < -2) { b.x = W + 2; b.y = Math.random() * (groundY - 30); }
      ctx.globalAlpha = b.a;
      ctx.fillStyle = "#FBF3E6";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 远景星球
    var px = W - 78 - ((state.dist * 0.12) % (W + 180));
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#8E6BD8";
    ctx.beginPath();
    ctx.arc(px, 52, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(127,227,196,.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(px, 54, 40, 10, -0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 地面
    var g = ctx.createLinearGradient(0, groundY, 0, H);
    g.addColorStop(0, "#2A2150");
    g.addColorStop(1, "#171133");
    ctx.fillStyle = g;
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.strokeStyle = "rgba(127,227,196,.75)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(W, groundY);
    ctx.stroke();

    // 地面网格（视差）
    ctx.strokeStyle = "rgba(255,255,255,.07)";
    ctx.lineWidth = 1;
    var step = 34;
    var off = -(state.dist % step);
    for (var x = off; x < W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x - 16, H);
      ctx.stroke();
    }

    // 星星道具
    for (var j = 0; j < pickups.length; j++) {
      var s = pickups[j];
      drawStar(s.x, s.y, s.r, s.rot, "rgba(255,201,100,.95)");
    }

    // 陨石
    for (var i2 = 0; i2 < meteors.length; i2++) {
      drawMeteor(meteors[i2]);
    }

    // 粒子
    for (var k = 0; k < parts.length; k++) {
      var p = parts[k];
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 玩家
    drawPlayer();
  }

  function drawStar(x, y, r, rot, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.shadowColor = "rgba(255,201,100,.8)";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = (Math.PI / 5) * i - Math.PI / 2;
      var rad = i % 2 === 0 ? r : r * 0.46;
      var px = Math.cos(ang) * rad;
      var py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawMeteor(m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.rot);
    ctx.fillStyle = "#6B5B7E";
    ctx.strokeStyle = "rgba(255,255,255,.18)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var i = 0; i < 9; i++) {
      var ang = (Math.PI * 2 / 9) * i;
      var rad = m.r * (0.82 + ((i * 37) % 11) / 30);
      var px = Math.cos(ang) * rad;
      var py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(20,14,40,.45)";
    ctx.beginPath();
    ctx.arc(-m.r * 0.25, -m.r * 0.2, m.r * 0.24, 0, Math.PI * 2);
    ctx.arc(m.r * 0.3, m.r * 0.22, m.r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    var cx = player.x + player.w / 2;
    var by = player.y + player.h;
    var sq = player.squash;
    var w = player.w * (2 - sq);
    var h = player.h * sq;
    var x = cx - w / 2;
    var y = by - h;

    // 影子
    ctx.fillStyle = "rgba(0,0,0,.28)";
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 5, w * 0.46, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    // 身体
    ctx.fillStyle = "#FBF3E6";
    ctx.strokeStyle = "rgba(255,255,255,.5)";
    ctx.lineWidth = 1.4;
    roundRect(x + 2, y + 12, w - 4, h - 12, 6);
    ctx.fill();
    ctx.stroke();
    // 头
    ctx.fillStyle = "#FFD79A";
    ctx.beginPath();
    ctx.arc(cx, y + 10, 8.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 头盔玻璃
    ctx.fillStyle = "rgba(60,180,220,.55)";
    ctx.beginPath();
    ctx.arc(cx, y + 10, 5.2, 0, Math.PI * 2);
    ctx.fill();
    // 天线
    ctx.strokeStyle = "#7FE3C4";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + 5, y + 3);
    ctx.lineTo(cx + 9, y - 4);
    ctx.stroke();
    ctx.fillStyle = "#7FE3C4";
    ctx.beginPath();
    ctx.arc(cx + 9, y - 4.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- 初始化 ---------- */
  function init() {
    state.best = GS.store.get(BEST_KEY, 0);
    elBest.textContent = "最高纪录：" + state.best + " 分";

    resize();
    if (window.ResizeObserver) {
      new ResizeObserver(resize).observe(canvas);
    }
    GS.on(window, "resize", resize);

    GS.onTap(canvas, function () { jump(); });
    GS.on(document, "keydown", function (ev) {
      if (ev.code === "Space" || ev.code === "ArrowUp" || ev.code === "KeyW") {
        ev.preventDefault();
        if (state.phase === "idle") { startGame(); return; }
        if (state.phase === "over") { startGame(); return; }
        jump();
      }
    });

    GS.on(GS.$("btnStart"), "click", function () {
      GS.hideVeil("startScreen");
      startGame();
    });
    GS.on(GS.$("btnAgain"), "click", function () { startGame(); });
    GS.on(GS.$("btnRestart"), "click", function () { startGame(); });
    GS.on(GS.$("btnRevive"), "click", revive);

    GS.ads.register("banner_bottom", GS.$("adSlot"));
    GS.ads.show("banner_bottom");
    GS.sfx.init().attach(GS.$("btnSound"), "音效开", "音效关");

    // 待机画面
    player.x = W * 0.24;
    player.y = groundY - player.h;
    updateStats();
    draw();
  }

  /* 调试钩子：便于自动化验收脚本读取内部状态 */
  window.__GAME_DEBUG__ = {
    state: state,
    player: player,
    meteors: function () { return meteors; },
    pickups: function () { return pickups; }
  };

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
  var SHARE_URL = "https://my.feishu.cn/page/OG9omsTNFdKWDvaHPP9cDFdjnqQ";
  var SHARE_TITLE = "星球跳跃·跑酷";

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
