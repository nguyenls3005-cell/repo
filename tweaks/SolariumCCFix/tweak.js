// SolariumCCFix 2.2.0 - fixes broken bright-white Control Center modules, sliders, buttons,
// and expanded platters when Solarium is disabled. Scans live CC windows directly (UIWindow
// matching /ControlCenter|CCUI/) so it works reliably on iOS 26/27. Zero config, zero log spam.
var enabled = true;
var PLATE = 770018;
var plates = {};     // material pointer -> {m, p, isBlur}
var painted = {};    // view pointer -> {v, c}
var lpainted = {};   // layer pointer -> {l, c}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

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

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function tintMode() { return String(pref("tintMode") || "Dark (iOS 18)"); }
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
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] > 0.78 && n[1] > 0.45;
  return n.length >= 4 && n[0] > 0.78 && n[1] > 0.78 && n[2] > 0.78 && n[3] > 0.45;
}

function makePlate(frame, useBlur, color) {
  var p = null, isBlur = false;
  if (useBlur) {
    try {
      var eff = cls("UIBlurEffect").effectWithStyle_(16) || cls("UIBlurEffect").effectWithStyle_(2);
      if (eff) {
        p = cls("UIVisualEffectView").alloc().initWithEffect_(eff);
        p.setFrame_(frame);
        p.setBackgroundColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0.08, 0.08, 0.10, 0.30));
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
  // Leave small active toggle highlights white; fix big 2x2 / expanded platters and slider tracks.
  if (highlight && !bigBlock && !inSlider) return;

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
    rec.p.setBackgroundColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0.08, 0.08, 0.10, Math.max(0, Math.min(100, op)) / 100 * 0.45));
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

function fixLayerBg(l, cgColor, depth) {
  if (!l || depth > 5) return;
  try {
    var k = ptr(l);
    var bg = l.backgroundColor();
    if (lpainted[k] || isBright(bg)) {
      var b = l.bounds();
      if (b && b[2] >= 36 && b[3] >= 36) {
        if (!lpainted[k]) lpainted[k] = { l: l, c: bg };
        l.setBackgroundColor_(cgColor);
      }
    }
    var kids = l.sublayers() || [];
    for (var i = 0; i < kids.length; i++) fixLayerBg(kids[i], cgColor, depth + 1);
  } catch (_) {}
}

function walk(v, color, cgColor, useBlur, inSlider, depth) {
  if (!v || depth > 16) return;
  try {
    if (v.tag() === PLATE) return;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee/.test(name)) return;
    if (name.indexOf("slider") >= 0) inSlider = true;

    var sz = sizeOf(v), w = sz[0], h = sz[1];
    if (name.indexOf("mtmaterial") >= 0) {
      handleMaterial(v, inSlider, color, useBlur);
    } else if (w >= 36 && h >= 36) {
      var k = ptr(v);
      var isModule = w >= 40 && h >= 40 && (w > 100 || h > 100 || Math.abs(w - h) < 4);
      if (isModule && (painted[k] || isBright(v.backgroundColor()))) {
        // Don't paint small active toggle circle unless it's a big module or inside a slider track.
        var r = 0;
        try { r = Number(v.layer().cornerRadius()); } catch (_) {}
        if (w > 100 && h > 100 || inSlider || r >= 12) {
          if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
          v.setBackgroundColor_(color);
        }
      }
      if ((w > 100 && h > 100) || inSlider) {
        fixLayerBg(v.layer(), cgColor, 0);
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, cgColor, useBlur, inSlider, depth + 1);
  } catch (_) {}
}

function ccRoots() {
  var out = [];
  var all = views("UIWindow") || [];
  for (var i = 0; i < all.length; i++) {
    try {
      var w = all[i];
      if (!/ControlCenter|CCUI/i.test(className(w))) continue;
      if (w.isHidden() || Number(w.alpha()) < 0.01) continue;
      out.push(w);
    } catch (_) {}
  }
  if (!out.length) {
    var mods = views("CCUIContentModuleContentContainerView") || [];
    for (var j = 0; j < mods.length; j++) out.push(mods[j]);
  }
  return out;
}

function restore() {
  var k;
  for (k in plates) { try { plates[k].p.removeFromSuperview(); plates[k].m.setHidden_(false); } catch (_) {} }
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  for (k in lpainted) { try { lpainted[k].l.setBackgroundColor_(lpainted[k].c); } catch (_) {} }
  plates = {}; painted = {}; lpainted = {};
}

function apply() {
  if (!enabled) return;
  var roots = ccRoots();
  if (!roots.length) return;
  var color = glassColor();
  var cgColor = null;
  try { cgColor = color.CGColor(); } catch (_) {}
  var useBlur = tintMode() === "Dark (iOS 18)";
  for (var i = 0; i < roots.length; i++) walk(roots[i], color, cgColor, useBlur, false, 0);
}

after(0.8, apply);
every(0.5, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
