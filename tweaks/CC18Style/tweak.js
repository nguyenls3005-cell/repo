// CC18 Style 2.5.0 - Bo góc các ô Trung tâm điều khiển chuẩn iOS 18 trên iOS 27.2.1.
// Việt hoá tuỳ chọn + ghi log đầy đủ mọi thay đổi bo góc, roots, khôi phục và lỗi.
var enabled = true;
var PLATE = 770018;
var saved = {};
var appliedKey = {};
var lastRootSig = "";
var errCount = 0;

function clog(msg) { log("[CC18Style] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function isFullScreen(w, h) { return (w > 330 && h > 480) || h > 650; }

function readShape() {
  var s = String(pref("shape") || "iOS 18");
  var orig = (s === "CC18 gốc (25)" || s === "Original CC18 (25)");
  var big = Number(pref("largeRadius"));
  if (isNaN(big)) big = 32;
  return { shape: orig ? "CC18 gốc (25)" : "iOS 18", orig: orig, big: big };
}

function recipeOf(v) {
  if (className(v).indexOf("MTMaterial") >= 0) {
    try { return String(v.recipeName() || "").toLowerCase(); } catch (_) {}
  }
  try {
    var l = v.layer();
    if (l && className(l).indexOf("MTMaterial") >= 0) return String(l.recipeName() || "").toLowerCase();
  } catch (_) {}
  return "";
}

function radiusFor(w, h, cfg) {
  if (w <= 56 || h <= 56 || isFullScreen(w, h)) return null;
  if (h >= 300 && h <= 420 && w >= 90 && w <= 200) return null;
  if (Math.min(w, h) <= 100) return Math.floor(Math.min(w, h) / 2);
  if (cfg.orig) return 25;
  return cfg.big;
}

function shouldRound(v, name, recipe) {
  try { if (v.tag() === PLATE) return true; } catch (_) {}
  if (/ccuicontentmodule|ccuipodlayoutview|mediacontrolsmodulesessionview|ccuicontroltemplateview|ccuibuttonmoduleview|ccuiconnectivity|_ccuibaseslidercontentview|ccuiroundbutton|mtmaterial/.test(name)) {
    if (recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0 || recipe.indexOf("overlay") >= 0) return false;
    return true;
  }
  return false;
}

function setRadius(v, name, recipe, w, h, cfg, stats) {
  var r = radiusFor(w, h, cfg);
  if (r === null || !shouldRound(v, name, recipe)) return;
  var l = v.layer();
  var oldR = Number(l.cornerRadius());
  var oldM = false, oldC = "continuous";
  try { oldM = !!l.masksToBounds(); } catch (_) {}
  try { oldC = String(l.cornerCurve() || "continuous"); } catch (_) {}
  var key = ptr(l);
  if (!saved[key]) saved[key] = { l: l, r: oldR, c: oldC, m: oldM };

  var curve = (Math.abs(w - h) < 2 && w <= 100) ? "circular" : "continuous";
  var changed = (oldR !== r || oldC !== curve || !oldM);
  if (oldR !== r) l.setCornerRadius_(r);
  l.setCornerCurve_(curve);
  l.setMasksToBounds_(true);
  try { v.setClipsToBounds_(true); } catch (_) {}

  var ak = [Math.round(w), Math.round(h), r, curve].join("|");
  if (changed || appliedKey[key] !== ak) {
    appliedKey[key] = ak;
    stats.updated++;
    if (stats.samples.length < 8) {
      stats.samples.push(className(v) + " " + Math.round(w) + "x" + Math.round(h) + " r=" + Math.round(oldR) + "->" + r + " curve=" + curve + (recipe ? " recipe=" + recipe : ""));
    }
  }
}

function walk(v, depth, cfg, stats) {
  if (!v || depth > 14) return;
  try {
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|overlaybackground/.test(name)) return;
    stats.visited++;
    var sz = sizeOf(v);
    var recipe = recipeOf(v);
    setRadius(v, name, recipe, sz[0], sz[1], cfg, stats);
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, cfg, stats);
  } catch (e) {
    if (errCount++ < 30) clog("Lỗi walk: " + e);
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
  var n = Object.keys(saved).length;
  for (var k in saved) {
    try {
      var rec = saved[k];
      rec.l.setCornerRadius_(rec.r);
      rec.l.setCornerCurve_(rec.c);
      rec.l.setMasksToBounds_(rec.m);
    } catch (_) {}
  }
  saved = {};
  appliedKey = {};
  lastRootSig = "";
  if (n > 0) clog("Đã khôi phục bo góc cho " + n + " layer");
}

function apply() {
  if (!enabled) return;
  var roots = ccRoots();
  if (!roots.length) {
    if (lastRootSig !== "") {
      lastRootSig = "";
      clog("Trung tâm điều khiển đã đóng");
    }
    return;
  }
  var rootNames = [];
  for (var r = 0; r < roots.length; r++) rootNames.push(className(roots[r]));
  var sig = rootNames.join(",");
  var cfg = readShape();
  var stats = { visited: 0, updated: 0, samples: [] };
  for (var i = 0; i < roots.length; i++) walk(roots[i], 0, cfg, stats);

  if (sig !== lastRootSig || stats.updated > 0) {
    lastRootSig = sig;
    clog("Quét CC roots=" + roots.length + " [" + sig + "] duyệt=" + stats.visited +
      " | kiểu=" + cfg.shape + " r2x2=" + cfg.big +
      " | cập nhật=" + stats.updated + " (tổng lưu=" + Object.keys(saved).length + ")");
    for (var s = 0; s < stats.samples.length; s++) clog("  -> " + stats.samples[s]);
  }
}

var init = readShape();
clog("2.5.0 sẵn sàng | kiểu=" + init.shape + " r2x2=" + init.big);
after(0.8, apply);
every(0.5, apply);
onPrefs(function () {
  var c = readShape();
  clog("Đổi cài đặt: kiểu=" + c.shape + " r2x2=" + c.big);
  restore();
  apply();
});
onSwitch(function (s) {
  enabled = !!s;
  clog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) apply(); else restore();
});
