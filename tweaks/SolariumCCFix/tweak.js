// SolariumCCFix 2.1.0 - restores native iOS 18 dark glass on broken white CC modules
// when Solarium / Liquid Glass is disabled. Works automatically with zero config and no log spam.
var enabled = true;
var PLATE = 770018;
var plates = {};   // material pointer -> {m, p, isBlur}
var painted = {};  // plain view pointer -> {v, c}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function recipeOf(v) {
  try {
    if (typeof v.recipeName === "function") {
      var vr = String(v.recipeName() || "").toLowerCase();
      if (vr) return vr;
    }
  } catch (_) {}
  try {
    var l = v.layer();
    if (className(l).indexOf("MTMaterial") >= 0) {
      return String(l.recipeName() || "").toLowerCase();
    }
  } catch (_) {}
  return "";
}
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function tintMode() {
  return String(pref("tintMode") || "Dark (iOS 18)");
}

function glassColor() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 55;
  var a = Math.max(0, Math.min(100, op)) / 100;
  var mode = tintMode();
  var rgb = [0.11, 0.11, 0.12];
  if (mode === "Pure Black") rgb = [0, 0, 0];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], a);
}

function radiusFor(w, h) {
  var s = Math.min(w, h);
  return s <= 100 ? s / 2 : 32;
}

function isBright(col) {
  if (!col) return false;
  var s = String(col);
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] > 0.80 && n[1] > 0.55;
  return n.length >= 4 && n[0] > 0.80 && n[1] > 0.80 && n[2] > 0.80 && n[3] > 0.55;
}

function makePlate(frame, useBlur, color) {
  var p = null;
  var isBlur = false;
  if (useBlur) {
    try {
      // 16 = UIBlurEffectStyleSystemUltraThinMaterialDark, fallback to 2 = UIBlurEffectStyleDark
      var eff = cls("UIBlurEffect").effectWithStyle_(16);
      if (!eff) eff = cls("UIBlurEffect").effectWithStyle_(2);
      if (eff) {
        p = cls("UIVisualEffectView").alloc().initWithEffect_(eff);
        p.setFrame_(frame);
        p.setBackgroundColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0.08, 0.08, 0.10, 0.28));
        isBlur = true;
      }
    } catch (_) { p = null; isBlur = false; }
  }
  if (!p) {
    p = cls("UIView").alloc().initWithFrame_(frame);
    p.setBackgroundColor_(color);
  }
  p.setTag_(PLATE);
  p.setUserInteractionEnabled_(false);
  p.setAutoresizingMask_(18);
  p.setClipsToBounds_(true);
  try { p.layer().setMasksToBounds_(true); } catch (_) {}
  return { p: p, isBlur: isBlur };
}

function handleMaterial(m, inSlider, color, useBlur) {
  var sz = sizeOf(m), w = sz[0], h = sz[1];
  if (w < 36 || h < 36) return;
  var recipe = recipeOf(m);
  var highlight = recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0;
  var bigBlock = w > 100 && h > 100;
  // Active small toggle highlight stays white like iOS 18.
  // Big 2x2 / expanded platters (connectivity, media player, etc.) must NEVER stay solid white.
  if (highlight && !bigBlock) return;
  if (!highlight && recipe && recipe.indexOf("module") < 0 && recipe.indexOf("platter") < 0 && recipe.indexOf("base") < 0) return;

  var key = ptr(m), rec = plates[key];
  if (!rec) {
    if (m.isHidden()) return;
    var parent = m.superview();
    if (!parent) return;
    var created = makePlate(m.frame(), useBlur, color);
    whenGone(created.p, "setHidden:", 1);
    whenGone(m, "setHidden:", 0);
    parent.insertSubview_aboveSubview_(created.p, m);
    rec = plates[key] = { m: m, p: created.p, isBlur: created.isBlur };
  }
  var r = radiusFor(w, h);
  try {
    var own = Number(m.layer().cornerRadius());
    if (own > 4 && own <= Math.min(w, h) / 2) r = own;
  } catch (_) {}
  rec.p.setFrame_(m.frame());
  if (rec.isBlur && useBlur) {
    var op = Number(pref("bgOpacity"));
    if (isNaN(op)) op = 55;
    var tintAlpha = Math.max(0, Math.min(100, op)) / 100 * 0.45;
    rec.p.setBackgroundColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0.08, 0.08, 0.10, tintAlpha));
  } else {
    rec.p.setBackgroundColor_(color);
  }
  rec.p.setClipsToBounds_(true);
  var pl = rec.p.layer();
  pl.setCornerRadius_(r);
  pl.setCornerCurve_(Math.abs(w - h) < 2 && w <= 100 ? "circular" : "continuous");
  pl.setMasksToBounds_(true);
  rec.p.setHidden_(false);
  m.setHidden_(true);
}

function walk(v, color, useBlur, inSlider, depth) {
  if (!v || depth > 14) return;
  try {
    if (v.tag() === PLATE) return;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee/.test(name)) return;
    if (name.indexOf("slider") >= 0) inSlider = true;

    if (name.indexOf("mtmaterial") >= 0) {
      handleMaterial(v, inSlider, color, useBlur);
    } else {
      var sz = sizeOf(v);
      var k = ptr(v);
      var isBig = sz[0] > 100 && sz[1] > 100;
      var isSliderTrack = inSlider && sz[0] >= 40 && sz[1] >= 40 && name.indexOf("fill") < 0;
      if ((isBig || isSliderTrack) && (painted[k] || isBright(v.backgroundColor()))) {
        if (Number(v.layer().cornerRadius()) > 0 || isBig) {
          if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
          v.setBackgroundColor_(color);
        }
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, useBlur, inSlider, depth + 1);
  } catch (_) {}
}

function restore() {
  var k;
  for (k in plates) { try { plates[k].p.removeFromSuperview(); plates[k].m.setHidden_(false); } catch (_) {} }
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  plates = {}; painted = {};
}

function apply() {
  if (!enabled) return;
  var roots = views("CCUIContentModuleContentContainerView") || [];
  if (!roots.length) return;
  var color = glassColor();
  var useBlur = tintMode() === "Dark (iOS 18)";
  for (var i = 0; i < roots.length; i++) walk(roots[i], color, useBlur, false, 0);
}

after(0.8, apply);
every(0.6, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
