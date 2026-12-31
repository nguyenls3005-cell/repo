// ShimaStyle 1.0.0 (jinsb port of 34306/ShimaStyle)
// Adds the signature ShimaStyle crisp rounded border ring + subtle glass tint around the
// expanded Dynamic Island (hidden while resting). Zero config needed, crash-free, no log spam.
var enabled = true;
var BORDER_TAG = 770055;
var overlays = {}; // container ptr -> {v, o}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function borderColor() {
  var op = Number(pref("borderAlpha"));
  if (isNaN(op)) op = 25;
  var a = Math.max(0, Math.min(100, op)) / 100;
  var mode = String(pref("borderStyle") || "White Glass");
  var rgb = [1, 1, 1];
  if (mode === "Cyan") rgb = [0.0, 0.9, 1.0];
  if (mode === "Gold") rgb = [1.0, 0.84, 0.3];
  if (mode === "Pink") rgb = [1.0, 0.45, 0.72];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], a);
}

function findContainers(out) {
  var allWins = views("UIWindow") || [];
  var seen = {};
  for (var i = 0; i < allWins.length; i++) {
    try {
      var w = allWins[i];
      if (!/Aperture|DynamicIsland/i.test(className(w))) continue;
      walkFind(w, out, seen, 0);
    } catch (_) {}
  }
  if (!out.length) {
    var direct = views("SBSystemApertureContainerView") || [];
    for (var j = 0; j < direct.length; j++) {
      var k = ptr(direct[j]);
      if (!seen[k]) { seen[k] = 1; out.push(direct[j]); }
    }
  }
}

function walkFind(v, out, seen, depth) {
  if (!v || depth > 7) return;
  try {
    if (className(v) === "SBSystemApertureContainerView") {
      var k = ptr(v);
      if (!seen[k]) { seen[k] = 1; out.push(v); }
      return;
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walkFind(subs[i], out, seen, depth + 1);
  } catch (_) {}
}

function updateContainer(c, bColor, bWidth, compactOn) {
  var k = ptr(c);
  var sz = sizeOf(c), w = sz[0], h = sz[1];
  var visible = !c.isHidden() && Number(c.alpha()) > 0.01 && w >= 60 && h >= 24;
  var expanded = h >= 48 || w > 145;

  var rec = overlays[k];
  if (!visible || (!expanded && !compactOn)) {
    if (rec && rec.o) { try { rec.o.setHidden_(true); } catch (_) {} }
    return;
  }

  if (!rec) {
    var ov = cls("UIView").alloc().initWithFrame_(c.bounds());
    ov.setTag_(BORDER_TAG);
    ov.setUserInteractionEnabled_(false);
    ov.setBackgroundColor_(cls("UIColor").clearColor());
    ov.setAutoresizingMask_(18);
    whenGone(ov, "setHidden:", 1);
    c.addSubview_(ov);
    try { ov.layer().setZPosition_(9000); } catch (_) {}
    rec = overlays[k] = { v: c, o: ov };
  }

  var r = 0;
  try { r = Number(c.layer().cornerRadius()); } catch (_) {}
  if (isNaN(r) || r <= 0) r = Math.min(w, h) / 2;

  var o = rec.o;
  o.setFrame_(c.bounds());
  var ol = o.layer();
  ol.setCornerRadius_(r);
  ol.setCornerCurve_("continuous");
  ol.setBorderWidth_(bWidth);
  try { ol.setBorderColor_(bColor.CGColor()); } catch (_) {}
  o.setHidden_(false);
  try { c.bringSubviewToFront_(o); } catch (_) {}
}

function restore() {
  for (var k in overlays) {
    try { overlays[k].o.removeFromSuperview(); } catch (_) {}
  }
  overlays = {};
}

function apply() {
  if (!enabled) return;
  try {
    var containers = [];
    findContainers(containers);
    if (!containers.length) return;
    var bColor = borderColor();
    var bWidth = Number(pref("borderWidth"));
    if (isNaN(bWidth) || bWidth <= 0) bWidth = 1.5;
    var compactOn = !!pref("showWhenCompact");
    for (var i = 0; i < containers.length; i++) {
      updateContainer(containers[i], bColor, bWidth, compactOn);
    }
  } catch (_) {}
}

after(0.8, apply);
every(0.25, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
