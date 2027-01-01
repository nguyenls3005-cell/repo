// LiquidIsland 12.0.0 - port của com.huudung.liquiddynamicisland 0.1.0-20 (DAN9).
// Logic lấy từ LiquidDynamicIsland.dylib: kính gắn vào view sẵn có của đảo bằng -[UIView _setGlassEffect:].
var enabled = true, busy = false;
var GRAD = "LDIGradientLayer";
var prefsNow = {}, effect = null, effectFor = null;
var ivarCache = {}, touched = {}, said = {};

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function once(key, msg) { if (!said[key]) { said[key] = 1; log("[LiquidIsland] " + msg); } }
function unit(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  var n = Number(v);
  return isNaN(n) ? def : Math.max(0, Math.min(1, n));
}
function readPrefs() {
  prefsNow = {
    t: unit("Transparency", 0.98),
    idle: unit("GradientIdle", 0.03),
    compact: unit("GradientCompact", 0.08),
    expanded: unit("GradientExpanded", 0.06)
  };
}
// Chỉ gọi valueForKey: khi ivar có thật, để không ném NSUnknownKeyException.
function ivar(obj, name) {
  if (!obj) return null;
  var c = className(obj), k = c + "." + name;
  if (!(k in ivarCache)) {
    ivarCache[k] = new RegExp("\\b" + name + "\\b").test(String(obj._ivarDescription()));
    log("[LiquidIsland] " + k + (ivarCache[k] ? " : có" : " : KHÔNG CÓ"));
  }
  return ivarCache[k] ? obj.valueForKey_(name) : null;
}
function glass() {
  if (effect && effectFor === prefsNow.t) return effect;
  var G = cls("UIGlassEffect");
  if (!G) { once("noglass", "máy không có UIGlassEffect"); return null; }
  var e = G.effectWithStyle_(1); // Clear
  e.setInteractive_(false);
  var tint = 1 - prefsNow.t;
  e.setTintColor_(tint > 0.001 ? cls("UIColor").colorWithWhite_alpha_(0, tint) : null);
  effect = e; effectFor = prefsNow.t;
  return e;
}
function setGlass(v, e) {
  if (!v.respondsToSelector_("_setGlassEffect:")) { once("nosel", "view không nhận _setGlassEffect: " + className(v)); return; }
  v.call("_setGlassEffect:", e);
}
function gradientOf(layer) {
  var subs = layer.sublayers() || [];
  for (var i = 0; i < subs.length; i++) if (String(subs[i].name()) === GRAD) return subs[i];
  return null;
}
function removeGradient(v) {
  var g = gradientOf(v.layer());
  if (g) g.removeFromSuperlayer();
}
function applyGradient(v, rec) {
  var layer = v.layer(), g = gradientOf(layer);
  if (!g) {
    var C = cls("UIColor");
    g = cls("CAGradientLayer").layer();
    g.setName_(GRAD);
    g.setColors_([C.blackColor().CGColor(), C.colorWithWhite_alpha_(0, 0.9).CGColor(), C.clearColor().CGColor()]);
    g.setStartPoint_([0.5, 0]);
    g.setEndPoint_([0.5, 1]);
    layer.addSublayer_(g);
    whenGone(g, "setHidden:", 1);
    rec.key = "";
  }
  var b = v.bounds(), w = b[2], h = b[3], radius = Number(layer.cornerRadius());
  var stop = w <= 140 ? prefsNow.idle : (h < 50 ? prefsNow.compact : prefsNow.expanded);
  var key = [w, h, radius, stop].join("|");
  if (rec.key !== key) {
    rec.key = key;
    if (h > 0) g.setLocations_([0, stop, Math.min(1, stop + 0.5)]);
    g.setFrame_(b);
    g.setCornerRadius_(radius);
    try { g.setCornerCurve_(layer.cornerCurve()); } catch (_) {}
  }
  v.setClipsToBounds_(true);
}
// Nhớ trạng thái gốc của view trước khi đụng vào, để tắt tweak là trả lại đúng.
function record(v) {
  var k = ptr(v);
  if (!touched[k]) touched[k] = { v: v, bg: v.backgroundColor(), hidden: !!v.isHidden(), clips: !!v.clipsToBounds(), alpha: Number(v.alpha()), key: "" };
  return touched[k];
}
function dress(v, e) {
  var rec = record(v);
  v.setBackgroundColor_(null);
  setGlass(v, e);
  applyGradient(v, rec);
  return rec;
}
function applyContainer(c) {
  var e = glass();
  if (!e) return;
  // 1) nền đen của đảo: có kính; ẩn khi đảo rộng hơn 140pt (giống bản gốc)
  var fill = ivar(c, "_blobEnablingBlackFillView");
  if (fill) {
    var r = dress(fill, e);
    if (!r.watch) { r.watch = 1; whenGone(fill, "setHidden:", 0); }
    var wide = c.bounds()[2] > 140;
    if (!!fill.isHidden() !== wide) fill.setHidden_(wide);
  }
  // 2) lớp gain map: tắt 2 view sáng bên trong, đặt kính lên chính nó (KHÔNG ẩn)
  var gain = ivar(c, "_gainMapView");
  if (gain) {
    ["_gainMapView", "_clonedGainMapSubstituteView"].forEach(function (name) {
      var sub = ivar(gain, name);
      if (!sub) return;
      var s = record(sub);
      if (!s.watch) { s.watch = 1; s.alphaOnly = 1; whenGone(sub, "setAlpha:", 1); }
      if (Number(sub.alpha()) > 0) sub.setAlpha_(0);
    });
    dress(gain, e);
  }
}
function run(c) {
  if (!enabled || busy) return;
  busy = true;
  try { applyContainer(c); } catch (err) { once("err" + err, String(err)); }
  busy = false;
}
function runAll() {
  var list = views("SBSystemApertureContainerView") || [];
  for (var i = 0; i < list.length; i++) run(list[i]);
}
function restore() {
  for (var k in touched) {
    var r = touched[k];
    try {
      if (r.alphaOnly) { r.v.setAlpha_(r.alpha); continue; }
      setGlass(r.v, null);
      removeGradient(r.v);
      r.v.setBackgroundColor_(r.bg);
      r.v.setHidden_(r.hidden);
      r.v.setClipsToBounds_(r.clips);
    } catch (_) {}
  }
  touched = {};
}

readPrefs();
hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) { orig(); run(self); });
hook("SBSystemApertureContainerView", "didMoveToWindow", function (self, orig) { orig(); if (self.window()) run(self); });
after(0.5, runAll);
every(1.0, runAll);
onPrefs(function () {
  readPrefs(); effect = null;
  for (var k in touched) touched[k].key = "";
  runAll();
});
onSwitch(function (s) { enabled = !!s; if (enabled) runAll(); else restore(); });
log("[LiquidIsland] 12.0.0 ready");
