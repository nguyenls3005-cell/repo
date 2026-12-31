// ShimaStyle 2.0.0 (jinsb port of 34306/ShimaStyle)
// Places a full-bleed custom image (URL or local file path) — or live album art when playing
// music — clipped cleanly behind Dynamic Island content with a subtle glass border ring.
// Zero log spam, crash-free, clean restore.
var enabled = true;
var BG_TAG = 770054;
var BORDER_TAG = 770055;
var overlays = {};   // container ptr -> {v, bg, iv, o}
var cleared = {};    // view ptr -> {v, c}
var cachedSrc = "";
var cachedImg = null;
var triedSrc = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function sizeOf(v) { try { var f = v.frame(); return [f[2], f[3]]; } catch (_) { return [0, 0]; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function parseHex(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col), n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.08 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.08 && n[1] < 0.08 && n[2] < 0.08 && n[3] > 0.5;
}
function borderColor() {
  var op = Number(pref("borderAlpha"));
  if (isNaN(op)) op = 35;
  var a = Math.max(0, Math.min(100, op)) / 100;
  var mode = String(pref("borderStyle") || "White Glass");
  var rgb = [1, 1, 1];
  if (mode === "Cyan") rgb = [0.0, 0.9, 1.0];
  if (mode === "Gold") rgb = [1.0, 0.84, 0.3];
  if (mode === "Pink") rgb = [1.0, 0.45, 0.72];
  if (mode === "Custom") rgb = parseHex(pref("customColor")) || rgb;
  return cls("UIColor").colorWithRed_green_blue_alpha_(rgb[0], rgb[1], rgb[2], a);
}

function loadCustomImage() {
  var src = String(pref("imageSource") || "").trim();
  if (!src) { cachedSrc = ""; cachedImg = null; triedSrc = false; return null; }
  if (src === cachedSrc && triedSrc) return cachedImg;
  cachedSrc = src;
  triedSrc = true;
  cachedImg = null;
  try {
    if (/^https?:\/\//i.test(src)) {
      var url = cls("NSURL").URLWithString_(src);
      var data = cls("NSData").dataWithContentsOfURL_(url);
      if (data) cachedImg = cls("UIImage").imageWithData_(data);
    } else {
      cachedImg = cls("UIImage").imageWithContentsOfFile_(src);
    }
  } catch (_) { cachedImg = null; }
  return cachedImg;
}

// Find live album artwork UIImage inside the expanded Dynamic Island (when playing music).
function findArtwork(v, depth) {
  if (!v || depth > 10) return null;
  try {
    var tag = v.tag();
    if (tag === BG_TAG || tag === BORDER_TAG) return null;
    var cn = className(v);
    if (cn.indexOf("UIImageView") >= 0) {
      var sz = sizeOf(v);
      // Artwork thumbnails are square-ish and >= 34pt (not tiny status icons)
      if (sz[0] >= 34 && sz[1] >= 34 && Math.abs(sz[0] - sz[1]) <= 24) {
        var img = v.image();
        if (img) return img;
      }
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) {
      var hit = findArtwork(subs[i], depth + 1);
      if (hit) return hit;
    }
  } catch (_) {}
  return null;
}

// Clear opaque black background layers inside the island so the custom image shines through.
function clearBlackLayers(v, depth) {
  if (!v || depth > 6) return;
  try {
    var tag = v.tag();
    if (tag === BG_TAG || tag === BORDER_TAG) return;
    var lower = className(v).toLowerCase();
    if (/imageview|label|glyph|capackage|button/.test(lower)) return;
    var k = ptr(v);
    if (!cleared[k] && isBlack(v.backgroundColor())) {
      cleared[k] = { v: v, c: v.backgroundColor() };
    }
    if (cleared[k]) v.setBackgroundColor_(cls("UIColor").clearColor());
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) clearBlackLayers(subs[i], depth + 1);
  } catch (_) {}
}

function restoreCleared() {
  for (var k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  cleared = {};
}

function findContainers(out) {
  var allWins = views("UIWindow") || [];
  var seen = {};
  for (var i = 0; i < allWins.length; i++) {
    try {
      var w = allWins[i];
      if (!/Aperture|DynamicIsland/i.test(className(w))) continue;
      walkFind(w, out, seen, 0);
    } catch (_) {}
  }
  if (!out.length) {
    var direct = views("SBSystemApertureContainerView") || [];
    for (var j = 0; j < direct.length; j++) {
      var k = ptr(direct[j]);
      if (!seen[k]) { seen[k] = 1; out.push(direct[j]); }
    }
  }
}
function walkFind(v, out, seen, depth) {
  if (!v || depth > 7) return;
  try {
    if (className(v) === "SBSystemApertureContainerView") {
      var k = ptr(v);
      if (!seen[k]) { seen[k] = 1; out.push(v); }
      return;
    }
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) walkFind(subs[i], out, seen, depth + 1);
  } catch (_) {}
}

function updateContainer(c, customImg, useArt, bgAlpha, bColor, bWidth, compactOn) {
  var k = ptr(c);
  var sz = sizeOf(c), w = sz[0], h = sz[1];
  var visible = !c.isHidden() && Number(c.alpha()) > 0.01 && w >= 60 && h >= 24;
  var expanded = h >= 48 || w > 145;

  var rec = overlays[k];
  if (!visible || (!expanded && !compactOn)) {
    if (rec) {
      try { rec.bg.setHidden_(true); rec.o.setHidden_(true); } catch (_) {}
    }
    return;
  }

  if (!rec) {
    var bg = cls("UIView").alloc().initWithFrame_(c.bounds());
    bg.setTag_(BG_TAG);
    bg.setUserInteractionEnabled_(false);
    bg.setClipsToBounds_(true);
    bg.setAutoresizingMask_(18);
    bg.setBackgroundColor_(cls("UIColor").clearColor());

    var iv = cls("UIImageView").alloc().initWithFrame_(bg.bounds());
    iv.setContentMode_(2); // UIViewContentModeScaleAspectFill
    iv.setClipsToBounds_(true);
    iv.setAutoresizingMask_(18);
    bg.addSubview_(iv);

    var ov = cls("UIView").alloc().initWithFrame_(c.bounds());
    ov.setTag_(BORDER_TAG);
    ov.setUserInteractionEnabled_(false);
    ov.setBackgroundColor_(cls("UIColor").clearColor());
    ov.setAutoresizingMask_(18);

    whenGone(bg, "setHidden:", 1);
    whenGone(ov, "setHidden:", 1);

    c.insertSubview_atIndex_(bg, 0);
    c.addSubview_(ov);
    try { ov.layer().setZPosition_(9000); } catch (_) {}
    rec = overlays[k] = { v: c, bg: bg, iv: iv, o: ov };
  }

  var img = customImg;
  if (!img && useArt && expanded) img = findArtwork(c, 0);

  var r = 0;
  try { r = Number(c.layer().cornerRadius()); } catch (_) {}
  if (isNaN(r) || r <= 0) r = Math.min(w, h) / 2;

  rec.bg.setFrame_(c.bounds());
  rec.bg.layer().setCornerRadius_(r);
  rec.bg.layer().setCornerCurve_("continuous");
  rec.bg.setClipsToBounds_(true);

  if (img) {
    clearBlackLayers(c, 0);
    rec.iv.setFrame_(rec.bg.bounds());
    rec.iv.setImage_(img);
    rec.iv.setAlpha_(bgAlpha);
    rec.bg.setHidden_(false);
    try { c.sendSubviewToBack_(rec.bg); } catch (_) {}
  } else {
    rec.bg.setHidden_(true);
  }

  rec.o.setFrame_(c.bounds());
  var ol = rec.o.layer();
  ol.setCornerRadius_(r);
  ol.setCornerCurve_("continuous");
  ol.setBorderWidth_(bWidth);
  try { ol.setBorderColor_(bColor.CGColor()); } catch (_) {}
  rec.o.setHidden_(false);
  try { c.bringSubviewToFront_(rec.o); } catch (_) {}
}

function restore() {
  for (var k in overlays) {
    try { overlays[k].bg.removeFromSuperview(); overlays[k].o.removeFromSuperview(); } catch (_) {}
  }
  overlays = {};
  restoreCleared();
}

function apply() {
  if (!enabled) return;
  try {
    var containers = [];
    findContainers(containers);
    if (!containers.length) return;
    var customImg = loadCustomImage();
    var useArt = pref("useAlbumArt") !== false && pref("useAlbumArt") !== 0;
    var op = Number(pref("bgOpacity"));
    if (isNaN(op)) op = 75;
    var bgAlpha = Math.max(0.05, Math.min(1.0, op / 100));
    var bColor = borderColor();
    var bWidth = Number(pref("borderWidth"));
    if (isNaN(bWidth) || bWidth <= 0) bWidth = 1.5;
    var compactOn = !!pref("showWhenCompact");
    for (var i = 0; i < containers.length; i++) {
      updateContainer(containers[i], customImg, useArt, bgAlpha, bColor, bWidth, compactOn);
    }
  } catch (_) {}
}

after(0.8, apply);
every(0.4, apply);
onPrefs(function () { cachedSrc = ""; triedSrc = false; cachedImg = null; apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
