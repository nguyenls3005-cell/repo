// LiquidIsland 8.0.0 - Native Liquid Glass Dynamic Island (ZERO lag, ZERO 28-strip hack, ZERO 500-view polling!).
// Uses 1 single GPU-accelerated UIVisualEffectView (UIGlassEffect if available, else UIBlurEffect) + clean dark tint layer.
// Fixes:
// 1. Working 0-95% bgOpacity (smoothly scales both glass alpha and tint alpha so every slider step is clearly visible).
// 2. Proper continuous squircle cornerRadius synced on every resize (capsule when compact, >= 38pt when expanded).
// 3. Cached _containerBackgroundParent / _containerSubBackgroundParent (no heavy recursive window scans every second).
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_TAG = 770022;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function opacity01() {
  var raw = pref("bgOpacity");
  var n = (raw === undefined || raw === null || raw === "") ? 35 : Number(raw);
  if (isNaN(n)) n = 35;
  return Math.max(0, Math.min(95, n)) / 100.0;
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- Cached controller background parents (Mineland method, O(1) after discovery) ----
var vcs = {}, ivars = null, parents = {};
function addVC(o) { if (o && /SystemApertureViewController$/.test(className(o))) vcs[ptr(o)] = o; }
function findVCs(list) {
  if (Object.keys(vcs).length) return;
  for (var i = 0; i < list.length; i++) {
    try {
      var r = list[i];
      for (var n = 0; r && n < 16; n++) { addVC(r); r = r.nextResponder(); }
      var win = list[i].window(), root = win ? win.rootViewController() : null;
      if (root) { addVC(root); var kids = root.childViewControllers() || []; for (var k = 0; k < kids.length; k++) addVC(kids[k]); }
    } catch (_) {}
  }
}
function setParentAlpha(list, a) {
  findVCs(list);
  for (var key in vcs) {
    var vc = vcs[key];
    try {
      if (!ivars) {
        var d = String(vc._ivarDescription());
        ivars = [];
        if (/_containerBackgroundParent\b/.test(d)) ivars.push("containerBackgroundParent");
        if (/_containerSubBackgroundParent\b/.test(d)) ivars.push("containerSubBackgroundParent");
      }
      for (var i = 0; i < ivars.length; i++) {
        var v = vc.valueForKey_(ivars[i]);
        if (!v) continue;
        parents[ptr(v)] = v;
        if (Math.abs(Number(v.alpha()) - a) > 0.01) v.setAlpha_(a);
      }
    } catch (_) {}
  }
}
function restoreParents() {
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
}

// ---- Shallow, targeted black backing cleanup (ONLY on expand/collapse, never polling) ----
var cleared = {}, hidden = {};
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor/.test(s)) return true;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return n.length >= 2 && n[0] < 0.18 && n[1] > 0.05;
  return n.length >= 4 && n[0] < 0.18 && n[1] < 0.18 && n[2] < 0.18 && n[3] > 0.05;
}
function hide(v) {
  if (v.isHidden()) return;
  hidden[ptr(v)] = v;
  whenGone(v, "setHidden:", 0);
  v.setHidden_(true);
}
function clearShallow(v, depth) {
  if (!v || depth > 3) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_TAG) return;
    if (parents[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|UIVisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|BlackFill/i.test(name)) { hide(v); return; }
    var col = v.backgroundColor();
    if (isBlack(col)) {
      var k = ptr(v);
      if (!cleared[k]) cleared[k] = { v: v, c: col };
      v.setBackgroundColor_(cls("UIColor").clearColor());
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) clearShallow(subs[i], depth + 1);
  } catch (_) {}
}
function clearBlackOnce(list) {
  (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) { try { hide(v); } catch (_) {} });
  for (var i = 0; i < list.length; i++) clearShallow(list[i], 0);
}
function restoreBlack() {
  for (var k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (var hk in hidden) { try { hidden[hk].setHidden_(false); } catch (_) {} }
  cleared = {}; hidden = {};
}

// ---- Native Liquid Glass effect builder (1 view, GPU-accelerated!) ----
function makeGlassEffect() {
  var styleName = String(pref("glassStyle") || "Liquid Glass (Clear)");
  var UIGlass = cls("UIGlassEffect");
  if (UIGlass && styleName === "Liquid Glass (Clear)") {
    try {
      var ge = UIGlass.effectWithStyle_(1); // 1 = clear Liquid Glass on iOS 26/27
      if (ge) return ge;
    } catch (_) {}
    try {
      var ge0 = UIGlass.effectWithStyle_(0);
      if (ge0) return ge0;
    } catch (_) {}
  }
  var UIBlur = cls("UIBlurEffect");
  if (!UIBlur) return null;
  // UIBlurEffectStyle: Dark=2, SystemUltraThinMaterialLight=11, SystemUltraThinMaterialDark=16, SystemThinMaterialDark=17, SystemMaterialDark=18
  var code = 16;
  if (styleName === "Thin Dark") code = 17;
  else if (styleName === "Regular Dark") code = 18;
  else if (styleName === "Ultra Thin Light") code = 11;
  try { return UIBlur.effectWithStyle_(code); } catch (_) {
    try { return UIBlur.effectWithStyle_(2); } catch (_) { return null; }
  }
}

function targetRadius(c, b) {
  if (b[3] <= 46) return b[3] / 2;
  var r = 0;
  try { r = Number(c.layer().cornerRadius()); } catch (_) {}
  // On iOS 27 expanded notifications/music banners, cornerRadius can be 0 or too small; clamp to smooth squircle
  var maxR = Math.min(b[3] / 2, 42);
  if (r >= 24 && r <= maxR + 4) return r;
  return maxR;
}

var glasses = {}; // ptr -> { host, effectView, tint, key, show }
function removeGlasses() {
  for (var k in glasses) { try { glasses[k].host.removeFromSuperview(); } catch (_) {} }
  glasses = {};
}

function syncGlass(c, shimaActive) {
  var b = c.bounds();
  if (!b || b[2] < 20 || b[3] < 16) return;
  var isExp = b[3] > 50;
  var show = enabled && !shimaActive && (isExp || flag("applyCompact", false));
  var k = ptr(c), rec = glasses[k];

  if (!rec) {
    if (!show) return;
    var host = cls("UIView").alloc().initWithFrame_(b);
    host.setTag_(GLASS_TAG);
    host.setUserInteractionEnabled_(false);
    host.setClipsToBounds_(true);
    host.layer().setCornerCurve_("continuous");

    var eff = makeGlassEffect();
    var ev = eff ? cls("UIVisualEffectView").alloc().initWithEffect_(eff) : null;
    if (ev) {
      ev.setFrame_([0, 0, b[2], b[3]]);
      ev.setUserInteractionEnabled_(false);
      ev.setAutoresizingMask_(18);
      host.addSubview_(ev);
    }

    var tint = cls("UIView").alloc().initWithFrame_([0, 0, b[2], b[3]]);
    tint.setUserInteractionEnabled_(false);
    tint.setAutoresizingMask_(18);
    tint.setBackgroundColor_(cls("UIColor").blackColor());
    host.addSubview_(tint);

    whenGone(host, "setHidden:", 1);
    c.insertSubview_atIndex_(host, 0);
    rec = glasses[k] = { host: host, effectView: ev, tint: tint, key: "", show: null };
  }

  if (rec.show !== show) {
    rec.show = show;
    rec.host.setHidden_(!show);
  }
  if (!show) return;

  var op = opacity01();
  var r = targetRadius(c, b);
  var borderOn = flag("glassBorder", true);
  var styleKey = String(pref("glassStyle") || "Liquid Glass (Clear)");
  var key = [Math.round(b[2]), Math.round(b[3]), Math.round(r), op.toFixed(2), borderOn ? 1 : 0, styleKey].join(",");
  if (rec.key === key) return;
  rec.key = key;

  rec.host.setFrame_(b);
  rec.host.layer().setCornerCurve_("continuous");
  rec.host.layer().setCornerRadius_(r);

  if (rec.effectView) {
    rec.effectView.setFrame_([0, 0, b[2], b[3]]);
    // Clear glass at 0% uses slight blur (0.25) so wallpaper stays refractive like native Liquid Glass; scales smoothly up to 1.0
    var evAlpha = op < 0.02 ? 0.0 : Math.min(1.0, 0.35 + op * 0.65);
    rec.effectView.setAlpha_(evAlpha);
  }
  // Dark tint layer scales cleanly from 0 (crystal clear) to 0.85 (deep dark glass)
  rec.tint.setFrame_([0, 0, b[2], b[3]]);
  var isLight = styleKey === "Ultra Thin Light";
  rec.tint.setBackgroundColor_(isLight ? cls("UIColor").whiteColor() : cls("UIColor").blackColor());
  rec.tint.setAlpha_(op * (isLight ? 0.45 : 0.72));

  if (borderOn) {
    rec.host.layer().setBorderWidth_(0.8);
    rec.host.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1.0, isLight ? 0.45 : 0.28).CGColor());
  } else {
    rec.host.layer().setBorderWidth_(0);
  }
}

// ---- Optional sensor cap (kept clean & lightweight) ----
var idle = { w: 125, h: 37, measured: false }, spot = { x: null, y: 14 }, caps = {};
function removeCaps() {
  for (var k in caps) { try { caps[k].view.removeFromSuperview(); } catch (_) {} }
  caps = {};
}
function updateCaps(list, expanded) {
  if (!enabled || !flag("sensorCap", true)) { removeCaps(); return; }
  var wins = {};
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (!win) continue;
      wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var b = c.bounds();
      if (b[3] > 50) continue;
      var f = c.convertRect_toView_(b, win);
      if (f[2] < 100 || f[3] < 30) continue;
      if (f[2] <= 135 && f[3] <= 42 && (!idle.measured || f[2] < idle.w)) idle = { w: f[2], h: f[3], measured: true };
      var mid = Number(win.bounds()[2]) / 2;
      spot.x = (f[0] <= mid && f[0] + f[2] >= mid) ? null : f[0] + f[2] / 2;
      spot.y = f[1];
    } catch (_) {}
  }
  for (var wk in wins) {
    try {
      var w = wins[wk], wb = w.bounds(), rec = caps[wk];
      if (!rec) {
        var cap = cls("UIView").alloc().initWithFrame_([0, 0, idle.w, idle.h]);
        cap.setTag_(CAP_LI);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setZPosition_(10000);
        whenGone(cap, "setHidden:", 1);
        w.addSubview_(cap);
        rec = caps[wk] = { view: cap, key: "" };
      }
      var x = (spot.x === null ? wb[2] / 2 : spot.x) - idle.w / 2;
      var key = [Math.round(x), Math.round(spot.y), Math.round(idle.w), Math.round(idle.h)].join(",");
      if (rec.key !== key) {
        rec.key = key;
        rec.view.setFrame_([x, spot.y, idle.w, idle.h]);
        rec.view.layer().setCornerRadius_(idle.h / 2);
      }
      rec.view.setHidden_(expanded || wb[2] > wb[3]);
    } catch (_) {}
  }
}

function hasShima(list) {
  for (var i = 0; i < list.length; i++) {
    try {
      var subs = list[i].subviews() || [];
      for (var j = 0; j < subs.length; j++)
        if (Number(subs[j].tag()) === BG_SHIMA && !subs[j].isHidden()) return true;
    } catch (_) {}
  }
  return false;
}

var lastExpanded = null, lastShima = null, bigMap = {}, pending = false;
function apply() {
  if (!enabled) return;
  try {
    var list = containers();
    var shima = hasShima(list);
    var expanded = false;
    for (var i = 0; i < list.length; i++) {
      try {
        var b = list[i].bounds();
        if (b && b[3] > 50) expanded = true;
        syncGlass(list[i], shima);
      } catch (_) {}
    }
    var wantClear = shima || expanded || flag("applyCompact", false) || !flag("sensorCap", true);
    if (wantClear) {
      setParentAlpha(list, 0);
      if (expanded !== lastExpanded || shima !== lastShima) clearBlackOnce(list);
    } else if (lastExpanded !== false || lastShima !== false) {
      restoreParents();
      restoreBlack();
    }
    lastExpanded = expanded;
    lastShima = shima;
    updateCaps(list, expanded);
  } catch (e) { log("[LiquidIsland] " + e); }
}

function restore() {
  restoreParents();
  restoreBlack();
  removeCaps();
  removeGlasses();
  lastExpanded = null;
  lastShima = null;
  bigMap = {};
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled) return;
  try {
    var b = self.bounds();
    if (!b || b[3] < 16) return;
    var k = ptr(self), nowExp = b[3] > 50;
    if (bigMap[k] !== nowExp) {
      bigMap[k] = nowExp;
      if (!pending) {
        pending = true;
        after(0.03, function () { pending = false; apply(); });
      }
    } else {
      syncGlass(self, lastShima === true);
    }
  } catch (_) {}
});

hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); });
after(0.6, apply);
every(3.0, apply);
onPrefs(function () { removeGlasses(); removeCaps(); restoreBlack(); lastExpanded = null; apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
