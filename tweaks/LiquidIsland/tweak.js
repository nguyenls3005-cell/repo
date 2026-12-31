// LiquidIsland 2.9.0 - permanent, zero-lag fix for SpringBoard reverting color back to black.
// Hooks -[SBSystemApertureContainerView setBackgroundColor:] directly: whenever SpringBoard
// tries to reset the island container back to black (e.g., returning to Home Screen), we pass
// our chosen tintColor (or clearColor if ShimaStyle is active) to orig().
// Zero polling loops, zero recursive subview walks, 100% native UI & elasticity.
var enabled = true;
var saved = {}; // container ptr -> {v, c, lc}
var CAP = 770021, SHIMA_BG = 770054;
var caps = {}, lockedRect = null;
var cachedTintKey = "", cachedColor = null, cachedCG = null, cachedClear = null, cachedClearCG = null;
var inApply = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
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
  var key = mode + "|" + custom + "|" + op.toFixed(2);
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
function hasShimaBg(container) {
  try {
    var b = container.viewWithTag_(SHIMA_BG);
    return !!b && !b.isHidden();
  } catch (_) { return false; }
}
function desiredFor(container) {
  ensureColors();
  var shima = hasShimaBg(container);
  return { col: shima ? cachedClear : cachedColor, cg: shima ? cachedClearCG : cachedCG };
}

function recordOrig(container, col) {
  var ck = ptr(container);
  if (!saved[ck]) {
    var lc = null;
    try { lc = container.layer().backgroundColor(); } catch (_) {}
    saved[ck] = { v: container, c: col, lc: lc };
  }
}

function applyOne(container) {
  if (!enabled || !container) return;
  try {
    var d = desiredFor(container);
    recordOrig(container, container.backgroundColor());
    inApply = true;
    container.setBackgroundColor_(d.col);
    inApply = false;
    if (d.cg) {
      try { container.layer().setBackgroundColor_(d.cg); } catch (_) {}
    }
  } catch (_) { inApply = false; }
}

// Direct interception: whenever SpringBoard tries to reset the container to black, swap in our tint!
hook("SBSystemApertureContainerView", "setBackgroundColor:", function (self, orig, col) {
  if (!enabled || inApply) return orig(col);
  try {
    recordOrig(self, col);
    var d = desiredFor(self);
    var ret = orig(d.col);
    if (d.cg) {
      try { self.layer().setBackgroundColor_(d.cg); } catch (_) {}
    }
    return ret;
  } catch (_) {
    return orig(col);
  }
});

function updateCap() {
  if (!enabled) return;
  if (!pref("sensorCap")) { removeCaps(); return; }
  try {
    var containers = views("SBSystemApertureContainerView") || [];
    if (!lockedRect && containers.length) {
      for (var j = 0; j < containers.length; j++) {
        var b = containers[j];
        if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
        var f = b.frame();
        if (f[2] >= 100 && f[2] <= 135 && f[3] >= 32 && f[3] <= 42) {
          var y = f[1];
          try {
            var bw = b.window();
            if (bw) {
              var wf = b.convertRect_toView_(b.bounds(), bw);
              if (wf && wf.length === 4) y = wf[1];
            }
          } catch (_) {}
          lockedRect = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(y) };
          break;
        }
      }
    }
    var wVal = lockedRect ? lockedRect.w : 125;
    var hVal = lockedRect ? lockedRect.h : 37;
    var yVal = lockedRect ? lockedRect.y : 14;
    var active = false, seen = {}, wins = [];
    for (var m = 0; m < containers.length; m++) {
      var cb = containers[m];
      try {
        var cw = cb.window();
        if (cw && !seen[ptr(cw)]) { seen[ptr(cw)] = 1; wins.push(cw); }
        if (!cb.isHidden() && Number(cb.alpha()) > 0.01) {
          var cf = cb.frame();
          if (cf[2] > wVal + 10 || cf[3] > hVal + 6) active = true;
        }
      } catch (_) {}
    }
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), wb = win.bounds();
      var cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(wb[2] - wVal) / 2, yVal, wVal, hVal]);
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
      cap.setHidden_(wb[2] > wb[3] || active);
    }
  } catch (_) {}
}

function removeCaps() {
  for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
  caps = {};
  lockedRect = null;
}

function restore() {
  inApply = true;
  for (var k in saved) {
    var rec = saved[k];
    try { rec.v.setBackgroundColor_(rec.c); } catch (_) {}
    if (rec.lc) {
      try { rec.v.layer().setBackgroundColor_(rec.lc); } catch (_) {}
    }
  }
  inApply = false;
  saved = {};
  removeCaps();
}

function applyAll() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) applyOne(list[i]);
    if (pref("sensorCap")) updateCap(); else removeCaps();
  } catch (_) {}
}

after(0.8, applyAll);
onPrefs(function () { cachedTintKey = ""; applyAll(); });
onSwitch(function (s) { enabled = !!s; if (enabled) applyAll(); else restore(); });
