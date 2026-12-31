// LiquidIsland 2.4.0 - fixes bgOpacity slider (0% -> 95% now visibly changes the Dynamic
// Island background immediately) by applying the tint directly to SBSystemApertureContainerView
// and clearing duplicate nested black layers. Keeps a clean solid-black camera/sensor cap so
// screenshots never show a white hole over the hardware cutout. Zero log spam.
var enabled = true;
var painted = {};  // view pointer -> {v, c}
var hidden = {};   // view pointer -> v
var CAP = 770021, SPLIT = 770022;
var wins = [], boxes = [], caps = {}, scannedAt = 0, boxedAt = 0;
var autoRect = null;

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
function tintColor() {
  var mode = String(pref("tintMode") || "Black");
  var rgb = [0, 0, 0];
  if (mode === "White") rgb = [1, 1, 1];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], opacity());
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col), n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.08 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.08 && n[1] < 0.08 && n[2] < 0.08 && n[3] > 0.5;
}
function hide(v, on) {
  var k = ptr(v);
  if (on) { if (!hidden[k]) { whenGone(v, "setHidden:", 0); hidden[k] = v; } v.setHidden_(true); }
  else if (hidden[k]) { try { v.setHidden_(false); } catch (_) {} delete hidden[k]; }
}
function paint(v, col) {
  var k = ptr(v);
  if (!painted[k]) painted[k] = { v: v, c: v.backgroundColor() };
  v.setBackgroundColor_(col);
}

// Measure resting Dynamic Island pill directly from the device.
function measureAuto(win) {
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i];
      if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
      var f = b.frame(), w = f[2], h = f[3];
      if (w >= 95 && w <= 145 && h >= 28 && h <= 46) {
        var y = f[1];
        try {
          var wf = b.convertRect_toView_(b.bounds(), win);
          if (wf && wf.length === 4) { w = wf[2]; h = wf[3]; y = wf[1]; }
        } catch (_) {}
        autoRect = { w: w, h: h, y: y };
        return;
      }
    } catch (_) {}
  }
}

// Inside each SBSystemApertureContainerView, apply the single chosen tint color ONCE
// (so 0% is truly clear, 50% is translucent, 95% is nearly opaque) and clear nested black layers.
function walkContainer(v, color, covered, depth, state) {
  if (!v || depth > 14 || state.count > 500) return covered;
  try {
    var tag = v.tag();
    if (tag === CAP || tag === SPLIT) return covered;
    state.count++;
    var name = className(v);
    var lower = name.toLowerCase();
    if (/imageview|label|glyph|capackage|button/.test(lower)) return covered;
    if (lower.indexOf("gainmap") >= 0) { hide(v, opacity() < 0.99); return covered; }
    if (/shadow|keyline/.test(lower)) { hide(v, !!pref("hideShadow")); return covered; }

    var k = ptr(v);
    if (name === "SBSystemApertureContainerView") {
      // Force the main island container itself to always carry the user's chosen opacity!
      paint(v, color);
      covered = true;
    } else if (painted[k] || isBlack(v.backgroundColor())) {
      paint(v, covered ? cls("UIColor").clearColor() : color);
      covered = true;
    }

    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) {
      walkContainer(subs[i], color, covered, depth + 1, state);
    }
  } catch (_) {}
  return covered;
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
function findBoxes(v, out, depth) {
  if (!v || depth > 6) return;
  if (className(v) === "SBSystemApertureContainerView") { out.push(v); return; }
  var subs = subviewsOf(v);
  for (var i = 0; i < subs.length; i++) findBoxes(subs[i], out, depth + 1);
}
function isActive(baseW, baseH) {
  for (var i = 0; i < boxes.length; i++) {
    try {
      var b = boxes[i], sz = sizeOf(b);
      if (!b.isHidden() && Number(b.alpha()) > 0.01 && (sz[0] > baseW + 12 || sz[1] > baseH + 8)) return true;
    } catch (_) {}
  }
  return false;
}

function updateCap() {
  if (!enabled) return;
  try {
    var now = Date.now();
    if (now - boxedAt > 1200) {
      boxedAt = now; boxes = [];
      for (var j = 0; j < wins.length; j++) findBoxes(wins[j], boxes, 0);
    }
    var on = pref("sensorCap") !== false && pref("sensorCap") !== 0;
    if (!on) {
      for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
      caps = {};
      return;
    }
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), bounds = win.bounds();
      measureAuto(win);
      var w = autoRect ? autoRect.w : 124;
      var h = autoRect ? autoRect.h : 37;
      var y = autoRect ? autoRect.y : 14;
      var active = isActive(w, h);
      var cap = caps[k];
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
      var split = win.viewWithTag_(SPLIT);
      var splitShown = !!split && !split.isHidden();
      cap.setFrame_([(bounds[2] - w) / 2, y, w, h]);
      cap.layer().setCornerRadius_(h / 2);
      cap.setHidden_(bounds[2] > bounds[3] || (!active && splitShown));
    }
  } catch (_) {}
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
  var color = tintColor();
  var state = { count: 0 };
  for (var i = 0; i < wins.length; i++) walkContainer(wins[i], color, false, 0, state);
  updateCap();
}

after(0.8, apply);
every(0.45, apply);
every(0.25, updateCap);
onPrefs(function () { apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
