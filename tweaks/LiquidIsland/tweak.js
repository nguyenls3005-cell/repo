// LiquidIsland 12.1.0 - giao diện theo com.huudung.liquiddynamicisland (DAN9).
// Kính và gradient lấy từ dylib gốc; thêm phần xoá lớp đen phía sau đảo và viên đen che camera.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_HOST = 770022;
var blended = {}, seenWave = {};
var switchOn = true, cfg = {}, targets = {}, touched = {}, caps = {}, effect = null, ivarCache = {}, said = {};
var GRAD = "LDIGradientLayer";
function once(key, msg) { if (!said[key]) { said[key] = 1; log("[LiquidIsland] " + msg); } }
function readPrefs() {
  cfg = {
    t: numRaw("TransparencyPercent", 98, 0, 100) / 100,
    idle: numRaw("GradientIdle", 0.03, 0, 1),
    compact: numRaw("GradientCompact", 0.08, 0, 1),
    expanded: numRaw("GradientExpanded", 0.06, 0, 1),
    native: String(pref("glassMode") || "Như bản gốc") !== "Lớp kính riêng"
  };
  enabled = switchOn && flag("Enabled", true);
  effect = null;
}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function numRaw(key, def, min, max) {
  var raw = pref(key);
  if (raw === undefined || raw === null || raw === "") return def;
  var a = Number(raw);
  if (isNaN(a)) return def;
  return Math.max(min, Math.min(max, a));
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- Lấy lớp nền đen gốc của đảo (_containerBackgroundParent / _containerSubBackgroundParent) ----
var vcs = {}, ivars = null;
function addVC(o) { if (o && /SystemApertureViewController$/.test(className(o))) vcs[ptr(o)] = o; }
function findVCs(list) {
  if (Object.keys(vcs).length) return;
  for (var i = 0; i < list.length; i++) {
    try {
      var r = list[i];
      for (var n = 0; r && n < 20; n++) { addVC(r); r = r.nextResponder(); }
      var win = list[i].window(), root = win ? win.rootViewController() : null;
      if (root) {
        addVC(root);
        var kids = root.childViewControllers() || [];
        for (var k = 0; k < kids.length; k++) addVC(kids[k]);
      }
    } catch (_) {}
  }
}
function backgrounds(list) {
  findVCs(list);
  var out = [];
  for (var key in vcs) {
    var vc = vcs[key];
    try {
      if (!ivars) {
        var d = String(vc._ivarDescription());
        ivars = [];
        if (/_containerBackgroundParent\b/.test(d)) ivars.push("containerBackgroundParent");
        if (/_containerSubBackgroundParent\b/.test(d)) ivars.push("containerSubBackgroundParent");
        log("[LiquidIsland] nền đảo: " + (ivars.join(", ") || "KHÔNG TÌM THẤY"));
      }
      for (var i = 0; i < ivars.length; i++) {
        var v = vc.valueForKey_(ivars[i]);
        if (v) out.push(v);
      }
    } catch (e) { log("[LiquidIsland] nền đảo lỗi: " + e); }
  }
  return out;
}
var parents = {};
function setParentAlpha(list, a) {
  var bg = backgrounds(list);
  for (var i = 0; i < bg.length; i++) {
    try {
      parents[ptr(bg[i])] = bg[i];
      if (Math.abs(Number(bg[i].alpha()) - a) > 0.01) bg[i].setAlpha_(a);
    } catch (_) {}
  }
}
function restoreParents() {
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
}

// ---- Ẩn các private subviews đen (theo Tweak.xm: _blobEnablingBlackFillView, _gainMapView, _clonedGainMapSubstituteView) ----
var cleared = {}, filled = {}, hidden = {};
function hide(v) {
  if (!v) return;
  try {
    if (v.isHidden()) return;
    hidden[ptr(v)] = v;
    whenGone(v, "setHidden:", 0);
    v.setHidden_(true);
  } catch (_) {}
}
function hidePrivateFills(c) {
  var keys = ["_blobEnablingBlackFillView", "_gainMapView", "_clonedGainMapSubstituteView"];
  for (var i = 0; i < keys.length; i++) {
    try {
      var sub = c.valueForKey_(keys[i]);
      if (sub) hide(sub);
    } catch (_) {}
  }
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor/.test(s)) return true;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return n.length >= 2 && n[0] < 0.2 && n[1] > 0.05;
  return n.length >= 4 && n[0] < 0.2 && n[1] < 0.2 && n[2] < 0.2 && n[3] > 0.05;
}
function clearView(v) {
  var c = v.backgroundColor();
  if (!isBlack(c)) return;
  var k = ptr(v);
  cleared[k] = { v: v, c: c };
  v.setBackgroundColor_(cls("UIColor").clearColor());
  if (v.isOpaque()) v.setOpaque_(false);
}
function clearLayer(l, depth, budget) {
  if (!l || depth > 3 || budget.n-- <= 0) return;
  try {
    var cg = l.backgroundColor();
    if (cg) {
      var col = cls("UIColor").colorWithCGColor_(cg);
      if (isBlack(col)) { filled[ptr(l)] = { l: l, c: col }; l.setBackgroundColor_(0); }
    }
    var subs = l.sublayers() || [];
    for (var i = 0; i < subs.length; i++)
      if (!subs[i].delegate()) clearLayer(subs[i], depth + 1, budget);
  } catch (_) {}
}
function walk(v, depth, budget) {
  if (!v || depth > 12 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_HOST) return;
    if (parents[ptr(v)] || targets[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|VisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|BlackFill/i.test(name)) { hide(v); return; }
    clearView(v);
    clearLayer(v.layer(), 0, budget);
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, budget);
  } catch (_) {}
}
function clearBlack(list) {
  var seen = {}, budget = { n: 380 };
  (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) { try { hide(v); } catch (_) {} });
  for (var i = 0; i < list.length; i++) {
    try {
      if (!cfg.native) hidePrivateFills(list[i]);
      var win = list[i].window();
      if (win && !seen[ptr(win)]) { seen[ptr(win)] = 1; walk(win, 0, budget); }
    } catch (_) {}
  }
}
function restoreBlack() {
  var k;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in filled) { try { filled[k].l.setBackgroundColor_(filled[k].c.CGColor()); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  cleared = {}; filled = {}; hidden = {};
}

// ---- Kính: 1 UIView chứa UIVisualEffectView (UIGlassEffect) + gradient đen đỉnh ----
var hosts = {};
function makeEffect(clarity) {
  var UIColor = cls("UIColor"), e = null;
  try {
    e = cls("UIGlassEffect").effectWithStyle_(1); // Clear
    e.setInteractive_(false);
    if (1 - clarity > 0.001) e.setTintColor_(UIColor.colorWithWhite_alpha_(0, 1 - clarity));
  } catch (err) {
    log("[LiquidIsland] không có UIGlassEffect, dùng blur: " + err);
    e = cls("UIBlurEffect").effectWithStyle_(16);
  }
  return e;
}
function makeGlassHost(c, b, clarity) {
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setTag_(GLASS_HOST);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(true);
  host.setOverrideUserInterfaceStyle_(2); // tối: tránh kính trắng đục khi máy ở chế độ sáng
  host.layer().setCornerCurve_("continuous");
  var fx = cls("UIVisualEffectView").alloc().initWithEffect_(makeEffect(clarity));
  fx.setUserInteractionEnabled_(false);
  fx.setClipsToBounds_(true);
  fx.layer().setCornerCurve_("continuous");
  host.addSubview_(fx);
  var UIColor = cls("UIColor");
  var grad = cls("CAGradientLayer").layer();
  grad.setStartPoint_([0.5, 0]);
  grad.setEndPoint_([0.5, 1]);
  grad.setColors_([UIColor.blackColor().CGColor(), UIColor.colorWithWhite_alpha_(0, 0.9).CGColor(), UIColor.clearColor().CGColor()]);
  host.layer().addSublayer_(grad);
  whenGone(host, "setHidden:", 1);
  c.insertSubview_atIndex_(host, 0);
  return { host: host, fx: fx, grad: grad, clarity: clarity, key: "", show: null };
}
function removeHosts() {
  for (var k in hosts) { try { hosts[k].host.removeFromSuperview(); } catch (_) {} }
  hosts = {};
}
function gradientStop(w, h) {
  if (w <= 140) return cfg.idle;
  return h < 50 ? cfg.compact : cfg.expanded;
}
// ---- Viên đen che camera: đúng kích thước và vị trí đảo đo trên máy ----
var island = null, islandLogged = false;
function sane(f, win) {
  return f && f[2] >= 90 && f[2] <= 140 && f[3] >= 28 && f[3] <= 42 &&
    Math.abs(f[0] + f[2] / 2 - Number(win.bounds()[2]) / 2) < 3 && f[1] >= 0 && f[1] < 30;
}
function measureIsland(c, b, win) {
  if (island && island.sure) return island;
  var list = views("_SBSystemApertureMagiciansCurtainView") || [];
  for (var i = 0; i < list.length; i++) {
    try {
      var w = list[i].window();
      if (!w) continue;
      var f = list[i].convertRect_toView_(list[i].bounds(), w);
      if (sane(f, w)) return (island = { f: [f[0], f[1], f[2], f[3]], sure: true, from: "curtain" });
    } catch (_) {}
  }
  var g = c.convertRect_toView_(b, win);
  if (sane(g, win) && (!island || g[2] < island.f[2])) island = { f: [g[0], g[1], g[2], g[3]], sure: false, from: "đảo thu gọn" };
  return island;
}
function insertCap(c, cap) {
  var subs = c.subviews() || [], at = 0;
  for (var i = 0; i < subs.length; i++)
    if (targets[ptr(subs[i])] || Number(subs[i].tag()) === GLASS_HOST || Number(subs[i].tag()) === BG_SHIMA) at = i + 1;
  c.insertSubview_atIndex_(cap, at);
}
function placeCap(c, b) {
  var k = ptr(c), cap = caps[k], win = c.window();
  var show = enabled && !!win && b[3] < 50 && flag("sensorCap", true) && Number(win.bounds()[2]) < Number(win.bounds()[3]);
  var m = show ? measureIsland(c, b, win) : null;
  if (!m) { if (cap && !cap.isHidden()) cap.setHidden_(true); return; }
  if (!cap) {
    cap = caps[k] = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
    cap.setTag_(CAP_LI);
    cap.setUserInteractionEnabled_(false);
    cap.setBackgroundColor_(cls("UIColor").blackColor());
    cap.layer().setCornerCurve_("continuous");
    whenGone(cap, "setHidden:", 1);
    insertCap(c, cap);
  }
  var r = c.convertRect_fromView_(m.f, win);
  cap.setFrame_(r);
  cap.layer().setCornerRadius_(r[3] / 2);
  if (cap.isHidden()) cap.setHidden_(false);
  if (!islandLogged) {
    islandLogged = true;
    log("[LiquidIsland] đảo đo được " + m.f.map(function (v) { return Math.round(v * 10) / 10; }).join(",") + " (" + m.from + ")");
  }
}
function removeCaps() {
  for (var k in caps) { try { caps[k].removeFromSuperview(); } catch (_) {} }
  caps = {};
}
function updateGlass(c, b) {
  var k = ptr(c), rec = hosts[k];
  var show = enabled && !shima;
  var clarity = cfg.t;
  if (rec && rec.clarity !== clarity) {
    try { rec.host.removeFromSuperview(); } catch (_) {}
    delete hosts[k]; rec = null;
  }
  if (!rec) {
    if (!show) return;
    rec = hosts[k] = makeGlassHost(c, b, clarity);
  }
  if (rec.show !== show) { rec.show = show; rec.host.setHidden_(!show); }
  if (!show) return;
  var radius = Number(c.layer().cornerRadius());
  if (!(radius > 0)) radius = b[3] > 60 ? 44 : b[3] / 2;
  radius = Math.min(radius, b[2] / 2, b[3] / 2); // bo quá nửa chiều cao sẽ thành hình thoi
  var g = gradientStop(b[2], b[3]);
  var key = [b[2], b[3], radius, g].join("|");
  if (rec.key === key) return;
  rec.key = key;
  var full = [0, 0, b[2], b[3]];
  rec.host.setFrame_(b);
  rec.host.layer().setCornerRadius_(radius);
  rec.fx.setFrame_(full);
  rec.fx.layer().setCornerRadius_(radius);
  rec.grad.setFrame_(full);
  rec.grad.setLocations_([0, g, Math.min(1, g + 0.5)]);
}

// ---- Như bản gốc: kính gắn vào _blobEnablingBlackFillView và _gainMapView ----
function ivar(obj, name) {
  if (!obj) return null;
  var k = className(obj) + "." + name;
  if (!(k in ivarCache)) {
    ivarCache[k] = new RegExp("\\b" + name + "\\b").test(String(obj._ivarDescription()));
    log("[LiquidIsland] " + k + (ivarCache[k] ? " : có" : " : KHÔNG CÓ"));
  }
  return ivarCache[k] ? obj.valueForKey_(name) : null;
}
function setGlass(v, e) {
  if (!v.respondsToSelector_("_setGlassEffect:")) { once("nosel", "view không nhận _setGlassEffect: " + className(v)); return; }
  v.call("_setGlassEffect:", e);
}
function gradientOf(layer) {
  var subs = layer.sublayers() || [];
  for (var i = 0; i < subs.length; i++) if (String(subs[i].name()) === GRAD) return subs[i];
  return null;
}
function applyGradient(v, rec) {
  var layer = v.layer(), g = gradientOf(layer);
  if (!g) {
    var C = cls("UIColor");
    g = cls("CAGradientLayer").layer();
    g.setName_(GRAD);
    g.setColors_([C.blackColor().CGColor(), C.colorWithWhite_alpha_(0, 0.9).CGColor(), C.clearColor().CGColor()]);
    g.setStartPoint_([0.5, 0]);
    g.setEndPoint_([0.5, 1]);
    layer.addSublayer_(g);
    whenGone(g, "setHidden:", 1);
    rec.key = "";
  }
  var b = v.bounds(), radius = Number(layer.cornerRadius()), stop = gradientStop(b[2], b[3]);
  var key = [b[2], b[3], radius, stop].join("|");
  if (rec.key !== key) {
    rec.key = key;
    if (b[3] > 0) g.setLocations_([0, stop, Math.min(1, stop + 0.5)]);
    g.setFrame_(b);
    g.setCornerRadius_(radius);
    try { g.setCornerCurve_(layer.cornerCurve()); } catch (_) {}
  }
  v.setClipsToBounds_(true);
}
function record(v) {
  var k = ptr(v);
  if (!touched[k]) touched[k] = { v: v, bg: v.backgroundColor(), hidden: !!v.isHidden(), clips: !!v.clipsToBounds(), alpha: Number(v.alpha()), key: "" };
  return touched[k];
}
function dress(v) {
  targets[ptr(v)] = 1;
  var rec = record(v);
  v.setBackgroundColor_(null);
  setGlass(v, effect || (effect = makeEffect(cfg.t)));
  applyGradient(v, rec);
}
function applyNative(c) {
  var fill = ivar(c, "_blobEnablingBlackFillView");
  if (fill) {
    dress(fill);
    var wide = c.bounds()[2] > 140;
    if (!!fill.isHidden() !== wide) fill.setHidden_(wide);
  }
  var gain = ivar(c, "_gainMapView");
  if (gain) {
    ["_gainMapView", "_clonedGainMapSubstituteView"].forEach(function (name) {
      var sub = ivar(gain, name);
      if (!sub) return;
      var s = record(sub);
      if (!s.alphaOnly) { s.alphaOnly = 1; whenGone(sub, "setAlpha:", 1); }
      if (Number(sub.alpha()) > 0) sub.setAlpha_(0);
    });
    dress(gain);
  }
  if (!fill && !gain) once("notarget", "không có view gốc để gắn kính: đổi 'Cách gắn kính' sang 'Lớp kính riêng'");
}
function restoreNative() {
  for (var k in touched) {
    var r = touched[k];
    try {
      if (r.alphaOnly) { r.v.setAlpha_(r.alpha); continue; }
      setGlass(r.v, null);
      var g = gradientOf(r.v.layer());
      if (g) g.removeFromSuperlayer();
      r.v.setBackgroundColor_(r.bg);
      r.v.setHidden_(r.hidden);
      r.v.setClipsToBounds_(r.clips);
    } catch (_) {}
  }
  touched = {}; targets = {};
}

// ---- Sóng âm: view nhỏ ở góc trên bên phải đảo, hoà trộn "screen" (đen -> trong suốt) ----
function dumpWave(v, depth) {
  if (!v || depth > 6) return;
  try {
    var subs = v.layer().sublayers() || [], names = [];
    for (var i = 0; i < subs.length && i < 6; i++) names.push(className(subs[i]));
    var f = v.frame();
    log("[LiquidIsland] sóng " + depth + " " + className(v) + " " + Math.round(f[2]) + "x" + Math.round(f[3]) + " bg=" + String(v.backgroundColor()) + " layer=" + className(v.layer()) + " con=" + names.join(","));
    var kids = v.subviews() || [];
    for (var k = 0; k < kids.length; k++) dumpWave(kids[k], depth + 1);
  } catch (_) {}
}
function blendWalk(v, c, W, H, depth, budget) {
  if (!v || depth > 14 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_HOST) return;
    var name = className(v);
    if (/Privacy|Indicator|Button|Slider|Label|Curtain/i.test(name)) return;
    var f = v.convertRect_toView_(v.bounds(), c), midX = f[0] + f[2] / 2, midY = f[1] + f[3] / 2;
    if (f[2] >= 14 && f[2] <= 70 && f[3] >= 12 && f[3] <= 55 && midX > W * 0.72 && midX < W && midY > 0 && midY < Math.min(H, 75)) {
      var k = ptr(v);
      if (!blended[k]) {
        blended[k] = v;
        v.layer().setCompositingFilter_("screenBlendMode");
        for (var p = v.superview(); p && Number(p.bounds()[2]) <= 90; p = p.superview()) {
          blended[ptr(p)] = p;
          p.layer().setCompositingFilter_("screenBlendMode");
        }
        if (H > 60 && !seenWave.dump) { seenWave.dump = 1; dumpWave(v, 0); }
        if (!seenWave[name]) { seenWave[name] = 1; log("[LiquidIsland] sóng âm? " + name + " " + Math.round(f[2]) + "x" + Math.round(f[3])); }
      }
      return;
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) blendWalk(subs[i], c, W, H, depth + 1, budget);
  } catch (_) {}
}
function blendWave(list) {
    // Tên lớp lấy từ log máy thật: MRUWaveformView
  (views("MRUWaveformView") || []).forEach(function (v) {
    try {
      var win = v.window();
      if (!win || !/Aperture/.test(className(win))) return;
      for (var x = v; x && Number(x.bounds()[2]) <= 50; x = x.superview()) {
        var k = ptr(x);
        if (blended[k]) continue;
        blended[k] = x;
        x.layer().setCompositingFilter_("screenBlendMode");
      }
      if (!seenWave.mru) { seenWave.mru = 1; log("[LiquidIsland] sóng âm: đã xử lý MRUWaveformView"); }
    } catch (_) {}
  });
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], b = c.bounds(), win = c.window();
      if (win && b[2] > 140) blendWalk(win, c, b[2], b[3], 0, { n: 300 });
    } catch (_) {}
  }
}
function unblend() {
  for (var k in blended) { try { blended[k].layer().setCompositingFilter_(null); } catch (_) {} }
  blended = {};
}

// ---- Viên đen che camera + cảm biến (chỉ hiện khi đảo thu gọn nếu bật) ----
var idle = { w: 125, h: 37, measured: false }, spot = { x: null, y: 14 }, caps = {};
function scan(list) {
  var out = { expanded: false, size: "", wins: {} };
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (!win) continue;
      out.wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var b = c.bounds();
      if (b[3] > 60) { out.expanded = true; out.size = Math.round(b[2]) + "x" + Math.round(b[3]); continue; }
      var f = c.convertRect_toView_(b, win);
      if (f[2] < 100 || f[3] < 30) continue;
      if (f[2] <= 135 && f[3] <= 42 && (!idle.measured || f[2] < idle.w)) idle = { w: f[2], h: f[3], measured: true };
      var mid = Number(win.bounds()[2]) / 2;
      spot.x = (f[0] <= mid && f[0] + f[2] >= mid) ? null : f[0] + f[2] / 2;
      spot.y = f[1];
    } catch (_) {}
  }
  return out;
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
var shima = false, expanded = false, pending = false, busy = false, big = {};
function apply() {
  if (!enabled || busy) return;
  busy = true;
  try {
    var list = containers();
    shima = hasShima(list);
    var state = scan(list);
    if (state.expanded !== expanded) {
      expanded = state.expanded;
      log("[LiquidIsland] " + (expanded ? "mở rộng " + state.size : "thu gọn"));
    }
    if (cfg.native) {
      for (var n = 0; n < list.length; n++) {
        try { applyNative(list[n]); } catch (e) { once("native" + e, "kính: " + e); }
      }
    }
    setParentAlpha(list, 0);
    clearBlack(list);
    for (var i = 0; i < list.length; i++) {
      try {
        var cb = list[i].bounds();
        if (cb[3] > 60) {
          var cr = Number(list[i].layer().cornerRadius());
          if (!(cr > 0)) list[i].layer().setCornerRadius_(Math.min(cb[3] / 2, 44));
          list[i].layer().setCornerCurve_("continuous");
        }
        if (!cfg.native) updateGlass(list[i], cb);
        placeCap(list[i], cb);
      } catch (e) { log("[LiquidIsland] glass: " + e); }
    }
    blendWave(list);
  } catch (e) { log("[LiquidIsland] " + e); }
  busy = false;
}
function keep() {
  if (!enabled) return;
  try { setParentAlpha(containers(), 0); } catch (_) {}
}
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.04, function () { apply(); after(0.35, function () { pending = false; apply(); }); });
}
function restore() {
  restoreNative(); restoreParents(); restoreBlack(); removeHosts(); removeCaps(); unblend();
  idle.measured = false; expanded = false; big = {};
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled || busy) return;
  try {
    var b = self.bounds(), k = ptr(self), now = b[3] > 60;
    if (big[k] !== now) { big[k] = now; apply(); }
    else {
      if (cfg.native) applyNative(self); else updateGlass(self, b);
      placeCap(self, b);
    }
  } catch (e) { log("[LiquidIsland] " + e); }
  schedule();
});
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });

readPrefs();
log("[LiquidIsland] 12.1.0 ready, cách gắn kính: " + (cfg.native ? "như bản gốc" : "lớp riêng"));
after(0.6, apply);
every(0.5, keep);
every(1.0, apply);
onPrefs(function () { restore(); readPrefs(); apply(); });
onSwitch(function (s) { switchOn = !!s; readPrefs(); if (enabled) apply(); else restore(); });
