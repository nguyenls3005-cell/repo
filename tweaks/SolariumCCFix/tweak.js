// SolariumCCFix 2.0.0 - replaces ONLY the broken (white) module background material.
// Buttons, toggles, glyphs and slider fills are never painted, so no square corners.
var enabled = true;
var PLATE = 770018;
var plates = {};   // material pointer -> {m, p}
var painted = {};  // plain view pointer -> {v, c}
var seen = 0, fixed = 0, logged = false;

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

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function glass() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 55;
  var a = Math.max(0, Math.min(100, op)) / 100;
  var mode = String(pref("tintMode") || "Dark (iOS 18)");
  var rgb = [0.11, 0.11, 0.12];
  if (mode === "Pure Black") rgb = [0, 0, 0];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], a);
}
function radiusFor(w, h) {
  var s = Math.min(w, h);
  return s <= 100 ? s / 2 : 32;   // circle / capsule, or large 2x2 squircle
}
function isBright(col) {
  if (!col) return false;
  var p = String(col).split(" ");
  var n = p.slice(1).map(parseFloat);
  if (String(col).indexOf("Gray") >= 0) return n[0] > 0.85 && n[1] > 0.6;
  return n.length >= 4 && n[0] > 0.85 && n[1] > 0.85 && n[2] > 0.85 && n[3] > 0.6;
}

function handleMaterial(m, inSlider, color) {
  var sz = sizeOf(m), w = sz[0], h = sz[1];
  if (w < 40 || h < 40) return;
  var recipe = recipeOf(m);
  var highlight = recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0;
  var bigBlock = w > 100 && h > 100 && h < w * 1.6;
  // highlight = active toggle or slider fill: white is correct there (iOS 18),
  // except on a big 2x2 block, which should never be solid white.
  if (highlight && !(bigBlock && !inSlider)) return;
  if (!highlight && recipe && recipe.indexOf("module") < 0) return;
  if (!recipe && inSlider) return;

  var key = ptr(m), rec = plates[key];
  if (!rec) {
    if (m.isHidden()) return;
    var parent = m.superview();
    if (!parent) return;
    var p = cls("UIView").alloc().initWithFrame_(m.frame());
    p.setTag_(PLATE);
    p.setUserInteractionEnabled_(false);
    p.setAutoresizingMask_(18);
    whenGone(p, "setHidden:", 1);
    whenGone(m, "setHidden:", 0);
    parent.insertSubview_aboveSubview_(p, m);
    rec = plates[key] = { m: m, p: p };
  }
  var r = radiusFor(w, h);
  try { var own = Number(m.layer().cornerRadius()); if (own > r) r = own; } catch (_) {}
  rec.p.setFrame_(m.frame());
  rec.p.setBackgroundColor_(color);
  rec.p.layer().setCornerRadius_(r);
  rec.p.layer().setCornerCurve_(Math.abs(w - h) < 1 && w <= 100 ? "circular" : "continuous");
  rec.p.setHidden_(false);
  m.setHidden_(true);
  fixed++;
}

function walk(v, color, inSlider, depth) {
  if (!v || depth > 12) return;
  try {
    if (v.tag() === PLATE) return;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|roundbutton|volume/.test(name)) return;
    seen++;
    if (name.indexOf("slider") >= 0) inSlider = true;
    if (name.indexOf("mtmaterial") >= 0) {
      handleMaterial(v, inSlider, color);
    } else if (!inSlider) {
      // plain rounded view painted white on a big block
      var sz = sizeOf(v);
      if (sz[0] > 100 && sz[1] > 100 && (painted[ptr(v)] || isBright(v.backgroundColor()))) {
        if (Number(v.layer().cornerRadius()) > 0) {
          if (!painted[ptr(v)]) painted[ptr(v)] = { v: v, c: v.backgroundColor() };
          v.setBackgroundColor_(color);
          fixed++;
        }
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, inSlider, depth + 1);
  } catch (e) { log("[SolariumCCFix] " + e); }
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
  var color = glass();
  seen = 0; fixed = 0;
  for (var i = 0; i < roots.length; i++) walk(roots[i], color, false, 0);
  if (!logged) { logged = true; log("[SolariumCCFix] modules=" + roots.length + " views=" + seen + " fixed=" + fixed); }
}

after(0.8, apply);
every(0.7, apply);
onPrefs(function () { logged = false; apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
