// Battery26 1.1.0 - vẽ lại pin kiểu iOS 26 đè lên icon pin phẳng của iOS 27.
var enabled = true, busy = false;
var NAMES = ["_UIBatteryView", "STUIBatteryView", "_UIStaticBatteryView"];
var recs = {}, state = null, said = {}, told = {}, pending = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function once(key, msg) { if (!said[key]) { said[key] = 1; log("[Battery26] " + msg); } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function readState() {
  var d = cls("UIDevice").currentDevice();
  if (!d.isBatteryMonitoringEnabled()) d.setBatteryMonitoringEnabled_(true);
  var level = -1, ac = false;
  try { // trong SpringBoard: % chính xác từng 1%
    var ui = cls("SBUIController").sharedInstance();
    level = Number(ui.batteryCapacityAsPercentage()) / 100;
    ac = !!ui.isOnAC();
  } catch (e) { once("sbui", "không đọc được SBUIController, dùng UIDevice: " + e); }
  if (!(level > 0 && level <= 1)) level = Number(d.batteryLevel());
  var st = Number(d.batteryState());
  var low = false;
  try { low = !!cls("NSProcessInfo").processInfo().isLowPowerModeEnabled(); } catch (_) {}
  return { level: level, charging: ac || st === 2 || st === 3, low: low };
}
function isLight(color, view) {
  try { color = color.resolvedColorWithTraitCollection_(view.traitCollection()); } catch (_) {}
  var s = String(color), n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return isNaN(n[0]) ? true : n[0] > 0.5;
  if (n.length < 3 || isNaN(n[2])) return true;
  return 0.299 * n[0] + 0.587 * n[1] + 0.114 * n[2] > 0.5;
}
// Màu lấy theo thứ đang hiện trên cùng status bar: cột sóng/Wi-Fi, rồi tới đồng hồ.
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
  if (mode === "Trắng") return { c: C.whiteColor(), light: true };
  if (mode === "Đen") return { c: C.blackColor(), light: false };
  var view = rec.view, out = null;
  try {
    if (!rec.ref || !rec.ref.v.window() || !visible(rec.ref.v)) rec.ref = findRef(view);
    if (rec.ref) out = colorFrom(rec.ref.v, rec.ref.sel);
  } catch (_) { rec.ref = null; }
  return out || colorFrom(view, "fillColor") || colorFrom(view, "bodyColor") || colorFrom(view, "tintColor")
    || { c: C.whiteColor(), light: true };
}
function box(parent) {
  var v = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
  v.setUserInteractionEnabled_(false);
  v.layer().setCornerCurve_("continuous");
  parent.addSubview_(v);
  return v;
}
function build(view) {
  var host = cls("UIView").alloc().initWithFrame_(view.bounds());
  host.setUserInteractionEnabled_(false);
  host.setTag_(770061);
  var group = box(host);
  group.layer().setAllowsGroupOpacity_(true);
  group.setAlpha_(0.999); // buộc vẽ thành nhóm, để phép khoét chỉ tác động bên trong icon
  var body = box(group);
  body.setClipsToBounds_(true);
  var fill = box(body);
  var pin = box(host);
  pin.layer().setMaskedCorners_(10); // chỉ bo 2 góc bên phải
  var label = cls("UILabel").alloc().initWithFrame_([0, 0, 1, 1]);
  label.setTextAlignment_(1);
  group.addSubview_(label);
  var bolt = cls("UIImageView").alloc().initWithFrame_([0, 0, 1, 1]);
  bolt.setImage_(cls("UIImage").systemImageNamed_("bolt.fill"));
  bolt.setContentMode_(1);
  group.addSubview_(bolt);
  whenGone(host, "setHidden:", 1);
  view.addSubview_(host);
  return { view: view, host: host, hostLayer: ptr(host.layer()), group: group, ref: null, body: body, fill: fill, pin: pin, label: label, bolt: bolt, stock: {}, key: "" };
}
function hideStock(rec) {
  var subs = rec.view.layer().sublayers() || [];
  if (!said.layers) once("layers", className(rec.view) + " có " + subs.length + " lớp");
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i];
    if (ptr(s) === rec.hostLayer || s.isHidden()) continue;
    rec.stock[ptr(s)] = s;
    whenGone(s, "setHidden:", 0);
    s.setHidden_(true);
  }
}
function draw(rec) {
  var view = rec.view, b = view.bounds();
  if (!(b[2] > 5 && b[3] > 5)) return;
  hideStock(rec);
  if (!state || !(state.level >= 0)) return;
  var fg = foreground(rec), percent = flag("showPercent", true);
  var pct = Math.round(state.level * 100);
  var key = [b[2], b[3], pct, state.charging, state.low, percent, String(fg.c)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var C = cls("UIColor"), Font = cls("UIFont");
  var s = Math.min(1, b[2] / 27.3, b[3] / 13); // kích thước iOS 26: thân 25x13 + đầu pin
  var x = (b[2] - 27.3 * s) / 2, y = (b[3] - 13 * s) / 2, w = 25 * s, h = 13 * s;
  var tone = state.charging ? C.systemGreenColor()
    : state.low ? C.systemYellowColor()
    : pct <= 20 ? C.systemRedColor() : null;
  var ink = tone && state.level > 0.5
    ? (state.low && !state.charging ? C.blackColor() : C.whiteColor())
    : (fg.light ? C.blackColor() : C.whiteColor());
  var dim = fg.c.colorWithAlphaComponent_(0.4);

  rec.host.setFrame_(b);
  rec.group.setFrame_([0, 0, b[2], b[3]]);
  // "destOut": số và tia sét thành lỗ thủng trên thân pin nên luôn đọc được, dù pin trắng hay đen
  var cut = percent ? "destOut" : null;
  rec.label.layer().setCompositingFilter_(cut);
  rec.bolt.layer().setCompositingFilter_(cut);
  rec.body.setFrame_([x, y, w, h]);
  rec.body.layer().setCornerRadius_(4.2 * s);
  rec.pin.setFrame_([x + w + 1 * s, y + h / 2 - 2.15 * s, 1.35 * s, 4.3 * s]);
  rec.pin.layer().setCornerRadius_(1.2 * s);
  rec.pin.setBackgroundColor_(percent && pct >= 100 ? (tone || fg.c) : dim);

  if (percent) { // thân đặc, số nằm trong pin
    rec.body.layer().setBorderWidth_(0);
    rec.body.setBackgroundColor_(dim);
    rec.fill.setFrame_([0, 0, w * state.level, h]);
    rec.fill.layer().setCornerRadius_(0);
    var boltW = state.charging ? 5.5 * s : 0;
    rec.label.setFrame_([x, y, w - boltW, h]);
    rec.label.setFont_(Font.boldSystemFontOfSize_((pct >= 100 ? (state.charging ? 8.8 : 10.2) : 11) * s));
    rec.label.setText_(String(pct));
    rec.label.setTextColor_(ink);
    rec.bolt.setFrame_([x + w - boltW - 1.2 * s, y + 2.5 * s, 5.5 * s, 8 * s]);
    rec.bolt.setTintColor_(ink);
  } else { // khung viền + ruột pin
    rec.body.layer().setBorderWidth_(1 * s);
    rec.body.layer().setBorderColor_(dim.CGColor());
    rec.body.setBackgroundColor_(C.clearColor());
    rec.fill.setFrame_([2 * s, 2 * s, Math.max(1.5 * s, (w - 4 * s) * state.level), h - 4 * s]);
    rec.fill.layer().setCornerRadius_(2.2 * s);
    rec.bolt.setFrame_([x + w / 2 - 5 * s, y + 1 * s, 10 * s, 11 * s]);
    rec.bolt.setTintColor_(fg.c);
  }
  rec.fill.setBackgroundColor_(tone || fg.c);
  rec.label.setHidden_(!percent);
  rec.bolt.setHidden_(!state.charging);
}
function run(view) {
  if (!enabled || busy) return;
  busy = true;
  try {
    var k = ptr(view);
    if (!recs[k]) recs[k] = build(view);
    draw(recs[k]);
  } catch (e) { once("err" + e, String(e)); }
  busy = false;
}
function runAll() {
  if (!enabled) return;
  try { state = readState(); } catch (e) { once("state", String(e)); }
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
  // bỏ các view đã bị hệ thống gỡ, tránh giữ mãi trong bộ nhớ
  for (var key in recs) {
    try { if (!seen[key] && !recs[key].view.window()) { unapply(recs[key]); delete recs[key]; } } catch (_) { delete recs[key]; }
  }
  if (count) once("found", "đã thấy " + count + " view pin, mức " + Math.round(state.level * 100) + "%");
}
function unapply(rec) {
  try { rec.host.removeFromSuperview(); } catch (_) {}
  for (var k in rec.stock) { try { rec.stock[k].setHidden_(false); } catch (_) {} }
  try { rec.view.setNeedsLayout(); } catch (_) {}
}
function restore() {
  for (var k in recs) unapply(recs[k]);
  recs = {};
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { runAll(); after(0.35, function () { pending = false; runAll(); }); });
}
// Đổi màu status bar -> vẽ lại ngay, không chờ hẹn giờ.
["_UIStatusBarSignalView", "STUIStatusBarSignalView"].forEach(function (name) {
  if (!cls(name)) return;
  try { hook(name, "setActiveColor:", function (self, orig) { orig(); schedule(); }); } catch (_) {}
});
NAMES.forEach(function (name) {
  if (!cls(name)) return;
  log("[Battery26] có lớp " + name);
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
after(8.0, function () { if (enabled && !said.found) log("[Battery26] KHÔNG THẤY view pin - gửi log này kèm CCDump để bổ sung tên lớp"); });
every(0.5, runAll);
onPrefs(function () { for (var k in recs) recs[k].key = ""; runAll(); });
onSwitch(function (s) { enabled = !!s; if (enabled) runAll(); else restore(); });
log("[Battery26] 1.1.0 ready");
