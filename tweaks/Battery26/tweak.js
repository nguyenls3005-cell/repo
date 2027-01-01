// Battery26 1.3.0 - Icon pin chuẩn 100% iOS 26 (lớn đầy đặn, bo góc continuous chuẩn, viền sắc nét, tia sét sạc đen/trắng đúng nền, tùy chỉnh kích thước %).
var enabled = true, busy = false;
var NAMES = ["_UIBatteryView", "STUIBatteryView", "_UIStaticBatteryView", "STUIStatusBarStaticBatteryView"];
var recs = {}, state = null, said = {}, pending = false, lastStateKey = "", lastViewCount = -1;

// Tỷ lệ chuẩn iOS 26 trên màn hình ~402x874 (lớn hơn bản 1.2.1 để ngang tầm icon Wi-Fi/sóng)
var BASE_BODY_W = 28.0, BASE_BODY_H = 14.2, BASE_GAP = 1.2, BASE_PIN_W = 1.75, BASE_PIN_H = 5.0;
var BASE_TOTAL_W = BASE_BODY_W + BASE_GAP + BASE_PIN_W; // 30.95pt

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function blog(msg) { log("[Battery26] " + msg); }
function once(key, msg) { if (!said[key]) { said[key] = 1; blog(msg); } }

function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}

function getScalePref() {
  var raw = Number(pref("scale"));
  if (!(raw >= 80 && raw <= 150)) return 1.08;
  return raw / 100;
}

function readState() {
  var d = cls("UIDevice").currentDevice();
  if (!d.isBatteryMonitoringEnabled()) d.setBatteryMonitoringEnabled_(true);
  var level = -1, ac = false, src = "UIDevice";
  try {
    var ui = cls("SBUIController").sharedInstance();
    var p = Number(ui.batteryCapacityAsPercentage());
    if (p >= 0 && p <= 100) {
      level = p / 100;
      ac = !!ui.isOnAC();
      src = "SBUIController";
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
    level: Math.max(0, Math.min(1, level)),
    charging: ac || st === 2 || st === 3,
    low: low,
    batteryState: st,
    ac: ac,
    src: src
  };
  var sk = Math.round(out.level * 100) + "|" + out.charging + "|" + out.low + "|" + st;
  if (sk !== lastStateKey) {
    lastStateKey = sk;
    blog("Trạng thái pin: " + Math.round(out.level * 100) + "% sạc=" + out.charging + " tiếtKiệm=" + out.low + " ac=" + out.ac + " state=" + st + " nguồn=" + src);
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

function visible(v) { return !v.isHidden() && Number(v.alpha()) > 0.01; }

function findRef(view) {
  var p = view.superview();
  for (var up = 0; p && up < 3; up++, p = p.superview()) {
    var queue = [p], text = null;
    for (var i = 0; i < queue.length && i < 60; i++) {
      var v = queue[i], name = className(v);
      if (/BatteryView/.test(name) || !visible(v)) continue;
      if (/SignalView/.test(name)) return { v: v, sel: "activeColor" };
      if (/StringView/.test(name) && !text) text = { v: v, sel: "textColor" };
      var subs = v.subviews() || [];
      for (var k = 0; k < subs.length; k++) queue.push(subs[k]);
    }
    if (text) return text;
  }
  return null;
}

function colorFrom(v, sel) {
  try {
    if (!v.respondsToSelector_(sel)) return null;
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
  var fb = colorFrom(view, "fillColor") || colorFrom(view, "bodyColor") || colorFrom(view, "tintColor");
  if (fb) { fb.src = "battery"; return fb; }
  return { c: C.whiteColor(), light: true, src: "default" };
}

function box(parent) {
  var v = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
  v.setUserInteractionEnabled_(false);
  v.layer().setCornerCurve_("continuous");
  parent.addSubview_(v);
  return v;
}

function fontOf(size, weight) {
  var Font = cls("UIFont");
  try {
    if (Font.respondsToSelector_("monospacedDigitSystemFontOfSize:weight:")) {
      return Font.monospacedDigitSystemFontOfSize_weight_(size, weight);
    }
  } catch (_) {}
  try {
    if (Font.respondsToSelector_("systemFontOfSize:weight:")) {
      return Font.systemFontOfSize_weight_(size, weight);
    }
  } catch (_) {}
  return Font.boldSystemFontOfSize_(size);
}

function build(view) {
  var b = view.bounds();
  try { view.setClipsToBounds_(false); } catch (_) {}
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(false);
  host.setTag_(770061);
  var group = box(host);
  group.setClipsToBounds_(false);
  group.layer().setAllowsGroupOpacity_(true);
  group.setAlpha_(0.999);
  var body = box(group);
  body.setClipsToBounds_(true);
  var fill = box(body);
  var pin = box(host);
  pin.layer().setMaskedCorners_(10); // bo góc phải trên + phải dưới
  var label = cls("UILabel").alloc().initWithFrame_([0, 0, 1, 1]);
  label.setTextAlignment_(1);
  label.setAdjustsFontSizeToFitWidth_(true);
  try { label.setMinimumScaleFactor_(0.72); } catch (_) {}
  group.addSubview_(label);
  var bolt = cls("UIImageView").alloc().initWithFrame_([0, 0, 1, 1]);
  var boltImg = null;
  try {
    var cfg = cls("UIImageSymbolConfiguration").configurationWithWeight_(7); // bold
    boltImg = cls("UIImage").systemImageNamed_withConfiguration_("bolt.fill", cfg);
  } catch (_) {}
  if (!boltImg) boltImg = cls("UIImage").systemImageNamed_("bolt.fill");
  bolt.setImage_(boltImg);
  bolt.setContentMode_(1);
  group.addSubview_(bolt);
  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  blog("Tạo icon pin mới trên " + className(view) + " bounds=" + Math.round(b[2] * 10) / 10 + "x" + Math.round(b[3] * 10) / 10);
  return { view: view, host: host, hostLayer: ptr(host.layer()), group: group, ref: null, body: body, fill: fill, pin: pin, label: label, bolt: bolt, stock: {}, key: "" };
}

function hideStock(rec) {
  var subs = rec.view.layer().sublayers() || [];
  var hiddenNow = 0;
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i];
    if (ptr(s) === rec.hostLayer || s.isHidden()) continue;
    rec.stock[ptr(s)] = s;
    whenGone(s, "setHidden:", 0);
    s.setHidden_(true);
    hiddenNow++;
  }
  if (hiddenNow > 0) once("layers_" + className(rec.view), className(rec.view) + ": đã ẩn " + hiddenNow + "/" + subs.length + " lớp pin gốc");
}

function draw(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b[2] > 5 && b[3] > 5)) return;
  hideStock(rec);
  if (!state || !(state.level >= 0)) return;
  var fg = foreground(rec), percent = flag("showPercent", true), userScale = getScalePref();
  var pct = Math.round(state.level * 100);
  var key = [Math.round(b[2] * 10), Math.round(b[3] * 10), pct, state.charging, state.low, percent, Math.round(userScale * 100), String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var C = cls("UIColor");
  // Chuẩn kích thước lớn của iOS 26 (áp dụng trực tiếp userScale, không ép nhỏ theo khung iOS 27 cũ)
  var s = userScale;
  if (b[2] < 22 || b[3] < 10) s = Math.min(b[2] / BASE_TOTAL_W, b[3] / BASE_BODY_H);

  var w = BASE_BODY_W * s, h = BASE_BODY_H * s;
  var gap = BASE_GAP * s, pw = BASE_PIN_W * s, ph = BASE_PIN_H * s;
  var totalW = w + gap + pw;
  var x = (b[2] - totalW) / 2, y = (b[3] - h) / 2;

  var tone = state.charging ? C.colorWithRed_green_blue_alpha_(0.19, 0.80, 0.35, 1.0) // xanh iOS 26
    : state.low ? C.systemYellowColor()
    : pct <= 20 ? C.systemRedColor() : null;
  var toneName = state.charging ? "xanh-sạc" : (state.low ? "vàng-tiết-kiệm" : (pct <= 20 ? "đỏ-yếu" : "theo-status-bar"));

  var ink = (tone && state.level > 0.45)
    ? (state.low && !state.charging ? C.blackColor() : C.whiteColor())
    : (fg.light ? C.blackColor() : C.whiteColor());
  var dim = fg.c.colorWithAlphaComponent_(0.38);

  rec.host.setFrame_(b);
  rec.group.setFrame_([0, 0, b[2], b[3]]);

  var cut = percent ? "destOut" : null;
  rec.label.layer().setCompositingFilter_(cut);
  rec.bolt.layer().setCompositingFilter_(cut);

  rec.body.setFrame_([x, y, w, h]);
  rec.body.layer().setCornerRadius_(h * 0.35); // bo góc mềm chuẩn iOS 26
  rec.pin.setFrame_([x + w + gap, y + (h - ph) / 2, pw, ph]);
  rec.pin.layer().setCornerRadius_(1.45 * s);
  rec.pin.setBackgroundColor_(percent && pct >= 99 ? (tone || fg.c) : dim);

  var boltColorName = "-";
  if (percent) {
    rec.body.layer().setBorderWidth_(0);
    rec.body.setBackgroundColor_(dim);
    var fillW = Math.max(0, w * state.level);
    rec.fill.setFrame_([0, 0, fillW, h]);
    rec.fill.layer().setCornerRadius_(0);

    var boltW = state.charging ? 6.4 * s : 0;
    var padR = state.charging ? 1.2 * s : 0;
    var lblX = x + (state.charging ? 0.8 * s : 0);
    var lblW = w - boltW - padR - (state.charging ? 0.4 * s : 0);
    var fontSize = (pct >= 100 ? (state.charging ? 8.8 : 9.8) : (state.charging ? 10.0 : 10.9)) * s;

    rec.label.setFrame_([lblX, y - 0.1 * s, lblW, h]);
    rec.label.setFont_(fontOf(fontSize, 0.56));
    rec.label.setText_(String(pct));
    rec.label.setTextColor_(ink);

    rec.bolt.setFrame_([x + w - boltW - padR, y + 2.2 * s, boltW, h - 4.4 * s]);
    rec.bolt.setTintColor_(ink);
    boltColorName = "destOut";
  } else {
    rec.body.layer().setBorderWidth_(1.32 * s);
    rec.body.layer().setBorderColor_(fg.c.colorWithAlphaComponent_(0.40).CGColor());
    rec.body.setBackgroundColor_(C.clearColor());
    var inset = 2.0 * s;
    var innerW = Math.max(2.0 * s, (w - inset * 2) * state.level);
    rec.fill.setFrame_([inset, inset, innerW, h - inset * 2]);
    rec.fill.layer().setCornerRadius_(h * 0.21);

    rec.bolt.setFrame_([x + (w - 11.2 * s) / 2, y + 0.7 * s, 11.2 * s, h - 1.4 * s]);
    // Nền sáng + pin chưa qua giữa -> tia sét đen; nền tối hoặc pin đã phủ xanh qua giữa -> tia sét trắng
    var boltWhite = fg.light || (state.level > 0.55 && tone && !(state.low && !state.charging));
    rec.bolt.setTintColor_(boltWhite ? C.whiteColor() : C.blackColor());
    boltColorName = boltWhite ? "trắng" : "đen";
  }

  rec.fill.setBackgroundColor_(tone || fg.c);
  rec.label.setHidden_(!percent);
  rec.bolt.setHidden_(!state.charging);

  blog("Vẽ " + className(view) + " pct=" + pct + "% màu=" + toneName + " bolt=" + boltColorName + " fgSrc=" + fg.src + " show%=" + percent + " scale=" + Math.round(s * 100) + "% body=" + w.toFixed(1) + "x" + h.toFixed(1) + " bounds=" + b[2].toFixed(1) + "x" + b[3].toFixed(1));
}

function run(view) {
  if (!enabled || busy) return;
  busy = true;
  try {
    var k = ptr(view);
    if (!recs[k]) recs[k] = build(view);
    draw(recs[k]);
  } catch (e) { once("err" + e, "LỖI vẽ: " + e); }
  busy = false;
}

function runAll() {
  if (!enabled) return;
  try { state = readState(); } catch (e) { once("state", "LỖI đọc pin: " + e); }
  var seen = {}, count = 0;
  NAMES.forEach(function (name) {
    if (!cls(name)) return;
    var list = views(name) || [];
    for (var i = 0; i < list.length; i++) {
      var k = ptr(list[i]);
      if (seen[k]) continue;
      seen[k] = 1; count++;
      run(list[i]);
    }
  });
  for (var key in recs) {
    try { if (!seen[key] && !recs[key].view.window()) { unapply(recs[key]); delete recs[key]; } } catch (_) { delete recs[key]; }
  }
  if (count !== lastViewCount) {
    lastViewCount = count;
    blog("Số view pin đang quản lý: " + count);
  }
}

function unapply(rec) {
  try { rec.host.removeFromSuperview(); } catch (_) {}
  for (var k in rec.stock) { try { rec.stock[k].setHidden_(false); } catch (_) {} }
  try { rec.view.setNeedsLayout(); } catch (_) {}
}

function restore() {
  var n = Object.keys(recs).length;
  for (var k in recs) unapply(recs[k]);
  recs = {};
  lastViewCount = -1;
  blog("Đã khôi phục " + n + " view pin gốc");
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { runAll(); after(0.35, function () { pending = false; runAll(); }); });
}

["_UIStatusBarSignalView", "STUIStatusBarSignalView"].forEach(function (name) {
  if (!cls(name)) return;
  try {
    hook(name, "setActiveColor:", function (self, orig) { orig(); schedule(); });
    blog("Hook màu status bar: " + name);
  } catch (e) { blog("Lỗi hook " + name + ": " + e); }
});

NAMES.forEach(function (name) {
  if (!cls(name)) return;
  blog("Phát hiện lớp pin: " + name);
  ["setFillColor:", "setBodyColor:", "tintColorDidChange"].forEach(function (sel) {
    try { hook(name, sel, function (self, orig) { orig(); schedule(); }); } catch (_) {}
  });
  hook(name, "layoutSubviews", function (self, orig) {
    orig();
    if (!state && enabled) { try { state = readState(); } catch (_) {} }
    run(self);
  });
});

after(0.5, runAll);
after(8.0, function () { if (enabled && lastViewCount <= 0) blog("KHÔNG TÌM THẤY view pin - hãy gửi log này kèm CCDump để bổ sung tên lớp"); });
every(0.5, runAll);
onPrefs(function () {
  blog("Đổi cài đặt: showPercent=" + flag("showPercent", true) + " scale=" + Math.round(getScalePref() * 100) + "% color=" + String(pref("color") || "Tự động"));
  for (var k in recs) recs[k].key = "";
  lastStateKey = "";
  runAll();
});
onSwitch(function (s) {
  enabled = !!s;
  blog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) runAll(); else restore();
});
blog("1.3.0 sẵn sàng | showPercent=" + flag("showPercent", true) + " scale=" + Math.round(getScalePref() * 100) + "% color=" + String(pref("color") || "Tự động"));
