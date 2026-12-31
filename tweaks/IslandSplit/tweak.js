// IslandSplit 1.0.0 - resting island = two separate black cutouts (sensor pill + camera dot).
// When the island shows something, everything of the stock island comes back.
var enabled = true;
var SPLIT = 770022;
var wins = [], boxes = [], covers = [], shapes = {}, hid = {};
var scannedAt = 0, treeAt = 0, lastState = "";

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function num(key, def) { var n = Number(pref(key)); return isNaN(n) || n <= 0 ? def : n; }

function findWindows() {
  var now = Date.now();
  if (wins.length && now - scannedAt < 30000) return;
  if (now - scannedAt < 3000) return;
  scannedAt = now;
  var seen = {}, found = [], list = views("SBSystemApertureContainerView") || [];
  for (var i = 0; i < list.length; i++) {
    try { var w = list[i].window(); if (w && !seen[ptr(w)]) { seen[ptr(w)] = 1; found.push(w); } } catch (_) {}
  }
  if (found.length) wins = found;
}
// boxes = island bodies (their width says if something is shown); covers = the views that draw the resting black
function scanTree(v, depth) {
  if (!v || depth > 6) return;
  try {
    var name = className(v);
    if (name === "SBSystemApertureContainerView") boxes.push(v);
    if (/Curtain|GainMap/.test(name)) { covers.push(v); return; }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) scanTree(subs[i], depth + 1);
  } catch (_) {}
}
function isActive() {
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i];
      if (!b.isHidden() && Number(b.alpha()) > 0.01 && b.frame()[2] > 140) return true;
    } catch (_) {}
  }
  return false;
}
function makeShape(win) {
  var v = cls("UIView").alloc().initWithFrame_([0, 0, 37, 37]);
  v.setTag_(SPLIT);
  v.setUserInteractionEnabled_(false);
  v.setBackgroundColor_(cls("UIColor").blackColor());
  v.setHidden_(true);
  whenGone(v, "setHidden:", 1);
  win.addSubview_(v);
  v.layer().setZPosition_(10000);
  return v;
}
function place(v, x, y, w, h) {
  v.setFrame_([x, y, w, h]);
  v.layer().setCornerRadius_(h / 2);
  v.setHidden_(false);
}
function showStock() {
  for (var k in hid) { try { hid[k].setHidden_(false); } catch (_) {} }
  hid = {};
  for (var s in shapes) { try { shapes[s].pill.setHidden_(true); shapes[s].dot.setHidden_(true); } catch (_) {} }
}
function showSplit() {
  var p = num("pillWidth", 80), d = num("dotSize", 37), g = num("gap", 9), y = num("top", 14);
  var left = String(pref("cameraSide")) === "Left";
  for (var i = 0; i < wins.length; i++) {
    var win = wins[i], k = ptr(win), b = win.bounds();
    if (b[2] > b[3]) continue;   // portrait only
    var s = shapes[k] || (shapes[k] = { pill: makeShape(win), dot: makeShape(win) });
    var x = (b[2] - (p + g + d)) / 2;
    place(s.pill, left ? x + d + g : x, y, p, d);
    place(s.dot, left ? x : x + p + g, y, d, d);
  }
  for (var j = 0; j < covers.length; j++) {
    try {
      var c = covers[j];
      if (c.isHidden()) continue;   // already hidden by someone else: leave it to them
      hid[ptr(c)] = c;
      whenGone(c, "setHidden:", 0);
      c.setHidden_(true);
    } catch (_) {}
  }
}
function update() {
  if (!enabled) return;
  try {
    findWindows();
    if (!wins.length) return;
    var now = Date.now();
    if (now - treeAt > 1500) {
      treeAt = now; boxes = []; covers = [];
      for (var i = 0; i < wins.length; i++) scanTree(wins[i], 0);
    }
    if (!boxes.length) { showStock(); return; }
    var active = isActive();
    var state = (active ? "active" : "resting") + " covers=" + covers.length;
    if (state !== lastState) { lastState = state; log("[IslandSplit] " + state); }
    if (active) showStock(); else showSplit();
  } catch (e) { log("[IslandSplit] " + e); }
}
after(1.0, update);
every(0.25, update);
onPrefs(update);
onSwitch(function (s) { enabled = !!s; if (enabled) update(); else showStock(); });
