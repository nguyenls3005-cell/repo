// ControlCenter 18 (com.custom.cc18port) 1.0.0
// Port chuẩn Trung tâm điều khiển iOS 18 lên iOS 27:
// - Nền mờ tối sâu (Gaussian dim blur) thay thế nền lỏng sáng của iOS 27
// - Thay thế MTMaterialView & UIDynamicSystemColor trắng đặc trong module bằng kính mờ tối chuẩn iOS 18
// - Hình học chuẩn iOS 18: nút tròn (circular, r=min/2), ô lớn 2x2/ngang (continuous, r=25pt)
// - Bảo toàn phần fill trắng bên trong thanh trượt âm lượng & độ sáng
var enabled = true;
var PLATE_TAG = 780018;
var BACKDROP_TAG = 780019;

var plates = {};     // ptr -> { m, p, key }
var painted = {};    // ptr -> { v, c }
var lpainted = {};   // ptr -> { l, c }
var rounded = {};    // ptr -> { l, r, c, m }
var backdrops = {};  // ptr -> blurView
var lastRootSig = "";
var errCount = 0;

function clog(msg) { log("[CC18Port] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function clsName(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [Number(f[2]), Number(f[3])]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function isFullScreen(w, h) { return (w > 330 && h > 480) || h > 650; }

function readCfg() {
  var t = String(pref("theme") || "iOS 18 Chuẩn");
  var oled = (t.indexOf("OLED") >= 0 || t.indexOf("Đen sâu") >= 0);
  var border = pref("showBorder");
  if (border === undefined || border === null) border = true;
  else border = !(border === false || border === 0 || border === "0" || border === "false");
  return {
    name: oled ? "iOS 18 Đen sâu OLED" : "iOS 18 Chuẩn",
    rgb: oled ? [0.02, 0.02, 0.03] : [0.11, 0.11, 0.12],
    plateAlpha: oled ? 0.68 : 0.56,
    dimAlpha: oled ? 0.42 : 0.24,
    border: border
  };
}

function plateColor(cfg) {
  return cls("UIColor").colorWithRed_green_blue_alpha_(cfg.rgb[0], cfg.rgb[1], cfg.rgb[2], cfg.plateAlpha);
}

function borderCG(cfg) {
  if (!cfg.border) return null;
  try {
    return cls("UIColor").colorWithWhite_alpha_(1.0, 0.085).CGColor();
  } catch (_) { return null; }
}

function recipeOf(v) {
  if (clsName(v).indexOf("MTMaterial") >= 0) {
    try { return String(v.recipeName() || "").toLowerCase(); } catch (_) {}
  }
  try {
    var l = v.layer();
    if (l && clsName(l).indexOf("MTMaterial") >= 0) return String(l.recipeName() || "").toLowerCase();
  } catch (_) {}
  return "";
}

function isBright(col) {
  if (!col) return false;
  var s = String(col);
  if (s.indexOf("systemBackgroundColor") >= 0 ||
      s.indexOf("secondarySystemBackgroundColor") >= 0 ||
      s.indexOf("tertiarySystemBackgroundColor") >= 0 ||
      s.indexOf("systemGroupedBackgroundColor") >= 0) {
    if (s.indexOf("alpha = 0,") >= 0 || s.indexOf("alpha=0") >= 0) return false;
    return true;
  }
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] > 0.78 && n[1] > 0.45;
  return n.length >= 4 && n[0] > 0.78 && n[1] > 0.78 && n[2] > 0.78 && n[3] > 0.45;
}

function isModuleContainer(name) {
  return /ccuicontentmodulecontentcontainerview|ccuipodlayoutview|mediacontrolsmodulesessionview|_ccuibaseslidercontentview|ccuicontroltemplateview|ccuibuttonmoduleview|ccuiconnectivity/.test(name);
}

function radiusFor(w, h) {
  if (w <= 48 || h <= 48 || isFullScreen(w, h)) return null;
  if (Math.min(w, h) <= 100) return Math.floor(Math.min(w, h) / 2);
  return 25; // Chuẩn iOS 18 Control Center 2x2 / module lớn
}

function applyCorner(v, w, h, cfg) {
  var r = radiusFor(w, h);
  if (r === null) return;
  try {
    var l = v.layer();
    var k = ptr(l);
    if (!rounded[k]) {
      rounded[k] = {
        l: l,
        r: Number(l.cornerRadius()),
        c: String(l.cornerCurve() || "continuous"),
        m: !!l.masksToBounds()
      };
    }
    var curve = (Math.abs(w - h) < 2 && w <= 100) ? "circular" : "continuous";
    if (Number(l.cornerRadius()) !== r) l.setCornerRadius_(r);
    l.setCornerCurve_(curve);
    l.setMasksToBounds_(true);
    try { v.setClipsToBounds_(true); } catch (_) {}
  } catch (_) {}
}

function makePlate(frame, color, cfg) {
  var p = cls("UIView").alloc().initWithFrame_(frame);
  p.setBackgroundColor_(color);
  p.setTag_(PLATE_TAG);
  p.setUserInteractionEnabled_(false);
  p.setAutoresizingMask_(18);
  p.setClipsToBounds_(true);
  var l = p.layer();
  l.setMasksToBounds_(true);
  if (cfg.border) {
    l.setBorderWidth_(0.5);
    var bcg = borderCG(cfg);
    if (bcg) l.setBorderColor_(bcg);
  }
  return p;
}

function handleMaterial(m, inSlider, color, cfg, stats) {
  var sz = sizeOf(m), w = sz[0], h = sz[1];
  if (w < 36 || h < 36 || isFullScreen(w, h)) return;
  var recipe = recipeOf(m);
  if (recipe.indexOf("overlay") >= 0 || recipe.indexOf("fullscreen") >= 0) return;
  var highlight = recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0;
  var bigBlock = w > 100 && h > 100;
  if (highlight && !bigBlock) return;
  if (inSlider && highlight) return;

  var key = ptr(m), rec = plates[key], isNew = false;
  if (!rec) {
    if (m.isHidden()) return;
    var parent = m.superview();
    if (!parent) return;
    var p = makePlate(m.frame(), color, cfg);
    whenGone(p, "setHidden:", 1);
    whenGone(m, "setHidden:", 0);
    try { parent.insertSubview_belowSubview_(p, m); }
    catch (_) { parent.insertSubview_atIndex_(p, 0); }
    rec = plates[key] = { m: m, p: p, key: "" };
    isNew = true;
    stats.platesNew++;
  }

  var r = radiusFor(w, h);
  if (r === null) r = Math.min(w, h) / 2;
  var curve = (Math.abs(w - h) < 2 && w <= 100) ? "circular" : "continuous";
  var rk = [Math.round(w), Math.round(h), Math.round(r), cfg.name, cfg.border ? 1 : 0].join("|");
  rec.p.setFrame_(m.frame());
  rec.p.setBackgroundColor_(color);
  var pl = rec.p.layer();
  pl.setCornerRadius_(r);
  pl.setCornerCurve_(curve);
  pl.setMasksToBounds_(true);
  if (cfg.border) {
    pl.setBorderWidth_(0.5);
    var bcg = borderCG(cfg);
    if (bcg) pl.setBorderColor_(bcg);
  } else {
    pl.setBorderWidth_(0);
  }
  rec.p.setHidden_(false);
  m.setHidden_(true);
  if (isNew || rec.key !== rk) {
    rec.key = rk;
    stats.updated++;
  }
}

function fixLayerBg(l, cgColor, depth, stats) {
  if (!l || depth > 3) return;
  try {
    var b = l.bounds();
    if (!b || b[2] < 36 || b[3] < 36 || isFullScreen(b[2], b[3])) return;
    var k = ptr(l);
    var bg = l.backgroundColor();
    if (lpainted[k] || isBright(bg)) {
      if (!lpainted[k]) {
        lpainted[k] = { l: l, c: bg };
        stats.layersNew++;
      }
      l.setBackgroundColor_(cgColor);
    }
    var kids = l.sublayers() || [];
    for (var i = 0; i < kids.length; i++) fixLayerBg(kids[i], cgColor, depth + 1, stats);
  } catch (_) {}
}

function ensureBackdrop(win, cfg) {
  var k = ptr(win);
  var existing = backdrops[k];
  try {
    if (existing && existing.superview()) {
      existing.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, cfg.dimAlpha));
      existing.setFrame_(win.bounds());
      existing.setHidden_(false);
      return;
    }
  } catch (_) {}
  try {
    var UIBlurEffect = cls("UIBlurEffect");
    var UIVisualEffectView = cls("UIVisualEffectView");
    var effect = UIBlurEffect.effectWithStyle_(2); // UIBlurEffectStyleDark
    var bv = UIVisualEffectView.alloc().initWithEffect_(effect);
    bv.setTag_(BACKDROP_TAG);
    bv.setFrame_(win.bounds());
    bv.setAutoresizingMask_(18);
    bv.setUserInteractionEnabled_(false);
    bv.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, cfg.dimAlpha));
    whenGone(bv, "setHidden:", 1);
    win.insertSubview_atIndex_(bv, 0);
    backdrops[k] = bv;
  } catch (_) {}
}

function walk(v, color, cgColor, cfg, inSlider, inModule, depth, stats) {
  if (!v || depth > 14) return;
  try {
    var tg = 0;
    try { tg = Number(v.tag()); } catch (_) {}
    if (tg === PLATE_TAG || tg === BACKDROP_TAG) return;
    var name = clsName(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee|overlaybackground/.test(name)) return;
    var sz = sizeOf(v), w = sz[0], h = sz[1];
    if (isModuleContainer(name)) {
      inModule = true;
      applyCorner(v, w, h, cfg);
    }
    if (name.indexOf("slider") >= 0) inSlider = true;

    if (inModule && !isFullScreen(w, h)) {
      if (name.indexOf("mtmaterial") >= 0) {
        handleMaterial(v, inSlider, color, cfg, stats);
      } else if (w >= 36 && h >= 36) {
        var k = ptr(v);
        var isSliderFill = inSlider && name.indexOf("fill") >= 0;
        var bg = v.backgroundColor();
        if (!isSliderFill && (painted[k] || isBright(bg))) {
          if (!painted[k]) {
            painted[k] = { v: v, c: bg };
            stats.viewsNew++;
          }
          v.setBackgroundColor_(color);
          applyCorner(v, w, h, cfg);
        }
        if ((w > 100 && h > 100) || (inSlider && !isSliderFill)) {
          fixLayerBg(v.layer(), cgColor, 0, stats);
        }
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, cgColor, cfg, inSlider, inModule, depth + 1, stats);
  } catch (e) {
    if (errCount++ < 25) clog("Lỗi walk: " + e);
  }
}

function ccRoots() {
  var out = [];
  var all = views("UIWindow") || [];
  for (var i = 0; i < all.length; i++) {
    try {
      var w = all[i];
      if (!/ControlCenter|CCUI/i.test(clsName(w))) continue;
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
  for (k in rounded) {
    try {
      var rec = rounded[k];
      rec.l.setCornerRadius_(rec.r);
      rec.l.setCornerCurve_(rec.c);
      rec.l.setMasksToBounds_(rec.m);
    } catch (_) {}
  }
  for (k in backdrops) { try { backdrops[k].removeFromSuperview(); } catch (_) {} }
  plates = {}; painted = {}; lpainted = {}; rounded = {}; backdrops = {};
  lastRootSig = "";
}

function apply() {
  if (!enabled) return;
  var roots = ccRoots();
  if (!roots.length) {
    if (lastRootSig !== "") lastRootSig = "";
    return;
  }
  var rootNames = [];
  for (var r = 0; r < roots.length; r++) rootNames.push(clsName(roots[r]));
  var sig = rootNames.join(",");
  var cfg = readCfg();
  var color = plateColor(cfg);
  var cgColor = null;
  try { cgColor = color.CGColor(); } catch (_) {}

  var stats = { platesNew: 0, updated: 0, viewsNew: 0, layersNew: 0 };
  for (var i = 0; i < roots.length; i++) {
    var root = roots[i];
    if (clsName(root).indexOf("Window") >= 0) ensureBackdrop(root, cfg);
    walk(root, color, cgColor, cfg, false, isModuleContainer(clsName(root).toLowerCase()), 0, stats);
  }

  if (sig !== lastRootSig || stats.platesNew || stats.viewsNew || stats.layersNew) {
    lastRootSig = sig;
    clog("Port CC18 [" + cfg.name + "] roots=" + roots.length +
      " | plate mới=" + stats.platesNew + " view mới=" + stats.viewsNew + " layer mới=" + stats.layersNew);
  }
}

clog("1.0.0 sẵn sàng | " + readCfg().name);
after(0.8, apply);
every(0.5, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) {
  enabled = !!s;
  if (enabled) apply(); else restore();
});
