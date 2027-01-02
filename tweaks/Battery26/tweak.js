// Battery26 2.1.0 - viết lại: đo khung icon GỐC iOS 27 rồi vẽ icon iOS 26 khít đúng khung đó.
// - showPercent = OFF: pin kiểu iOS 26, cùng cỡ pin gốc. showPercent = ON: pin gốc iOS 27 + ép hiện %.
// - wifi26 = ON: Wi-Fi kiểu iOS 26, cùng cỡ Wi-Fi gốc. OFF: gốc.
// - batScale / wifiScale: chỉnh tay (100% = đúng cỡ gốc).
// - Không gọi setNeedsLayout trong layoutSubviews (gây vòng lặp đơ máy).
var enabled = true, busy = false, pending = false;
var state = null, said = {}, recs = {}, lastStateKey = "";
var BAT_TAG = 770061, WIFI_TAG = 770062;
var BAT_NAMES = ["_UIBatteryView", "STUIBatteryView", "_UIStaticBatteryView", "STUIStatusBarStaticBatteryView"];
var WIFI_NAMES = ["_UIStatusBarWifiSignalView", "STUIStatusBarWifiSignalView", "_UIStatusBarStaticWifiSignalView",
  "STUIStatusBarStaticWifiSignalView", "_UIStatusBarWiFiSignalView", "STUIStatusBarWiFiSignalView"];

function blog(m) { log("[Battery26] " + m); }
function once(k, m) { if (!said[k]) { said[k] = 1; blog(m); } }
function ptr(o) { try { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); } catch (_) { return ""; } }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function scaleOf(key) {
  var v = Number(pref(key));
  return v >= 70 && v <= 160 ? v / 100 : 1;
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

function frameOf(o) {
  try {
    var f = o.frame();
    if (!Array.isArray(f)) f = String(f).match(/-?\d+(\.\d+)?/g);
    return f && f.length >= 4 ? [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])] : null;
  } catch (_) { return null; }
}

// Ẩn icon gốc (nhớ lại để khôi phục)
function hideStock(rec) {
  var subs = iterList(rec.view.layer().sublayers());
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i], k = ptr(s);
    if (k === rec.hostLayer) continue;
    try {
      if (s.isHidden()) continue;
      if (!rec.stock[k]) { rec.stock[k] = s; whenGone(s, "setHidden:", 0); }
      s.setHidden_(true);
    } catch (_) {}
  }
}

// Số đo từ log máy thật:
// - Pin: bounds 28x13, icon gốc cao 15.1 (chỉ đo đủ khi có lớp tia sét) -> luôn dùng tỉ lệ đó, sạc hay không cũng một cỡ.
// - Wi-Fi: bounds 17x12.3 là hình thật; lớp 22x16 chỉ là ảnh có viền trống -> dùng bounds.
function stockRect(rec) {
  var b = rec.view.bounds();
  if (rec.kind !== "pin") return [0, 0, b[2], b[3]];
  var h = b[3] * 15.1 / 13;
  return [0, (b[3] - h) / 2, b[2], h];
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

function frameOf(o) {
  try {
    var f = o.frame();
    if (!Array.isArray(f)) f = String(f).match(/-?\d+(\.\d+)?/g);
    return f && f.length >= 4 ? [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])] : null;
  } catch (_) { return null; }
}

// Ẩn icon gốc (nhớ lại để khôi phục)
function hideStock(rec) {
  var subs = iterList(rec.view.layer().sublayers());
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i], k = ptr(s);
    if (k === rec.hostLayer) continue;
    try {
      if (s.isHidden()) continue;
      if (!rec.stock[k]) { rec.stock[k] = s; whenGone(s, "setHidden:", 0); }
      s.setHidden_(true);
    } catch (_) {}
  }
}

// Khung thật của icon gốc iOS 27 = hợp các lớp gốc; thiếu dữ liệu thì dùng bounds của view
function stockRect(rec) {
  var b = rec.view.bounds(), bw = b[2], bh = b[3];
  var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, sizes = [];
  var subs = iterList(rec.view.layer().sublayers());
  for (var i = 0; i < subs.length; i++) {
    if (!rec.stock[ptr(subs[i])]) continue;
    var f = frameOf(subs[i]);
    if (!f || f[2] < 0.5 || f[3] < 0.5 || f[2] > bw * 1.6 || f[3] > bh * 1.6) continue;
    sizes.push(Math.round(f[2]) + "x" + Math.round(f[3]));
    x0 = Math.min(x0, f[0]); y0 = Math.min(y0, f[1]);
    x1 = Math.max(x1, f[0] + f[2]); y1 = Math.max(y1, f[1] + f[3]);
  }
  var r = [x0, y0, x1 - x0, y1 - y0];
  if (!(r[2] >= bw * 0.8)) { r[0] = 0; r[2] = bw; }
  if (!(r[3] >= bh * 0.8)) { r[1] = 0; r[3] = bh; }
  once("measure_" + rec.kind + className(rec.view), "ĐO " + rec.kind + " " + className(rec.view) +
    " bounds=" + bw.toFixed(1) + "x" + bh.toFixed(1) + " khung gốc=" + r[2].toFixed(1) + "x" + r[3].toFixed(1) +
    " lớp=[" + sizes.join(",") + "]");
  return r;
}

function unapply(k) {
  var rec = recs[k];
  if (!rec) return;
  delete recs[k];
  try { rec.host.removeFromSuperview(); } catch (_) {}
  for (var s in rec.stock) { try { rec.stock[s].setHidden_(false); } catch (_) {} }
  try { rec.view.setNeedsLayout(); rec.view.setNeedsDisplay(); } catch (_) {}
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

function newRec(view, kind, tag) {
  try { view.setClipsToBounds_(false); } catch (_) {}
  var host = cls("UIView").alloc().initWithFrame_(view.bounds());
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(false);
  host.setTag_(tag);
  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  return { view: view, kind: kind, host: host, hostLayer: ptr(host.layer()), stock: {}, ref: null, key: "" };
}

// ---------------- PIN iOS 26 ----------------
// Tỷ lệ gốc: thân 25x13, khe 1.33, đầu pin 1.33x4 (tổng 27.66x13)
function buildBattery(view) {
  var rec = newRec(view, "pin", BAT_TAG);
  rec.body = box(rec.host);
  rec.body.setClipsToBounds_(true);
  rec.fill = box(rec.body);
  rec.pin = box(rec.host);
  try { rec.pin.layer().setMaskedCorners_(10); } catch (_) {}
  rec.bolt = cls("UIImageView").alloc().initWithFrame_([0, 0, 1, 1]);
  try { rec.bolt.setImage_(cls("UIImage").systemImageNamed_("bolt.fill")); } catch (_) {}
  rec.bolt.setContentMode_(1);
  rec.host.addSubview_(rec.bolt);
  return rec;
}

function drawBattery(rec) {
  var b = rec.view.bounds();
  if (!(b && b[2] > 5 && b[3] > 5)) return;
  var fg = foreground(rec);
  hideStock(rec);
  if (!state) return;
  var r = stockRect(rec), user = scaleOf("batScale");
  var W = r[2] * user, H = r[3] * user;
  var pct = Math.round(state.level * 100);
  var key = [b[2], b[3], r.join(","), user, pct, state.charging, state.low, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var C = cls("UIColor"), sx = W / 27.66, sy = H / 13;
  var w = 25 * sx, x = r[0] + (r[2] - W) / 2, y = r[1] + (r[3] - H) / 2;
  var ring = fg.c.colorWithAlphaComponent_(0.36), color = fg.c;
  if (state.charging) color = C.colorWithRed_green_blue_alpha_(0.20, 0.78, 0.35, 1);
  else if (state.low) color = C.colorWithRed_green_blue_alpha_(1.0, 0.80, 0.0, 1);
  else if (pct <= 20) color = C.colorWithRed_green_blue_alpha_(1.0, 0.23, 0.19, 1);

  rec.host.setFrame_(b);
  rec.body.setFrame_([x, y, w, H]);
  rec.body.layer().setCornerRadius_(4.33 * sy);
  rec.body.layer().setBorderWidth_(1.0 * sy);
  rec.body.layer().setBorderColor_(ring.CGColor());
  rec.pin.setFrame_([x + w + 1.33 * sx, y + (H - 4 * sy) / 2, 1.33 * sx, 4 * sy]);
  rec.pin.layer().setCornerRadius_(1.33 * sy);
  rec.pin.setBackgroundColor_(ring);

  var in_ = 2.0 * sy, maxW = w - in_ * 2;
  rec.fill.setFrame_([in_, in_, Math.max(2 * sy, maxW * state.level), H - in_ * 2]);
  rec.fill.layer().setCornerRadius_(2.55 * sy);
  rec.fill.setBackgroundColor_(color);

  rec.bolt.setHidden_(!state.charging);
  if (state.charging) {
    var bw = 10.2 * sy, bh = H - 1.6 * sy;
    rec.bolt.setFrame_([x + (w - bw) / 2, y + (H - bh) / 2, bw, bh]);
    rec.bolt.setTintColor_(fg.light ? C.whiteColor() : C.blackColor());
  }
}

// ---------------- WI-FI iOS 26 ----------------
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
  var rec = newRec(view, "wifi", WIFI_TAG);
  var scale = 3;
  try { scale = Number(cls("UIScreen").mainScreen().scale()) || 3; } catch (_) {}
  rec.layers = [0, 1, 2].map(function () {
    var l = cls("CAShapeLayer").layer();
    try { l.setContentsScale_(scale); } catch (_) {}
    rec.host.layer().addSublayer_(l);
    return l;
  });
  return rec;
}

function drawWifi(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b && b[2] > 6 && b[3] > 6)) return;
  var fg = foreground(rec);
  hideStock(rec);
  var r = stockRect(rec), user = scaleOf("wifiScale"), bars = readWifiBars(view);
  var key = [b[2], b[3], r.join(","), user, bars, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  // Quạt ±45°: rộng = 1.414R, cao = R
  var R = Math.min(r[2] / 1.414, r[3]) * user;
  var cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2 + R / 2;
  function from(d) { return -Math.PI * (90 + d) / 180; }
  function to(d) { return -Math.PI * (90 - d) / 180; }
  var shapes = [
    makeDotPath(cx, cy, R * 0.338, from(40), to(40)),
    makeArcPath(cx, cy, R * 0.672, R * 0.467, from(43), to(43)),
    makeArcPath(cx, cy, R, R * 0.807, from(45), to(45))
  ];
  rec.host.setFrame_(b);
  var on = fg.c.CGColor(), off = fg.c.colorWithAlphaComponent_(0.28).CGColor();
  for (var i = 0; i < 3; i++) {
    rec.layers[i].setFrame_([0, 0, b[2], b[3]]);
    rec.layers[i].setPath_(shapes[i]);
    rec.layers[i].setFillColor_(i < bars ? on : off);
  }
}

// ---------------- VÒNG LẶP ----------------
function run(view, kind) {
  if (!enabled || busy) return;
  busy = true;
  try {
    var k = ptr(view);
    var want = kind === "pin" ? !flag("showPercent", false) : flag("wifi26", true);
    if (!want) unapply(k);
    else {
      if (!recs[k]) recs[k] = kind === "pin" ? buildBattery(view) : buildWifi(view);
      if (kind === "pin") drawBattery(recs[k]); else drawWifi(recs[k]);
    }
  } catch (e) { once("err_" + kind + e, "LỖI vẽ " + kind + ": " + e); }
  busy = false;
}

function runAll() {
  if (!enabled) return;
  try { state = readState(); } catch (e) { once("state", "LỖI đọc pin: " + e); }
  var wantPct = flag("showPercent", false), seen = {}, bats = [];
  function each(names, fn) {
    names.forEach(function (n) {
      if (!cls(n)) return;
      (views(n) || []).forEach(function (v) {
        var k = ptr(v);
        if (!seen[k]) { seen[k] = 1; fn(v); }
      });
    });
  }
  each(BAT_NAMES, function (v) { bats.push(v); run(v, "pin"); if (wantPct) forcePercent(v); });
  if (!wantPct) releasePercent();
  each(WIFI_NAMES, function (v) { run(v, "wifi"); });
  if (flag("wifi26", true)) {
    discoverWifiNearBatteries(bats).forEach(function (v) {
      var k = ptr(v);
      if (!seen[k]) { seen[k] = 1; run(v, "wifi"); }
    });
  }
  for (var key in recs) {
    try {
      var off = recs[key].kind === "pin" ? wantPct : !flag("wifi26", true);
      if (off || (!seen[key] && !recs[key].view.window())) unapply(key);
    } catch (_) { delete recs[key]; }
  }
}

function restore() { for (var k in recs) unapply(k); }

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
      run(self, "pin");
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
      run(self, "wifi");
    });
  } catch (_) {}
});

after(0.6, runAll);
every(1.0, runAll);
onPrefs(function () {
  for (var k in recs) { recs[k].key = ""; recs[k].ref = null; }
  runAll();
});
onSwitch(function (s) {
  enabled = !!s;
  if (enabled) runAll(); else { releasePercent(); restore(); }
});
blog("2.1.0 sẵn sàng");
