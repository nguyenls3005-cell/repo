// Battery26 1.5.0 - Icon pin & Wi-Fi chuẩn iOS 26, an toàn & ổn định trên SpringBoard.
// - showPercent = OFF: vẽ icon pin iOS 26 native (UIView/CALayer) với 3 trạng thái:
//   1) Thường: viền mỏng mờ + khe hở + lõi đặc theo màu status bar (đỏ nếu <= 20%)
//   2) Sạc: viền mỏng mờ + khe hở + lõi xanh lá #34C759 + tia sét bolt.fill
//   3) Tiết kiệm pin: viền mỏng mờ + khe hở + lõi vàng #FFCC00
// - showPercent = ON: khôi phục và dùng nguyên icon pin % gốc iOS 27 (không tự vẽ).
// - wifi26 = ON: đổi icon Wi-Fi sang kiểu iOS 26 (3 cung góc cạnh sắc + chấm tam giác đáy), giữ nguyên kể cả khi showPercent = ON.
var enabled = true, busy = false;
var BAT_NAMES = ["_UIBatteryView", "STUIBatteryView", "_UIStaticBatteryView", "STUIStatusBarStaticBatteryView"];
var WIFI_NAMES = ["_UIStatusBarWifiSignalView", "STUIStatusBarWifiSignalView"];
var batRecs = {}, wifiRecs = {};
var state = null, said = {}, pending = false, lastStateKey = "", lastBatCount = -1, lastWifiCount = -1;

// Tỷ lệ gốc iOS 26 (25.0 x 13.0pt, gap 1.33pt, đầu pin 1.33 x 4.0pt, tổng 27.66 x 13.0pt)
var BODY_W = 25.0, BODY_H = 13.0, PIN_GAP = 1.33, PIN_W = 1.33, PIN_H = 4.0;
var TOTAL_W = BODY_W + PIN_GAP + PIN_W;
var BODY_RADIUS = 4.33;
var INNER_INSET = 1.85;
var INNER_RADIUS = 2.55;

function ptr(o) {
  try {
    var m = String(o).match(/0x[0-9a-fA-F]+/);
    return m ? m[0] : String(o);
  } catch (_) { return ""; }
}
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function blog(msg) { log("[Battery26] " + msg); }
function once(key, msg) { if (!said[key]) { said[key] = 1; blog(msg); } }

function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}

function iterList(arr) {
  var out = [];
  if (!arr) return out;
  try {
    if (Array.isArray(arr)) return arr;
    if (arr.count && arr.objectAtIndex_) {
      var n = Number(arr.count());
      for (var i = 0; i < n; i++) out.push(arr.objectAtIndex_(i));
    }
  } catch (_) {}
  return out;
}

function readState() {
  var d = cls("UIDevice").currentDevice();
  if (!d.isBatteryMonitoringEnabled()) d.setBatteryMonitoringEnabled_(true);
  var level = -1, ac = false, src = "UIDevice";
  try {
    var ui = cls("SBUIController").sharedInstance();
    if (ui) {
      var p = Number(ui.batteryCapacityAsPercentage());
      if (p >= 0 && p <= 100) {
        level = p / 100;
        ac = !!ui.isOnAC();
        src = "SBUIController";
      }
    }
  } catch (e) { once("sbui", "Không đọc được SBUIController, chuyển sang UIDevice: " + e); }
  if (!(level >= 0 && level <= 1)) {
    level = Number(d.batteryLevel());
    src = "UIDevice";
  }
  var st = Number(d.batteryState());
  var low = false;
  try { low = !!cls("NSProcessInfo").processInfo().isLowPowerModeEnabled(); } catch (_) {}
  var out = {
    level: Math.max(0, Math.min(1, isNaN(level) ? 0 : level)),
    charging: ac || st === 2 || st === 3,
    low: low,
    batteryState: st,
    ac: ac,
    src: src
  };
  var sk = Math.round(out.level * 100) + "|" + out.charging + "|" + out.low + "|" + st;
  if (sk !== lastStateKey) {
    lastStateKey = sk;
    blog("Pin: " + Math.round(out.level * 100) + "% sạc=" + out.charging + " thấp=" + out.low + " nguồn=" + src);
  }
  return out;
}

function isLight(color, view) {
  try { color = color.resolvedColorWithTraitCollection_(view.traitCollection()); } catch (_) {}
  var s = String(color), n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return isNaN(n[0]) ? true : n[0] > 0.5;
  if (n.length < 3 || isNaN(n[2])) return true;
  return 0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2] > 0.5;
}

function visible(v) {
  try { return v && !v.isHidden() && Number(v.alpha()) > 0.01; } catch (_) { return false; }
}

function findRef(view) {
  try {
    var p = view.superview();
    for (var up = 0; p && up < 6; up++, p = p.superview()) {
      var queue = [p], text = null;
      for (var i = 0; i < queue.length && i < 100; i++) {
        var v = queue[i], name = className(v);
        if (/BatteryView/.test(name) || !visible(v)) continue;
        if (/SignalView/.test(name) && v.respondsToSelector_ && v.respondsToSelector_("activeColor")) {
          return { v: v, sel: "activeColor" };
        }
        if (/StringView/.test(name) && !text && v.respondsToSelector_ && v.respondsToSelector_("textColor")) {
          text = { v: v, sel: "textColor" };
        }
        var subs = iterList(v.subviews());
        for (var k = 0; k < subs.length; k++) queue.push(subs[k]);
      }
      if (text) return text;
    }
  } catch (_) {}
  return null;
}

function colorFrom(v, sel) {
  try {
    if (!v || !v.respondsToSelector_ || !v.respondsToSelector_(sel)) return null;
    var c = v.call(sel);
    if (!c) return null;
    try { c = c.resolvedColorWithTraitCollection_(v.traitCollection()); } catch (_) {}
    var solid = c.colorWithAlphaComponent_(1);
    return { c: solid, light: isLight(solid, v) };
  } catch (_) { return null; }
}

function foreground(rec) {
  var C = cls("UIColor"), mode = String(pref("color") || "Tự động");
  if (mode === "Trắng") return { c: C.whiteColor(), light: true, src: "Trắng" };
  if (mode === "Đen") return { c: C.blackColor(), light: false, src: "Đen" };
  var view = rec.view, out = null;
  try {
    if (!rec.ref || !rec.ref.v.window() || !visible(rec.ref.v)) rec.ref = findRef(view);
    if (rec.ref) out = colorFrom(rec.ref.v, rec.ref.sel);
  } catch (_) { rec.ref = null; }
  if (out) { out.src = className(rec.ref.v); return out; }
  var fb = colorFrom(view, "activeColor") || colorFrom(view, "fillColor") || colorFrom(view, "bodyColor") || colorFrom(view, "tintColor");
  if (fb) { fb.src = "self"; return fb; }
  return { c: C.whiteColor(), light: true, src: "default" };
}

function box(parent) {
  var v = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
  v.setUserInteractionEnabled_(false);
  try { v.layer().setCornerCurve_("continuous"); } catch (_) {}
  parent.addSubview_(v);
  return v;
}

function hideStock(rec) {
  var subs = iterList(rec.view.layer().sublayers());
  var hiddenNow = 0;
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i], sp = ptr(s);
    if (!sp || sp === rec.hostLayer) continue;
    try {
      if (s.isHidden()) continue;
      rec.stock[sp] = s;
      whenGone(s, "setHidden:", 0);
      s.setHidden_(true);
      hiddenNow++;
    } catch (_) {}
  }
  if (hiddenNow > 0) once("layers_" + className(rec.view), className(rec.view) + ": đã ẩn " + hiddenNow + "/" + subs.length + " lớp gốc");
}

function unapplyRec(rec) {
  if (!rec) return;
  try { if (rec.host) rec.host.removeFromSuperview(); } catch (_) {}
  for (var k in rec.stock) {
    try { rec.stock[k].setHidden_(false); } catch (_) {}
  }
  try { if (rec.view && rec.view.setNeedsLayout) rec.view.setNeedsLayout(); } catch (_) {}
}

// =========================================================
// BATTERY 26 (CHỈ VẼ KHI showPercent = FALSE)
// =========================================================
function buildBattery(view) {
  var b = view.bounds();
  try { view.setClipsToBounds_(false); } catch (_) {}
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(false);
  host.setTag_(770061);

  var body = box(host);
  body.setClipsToBounds_(true);

  var fill = box(body);

  var pin = box(host);
  try { pin.layer().setMaskedCorners_(10); } catch (_) {} // bo 2 góc phải

  var bolt = cls("UIImageView").alloc().initWithFrame_([0, 0, 1, 1]);
  var boltImg = null;
  try {
    var cfg = cls("UIImageSymbolConfiguration").configurationWithWeight_(7); // bold
    boltImg = cls("UIImage").systemImageNamed_withConfiguration_("bolt.fill", cfg);
  } catch (_) {}
  if (!boltImg) {
    try { boltImg = cls("UIImage").systemImageNamed_("bolt.fill"); } catch (_) {}
  }
  if (boltImg) bolt.setImage_(boltImg);
  bolt.setContentMode_(1); // UIViewContentModeScaleAspectFit
  host.addSubview_(bolt);

  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  return {
    view: view,
    host: host,
    hostLayer: ptr(host.layer()),
    body: body,
    fill: fill,
    pin: pin,
    bolt: bolt,
    ref: null,
    stock: {},
    key: ""
  };
}

function drawBattery(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b && b[2] > 5 && b[3] > 5)) return;
  hideStock(rec);
  if (!state || !(state.level >= 0)) return;

  var fg = foreground(rec);
  var pct = Math.round(state.level * 100);
  var key = [Math.round(b[2] * 10), Math.round(b[3] * 10), pct, state.charging, state.low, fg.light, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var C = cls("UIColor");
  var s = 1.0;
  if (b[2] < 24 || b[3] < 11) s = Math.min(b[2] / TOTAL_W, b[3] / BODY_H);

  var w = BODY_W * s, h = BODY_H * s;
  var gap = PIN_GAP * s, pw = PIN_W * s, ph = PIN_H * s;
  var totalW = w + gap + pw;
  var x = (b[2] - totalW) / 2, y = (b[3] - h) / 2;

  var borderColor = fg.c.colorWithAlphaComponent_(0.38);
  var fillColor = fg.c;
  var stateName = "thường";

  if (state.charging) {
    fillColor = C.colorWithRed_green_blue_alpha_(0.20, 0.78, 0.35, 1.0); // #34C759
    stateName = "sạc";
  } else if (state.low) {
    fillColor = C.colorWithRed_green_blue_alpha_(1.0, 0.80, 0.0, 1.0); // #FFCC00
    stateName = "tiết-kiệm";
  } else if (pct <= 20) {
    fillColor = C.colorWithRed_green_blue_alpha_(1.0, 0.23, 0.19, 1.0); // #FF3B30
    stateName = "pin-yếu";
  }

  rec.host.setFrame_(b);
  rec.body.setFrame_([x, y, w, h]);
  rec.body.layer().setCornerRadius_(BODY_RADIUS * s);
  rec.body.layer().setBorderWidth_(1.0 * s);
  rec.body.layer().setBorderColor_(borderColor.CGColor());
  rec.body.setBackgroundColor_(C.clearColor());

  rec.pin.setFrame_([x + w + gap, y + (h - ph) / 2, pw, ph]);
  rec.pin.layer().setCornerRadius_(1.33 * s);
  rec.pin.setBackgroundColor_(borderColor);

  var inset = INNER_INSET * s;
  var maxInnerW = Math.max(0, w - inset * 2);
  var innerW = Math.max(2.0 * s, maxInnerW * state.level);
  var innerH = Math.max(2.0 * s, h - inset * 2);
  rec.fill.setFrame_([inset, inset, Math.min(maxInnerW, innerW), innerH]);
  rec.fill.layer().setCornerRadius_(INNER_RADIUS * s);
  rec.fill.setBackgroundColor_(fillColor);

  if (state.charging) {
    var boltW = 10.2 * s;
    var boltH = h - 1.6 * s;
    rec.bolt.setFrame_([x + (w - boltW) / 2, y + (h - boltH) / 2, boltW, boltH]);
    // Nền sáng -> tia sét đen giống ảnh mẫu; nền tối -> tia sét trắng
    rec.bolt.setTintColor_(fg.light ? C.whiteColor() : C.blackColor());
    rec.bolt.setHidden_(false);
  } else {
    rec.bolt.setHidden_(true);
  }

  once("bat_draw_" + stateName, "Vẽ pin iOS 26: " + pct + "% (" + stateName + ") trên " + className(view));
}

function runBatteryView(view) {
  if (!enabled || busy) return;
  busy = true;
  try {
    var k = ptr(view);
    if (!k) { busy = false; return; }
    if (flag("showPercent", false)) {
      // Hiện % -> dùng icon pin gốc iOS 27, không tự vẽ
      if (batRecs[k]) {
        unapplyRec(batRecs[k]);
        delete batRecs[k];
      }
      busy = false;
      return;
    }
    if (!batRecs[k]) batRecs[k] = buildBattery(view);
    drawBattery(batRecs[k]);
  } catch (e) { once("err_bat_" + e, "LỖI vẽ pin: " + e); }
  busy = false;
}

// =========================================================
// WI-FI 26 (3 CUNG SẮC CẠNH + CHẤM TAM GIÁC ĐÁY)
// =========================================================
function makeArcPath(cx, cy, rOuter, rInner, startA, endA) {
  var BP = cls("UIBezierPath");
  var p = BP.bezierPath();
  p.addArcWithCenter_radius_startAngle_endAngle_clockwise_([cx, cy], rOuter, startA, endA, true);
  p.addArcWithCenter_radius_startAngle_endAngle_clockwise_([cx, cy], rInner, endA, startA, false);
  p.closePath();
  return p.CGPath();
}

function makeDotPath(cx, cy, rOuter, startA, endA) {
  var BP = cls("UIBezierPath");
  var p = BP.bezierPath();
  p.moveToPoint_([cx, cy]);
  p.addArcWithCenter_radius_startAngle_endAngle_clockwise_([cx, cy], rOuter, startA, endA, true);
  p.closePath();
  return p.CGPath();
}

function readWifiBars(view) {
  try {
    if (view.respondsToSelector_ && view.respondsToSelector_("numberOfActiveBars")) {
      var n = Number(view.numberOfActiveBars());
      if (!isNaN(n) && n >= 0 && n <= 3) return n;
    }
  } catch (_) {}
  return 3;
}

function buildWifi(view) {
  var b = view.bounds();
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(false);
  host.setTag_(770062);

  var ShapeCls = cls("CAShapeLayer");
  var layers = [];
  for (var i = 0; i < 3; i++) {
    var sl = ShapeCls.layer();
    sl.setContentsScale_(cls("UIScreen").mainScreen().scale());
    host.layer().addSublayer_(sl);
    layers.push(sl);
  }
  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  return {
    view: view,
    host: host,
    hostLayer: ptr(host.layer()),
    layers: layers, // [dot, midArc, outerArc]
    ref: null,
    stock: {},
    key: ""
  };
}

function drawWifi(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b && b[2] > 6 && b[3] > 6)) return;
  hideStock(rec);

  var fg = foreground(rec);
  var bars = readWifiBars(view);
  var key = [Math.round(b[2] * 10), Math.round(b[3] * 10), bars, fg.light, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  rec.host.setFrame_(b);

  var w = b[2], h = b[3];
  // Tỷ lệ chuẩn biểu tượng Wi-Fi iOS 26 (cung sắc nét góc phẳng ±45°)
  var rMax = Math.min(w * 0.62, h * 0.90);
  var cx = w / 2;
  var cy = h / 2 + rMax * 0.44;
  var startA = -Math.PI * 0.75; // -135°
  var endA = -Math.PI * 0.25;   // -45°

  var rDot = rMax * 0.28;
  var rMidIn = rMax * 0.43, rMidOut = rMax * 0.64;
  var rOutIn = rMax * 0.79, rOutOut = rMax * 1.00;

  var paths = [
    makeDotPath(cx, cy, rDot, startA, endA),
    makeArcPath(cx, cy, rMidOut, rMidIn, startA, endA),
    makeArcPath(cx, cy, rOutOut, rOutIn, startA, endA)
  ];

  var dimC = fg.c.colorWithAlphaComponent_(0.28).CGColor();
  var actC = fg.c.CGColor();

  for (var i = 0; i < 3; i++) {
    var sl = rec.layers[i];
    sl.setFrame_([0, 0, w, h]);
    sl.setPath_(paths[i]);
    sl.setFillColor_(i < bars ? actC : dimC);
  }
  once("wifi_draw", "Vẽ Wi-Fi iOS 26 sắc nét trên " + className(view) + " bounds=" + w.toFixed(1) + "x" + h.toFixed(1));
}

function runWifiView(view) {
  if (!enabled || busy) return;
  busy = true;
  try {
    var k = ptr(view);
    if (!k) { busy = false; return; }
    if (!flag("wifi26", true)) {
      if (wifiRecs[k]) {
        unapplyRec(wifiRecs[k]);
        delete wifiRecs[k];
      }
      busy = false;
      return;
    }
    if (!cls("CAShapeLayer") || !cls("UIBezierPath")) { busy = false; return; }
    if (!wifiRecs[k]) wifiRecs[k] = buildWifi(view);
    drawWifi(wifiRecs[k]);
  } catch (e) { once("err_wifi_" + e, "LỖI vẽ Wi-Fi: " + e); }
  busy = false;
}

// =========================================================
// VÒNG LẶP & KHÔI PHỤC
// =========================================================
function runAll() {
  if (!enabled) return;
  try { state = readState(); } catch (e) { once("state", "LỖI đọc pin: " + e); }

  var wantPct = flag("showPercent", false);
  var seenBat = {}, batCount = 0;
  BAT_NAMES.forEach(function (name) {
    if (!cls(name)) return;
    var list = views(name) || [];
    for (var i = 0; i < list.length; i++) {
      var k = ptr(list[i]);
      if (!k || seenBat[k]) continue;
      seenBat[k] = 1; batCount++;
      runBatteryView(list[i]);
    }
  });
  for (var bk in batRecs) {
    try {
      if (wantPct || (!seenBat[bk] && !batRecs[bk].view.window())) {
        unapplyRec(batRecs[bk]);
        delete batRecs[bk];
      }
    } catch (_) { delete batRecs[bk]; }
  }
  if (batCount !== lastBatCount) {
    lastBatCount = batCount;
    blog("Số view pin: " + batCount + (wantPct ? " (dùng pin % gốc iOS 27)" : " (vẽ pin iOS 26)"));
  }

  var wantWifi = flag("wifi26", true);
  var seenWifi = {}, wifiCount = 0;
  WIFI_NAMES.forEach(function (name) {
    if (!cls(name)) return;
    var list = views(name) || [];
    for (var i = 0; i < list.length; i++) {
      var k = ptr(list[i]);
      if (!k || seenWifi[k]) continue;
      seenWifi[k] = 1; wifiCount++;
      runWifiView(list[i]);
    }
  });
  for (var wk in wifiRecs) {
    try {
      if (!wantWifi || (!seenWifi[wk] && !wifiRecs[wk].view.window())) {
        unapplyRec(wifiRecs[wk]);
        delete wifiRecs[wk];
      }
    } catch (_) { delete wifiRecs[wk]; }
  }
  if (wifiCount !== lastWifiCount) {
    lastWifiCount = wifiCount;
    blog("Số view Wi-Fi: " + wifiCount + (wantWifi ? " (iOS 26)" : " (gốc)"));
  }
}

function restore() {
  var bn = Object.keys(batRecs).length, wn = Object.keys(wifiRecs).length;
  for (var bk in batRecs) unapplyRec(batRecs[bk]);
  for (var wk in wifiRecs) unapplyRec(wifiRecs[wk]);
  batRecs = {}; wifiRecs = {};
  lastBatCount = -1; lastWifiCount = -1;
  blog("Đã khôi phục gốc: pin=" + bn + " wifi=" + wn);
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.06, function () { runAll(); after(0.35, function () { pending = false; runAll(); }); });
}

["_UIStatusBarSignalView", "STUIStatusBarSignalView", "STUIStatusBarCellularSignalView"].forEach(function (name) {
  if (!cls(name)) return;
  try { hook(name, "setActiveColor:", function (self, orig) { orig(); schedule(); }); } catch (_) {}
});

BAT_NAMES.forEach(function (name) {
  if (!cls(name)) return;
  blog("Phát hiện lớp pin: " + name);
  ["setFillColor:", "setBodyColor:", "tintColorDidChange"].forEach(function (sel) {
    try { hook(name, sel, function (self, orig) { orig(); schedule(); }); } catch (_) {}
  });
  try {
    hook(name, "layoutSubviews", function (self, orig) {
      orig();
      if (!enabled) return;
      if (!state) { try { state = readState(); } catch (_) {} }
      runBatteryView(self);
    });
  } catch (_) {}
});

WIFI_NAMES.forEach(function (name) {
  if (!cls(name)) return;
  blog("Phát hiện lớp Wi-Fi: " + name);
  try {
    hook(name, "setActiveColor:", function (self, orig) { orig(); schedule(); });
  } catch (_) {}
  try {
    hook(name, "setNumberOfActiveBars:", function (self, orig) { orig(); schedule(); });
  } catch (_) {}
  try {
    hook(name, "layoutSubviews", function (self, orig) {
      orig();
      if (!enabled) return;
      runWifiView(self);
    });
  } catch (_) {}
});

after(0.6, runAll);
every(1.0, runAll);

onPrefs(function () {
  blog("Đổi cài đặt: showPercent=" + flag("showPercent", false) + " wifi26=" + flag("wifi26", true) + " color=" + String(pref("color") || "Tự động"));
  for (var bk in batRecs) { batRecs[bk].key = ""; batRecs[bk].ref = null; }
  for (var wk in wifiRecs) { wifiRecs[wk].key = ""; wifiRecs[wk].ref = null; }
  lastStateKey = "";
  lastBatCount = -1; lastWifiCount = -1;
  runAll();
});

onSwitch(function (s) {
  enabled = !!s;
  blog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) runAll(); else restore();
});

blog("1.5.0 sẵn sàng | showPercent=" + flag("showPercent", false) + " wifi26=" + flag("wifi26", true) + " color=" + String(pref("color") || "Tự động"));
