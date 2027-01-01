// CCPolish 1.0.0 - Tùy chỉnh tự do Trung tâm điều khiển (màu ô, độ trong, độ mờ nền, bo góc, viền).
var enabled = true;
var PLATE = 770018;
var saved = {};
var savedBg = {};
var lastSig = "";

function plog(msg) { log("[CCPolish] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }
function isFullScreen(w, h) { return (w > 330 && h > 480) || h > 650; }

function parseHex(hex, fallback) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return fallback;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

function num(key, def, min, max) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  var n = Number(v);
  if (isNaN(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function readCfg() {
  return {
    tint: parseHex(pref("tintColor"), [0.11, 0.11, 0.12]),
    opacity: num("opacity", 52, 0, 100) / 100,
    blur: num("blurStrength", 80, 0, 100) / 100,
    bgDim: num("bgDim", 18, 0, 80) / 100,
    rSmall: num("cornerSmall", 32, 8, 44),
    rLarge: num("cornerLarge", 28, 8, 48),
    bw: num("borderWidth", 0.75, 0, 3.0),
    bc: parseHex(pref("borderColor"), [1, 1, 1]),
    bo: num("borderOpacity", 22, 0, 100) / 100
  };
}

function recipeOf(v) {
  if (className(v).indexOf("MTMaterial") >= 0) {
    try { return String(v.recipeName() || "").toLowerCase(); } catch (_) {}
  }
  return "";
}

function shouldStyleTile(v, name, recipe) {
  try { if (v.tag() === PLATE) return true; } catch (_) {}
  if (/ccuicontentmodulecontentcontainerview|ccuipodlayoutview|mediacontrolsmodulesessionview|ccuicontroltemplateview|ccuibuttonmoduleview|_ccuibaseslidercontentview|ccuiroundbutton|mtmaterial/.test(name)) {
    if (recipe.indexOf("highlight") >= 0 || recipe.indexOf("modulefill") >= 0 || recipe.indexOf("overlay") >= 0) return false;
    return true;
  }
  return false;
}

function saveLayer(l) {
  var k = ptr(l);
  if (saved[k]) return saved[k];
  var rec = { l: l, r: 0, c: "continuous", m: false, bw: 0, bc: null, bg: null };
  try { rec.r = Number(l.cornerRadius()); } catch (_) {}
  try { rec.c = String(l.cornerCurve() || "continuous"); } catch (_) {}
  try { rec.m = !!l.masksToBounds(); } catch (_) {}
  try { rec.bw = Number(l.borderWidth()); } catch (_) {}
  try { rec.bc = l.borderColor(); } catch (_) {}
  try { rec.bg = l.backgroundColor(); } catch (_) {}
  saved[k] = rec;
  return rec;
}

function applyBackdrop(v, cfg) {
  var k = ptr(v);
  if (!savedBg[k]) {
    var a = 1, bg = null;
    try { a = Number(v.alpha()); } catch (_) {}
    try { bg = v.backgroundColor(); } catch (_) {}
    savedBg[k] = { v: v, a: a, bg: bg };
  }
  try { v.setAlpha_(cfg.blur); } catch (_) {}
  if (cfg.bgDim > 0.01) {
    try {
      v.setBackgroundColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0, 0, 0, cfg.bgDim));
    } catch (_) {}
  }
}

function styleTile(v, name, recipe, w, h, cfg, tileCol, borderCG) {
  var isPlate = false;
  try { isPlate = v.tag() === PLATE; } catch (_) {}
  var l = v.layer();
  saveLayer(l);

  var maxR = Math.min(w, h) / 2;
  var r = Math.min(maxR, Math.min(w, h) <= 100 ? cfg.rSmall : cfg.rLarge);
  var curve = (Math.abs(w - h) < 2 && w <= 100 && r >= maxR - 0.5) ? "circular" : "continuous";

  try {
    l.setCornerRadius_(r);
    l.setCornerCurve_(curve);
    l.setMasksToBounds_(true);
    v.setClipsToBounds_(true);
  } catch (_) {}

  try {
    if (cfg.bw > 0 && cfg.bo > 0) {
      l.setBorderWidth_(cfg.bw);
      l.setBorderColor_(borderCG);
    } else {
      l.setBorderWidth_(0);
    }
  } catch (_) {}

  if (isPlate || name.indexOf("ccuicontentmodulecontentcontainerview") >= 0) {
    try { v.setBackgroundColor_(tileCol); } catch (_) {}
  }
}

function walk(v, depth, cfg, tileCol, borderCG, stats) {
  if (!v || depth > 14) return;
  try {
    var name = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|artwork|symbolview|marquee/.test(name)) return;
    var sz = sizeOf(v), w = sz[0], h = sz[1];
    var recipe = recipeOf(v);

    if (isFullScreen(w, h) && (name.indexOf("mtmaterial") >= 0 || recipe.indexOf("overlay") >= 0 || recipe.indexOf("fullscreen") >= 0)) {
      applyBackdrop(v, cfg);
      stats.bg++;
    } else if (w >= 40 && h >= 40 && !isFullScreen(w, h) && shouldStyleTile(v, name, recipe)) {
      styleTile(v, name, recipe, w, h, cfg, tileCol, borderCG);
      stats.tiles++;
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, cfg, tileCol, borderCG, stats);
  } catch (_) {}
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
  var k;
  for (k in saved) {
    try {
      var rec = saved[k];
      rec.l.setCornerRadius_(rec.r);
      rec.l.setCornerCurve_(rec.c);
      rec.l.setMasksToBounds_(rec.m);
      rec.l.setBorderWidth_(rec.bw);
      if (rec.bc) rec.l.setBorderColor_(rec.bc);
      if (rec.bg) rec.l.setBackgroundColor_(rec.bg);
    } catch (_) {}
  }
  for (k in savedBg) {
    try {
      var b = savedBg[k];
      b.v.setAlpha_(b.a);
      if (b.bg) b.v.setBackgroundColor_(b.bg);
    } catch (_) {}
  }
  saved = {};
  savedBg = {};
  lastSig = "";
}

function apply() {
  if (!enabled) return;
  var roots = ccRoots();
  if (!roots.length) { lastSig = ""; return; }
  var cfg = readCfg();
  var C = cls("UIColor");
  var tileCol = C.colorWithRed_green_blue_alpha_(cfg.tint[0], cfg.tint[1], cfg.tint[2], cfg.opacity);
  var borderCol = C.colorWithRed_green_blue_alpha_(cfg.bc[0], cfg.bc[1], cfg.bc[2], cfg.bo);
  var borderCG = null;
  try { borderCG = borderCol.CGColor(); } catch (_) {}

  var stats = { tiles: 0, bg: 0 };
  for (var i = 0; i < roots.length; i++) walk(roots[i], 0, cfg, tileCol, borderCG, stats);
  var sig = stats.tiles + "|" + stats.bg + "|" + Math.round(cfg.opacity * 100) + "|" + cfg.rSmall + "|" + cfg.rLarge + "|" + cfg.bw;
  if (sig !== lastSig) {
    lastSig = sig;
    plog("Áp dụng CC: ô=" + stats.tiles + " nền=" + stats.bg + " đục=" + Math.round(cfg.opacity * 100) + "% mờ=" + Math.round(cfg.blur * 100) + "% r=" + cfg.rSmall + "/" + cfg.rLarge + " viền=" + cfg.bw + "pt");
  }
}

plog("1.0.0 sẵn sàng");
after(0.8, apply);
every(0.5, apply);
onPrefs(function () { plog("Đổi cài đặt"); restore(); apply(); });
onSwitch(function (s) {
  enabled = !!s;
  plog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) apply(); else restore();
});
