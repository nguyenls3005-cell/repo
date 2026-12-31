// CC18 Style 2.3.0 - clean iOS 18 Control Center module geometry with proper clipping.
// Never rounds or clips the full-screen CC background blur. Zero config, zero log spam.
var enabled = true;
var PLATE = 770018;
var saved = {};  // layer pointer -> {l, r, c, m}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function isFullScreen(w, h) { return (w > 330 && h > 480) || h > 650; }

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

function radiusFor(w, h) {
  if (w <= 56 || h <= 56 || isFullScreen(w, h)) return null;
  if (h >= 300 && h <= 420 && w >= 90 && w <= 200) return null;
  if (Math.min(w, h) <= 100) return Math.floor(Math.min(w, h) / 2);
  if (String(pref("shape")) === "Original CC18 (25)") return 25;
  var big = Number(pref("largeRadius"));
  return isNaN(big) ? 32 : big;
}

function shouldRound(v, name, recipe) {
  try { if (v.tag() === PLATE) return true; } catch (_) {}
  if (/ccuicontentmodule|ccuiconnectivity|ccuibaseslider|ccuiroundbutton|mtmaterial/.test(name)) {
    if (recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0 || recipe.indexOf("overlay") >= 0) return false;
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
  var oldM = false, oldC = "continuous";
  try { oldM = !!l.masksToBounds(); } catch (_) {}
  try { oldC = String(l.cornerCurve() || "continuous"); } catch (_) {}
  var key = ptr(l);
  if (!saved[key]) saved[key] = { l: l, r: oldR, c: oldC, m: oldM };

  var curve = (Math.abs(w - h) < 2 && w <= 100) ? "circular" : "continuous";
  if (oldR !== r) l.setCornerRadius_(r);
  l.setCornerCurve_(curve);
  l.setMasksToBounds_(true);
  try { v.setClipsToBounds_(true); } catch (_) {}
}

function walk(v, depth) {
  if (!v || depth > 14) return;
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
  var roots = ccRoots();
  for (var i = 0; i < roots.length; i++) walk(roots[i], 0);
}

after(0.8, apply);
every(0.5, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
