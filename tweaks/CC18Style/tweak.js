// CC18 Style 2.0.0 - port of dayanch96/CC18 geometry rules: corner radius ONLY.
// No clipsToBounds, no alpha, no colors; views with square corners stay untouched.
var enabled = true;
var saved = {};  // layer pointer -> {l, r}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function recipeOf(v) {
  try {
    var l = v.layer();
    if (className(l).indexOf("MTMaterial") < 0) return "";
    return String(l.recipeName() || "").toLowerCase();
  } catch (_) { return ""; }
}
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function radiusFor(w, h) {
  if (w <= 60 || h <= 60) return null;                                   // small inner buttons
  if (h >= 300 && h <= 400 && w >= 100 && w <= 200) return null;         // expanded slider
  if (Math.min(w, h) <= 100) return Math.floor(Math.min(w, h) / 2);      // 1x1, 2x1, 1x2
  var big = Number(pref("largeRadius"));
  if (String(pref("shape")) === "Original CC18 (25)") return 25;
  return isNaN(big) ? 32 : big;                                          // 2x2
}

function setRadius(v, w, h) {
  var r = radiusFor(w, h);
  if (r === null) return;
  var l = v.layer();
  var old = Number(l.cornerRadius());
  var material = recipeOf(v).indexOf("module") >= 0;
  if (!(old > 0) && !material) return;
  var key = ptr(l);
  if (!saved[key]) saved[key] = { l: l, r: old };
  if (old !== r) l.setCornerRadius_(r);
  l.setCornerCurve_(Math.abs(w - h) < 1 && w <= 100 ? "circular" : "continuous");
}

function walk(v, depth) {
  if (!v || depth > 10) return;
  try {
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|roundbutton|volume/.test(name)) return;
    var sz = sizeOf(v);
    setRadius(v, sz[0], sz[1]);
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1);
  } catch (e) { log("[CC18] " + e); }
}

function restore() {
  for (var k in saved) { try { saved[k].l.setCornerRadius_(saved[k].r); } catch (_) {} }
  saved = {};
}

function apply() {
  if (!enabled) return;
  var roots = views("CCUIContentModuleContentContainerView") || [];
  for (var i = 0; i < roots.length; i++) walk(roots[i], 0);
}

after(1.0, apply);
every(0.7, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
