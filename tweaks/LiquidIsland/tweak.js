// LiquidIsland 2.0.0 - recolors the island's BLACK backgrounds only.
// Opacity is applied once (color alpha); view alpha is never changed, so content stays sharp.
var enabled = true;
var painted = {};  // view pointer -> {v, c}
var hidden = {};   // view pointer -> v
var logged = false, count = 0;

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
function opacity() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 25;
  return Math.max(0, Math.min(100, op)) / 100;
}
function tint() {
  var mode = String(pref("tintMode") || "Black");
  var rgb = [0, 0, 0];
  if (mode === "White") rgb = [1, 1, 1];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], opacity());
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col), n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n[0] < 0.08 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.08 && n[1] < 0.08 && n[2] < 0.08 && n[3] > 0.5;
}
function hide(v, on) {
  var k = ptr(v);
  if (on) { if (!hidden[k]) { whenGone(v, "setHidden:", 0); hidden[k] = v; } v.setHidden_(true); }
  else if (hidden[k]) { v.setHidden_(false); delete hidden[k]; }
}

// covered = an ancestor already carries the tint, so deeper black layers become clear
// (otherwise two 25% layers stack into ~44%).
function walk(v, color, covered, depth) {
  if (!v || depth > 14 || count > 500) return covered;
  try {
    count++;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|button/.test(name)) return covered;
    if (name.indexOf("gainmap") >= 0) { hide(v, opacity() < 0.99); return covered; }
    if (/shadow|keyline/.test(name)) { hide(v, !!pref("hideShadow")); return covered; }

    var k = ptr(v);
    if (painted[k] || isBlack(v.backgroundColor())) {
      if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
      v.setBackgroundColor_(covered ? cls("UIColor").clearColor() : color);
      covered = true;
    }
    var subs = subviewsOf(v), sibling = {};
    for (var i = 0; i < subs.length; i++) {
      var key = sizeOf(subs[i]).join("x");
      if (walk(subs[i], color, covered || !!sibling[key], depth + 1)) sibling[key] = true;
    }
  } catch (e) { log("[LiquidIsland] " + e); }
  return covered;
}

function restore() {
  var k;
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  painted = {}; hidden = {};
}

function apply() {
  if (!enabled) return;
  var color = tint(), roots = {}, i, t;
  var targets = ["SBSystemApertureContainerView", "SBSystemApertureCurtainView", "_SBGainMapView", "SAUIElementView"];
  for (t = 0; t < targets.length; t++) {
    var list = views(targets[t]) || [];
    for (i = 0; i < list.length; i++) {
      try {
        // prefer the whole aperture window: the black backdrop sits beside the content views
        var w = list[i].window();
        var root = (w && className(w).indexOf("Aperture") >= 0) ? w : list[i];
        roots[ptr(root)] = root;
      } catch (_) {}
    }
  }
  count = 0;
  for (var k in roots) walk(roots[k], color, false, 0);
  if (!logged && count) { logged = true; log("[LiquidIsland] scanned=" + count + " black=" + Object.keys(painted).length); }
}

after(1.0, apply);
every(0.5, apply);
onPrefs(function () { logged = false; apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
