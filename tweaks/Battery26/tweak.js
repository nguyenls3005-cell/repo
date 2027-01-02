// Battery26 1.7.0 - Icon pin & Wi-Fi chuẩn iOS 26 (màu tự động), an toàn & ổn định trên SpringBoard.
// - showPercent = OFF: vẽ icon pin iOS 26 native (UIView/CALayer) với 3 trạng thái:
//   1) Thường: viền mỏng mờ + khe hở + lõi đặc theo màu status bar (đỏ nếu <= 20%)
//   2) Sạc: viền mỏng mờ + khe hở + lõi xanh lá #34C759 + tia sét bolt.fill
//   3) Tiết kiệm pin: viền mỏng mờ + khe hở + lõi vàng #FFCC00
// - showPercent = ON: dùng icon pin gốc iOS 27 và ép hiện % kể cả khi Cài đặt > Pin đang tắt %.
//   Không bao giờ gọi setNeedsLayout trong layoutSubviews (gây vòng lặp làm đơ máy).
// - wifi26 = ON: tự tìm view Wi-Fi (cả class cũ lẫn quét sibling cạnh icon pin trên iOS 27) và vẽ icon Wi-Fi góc cạnh iOS 26.
// - Màu icon: luôn khóa ở Tự động (đã ẩn nút chọn màu).
var enabled = true, busy = false;
var BAT_NAMES = ["_UIBatteryView", "STUIBatteryView", "_UIStaticBatteryView", "STUIStatusBarStaticBatteryView"];
var WIFI_NAMES = [
  "_UIStatusBarWifiSignalView",
  "STUIStatusBarWifiSignalView",
  "_UIStatusBarStaticWifiSignalView",
  "STUIStatusBarStaticWifiSignalView",
  "_UIStatusBarWiFiSignalView",
  "STUIStatusBarWiFiSignalView"
];
var BAT_TAG = 770061, WIFI_TAG = 770062;
var batRecs = {}, wifiRecs = {};
var state = null, said = {}, pending = false, lastStateKey = "", lastBatCount = -1, lastWifiCount = -1;

// Tỷ lệ gốc iOS 26 (25.0 x 13.0pt, gap 1.33pt, đầu pin 1.33 x 4.0pt, tổng 27.66 x 13.0pt)
var BODY_W = 25.0, BODY_H = 13.0, PIN_GAP = 1.33, PIN_W = 1.33, PIN_H = 4.0;
var TOTAL_W = BODY_W + PIN_GAP + PIN_W;
var BODY_RADIUS = 4.33;
var INNER_INSET = 2.0;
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
    var sbCls = cls("SBUIController");
    var ui = sbCls ? sbCls.sharedInstance() : null;
    if (ui) {
      var p = Number(ui.batteryCapacityAsPercentage());
      if (p >= 0 && p <= 100) {
        level = p / 100;
        ac = !!ui.isOnAC();
        src = "SBUIController";
      }
    }
  } catch (e) { once("sbui", "Không đọc được SBUIController, dùng UIDevice: " + e); }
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
      for (var i = 0; i < queue.length && i < 120; i++) {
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

// Màu icon luôn khóa ở chế độ Tự động theo status bar
function foreground(rec) {
  var C = cls("UIColor");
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

function isOurTag(v, tag) {
  try { return v && Number(v.tag()) === tag; } catch (_) { return false; }
}

function hideStock(rec) {
  var view = rec.view;
  var hiddenNow = 0;
  var subs = iterList(view.layer().sublayers());
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i], sp = ptr(s);
    if (!sp || sp === rec.hostLayer) continue;
    try {
      if (s.isHidden()) continue;
      if (!rec.stock[sp]) { rec.stock[sp] = s; whenGone(s, "setHidden:", 0); }
      s.setHidden_(true);
      hiddenNow++;
    } catch (_) {}
  }
  var subviews = iterList(view.subviews());
  for (var j = 0; j < subviews.length; j++) {
    var sv = subviews[j], svp = ptr(sv);
    if (!svp || svp === rec.hostPtr || isOurTag(sv, BAT_TAG) || isOurTag(sv, WIFI_TAG)) continue;
    try {
      if (sv.isHidden()) continue;
      if (!rec.stockViews[svp]) { rec.stockViews[svp] = sv; whenGone(sv, "setHidden:", 0); }
      sv.setHidden_(true);
      hiddenNow++;
    } catch (_) {}
  }
  if (hiddenNow > 0) {
    once("layers_" + className(view), className(view) + ": đã ẩn " + hiddenNow + " lớp/view gốc");
  }
}

function unapplyRec(rec) {
  if (!rec) return;
  try { if (rec.host) rec.host.removeFromSuperview(); } catch (_) {}
  for (var k in rec.stock) {
    try { rec.stock[k].setHidden_(false); } catch (_) {}
  }
  for (var vk in rec.stockViews) {
    try { rec.stockViews[vk].setHidden_(false); } catch (_) {}
  }
  try {
    if (rec.view && rec.view.setNeedsLayout) rec.view.setNeedsLayout();
    if (rec.view && rec.view.setNeedsDisplay) rec.view.setNeedsDisplay();
  } catch (_) {}
}

// =========================================================
// ÉP HIỆN % TRÊN ICON PIN GỐC
// =========================================================
var sysPct = {}, forcing = false;

function wantPercent() { return enabled && flag("showPercent", false); }

// Chỉ gọi từ timer / đổi cài đặt, KHÔNG gọi từ layoutSubviews
function forcePercent(view) {
  try {
    if (!view.respondsToSelector_("setShowsPercentage:")) {
      once("nopct_" + className(view), className(view) + " không có setShowsPercentage:");
      return;
    }
    var now = !!Number(view.showsPercentage());
    var k = ptr(view);
    if (!sysPct[k]) sysPct[k] = { view: view, v: now };
    if (!sysPct[k].gone) {
      sysPct[k].gone = true;
      whenGone(view, "setShowsPercentage:", sysPct[k].v ? 1 : 0);
    }
    if (now) return;
    forcing = true;
    view.setShowsPercentage_(true);
  } catch (e) { once("pct_" + e, "LỖI ép %: " + e); }
  forcing = false;
}

// Trả lại đúng giá trị hệ thống đang muốn
function releasePercent() {
  var old = sysPct;
  sysPct = {};
  for (var k in old) {
    try { old[k].view.setShowsPercentage_(old[k].v); } catch (_) {}
  }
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
  host.setTag_(BAT_TAG);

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
    hostPtr: ptr(host),
    hostLayer: ptr(host.layer()),
    body: body,
    fill: fill,
    pin: pin,
    bolt: bolt,
    ref: null,
    stock: {},
    stockViews: {},
    key: ""
  };
}

function drawBattery(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b && b[2] > 5 && b[3] > 5)) return;
  var fg = foreground(rec);
  hideStock(rec);
  if (!state || !(state.level >= 0)) return;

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

  var borderColor = fg.c.colorWithAlphaComponent_(0.36);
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
      // Hiện % -> bỏ icon tự vẽ, trả lại icon gốc (chỉ một lần)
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
// WI-FI 26 (3 CUNG PHẲNG ±45° SẮC CẠNH + CHẤM TAM GIÁC ĐÁY)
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

function isWifiCandidate(v) {
  if (!v) return false;
  var name = className(v);
  if (/wi-?fi/i.test(name)) return true;
  if (/Cellular|Battery/i.test(name)) return false;
  try {
    if (/SignalView/i.test(name) && v.respondsToSelector_ && v.respondsToSelector_("maximumNumberOfBars")) {
      if (Number(v.maximumNumberOfBars()) === 3) return true;
    }
  } catch (_) {}
  try {
    var acc = "";
    if (v.accessibilityLabel) acc = String(v.accessibilityLabel() || "");
    if (/wi-?fi/i.test(acc)) {
      var kids = iterList(v.subviews()).filter(function (c) { return !isOurTag(c, WIFI_TAG); });
      return kids.length === 0;
    }
  } catch (_) {}
  return false;
}

// Quét dự phòng các sibling cạnh icon pin để bắt Wi-Fi kể cả khi iOS 27 đổi tên class
function discoverWifiNearBatteries(batViews) {
  var found = [];
  var seen = {};
  for (var bi = 0; bi < batViews.length; bi++) {
    var bv = batViews[bi];
    try {
      var p = bv.superview();
      for (var up = 0; p && up < 5; up++, p = p.superview()) {
        var queue = [p];
        for (var i = 0; i < queue.length && i < 160; i++) {
          var v = queue[i];
          var vp = ptr(v);
          if (!vp || seen[vp]) continue;
          seen[vp] = 1;
          if (!isOurTag(v, BAT_TAG) && !isOurTag(v, WIFI_TAG) && isWifiCandidate(v)) {
            found.push(v);
          }
          var subs = iterList(v.subviews());
          for (var k = 0; k < subs.length; k++) queue.push(subs[k]);
        }
      }
    } catch (_) {}
  }
  return found;
}

function buildWifi(view) {
  var b = view.bounds();
  try { view.setClipsToBounds_(false); } catch (_) {}
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(false);
  host.setTag_(WIFI_TAG);

  var scale = 3.0;
  try { scale = Number(cls("UIScreen").mainScreen().scale()) || 3.0; } catch (_) {}
  try { host.layer().setContentsScale_(scale); } catch (_) {}

  var ShapeCls = cls("CAShapeLayer");
  var layers = [];
  for (var i = 0; i < 3; i++) {
    var sl = ShapeCls.layer();
    try { sl.setContentsScale_(scale); } catch (_) {}
    try { sl.setFillRule_("non-zero"); } catch (_) {}
    host.layer().addSublayer_(sl);
    layers.push(sl);
  }
  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  return {
    view: view,
    host: host,
    hostPtr: ptr(host),
    hostLayer: ptr(host.layer()),
    layers: layers, // [dot, midArc, outerArc]
    ref: null,
    stock: {},
    stockViews: {},
    key: ""
  };
}

function drawWifi(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b && b[2] > 6 && b[3] > 6)) return;
  // Đọc màu status bar TRƯỚC khi ẩn lớp gốc
  var fg = foreground(rec);
  hideStock(rec);

  var bars = readWifiBars(view);
  var key = [Math.round(b[2] * 10), Math.round(b[3] * 10), bars, fg.light, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  rec.host.setFrame_(b);

  var w = b[2], h = b[3];
  // Tỷ lệ chuẩn iOS 26 (cung sắc nét phẳng góc ±45°, tổng góc 90°, căn giữa theo chiều dọc)
  var rMax = Math.min(w / 1.414, h * 0.98);
  var cx = w / 2;
  var cy = (h + rMax) / 2;
  // Góc mở và bán kính đo từ ảnh mẫu iOS 26: cung ngoài ±45°, cung giữa ±43°, đáy ±40°
  function from(deg) { return -Math.PI * (90 + deg) / 180; }
  function to(deg) { return -Math.PI * (90 - deg) / 180; }

  var paths = [
    makeDotPath(cx, cy, rMax * 0.338, from(40), to(40)),
    makeArcPath(cx, cy, rMax * 0.672, rMax * 0.467, from(43), to(43)),
    makeArcPath(cx, cy, rMax * 1.000, rMax * 0.807, from(45), to(45))
  ];

  var dimC = fg.c.colorWithAlphaComponent_(0.28).CGColor();
  var actC = fg.c.CGColor();

  for (var i = 0; i < 3; i++) {
    var sl = rec.layers[i];
    sl.setFrame_([0, 0, w, h]);
    sl.setPath_(paths[i]);
    sl.setFillColor_(i < bars ? actC : dimC);
  }
  once("wifi_draw_" + className(view), "Vẽ Wi-Fi iOS 26 trên " + className(view) + " bounds=" + w.toFixed(1) + "x" + h.toFixed(1) + " bars=" + bars);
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
    if (!cls("CAShapeLayer") || !cls("UIBezierPath")) {
      once("no_shape", "Không tìm thấy CAShapeLayer/UIBezierPath");
      busy = false;
      return;
    }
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
  var seenBat = {}, batCount = 0, batViews = [];
  BAT_NAMES.forEach(function (name) {
    if (!cls(name)) return;
    var list = views(name) || [];
    for (var i = 0; i < list.length; i++) {
      var k = ptr(list[i]);
      if (!k || seenBat[k]) continue;
      seenBat[k] = 1; batCount++;
      batViews.push(list[i]);
      runBatteryView(list[i]);
      if (wantPct) forcePercent(list[i]);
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
  if (!wantPct) releasePercent();
  if (batCount !== lastBatCount) {
    lastBatCount = batCount;
    blog("Số view pin: " + batCount + (wantPct ? " (hiện % gốc iOS 27)" : " (vẽ pin iOS 26)"));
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
  // Quét dự phòng cạnh icon pin nếu không thấy hoặc thấy thiếu
  if (wantWifi && batViews.length > 0) {
    var near = discoverWifiNearBatteries(batViews);
    for (var ni = 0; ni < near.length; ni++) {
      var nk = ptr(near[ni]);
      if (!nk || seenWifi[nk]) continue;
      seenWifi[nk] = 1; wifiCount++;
      once("wifi_found_" + className(near[ni]), "Tìm thấy Wi-Fi cạnh pin: " + className(near[ni]));
      runWifiView(near[ni]);
    }
  }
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
    hook(name, "setShowsPercentage:", function (self, orig, v) {
      if (!forcing) {
        var k = ptr(self);
        if (wantPercent()) {
          if (!sysPct[k]) sysPct[k] = { view: self, v: !!Number(v) };
          else sysPct[k].v = !!Number(v);
        }
      }
      orig(wantPercent() ? true : v);
    });
  } catch (_) {}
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
  try { hook(name, "setActiveColor:", function (self, orig) { orig(); schedule(); }); } catch (_) {}
  try { hook(name, "setNumberOfActiveBars:", function (self, orig) { orig(); schedule(); }); } catch (_) {}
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
  blog("Đổi cài đặt: showPercent=" + flag("showPercent", false) + " wifi26=" + flag("wifi26", true) + " color=Tự động");
  for (var bk in batRecs) { batRecs[bk].key = ""; batRecs[bk].ref = null; }
  for (var wk in wifiRecs) { wifiRecs[wk].key = ""; wifiRecs[wk].ref = null; }
  lastStateKey = "";
  lastBatCount = -1; lastWifiCount = -1;
  runAll();
});

onSwitch(function (s) {
  enabled = !!s;
  blog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) runAll(); else { releasePercent(); restore(); }
});

blog("1.7.0 sẵn sàng | showPercent=" + flag("showPercent", false) + " wifi26=" + flag("wifi26", true) + " color=Tự động");
