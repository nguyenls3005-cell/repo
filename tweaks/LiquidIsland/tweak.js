// LiquidIsland 2.1.0 - recolors the island's BLACK backgrounds, keeps the camera/sensor area solid black.
// Opacity is applied once (color alpha); view alpha is never changed, so content stays sharp.
var enabled = true;
var painted = {};  // view pointer -> {v, c}
var hidden = {};   // view pointer -> v
var logged = false, count = 0;
var CAP = 770021, SPLIT = 770022;
var wins = [], boxes = [], caps = {}, scannedAt = 0, boxedAt = 0;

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
    var tag = v.tag();
    if (tag === CAP || tag === SPLIT) return covered;   // our own solid black shapes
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

// views() walks every window of SpringBoard, so it only runs to find the island windows.
function findWindows() {
  var now = Date.now();
  if (wins.length && now - scannedAt < 30000) return;
  scannedAt = now;
  var seen = {}, list = views("SBSystemApertureContainerView") || [];
  var found = [];
  for (var i = 0; i < list.length; i++) {
    try { var w = list[i].window(); if (w && !seen[ptr(w)]) { seen[ptr(w)] = 1; found.push(w); } } catch (_) {}
  }
  if (found.length) wins = found;
}
function findBoxes(v, out, depth) {
  if (!v || depth > 5) return;
  if (className(v) === "SBSystemApertureContainerView") { out.push(v); return; }
  var subs = subviewsOf(v);
  for (var i = 0; i < subs.length; i++) findBoxes(subs[i], out, depth + 1);
}
function num(key, def) { var n = Number(pref(key)); return isNaN(n) || n <= 0 ? def : n; }

// true while the island shows something (it is then wider than the resting pill)
function isActive() {
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i];
      if (!b.isHidden() && Number(b.alpha()) > 0.01 && b.frame()[2] > num("capWidth", 125) + 15) return true;
    } catch (_) {}
  }
  return false;
}
// solid black pill over the camera + sensors, so screenshots look like the hardware
function updateCap() {
  if (!enabled) return;
  try {
    var now = Date.now();
    if (now - boxedAt > 1500) {
      boxedAt = now; boxes = [];
      for (var j = 0; j < wins.length; j++) findBoxes(wins[j], boxes, 0);
    }
    var on = pref("sensorCap") !== false && pref("sensorCap") !== 0;
    var active = isActive();
    var w = num("capWidth", 125), h = num("capHeight", 37), y = num("capY", 14);
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([0, 0, w, h]);
        cap.setTag_(CAP);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        win.addSubview_(cap);
        cap.layer().setZPosition_(10000);
        caps[k] = cap;
      }
      var bounds = win.bounds();
      // while resting, IslandSplit (if it is on) draws the two cutouts instead
      var split = win.viewWithTag_(SPLIT);
      var splitShown = !!split && !split.isHidden();
      cap.setFrame_([(bounds[2] - w) / 2, y, w, h]);
      cap.layer().setCornerRadius_(h / 2);
      cap.setHidden_(!on || bounds[2] > bounds[3] || (!active && splitShown));
    }
  } catch (e) { log("[LiquidIsland] cap: " + e); }
}

function restore() {
  var k;
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  for (k in caps) { try { caps[k].removeFromSuperview(); } catch (_) {} }
  painted = {}; hidden = {}; caps = {};
}

function apply() {
  if (!enabled) return;
  findWindows();
  var color = tint();
  count = 0;
  for (var i = 0; i < wins.length; i++) walk(wins[i], color, false, 0);
  updateCap();
  if (!logged && count) { logged = true; log("[LiquidIsland] scanned=" + count + " black=" + Object.keys(painted).length + " windows=" + wins.length); }
}

after(1.0, apply);
every(0.6, apply);
every(0.25, updateCap);
onPrefs(function () { logged = false; apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
