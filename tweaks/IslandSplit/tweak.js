// IslandSplit 2.0.0 - native split cutout ("i") when resting with NO black overlay UI.
// Auto-detects the real Dynamic Island state & geometry directly from SBSystemApertureContainerView.
// When any activity appears, restores stock Dynamic Island immediately. Zero config, zero log spam.
var enabled = true;
var wins = [], boxes = [], covers = [], hid = {}, cleared = {};
var scannedAt = 0, treeAt = 0;
var restW = 0, restH = 0;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function isBlack(col) {
  if (!col) return false;
  var s = String(col), n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.08 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.08 && n[1] < 0.08 && n[2] < 0.08 && n[3] > 0.5;
}

function findWindows() {
  var now = Date.now();
  if (wins.length && now - scannedAt < 30000) return;
  if (now - scannedAt < 3000) return;
  scannedAt = now;
  var seen = {}, found = [];
  var allWins = views("UIWindow") || [];
  for (var j = 0; j < allWins.length; j++) {
    try {
      var cn = className(allWins[j]);
      if (/Aperture|DynamicIsland/i.test(cn) && !seen[ptr(allWins[j])]) {
        seen[ptr(allWins[j])] = 1;
        found.push(allWins[j]);
      }
    } catch (_) {}
  }
  if (!found.length) {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) {
      try { var w = list[i].window(); if (w && !seen[ptr(w)]) { seen[ptr(w)] = 1; found.push(w); } } catch (_) {}
    }
  }
  if (found.length) wins = found;
}

function scanTree(v, inBox, depth) {
  if (!v || depth > 8) return;
  try {
    var name = className(v);
    var lower = name.toLowerCase();
    if (name === "SBSystemApertureContainerView") {
      boxes.push(v);
      inBox = true;
    }
    if (/curtain|gainmap|shadow|keyline|rim/.test(lower)) {
      covers.push(v);
      return;
    }
    if (inBox && !/imageview|label|glyph|capackage|button/.test(lower)) {
      if (isBlack(v.backgroundColor())) covers.push(v);
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) scanTree(subs[i], inBox, depth + 1);
  } catch (_) {}
}

// Auto-learn resting pill dimensions from live frames (smallest visible pill >= 90x28).
function learnResting() {
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i];
      if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
      var sz = sizeOf(b), w = sz[0], h = sz[1];
      if (w >= 90 && w <= 145 && h >= 28 && h <= 46) {
        if (!restW || w < restW) { restW = w; restH = h; }
      }
    } catch (_) {}
  }
}

function isActive() {
  learnResting();
  var baseW = restW || 125;
  var baseH = restH || 37;
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i], sz = sizeOf(b);
      if (!b.isHidden() && Number(b.alpha()) > 0.01 && (sz[0] > baseW + 10 || sz[1] > baseH + 8)) return true;
    } catch (_) {}
  }
  return false;
}

function showStock() {
  for (var k in hid) { try { hid[k].setHidden_(false); } catch (_) {} }
  for (var c in cleared) { try { cleared[c].v.setBackgroundColor_(cleared[c].c); } catch (_) {} }
  hid = {};
  cleared = {};
}

// Remove the resting black bridge so the real hardware sensor pill & camera dot show split naturally.
function showSplit() {
  for (var j = 0; j < covers.length; j++) {
    try {
      var c = covers[j];
      var name = className(c).toLowerCase();
      var k = ptr(c);
      if (/curtain|gainmap|shadow|keyline|rim/.test(name)) {
        if (!hid[k]) {
          hid[k] = c;
          whenGone(c, "setHidden:", 0);
        }
        c.setHidden_(true);
      } else {
        if (!cleared[k] && isBlack(c.backgroundColor())) {
          cleared[k] = { v: c, c: c.backgroundColor() };
        }
        if (cleared[k]) c.setBackgroundColor_(cls("UIColor").clearColor());
      }
    } catch (_) {}
  }
}

function update() {
  if (!enabled) return;
  try {
    findWindows();
    if (!wins.length) return;
    var now = Date.now();
    if (now - treeAt > 1200) {
      treeAt = now; boxes = []; covers = [];
      for (var i = 0; i < wins.length; i++) scanTree(wins[i], false, 0);
    }
    if (!boxes.length) { showStock(); return; }
    if (isActive()) showStock(); else showSplit();
  } catch (_) {}
}

after(0.8, update);
every(0.25, update);
onSwitch(function (s) { enabled = !!s; if (enabled) update(); else showStock(); });
