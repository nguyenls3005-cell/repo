// SolariumCCFix 2.5.0 - Sửa lỗi các ô CC bị trắng đặc (UIDynamicSystemColor systemBackgroundColor) trên iOS 27.2.1
// Việt hoá hoàn toàn tuỳ chọn + ghi log đầy đủ mọi hoạt động (quét, tạo plate, tô lại view/layer, khôi phục, lỗi).
var enabled = true;
var PLATE = 770018;
var plates = {};     // material ptr -> {m, p, key}
var painted = {};    // view ptr -> {v, c}
var lpainted = {};   // layer ptr -> {l, c}
var lastRootSig = "";
var errCount = 0;

function slog(msg) { log("[SolariumCCFix] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function isFullScreen(w, h) { return (w > 330 && h > 480) || h > 650; }
function fmtColor(col) { return String(col || "nil").slice(0, 80); }

function recipeOf(v) {
  var vn = className(v);
  if (vn.indexOf("MTMaterial") >= 0) {
    try { return String(v.recipeName() || "").toLowerCase(); } catch (_) {}
  }
  try {
    var l = v.layer();
    if (l && className(l).indexOf("MTMaterial") >= 0) {
      return String(l.recipeName() || "").toLowerCase();
    }
  } catch (_) {}
  return "";
}

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function readConfig() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 55;
  var a = Math.max(0, Math.min(100, op)) / 100;
  var mode = String(pref("tintMode") || "Tối (iOS 18)");
  var rgb = [0.11, 0.11, 0.12];
  var label = "Tối (iOS 18)";
  if (mode === "Đen thuần" || mode === "Pure Black") {
    rgb = [0, 0, 0];
    label = "Đen thuần";
  } else if (mode === "Tùy chỉnh" || mode === "Custom") {
    var hex = parseHex(pref("customColor"));
    if (hex) rgb = hex;
    label = "Tùy chỉnh(" + String(pref("customColor") || "#1C1C1E") + ")";
  }
  return { op: Math.round(a * 100), a: a, rgb: rgb, mode: label };
}

function glassColor(cfg) {
  return cls("UIColor").colorWithRed_green_blue_alpha_(cfg.rgb[0], cfg.rgb[1], cfg.rgb[2], cfg.a);
}

function radiusFor(w, h) {
  var s = Math.min(w, h);
  return s <= 100 ? s / 2 : 25;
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

function makePlate(frame, color) {
  var p = cls("UIView").alloc().initWithFrame_(frame);
  p.setBackgroundColor_(color);
  p.setTag_(PLATE);
  p.setUserInteractionEnabled_(false);
  p.setAutoresizingMask_(18);
  p.setClipsToBounds_(true);
  try { p.layer().setMasksToBounds_(true); } catch (_) {}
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
    var p = makePlate(m.frame(), color);
    whenGone(p, "setHidden:", 1);
    whenGone(m, "setHidden:", 0);
    try { parent.insertSubview_belowSubview_(p, m); }
    catch (_) { parent.insertSubview_atIndex_(p, 0); }
    rec = plates[key] = { m: m, p: p, key: "" };
    isNew = true;
    stats.platesNew++;
  }
  var r = radiusFor(w, h);
  try {
    var own = Number(m.layer().cornerRadius());
    if (own > 4 && own <= Math.min(w, h) / 2) r = own;
  } catch (_) {}
  var rKey = [Math.round(w), Math.round(h), Math.round(r), cfg.op, cfg.mode].join("|");
  rec.p.setFrame_(m.frame());
  rec.p.setBackgroundColor_(color);
  var pl = rec.p.layer();
  pl.setCornerRadius_(r);
  pl.setCornerCurve_(Math.abs(w - h) < 2 && w <= 100 ? "circular" : "continuous");
  pl.setMasksToBounds_(true);
  rec.p.setHidden_(false);
  m.setHidden_(true);
  if (isNew || rec.key !== rKey) {
    rec.key = rKey;
    stats.platesUpdated++;
    if (stats.samples.length < 6) {
      stats.samples.push("plate(" + (isNew ? "mới" : "cập nhật") + "): " + className(m) + " " + Math.round(w) + "x" + Math.round(h) + " r=" + Math.round(r) + " recipe=" + (recipe || "-"));
    }
  }
}

function isModuleContainer(name) {
  return name.indexOf("ccuicontentmodulecontentcontainerview") >= 0 ||
         name.indexOf("ccuipodlayoutview") >= 0 ||
         name.indexOf("mediacontrolsmodulesessionview") >= 0 ||
         name.indexOf("_ccuibaseslidercontentview") >= 0 ||
         name.indexOf("ccuicontroltemplateview") >= 0 ||
         name.indexOf("ccuibuttonmoduleview") >= 0;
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
        if (stats.samples.length < 6) stats.samples.push("layer: " + className(l) + " " + Math.round(b[2]) + "x" + Math.round(b[3]) + " cũ=" + fmtColor(bg));
      }
      l.setBackgroundColor_(cgColor);
    }
    var kids = l.sublayers() || [];
    for (var i = 0; i < kids.length; i++) fixLayerBg(kids[i], cgColor, depth + 1, stats);
  } catch (e) {
    if (errCount++ < 30) slog("Lỗi fixLayerBg: " + e);
  }
}

function walk(v, color, cgColor, cfg, inSlider, inModule, depth, stats) {
  if (!v || depth > 14) return;
  try {
    if (v.tag() === PLATE) return;
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee|overlaybackground/.test(name)) return;
    stats.visited++;
    var sz = sizeOf(v), w = sz[0], h = sz[1];
    if (isModuleContainer(name)) inModule = true;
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
            if (stats.samples.length < 6) stats.samples.push("view: " + className(v) + " " + Math.round(w) + "x" + Math.round(h) + " cũ=" + fmtColor(bg));
          }
          v.setBackgroundColor_(color);
          try { v.setClipsToBounds_(true); } catch (_) {}
        }
        if ((w > 100 && h > 100) || (inSlider && !isSliderFill)) {
          fixLayerBg(v.layer(), cgColor, 0, stats);
        }
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], color, cgColor, cfg, inSlider, inModule, depth + 1, stats);
  } catch (e) {
    if (errCount++ < 30) slog("Lỗi walk: " + e);
  }
}

function ccRoots() {
  var out = [];
  var all = views("UIWindow") || [];
  for (var i = 0; i < all.length; i++) {
    try {
      var w = all[i];
      if (!/ControlCenter|CCUI/i.test(className(w))) continue;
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
  var np = Object.keys(plates).length;
  var nv = Object.keys(painted).length;
  var nl = Object.keys(lpainted).length;
  var k;
  for (k in plates) { try { plates[k].p.removeFromSuperview(); plates[k].m.setHidden_(false); } catch (_) {} }
  for (k in painted) { try { painted[k].v.setBackgroundColor_(painted[k].c); } catch (_) {} }
  for (k in lpainted) { try { lpainted[k].l.setBackgroundColor_(lpainted[k].c); } catch (_) {} }
  plates = {}; painted = {}; lpainted = {};
  lastRootSig = "";
  if (np + nv + nl > 0) slog("Đã khôi phục: plate=" + np + " view=" + nv + " layer=" + nl);
}

function apply() {
  if (!enabled) return;
  var roots = ccRoots();
  if (!roots.length) {
    if (lastRootSig !== "") {
      lastRootSig = "";
      slog("Trung tâm điều khiển đã đóng");
    }
    return;
  }
  var rootNames = [];
  for (var r = 0; r < roots.length; r++) rootNames.push(className(roots[r]));
  var sig = rootNames.join(",");
  var cfg = readConfig();
  var color = glassColor(cfg);
  var cgColor = null;
  try { cgColor = color.CGColor(); } catch (_) {}

  var stats = { visited: 0, platesNew: 0, platesUpdated: 0, viewsNew: 0, layersNew: 0, samples: [] };
  for (var i = 0; i < roots.length; i++) {
    var rName = className(roots[i]).toLowerCase();
    walk(roots[i], color, cgColor, cfg, false, isModuleContainer(rName), 0, stats);
  }

  if (sig !== lastRootSig || stats.platesNew || stats.platesUpdated || stats.viewsNew || stats.layersNew) {
    lastRootSig = sig;
    slog("Quét CC roots=" + roots.length + " [" + sig + "] duyệt=" + stats.visited +
      " | style=" + cfg.mode + " đục=" + cfg.op + "%" +
      " | plate mới=" + stats.platesNew + " cập nhật=" + stats.platesUpdated +
      " view mới=" + stats.viewsNew + " layer mới=" + stats.layersNew +
      " (tổng p=" + Object.keys(plates).length + " v=" + Object.keys(painted).length + " l=" + Object.keys(lpainted).length + ")");
    for (var s = 0; s < stats.samples.length; s++) slog("  -> " + stats.samples[s]);
  }
}

var initCfg = readConfig();
slog("2.5.0 sẵn sàng | style=" + initCfg.mode + " đục=" + initCfg.op + "% custom=" + String(pref("customColor") || "#1C1C1E"));
after(0.8, apply);
every(0.5, apply);
onPrefs(function () {
  var c = readConfig();
  slog("Đổi cài đặt: style=" + c.mode + " đục=" + c.op + "%");
  restore();
  apply();
});
onSwitch(function (s) {
  enabled = !!s;
  slog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) apply(); else restore();
});
