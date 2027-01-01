// StatusBarPro 1.1.0
// - Kiểu giờ rõ ràng theo ví dụ thực tế: 15:24, 15:24:23, 3:24 PM, 3:24:23 PM (không ép mã format)
// - Quét sâu NetHUD & PerfectTime cài trực tiếp từ app (quét mọi UIWindow overlay + nhãn top) để chỉnh offset X/Y
// - 1 / 2 SIM, đổi tên nhà mạng, cố định vạch sóng, ẩn hiện Wi-Fi/sóng/pin gốc (không chỉnh độ lớn icon pin)
var enabled = true;
var baseFrames = {}; // ptr -> [x, y, w, h] tránh cộng dồn khi kéo slider
var scanState = { nethudCount: -1, ptCount: -1, dumpDone: false };
var clockTimer = 0;

function say(m) { log("[StatusBarPro] " + m); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function pad2(n) { return n < 10 ? "0" + n : "" + n; }

function selectedClockMode() {
  return String(pref("clockFormat") || "Mặc định (giữ nguyên)");
}
function isClockActive() {
  var m = selectedClockMode();
  return m !== "Mặc định (giữ nguyên)" || String(pref("clockSuffix") || "").length > 0;
}

function formatClock() {
  var d = new Date();
  var mode = selectedClockMode();
  var H = d.getHours(), m = d.getMinutes(), s = d.getSeconds();
  var h12 = H % 12; if (h12 === 0) h12 = 12;
  var ampm = H < 12 ? "AM" : "PM";
  var out = "";

  if (mode === "15:24") out = pad2(H) + ":" + pad2(m);
  else if (mode === "15:24:23") out = pad2(H) + ":" + pad2(m) + ":" + pad2(s);
  else if (mode === "3:24 PM") out = h12 + ":" + pad2(m) + " " + ampm;
  else if (mode === "3:24:23 PM") out = h12 + ":" + pad2(m) + ":" + pad2(s) + " " + ampm;
  else out = pad2(H) + ":" + pad2(m);

  var suf = String(pref("clockSuffix") || "");
  if (suf) out += (suf.charAt(0) === " " ? "" : " ") + suf;
  return out;
}

function getBaseFrame(v) {
  var k = ptr(v);
  if (baseFrames[k]) return baseFrames[k];
  try {
    var f = v.frame();
    if (f && f.length === 4) {
      baseFrames[k] = [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])];
      return baseFrames[k];
    }
  } catch (_) {}
  return null;
}

function applyOffset(v, dx, dy) {
  if (!v) return;
  try {
    var base = getBaseFrame(v);
    if (!base) return;
    var tx = Math.round(base[0] + dx);
    var ty = Math.round(base[1] + dy);
    v.setFrame_([tx, ty, base[2], base[3]]);
  } catch (_) {}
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
function isTimeText(t) {
  return /^\s*\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?(\s.*)?\s*$/i.test(String(t || ""));
}
function isNetHUDText(t) {
  var s = String(t || "").trim();
  if (!s || s.length > 60) return false;
  return /(\d+(\.\d+)?\s*(b|kb|mb|gb|kbit|mbit|kbps|mbps)(\/s)?)|([↑↓▲▼▲▾]\s*\d)|((dl|ul)\s*:?\s*\d)/i.test(s);
}
function isPerfectTimeText(t) {
  var s = String(t || "").trim();
  if (!s || s.length > 60 || isNetHUDText(s)) return false;
  if (/\n/.test(s) && /\d{1,2}:\d{2}/.test(s)) return true;
  if (/\b\d{1,2}\/\d{1,2}\b/.test(s)) return true;
  if (/^(T[2-7]|CN|Thứ|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(s)) return true;
  return false;
}

function allWindows() {
  var seen = {};
  var out = [];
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
    if (app.respondsToSelector_("connectedScenes")) {
      var scenes = app.connectedScenes();
      if (scenes && scenes.allObjects) {
        var arr = scenes.allObjects();
        for (var s = 0; s < Number(arr.count()); s++) {
          var sc = arr.objectAtIndex_(s);
          if (sc && sc.respondsToSelector_("windows")) {
            var ws = sc.windows();
            for (var j = 0; j < Number(ws.count()); j++) pushWin(ws.objectAtIndex_(j));
          }
        }
      }
    }
    if (app.respondsToSelector_("windows")) {
      var ws2 = app.windows();
      for (var k = 0; k < Number(ws2.count()); k++) pushWin(ws2.objectAtIndex_(k));
    }
  } catch (_) {}
  return out;
}

function collectLabelsTop(v, depth, out) {
  if (!v || depth > 6) return;
  var cn = classNameOf(v);
  if (cn.indexOf("Label") >= 0 || cn.indexOf("StringView") >= 0) out.push(v);
  try {
    var subs = v.subviews();
    if (!subs) return;
    var n = Number(subs.count());
    for (var i = 0; i < n; i++) collectLabelsTop(subs.objectAtIndex_(i), depth + 1, out);
  } catch (_) {}
}

// --- 1. Đồng hồ ---
function applyClock() {
  if (!enabled || !isClockActive()) return;
  var list = views("_UIStatusBarStringView") || [];
  var text = formatClock();
  var bold = !!pref("clockBold");
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    try {
      var cur = String(v.text() || "");
      var frame = v.frame();
      if (frame && Number(frame[0]) < 165 && (isTimeText(cur) || cur === text)) {
        if (cur !== text) v.setText_(text);
        if (bold && v.respondsToSelector_("setFont:")) {
          var sz = v.font() ? Number(v.font().pointSize()) : 15;
          v.setFont_(cls("UIFont").boldSystemFontOfSize_(sz || 15));
        }
      }
    } catch (_) {}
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

  var list = views("_UIStatusBarStringView") || [];
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (v && wantCarrier && isCarrierLabel(v)) {
      try { if (String(v.text() || "") !== wantCarrier) v.setText_(wantCarrier); } catch (_) {}
    }
  }

  var sigStyle = String(pref("signalStyle") || "Mặc định");
  var hideSig = enabled && sigStyle === "Ẩn";
  var compactSig = enabled && sigStyle === "Gọn";
  var bars = Number(pref("signalBars")) || 0;

  var sigViews = views("_UIStatusBarCellularSignalView") || [];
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
  var wifiViews = views("_UIStatusBarWifiSignalView") || [];
  for (var w = 0; w < wifiViews.length; w++) {
    var wv = wifiViews[w];
    if (!wv) continue;
    try {
      whenGone(wv, "setHidden:", 0);
      if (!!wv.isHidden() !== hideWifi) wv.setHidden_(hideWifi);
    } catch (_) {}
  }

  var hideBat = enabled && !!pref("hideBattery");
  var batViews = views("_UIBatteryView") || [];
  for (var b = 0; b < batViews.length; b++) {
    var bv = batViews[b];
    if (!bv) continue;
    try {
      whenGone(bv, "setHidden:", 0);
      if (!!bv.isHidden() !== hideBat) bv.setHidden_(hideBat);
    } catch (_) {}
  }
}

// --- 3. Quét sâu NetHUD & PerfectTime cài từ app (overlay UIWindow / UILabel ở top) ---
function moveTargetFor(win, lbl) {
  // Nếu window là overlay nhỏ (height <= 90) thì di chuyển cả window để không bị cắt chữ
  try {
    var wf = win.frame();
    if (wf && Number(wf[3]) > 0 && Number(wf[3]) <= 95 && Number(wf[2]) <= 260) return win;
  } catch (_) {}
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
    var wf = null;
    try { wf = w.frame(); } catch (_) {}
    var wCls = classNameOf(w).toLowerCase();
    var wId = identOf(w).toLowerCase();
    var wTag = 0;
    try { wTag = Number(w.tag()); } catch (_) {}

    if (wId.indexOf("nethud") >= 0 || wCls.indexOf("nethud") >= 0 || wTag === 0x4E535031) {
      addUnique(foundNet, seenNet, w);
      continue;
    }
    if (wId.indexOf("perfecttime") >= 0 || wCls.indexOf("perfecttime") >= 0 || wTag === 0x44415445) {
      addUnique(foundPT, seenPT, w);
      continue;
    }

    var labels = [];
    collectLabelsTop(w, 0, labels);
    for (var j = 0; j < labels.length; j++) {
      var lbl = labels[j];
      var lCls = classNameOf(lbl).toLowerCase();
      var lId = identOf(lbl).toLowerCase();
      var txt = "";
      try { txt = String(lbl.text() || ""); } catch (_) {}
      var lf = null;
      try { lf = lbl.frame(); } catch (_) {}
      var isTop = lf ? Number(lf[1]) < 130 : (wf ? Number(wf[1]) < 130 : false);
      if (!isTop) continue;

      if (lId.indexOf("nethud") >= 0 || lCls.indexOf("nethud") >= 0 || isNetHUDText(txt)) {
        addUnique(foundNet, seenNet, moveTargetFor(w, lbl));
      } else if (
        lCls.indexOf("statusbarstringview") < 0 &&
        (lId.indexOf("perfecttime") >= 0 || lId.indexOf("dateunder") >= 0 || lCls.indexOf("perfecttime") >= 0 || isPerfectTimeText(txt))
      ) {
        addUnique(foundPT, seenPT, moveTargetFor(w, lbl));
      } else if (wf && Number(wf[3]) <= 120 && txt.trim().length > 0 && unmatchedTop.length < 8) {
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
  orig();
});

hook("_UIStatusBarStringView", "setText:", function (self, orig, text) {
  if (!enabled) { orig(); return; }
  try {
    var t = String(text || "");
    if (isClockActive() && isTimeText(t)) {
      var f = self.frame();
      if (f && Number(f[0]) < 165) { orig(formatClock()); return; }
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
  orig();
});

function tickClock() {
  if (enabled && isClockActive()) applyClock();
  var mode = selectedClockMode();
  var interval = (mode.indexOf(":23") >= 0) ? 1.0 : 10.0;
  var mine = ++clockTimer;
  after(interval, function () { if (mine === clockTimer) tickClock(); });
}

say("1.1.0 sẵn sàng | giờ (15:24 / 15:24:23) + quét NetHUD/PerfectTime từ app + 1/2 SIM");
after(1.0, applyAll);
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
