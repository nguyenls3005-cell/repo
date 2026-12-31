// SolariumCCFix 2.3.0 - fixes solid-white CC modules/sliders WITHOUT hiding the full-screen
// Control Center backdrop blur. Uses dark translucent glass plates behind glyphs so icons stay
// visible and never get covered by solid white. Zero config, zero log spam.
var enabled = true;
var PLATE = 770018;
var plates = {};     // material pointer -> {m, p}
var painted = {};    // view pointer -> {v, c}
var lpainted = {};   // layer pointer -> {l, c}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function isFullScreen(w, h) {
  return (w > 330 && h > 480) || h > 650;
}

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
function glassColor(alphaOverride) {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 55;
  var a = (alphaOverride !== undefined) ? alphaOverride : (Math.max(0, Math.min(100, op)) / 100);
  var mode = String(pref("tintMode") || "Dark (iOS 18)");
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

function makePlate(frame, color) {
  var p = cls("UIView").alloc().initWithFrame_(frame);
  p.setBackgroundColor_(color);
  p.setTag_(PLATE);
  p.setUserInteractionEnabled_(false);
  p.setAutoresizingMask_(18);
  p.setClipsToBounds_(true);
  try { p.layer().setMasksToBounds_(true); } catch (_) {}
  return p;
}

function handleMaterial(m, inSlider, color) {
  var sz = sizeOf(m), w = sz[0], h = sz[1];
  if (w < 36 || h < 36) return;
  // NEVER hide the full-screen Control Center background blur!
  if (isFullScreen(w, h)) return;
  var recipe = recipeOf(m);
  if (recipe.indexOf("overlay") >= 0 || recipe.indexOf("fullscreen") >= 0) return;
  var highlight = recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0;
  var bigBlock = w > 100 && h > 100;
  // Keep small active toggle highlights & slider fill white like iOS 18.
  if (highlight && !bigBlock) return;
  if (inSlider && highlight) return;

  var key = ptr(m), rec = plates[key];
  if (!rec) {
    if (m.isHidden()) return;
    var parent = m.superview();
    if (!parent) return;
    var p = makePlate(m.frame(), color);
    whenGone(p, "setHidden:", 1);
    whenGone(m, "setHidden:", 0);
    // Insert at the SAME level behind sibling icons/glyphs, never above them!
    try { parent.insertSubview_belowSubview_(p, m); }
    catch (_) { parent.insertSubview_atIndex_(p, 0); }
    rec = plates[key] = { m: m, p: p };
  }
  var r = radiusFor(w, h);
  try {
    var own = Number(m.layer().cornerRadius());
    if (own > 4 && own <= Math.min(w, h) / 2) r = own;
  } catch (_) {}
  rec.p.setFrame_(m.frame());
  rec.p.setBackgroundColor_(color);
  var pl = rec.p.layer();
  pl.setCornerRadius_(r);
  pl.setCornerCurve_(Math.abs(w - h) < 2 && w <= 100 ? "circular" : "continuous");
  pl.setMasksToBounds_(true);
  rec.p.setHidden_(false);
  m.setHidden_(true);
}

function fixLayerBg(l, cgColor, depth) {
  if (!l || depth > 4) return;
  try {
    var b = l.bounds();
    if (!b || b[2] < 36 || b[3] < 36 || isFullScreen(b[2], b[3])) return;
    var k = ptr(l);
    var bg = l.backgroundColor();
    if (lpainted[k] || isBright(bg)) {
      if (!lpainted[k]) lpainted[k] = { l: l, c: bg };
      l.setBackgroundColor_(cgColor);
    }
    var kids = l.sublayers() || [];
    for (var i = 0; i < kids.length; i++) fixLayerBg(kids[i], cgColor, depth + 1);
  } catch (_) {}
}

function walk(v, color, cgColor, inSlider, inModule, depth) {
  if (!v || depth > 14) return;
  try {
    if (v.tag() === PLATE) return;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee/.test(name)) return;
    var sz = sizeOf(v), w = sz[0], h = sz[1];
    if (name.indexOf("ccuicontentmodulecontentcontainerview") >= 0) inModule = true;
    if (name.indexOf("slider") >= 0) inSlider = true;

    // Only modify backgrounds INSIDE CC modules, never the full-screen CC overlay backdrop.
    if (inModule && !isFullScreen(w, h)) {
      if (name.indexOf("mtmaterial") >= 0) {
        handleMaterial(v, inSlider, color);
      } else if (w >= 36 && h >= 36) {
        var k = ptr(v);
        var isSliderFill = inSlider && name.indexOf("fill") >= 0;
        if (!isSliderFill && (painted[k] || isBright(v.backgroundColor()))) {
          if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
          v.setBackgroundColor_(color);
        }
        if ((w > 100 && h > 100) || (inSlider && !isSliderFill)) {
          fixLayerBg(v.layer(), cgColor, 0);
        }
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, cgColor, inSlider, inModule, depth + 1);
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
  for (var i = 0; i < roots.length; i++) {
    var rName = className(roots[i]).toLowerCase();
    var startInMod = rName.indexOf("ccuicontentmodulecontentcontainerview") >= 0;
    walk(roots[i], color, cgColor, false, startInMod, 0);
  }
}

after(0.8, apply);
every(0.5, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
