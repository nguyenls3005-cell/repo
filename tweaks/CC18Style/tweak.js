// CC18 Style 2.1.0 - clean iOS 18 Control Center geometry with proper layer clipping.
// Fixes black rectangular corner bleed on buttons, sliders, and 2x2 modules. Zero log spam.
var enabled = true;
var PLATE = 770018;
var saved = {};  // layer pointer -> {l, r, c, m}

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

function radiusFor(w, h) {
  if (w <= 56 || h <= 56) return null;                                    // small inner buttons
  if (h >= 300 && h <= 420 && w >= 90 && w <= 200) return null;           // expanded slider
  if (Math.min(w, h) <= 100) return Math.floor(Math.min(w, h) / 2);       // 1x1 circle, 1x2 / 2x1 capsule
  if (String(pref("shape")) === "Original CC18 (25)") return 25;
  var big = Number(pref("largeRadius"));
  return isNaN(big) ? 32 : big;                                           // 2x2 squircle
}

function shouldRound(v, name, recipe) {
  try { if (v.tag() === PLATE) return true; } catch (_) {}
  if (name.indexOf("ccuicontentmodulecontentcontainerview") >= 0) return true;
  if (name.indexOf("ccuiconnectivitymoduleview") >= 0) return true;
  if (name.indexOf("mtmaterial") >= 0) {
    if (recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0) return false;
    return true;
  }
  return false;
}

function setRadius(v, name, recipe, w, h) {
  var r = radiusFor(w, h);
  if (r === null) return;
  if (!shouldRound(v, name, recipe)) return;
  var l = v.layer();
  var oldR = Number(l.cornerRadius());
  var oldM = false;
  var oldC = "continuous";
  try { oldM = !!l.masksToBounds(); } catch (_) {}
  try { oldC = String(l.cornerCurve() || "continuous"); } catch (_) {}
  var key = ptr(l);
  if (!saved[key]) saved[key] = { l: l, r: oldR, c: oldC, m: oldM };

  var curve = (Math.abs(w - h) < 2 && w <= 100) ? "circular" : "continuous";
  if (oldR !== r) l.setCornerRadius_(r);
  l.setCornerCurve_(curve);
  // Clip children so no sharp black corners stick out behind rounded modules or sliders.
  l.setMasksToBounds_(true);
  try { v.setClipsToBounds_(true); } catch (_) {}
}

function walk(v, depth) {
  if (!v || depth > 10) return;
  try {
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview/.test(name)) return;
    var sz = sizeOf(v);
    var recipe = recipeOf(v);
    setRadius(v, name, recipe, sz[0], sz[1]);
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1);
  } catch (_) {}
}

function restore() {
  for (var k in saved) {
    try {
      var rec = saved[k];
      rec.l.setCornerRadius_(rec.r);
      rec.l.setCornerCurve_(rec.c);
      rec.l.setMasksToBounds_(rec.m);
    } catch (_) {}
  }
  saved = {};
}

function apply() {
  if (!enabled) return;
  var roots = views("CCUIContentModuleContentContainerView") || [];
  for (var i = 0; i < roots.length; i++) walk(roots[i], 0);
}

after(0.9, apply);
every(0.6, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
