// LiquidIsland 2.7.0 - zero-flicker fix:
// 1. Removes the aggressive every(0.5s) full-tree repaint loop that caused jitter & flashing.
// 2. Caches the last applied color key per container and skips redundant backgroundColor writes
//    inside layoutSubviews so SpringBoard animations stay silky smooth.
// 3. Disables sensorCap by default (hardware cutout is already black on screen); when enabled
//    for screenshots, freezes resting pill geometry cleanly instead of drifting during spring bounces.
// 4. Yields cleanly whenever ShimaStyle (tag 770054) is visible inside the container.
var enabled = true;
var painted = {};    // view ptr -> {v, c}
var lpainted = {};   // layer ptr -> {l, c}
var hidden = {};     // view ptr -> v
var appliedKey = {}; // container ptr -> tintKey
var CAP = 770021, SPLIT = 770022, SHIMA_BG = 770054;
var wins = [], caps = {}, scannedAt = 0;
var lockedRect = null; // frozen resting pill rect {w, h, y}
var cachedTintKey = "", cachedColor = null, cachedCG = null, cachedClear = null, cachedClearCG = null;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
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
function ensureColors() {
  var mode = String(pref("tintMode") || "Black");
  var custom = String(pref("customColor") || "");
  var op = opacity();
  var key = [mode, custom, op.toFixed(2)].join("|");
  if (key === cachedTintKey && cachedColor && cachedClear) return key;
  cachedTintKey = key;
  var rgb = [0, 0, 0];
  if (mode === "White") rgb = [1, 1, 1];
  if (mode === "Custom") rgb = parseHex(custom) || rgb;
  cachedColor = cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], op);
  try { cachedCG = cachedColor.CGColor(); } catch (_) { cachedCG = null; }
  cachedClear = cls("UIColor").clearColor();
  try { cachedClearCG = cachedClear.CGColor(); } catch (_) { cachedClearCG = null; }
  return key;
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (s.indexOf("labelColor") >= 0) return false;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.14 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.14 && n[1] < 0.14 && n[2] < 0.14 && n[3] > 0.5;
}
function hide(v, on) {
  var k = ptr(v);
  if (on) {
    if (!hidden[k]) { whenGone(v, "setHidden:", 0); hidden[k] = v; }
    try { if (!v.isHidden()) v.setHidden_(true); } catch (_) {}
  } else if (hidden[k]) {
    try { v.setHidden_(false); } catch (_) {}
    delete hidden[k];
  }
}
function saveAndSetBg(v, col, cgColor) {
  var k = ptr(v);
  if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
  v.setBackgroundColor_(col);
  if (cgColor) {
    try {
      var l = v.layer();
      var lk = ptr(l);
      if (!lpainted[lk]) lpainted[lk] = { l: l, c: l.backgroundColor() };
      l.setBackgroundColor_(cgColor);
    } catch (_) {}
  }
}
function hasShimaBg(container) {
  try {
    var b = container.viewWithTag_(SHIMA_BG);
    return !!b && !b.isHidden();
  } catch (_) { return false; }
}

function clearNestedBlack(v, depth, state) {
  if (!v || depth > 8 || state.count > 120) return;
  try {
    var tag = v.tag();
    if (tag === CAP || tag === SPLIT || tag === SHIMA_BG) return;
    state.count++;
    var lower = className(v).toLowerCase();
    if (lower.indexOf("gainmap") >= 0) { hide(v, opacity() < 0.99); return; }
    if (/shadow|keyline/.test(lower)) { hide(v, !!pref("hideShadow")); return; }
    if (!/imageview|artwork/.test(lower)) {
      if (isBlack(v.backgroundColor())) {
        saveAndSetBg(v, cachedClear, cachedClearCG);
      } else {
        try {
          var l = v.layer();
          if (l && isBlack(l.backgroundColor())) {
            var lk = ptr(l);
            if (!lpainted[lk]) lpainted[lk] = { l: l, c: l.backgroundColor() };
            l.setBackgroundColor_(cachedClearCG);
          }
        } catch (_) {}
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) clearNestedBlack(subs[i], depth + 1, state);
  } catch (_) {}
}

function styleContainer(container, force) {
  if (!enabled || !container) return;
  try {
    var key = ensureColors();
    var ck = ptr(container);
    var shima = hasShimaBg(container);
    var wantKey = key + (shima ? "|S" : "|L");
    // Only write when prefs/state changed OR SpringBoard reset the container back to opaque black.
    if (!force && appliedKey[ck] === wantKey && !isBlack(container.backgroundColor())) {
      return;
    }
    appliedKey[ck] = wantKey;
    if (shima) {
      saveAndSetBg(container, cachedClear, cachedClearCG);
    } else {
      saveAndSetBg(container, cachedColor, cachedCG);
    }
    var subs = subviewsOf(container);
    var state = { count: 0 };
    for (var i = 0; i < subs.length; i++) clearNestedBlack(subs[i], 1, state);
  } catch (_) {}
}

function findWindows() {
  var now = Date.now();
  if (wins.length && now - scannedAt < 30000) return;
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

function updateCap() {
  if (!enabled) return;
  var on = !!pref("sensorCap");
  if (!on) {
    for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
    caps = {};
    return;
  }
  try {
    var containers = views("SBSystemApertureContainerView") || [];
    // Lock resting pill geometry once (never drift during spring animations).
    if (!lockedRect && containers.length) {
      for (var j = 0; j < containers.length; j++) {
        var b = containers[j];
        if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
        var sz = sizeOf(b);
        if (sz[0] >= 100 && sz[0] <= 135 && sz[1] >= 32 && sz[1] <= 42) {
          var f = b.frame();
          var y = f[1];
          try {
            var w = b.window();
            if (w) {
              var wf = b.convertRect_toView_(b.bounds(), w);
              if (wf && wf.length === 4) y = wf[1];
            }
          } catch (_) {}
          lockedRect = { w: Math.round(sz[0]), h: Math.round(sz[1]), y: Math.round(y) };
          break;
        }
      }
    }
    var wVal = lockedRect ? lockedRect.w : 125;
    var hVal = lockedRect ? lockedRect.h : 37;
    var yVal = lockedRect ? lockedRect.y : 14;
    var expanded = false;
    for (var m = 0; m < containers.length; m++) {
      var cb = containers[m];
      if (cb.isHidden() || Number(cb.alpha()) <= 0.01) continue;
      var csz = sizeOf(cb);
      if (csz[0] > wVal + 10 || csz[1] > hVal + 6) { expanded = true; break; }
    }
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), bounds = win.bounds();
      var cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(bounds[2] - wVal) / 2, yVal, wVal, hVal]);
        cap.setTag_(CAP);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(hVal / 2);
        cap.setClipsToBounds_(true);
        cap.layer().setZPosition_(10000);
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        win.addSubview_(cap);
        caps[k] = cap;
      }
      var split = win.viewWithTag_(SPLIT);
      var splitShown = !!split && !split.isHidden();
      cap.setHidden_(bounds[2] > bounds[3] || expanded || splitShown);
    }
  } catch (_) {}
}

function restore() {
  var k;
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  for (k in lpainted) { try { lpainted[k].l.setBackgroundColor_(lpainted[k].c); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  for (k in caps) { try { caps[k].removeFromSuperview(); } catch (_) {} }
  painted = {}; lpainted = {}; hidden = {}; caps = {}; appliedKey = {}; lockedRect = null;
}

function applyAll(force) {
  if (!enabled) return;
  findWindows();
  var containers = views("SBSystemApertureContainerView") || [];
  for (var i = 0; i < containers.length; i++) styleContainer(containers[i], force);
  updateCap();
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled) return;
  styleContainer(self, false);
});

after(0.8, function () { applyAll(true); });
every(2.5, function () { applyAll(false); });
onPrefs(function () { appliedKey = {}; lockedRect = null; applyAll(true); });
onSwitch(function (s) { enabled = !!s; if (enabled) applyAll(true); else restore(); });
