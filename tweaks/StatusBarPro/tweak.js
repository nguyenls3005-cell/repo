// StatusBarPro 1.2.0 - Đã sửa toàn bộ lỗi đọc frame, hook setText:/setNumberOfActiveBars:, và quét NetHUD/PerfectTime.
var enabled = true;
var baseFrames = {};
var scanState = { nethudCount: -1, ptCount: -1, dumpDone: false };
var clockTimer = 0;
var inTextHook = false;

function say(m) { log("[StatusBarPro] " + m); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function pad2(n) { return n < 10 ? "0" + n : "" + n; }

// Đọc frame an toàn cho MỌI kiểu trả về của jinsb (Array [x,y,w,h] hoặc chuỗi "x,y,w,h" / "{{x, y}, {w, h}}")
function parseFrame(v) {
  try {
    var f = v.frame();
    if (!f) return null;
    if (Array.isArray(f) && f.length === 4) {
      var arr = [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])];
      if (!isNaN(arr[0]) && !isNaN(arr[1]) && !isNaN(arr[2]) && !isNaN(arr[3])) return arr;
    }
    var nums = String(f).match(/-?\d+(\.\d+)?/g);
    if (nums && nums.length >= 4) {
      return [parseFloat(nums[0]), parseFloat(nums[1]), parseFloat(nums[2]), parseFloat(nums[3])];
    }
  } catch (_) {}
  return null;
}

function classNameOf(obj) {
  try { return obj && obj.class ? String(obj.class()) : ""; } catch (_) { return ""; }
}
function identOf(v) {
  try {
    if (v && v.respondsToSelector_("accessibilityIdentifier")) {
      var id = v.accessibilityIdentifier();
      if (id) return String(id);
    }
  } catch (_) {}
  return "";
}

function selectedClockMode() { return String(pref("clockFormat") || "Mặc định (giữ nguyên)"); }
function isClockActive() {
  return selectedClockMode() !== "Mặc định (giữ nguyên)" || String(pref("clockSuffix") || "").length > 0;
}

function formatClock() {
  var d = new Date();
  var mode = selectedClockMode();
  var H = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
  var h12 = H % 12; if (h12 === 0) h12 = 12;
  var ampm = H < 12 ? "AM" : "PM";
  var out = pad2(H) + ":" + pad2(m);
  if (mode === "15:24:23") out = pad2(H) + ":" + pad2(m) + ":" + pad2(s);
  else if (mode === "3:24 PM") out = h12 + ":" + pad2(m) + " " + ampm;
  else if (mode === "3:24:23 PM") out = h12 + ":" + pad2(m) + ":" + pad2(s) + " " + ampm;
  var suf = String(pref("clockSuffix") || "");
  if (suf) out += (suf.charAt(0) === " " ? "" : " ") + suf;
  return out;
}

function getBaseFrame(v) {
  var k = ptr(v);
  if (baseFrames[k]) return baseFrames[k];
  var f = parseFrame(v);
  if (f) { baseFrames[k] = f; return f; }
  return null;
}

function applyOffset(v, dx, dy) {
  if (!v) return;
  try {
    var base = getBaseFrame(v);
    var cur = parseFrame(v);
    if (!base || !cur) return;
    var tx = Math.round(base[0] + dx);
    var ty = Math.round(base[1] + dy);
    if (Math.abs(cur[0] - tx) < 1 && Math.abs(cur[1] - ty) < 1) return;
    v.setFrame_([tx, ty, base[2], base[3]]);
  } catch (_) {}
}

function isTimeText(t) {
  return /^\s*\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?(\s.*)?\s*$/i.test(String(t || ""));
}
function isNetHUDText(t) {
  var s = String(t || "").trim();
  if (!s || s.length > 64) return false;
  return /(\d+(\.\d+)?\s*(b|kb|mb|gb|kbit|mbit|kbps|mbps)(\/s)?)|([↑↓▲▼▾]\s*\d)|((dl|ul)\s*:?\s*\d)/i.test(s);
}
function isPerfectTimeText(t) {
  var s = String(t || "").trim();
  if (!s || s.length > 64 || isNetHUDText(s)) return false;
  if (/\n/.test(s) && /\d{1,2}:\d{2}/.test(s)) return true;
  if (/\b\d{1,2}\/\d{1,2}\b/.test(s)) return true;
  if (/^(T[2-7]|CN|Thứ|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(s)) return true;
  return false;
}

function allWindows() {
  var seen = {}, out = [];
  function pushWin(w) {
    if (!w) return;
    var k = ptr(w);
    if (seen[k]) return;
    seen[k] = true;
    out.push(w);
  }
  try {
    var list = views("UIWindow") || [];
    for (var i = 0; i < list.length; i++) pushWin(list[i]);
  } catch (_) {}
  try {
    var app = cls("UIApplication").sharedApplication();
    if (app && app.respondsToSelector_("connectedScenes")) {
      var scenes = app.connectedScenes();
      if (scenes && scenes.respondsToSelector_("allObjects")) {
        var arr = scenes.allObjects();
        var n = arr ? Number(arr.count()) : 0;
        for (var s = 0; s < n; s++) {
          var sc = arr.objectAtIndex_(s);
          if (sc && sc.respondsToSelector_("windows")) {
            var ws = sc.windows();
            var wn = ws ? Number(ws.count()) : 0;
            for (var j = 0; j < wn; j++) pushWin(ws.objectAtIndex_(j));
          }
        }
      }
    }
  } catch (_) {}
  return out;
}

function collectLabelsTop(v, depth, out) {
  if (!v || depth > 5 || out.length >= 40) return;
  var cn = classNameOf(v);
  if (cn.indexOf("Label") >= 0 || cn.indexOf("StringView") >= 0) out.push(v);
  try {
    var subs = v.subviews();
    if (!subs) return;
    var n = Math.min(25, Number(subs.count()));
    for (var i = 0; i < n; i++) collectLabelsTop(subs.objectAtIndex_(i), depth + 1, out);
  } catch (_) {}
}

// --- 1. Đồng hồ ---
function applyClock() {
  if (!enabled || !isClockActive()) return;
  var list = [];
  try { list = views("_UIStatusBarStringView") || []; } catch (_) {}
  var text = formatClock();
  var bold = !!pref("clockBold");
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    try {
      var cur = String(v.text() || "");
      var f = parseFrame(v);
      if (f && f[0] < 170 && (isTimeText(cur) || cur === text)) {
        if (cur !== text) {
          inTextHook = true;
          v.setText_(text);
          inTextHook = false;
        }
        if (bold && v.respondsToSelector_("setFont:")) {
          var curFont = v.font();
          var sz = curFont ? Number(curFont.pointSize()) : 15;
          var name = curFont && curFont.fontName ? String(curFont.fontName()) : "";
          if (name.toLowerCase().indexOf("bold") < 0 && name.toLowerCase().indexOf("semibold") < 0) {
            v.setFont_(cls("UIFont").boldSystemFontOfSize_(sz || 15));
          }
        }
      }
    } catch (_) { inTextHook = false; }
  }
}

// --- 2. SIM, nhà mạng, sóng, Wi-Fi, pin gốc ---
function isCarrierLabel(v) {
  try {
    var t = String(v.text() || "");
    if (!t || isTimeText(t) || t.indexOf("%") >= 0) return false;
    var id = identOf(v).toLowerCase();
    if (id.indexOf("carrier") >= 0 || id.indexOf("service") >= 0) return true;
    var p = v.superview();
    if (!p) return false;
    var pcn = classNameOf(p).toLowerCase();
    if (pcn.indexOf("cellular") >= 0 || pcn.indexOf("service") >= 0 || pcn.indexOf("carrier") >= 0) return true;
  } catch (_) {}
  return false;
}

function applyCarrierAndSim() {
  var simMode = String(pref("simMode") || "Mặc định");
  var c1 = String(pref("carrier1") || "").trim();
  var c2 = String(pref("carrier2") || "").trim();
  var sep = String(pref("simSeparator") || " · ");

  var wantCarrier = "";
  if (enabled) {
    if (simMode === "2 SIM") wantCarrier = (c1 || "SIM 1") + sep + (c2 || "SIM 2");
    else if (simMode === "1 SIM" || c1) wantCarrier = c1 || "SIM 1";
  }

  if (wantCarrier) {
    var list = [];
    try { list = views("_UIStatusBarStringView") || []; } catch (_) {}
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (v && isCarrierLabel(v)) {
        try {
          if (String(v.text() || "") !== wantCarrier) {
            inTextHook = true;
            v.setText_(wantCarrier);
            inTextHook = false;
          }
        } catch (_) { inTextHook = false; }
      }
    }
  }

  var sigStyle = String(pref("signalStyle") || "Mặc định");
  var hideSig = enabled && sigStyle === "Ẩn";
  var compactSig = enabled && sigStyle === "Gọn";
  var bars = Number(pref("signalBars")) || 0;

  var sigViews = [];
  try { sigViews = views("_UIStatusBarCellularSignalView") || []; } catch (_) {}
  for (var j = 0; j < sigViews.length; j++) {
    var sv = sigViews[j];
    if (!sv) continue;
    try {
      whenGone(sv, "setHidden:", 0);
      if (!!sv.isHidden() !== hideSig) sv.setHidden_(hideSig);
      sv.setAlpha_(compactSig ? 0.72 : 1.0);
      if (enabled && bars >= 1 && bars <= 4 && sv.respondsToSelector_("setNumberOfActiveBars:")) {
        sv.setNumberOfActiveBars_(bars);
      }
      if (enabled && simMode === "2 SIM" && sv.respondsToSelector_("setDualSubscriber:")) {
        sv.setDualSubscriber_(true);
      }
    } catch (_) {}
  }

  var hideWifi = enabled && !!pref("hideWifi");
  var wifiViews = [];
  try { wifiViews = views("_UIStatusBarWifiSignalView") || []; } catch (_) {}
  for (var w = 0; w < wifiViews.length; w++) {
    var wv = wifiViews[w];
    if (!wv) continue;
    try {
      whenGone(wv, "setHidden:", 0);
      if (!!wv.isHidden() !== hideWifi) wv.setHidden_(hideWifi);
    } catch (_) {}
  }

  var hideBat = enabled && !!pref("hideBattery");
  var batViews = [];
  try { batViews = views("_UIBatteryView") || []; } catch (_) {}
  for (var b = 0; b < batViews.length; b++) {
    var bv = batViews[b];
    if (!bv) continue;
    try {
      whenGone(bv, "setHidden:", 0);
      if (!!bv.isHidden() !== hideBat) bv.setHidden_(hideBat);
    } catch (_) {}
  }
}

// --- 3. Quét sâu NetHUD & PerfectTime cài từ app ---
function moveTargetFor(win, lbl) {
  var wf = parseFrame(win);
  if (wf && wf[3] > 0 && wf[3] <= 100 && wf[2] <= 280) return win;
  return lbl;
}

function scanAndPositionHelpers() {
  var moveNet = enabled && !!pref("nethudMove");
  var nx = Number(pref("nethudX")) || 0;
  var ny = Number(pref("nethudY")) || 0;

  var movePT = enabled && !!pref("perfectTimeMove");
  var px = Number(pref("perfectTimeX")) || 0;
  var py = Number(pref("perfectTimeY")) || 0;

  var foundNet = [], seenNet = {};
  var foundPT = [], seenPT = {};
  var unmatchedTop = [];

  function addUnique(arr, seen, v) {
    if (!v) return;
    var k = ptr(v);
    if (seen[k]) return;
    seen[k] = true;
    arr.push(v);
  }

  var wins = allWindows();
  for (var i = 0; i < wins.length; i++) {
    var w = wins[i];
    if (!w) continue;
    var wf = parseFrame(w);
    var wCls = classNameOf(w).toLowerCase();
    var wId = identOf(w).toLowerCase();
    var wTag = 0;
    try { wTag = Number(w.tag()); } catch (_) {}

    if (wId.indexOf("nethud") >= 0 || wCls.indexOf("nethud") >= 0 || wTag === 0x4E535031) {
      addUnique(foundNet, seenNet, w); continue;
    }
    if (wId.indexOf("perfecttime") >= 0 || wCls.indexOf("perfecttime") >= 0 || wTag === 0x44415445) {
      addUnique(foundPT, seenPT, w); continue;
    }

    var labels = [];
    collectLabelsTop(w, 0, labels);
    for (var j = 0; j < labels.length; j++) {
      var lbl = labels[j];
      var lCls = classNameOf(lbl).toLowerCase();
      var lId = identOf(lbl).toLowerCase();
      var txt = "";
      try { txt = String(lbl.text() || ""); } catch (_) {}
      var lf = parseFrame(lbl);
      var isTop = lf ? lf[1] < 135 : (wf ? wf[1] < 135 : false);
      if (!isTop) continue;

      if (lId.indexOf("nethud") >= 0 || lCls.indexOf("nethud") >= 0 || isNetHUDText(txt)) {
        addUnique(foundNet, seenNet, moveTargetFor(w, lbl));
      } else if (
        lCls.indexOf("statusbarstringview") < 0 &&
        (lId.indexOf("perfecttime") >= 0 || lId.indexOf("dateunder") >= 0 || lCls.indexOf("perfecttime") >= 0 || isPerfectTimeText(txt))
      ) {
        addUnique(foundPT, seenPT, moveTargetFor(w, lbl));
      } else if (wf && wf[3] <= 120 && txt.trim().length > 0 && unmatchedTop.length < 8) {
        unmatchedTop.push(classNameOf(w) + "/" + classNameOf(lbl) + '="' + txt.replace(/\n/g, "\\n").slice(0, 24) + '"');
      }
    }
  }

  if (foundNet.length !== scanState.nethudCount) {
    scanState.nethudCount = foundNet.length;
    say("Quét NetHUD (app): thấy " + foundNet.length + " mục");
  }
  if (foundPT.length !== scanState.ptCount) {
    scanState.ptCount = foundPT.length;
    say("Quét PerfectTime (app): thấy " + foundPT.length + " mục");
  }
  if (!scanState.dumpDone && foundNet.length === 0 && foundPT.length === 0 && unmatchedTop.length > 0) {
    scanState.dumpDone = true;
    say("Ứng viên overlay phía trên: " + unmatchedTop.join(" | "));
  }

  for (var n = 0; n < foundNet.length; n++) applyOffset(foundNet[n], moveNet ? nx : 0, moveNet ? ny : 0);
  for (var p = 0; p < foundPT.length; p++) applyOffset(foundPT[p], movePT ? px : 0, movePT ? py : 0);
}

function applyAll() {
  applyClock();
  applyCarrierAndSim();
  scanAndPositionHelpers();
}

hook("_UIStatusBarCellularSignalView", "setNumberOfActiveBars:", function (self, orig, bars) {
  var custom = Number(pref("signalBars")) || 0;
  if (enabled && custom >= 1 && custom <= 4) { orig(custom); return; }
  orig(bars);
});

hook("_UIStatusBarStringView", "setText:", function (self, orig, text) {
  if (!enabled || inTextHook) { orig(text); return; }
  try {
    var t = String(text || "");
    if (isClockActive() && isTimeText(t)) {
      var f = parseFrame(self);
      if (f && f[0] < 170) { orig(formatClock()); return; }
    }
    var simMode = String(pref("simMode") || "Mặc định");
    var c1 = String(pref("carrier1") || "").trim();
    var c2 = String(pref("carrier2") || "").trim();
    if ((simMode !== "Mặc định" || c1) && isCarrierLabel(self)) {
      var sep = String(pref("simSeparator") || " · ");
      orig(simMode === "2 SIM" ? ((c1 || "SIM 1") + sep + (c2 || "SIM 2")) : (c1 || t));
      return;
    }
  } catch (_) {}
  orig(text);
});

function tickClock() {
  if (enabled && isClockActive()) applyClock();
  var mode = selectedClockMode();
  var interval = (mode.indexOf(":23") >= 0) ? 1.0 : 10.0;
  var mine = ++clockTimer;
  after(interval, function () { if (mine === clockTimer) tickClock(); });
}

say("1.2.0 sẵn sàng | parseFrame fix + giờ (15:24/15:24:23) + quét NetHUD/PerfectTime + 1/2 SIM");
after(1.2, applyAll);
tickClock();
every(4, function () { if (enabled) { applyCarrierAndSim(); scanAndPositionHelpers(); } });

onPrefs(function () {
  baseFrames = {};
  scanState.dumpDone = false;
  applyAll();
  tickClock();
});
onSwitch(function (on) {
  enabled = !!on;
  applyAll();
});
