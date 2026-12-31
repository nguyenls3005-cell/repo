// ShimaStyle 2.5.0 - clean, stable Dynamic Island background image.
// Fixes:
// 1. Removes the broken black CAShapeLayer stroke border that stayed black and floated outside the pill.
// 2. Clears inner opaque black backing views/layers (including waveform/haptic/Face ID glyph boxes)
//    so the audio waveform and Face ID icon don't sit inside solid black squares over the photo.
// 3. Hides the image cleanly on the resting pill so no slivers peek out above/below the cutout.
// 4. Auto-optimizes Pexels URLs to stay under jinsb's 256 KB OS_dispatch_data bridge limit.
var enabled = true;
var BG_TAG = 770054;
var DEFAULT_PEXELS = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {};        // container ptr -> {v, bg, iv, oldBg, oldCorner}
var clearedViews = {}; // inner view ptr -> {v, c}
var clearedLayers = {}; // inner layer ptr -> {l, c}
var cachedPath = "";
var cachedImg = null;
var triedPath = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

function optimizeUrl(url) {
  var u = String(url || "").trim();
  if (!u) return "";
  var m = u.match(/^https?:\/\/images\.pexels\.com\/photos\/(\d+)\/[^?]+/i);
  if (m) {
    return "https://images.pexels.com/photos/" + m[1] + "/pexels-photo-" + m[1] + ".jpeg?auto=compress&cs=tinysrgb&w=640";
  }
  return u;
}

function selectedPath() {
  var preset = String(pref("imagePreset") || "Orange Ocean (Pexels)");
  if (preset === "None") return "";
  if (preset === "Orange Ocean (Pexels)") return DEFAULT_PEXELS;
  var custom = String(pref("customBackgroundImagePath") || "").trim();
  return custom ? optimizeUrl(custom) : DEFAULT_PEXELS;
}

function loadBgImage() {
  var path = selectedPath();
  if (!path) { cachedPath = ""; cachedImg = null; triedPath = false; return null; }
  if (path === cachedPath && triedPath) return cachedImg;
  cachedPath = path;
  triedPath = true;
  cachedImg = null;
  try {
    if (/^https?:\/\//i.test(path)) {
      var nsurl = cls("NSURL").URLWithString_(path);
      if (!nsurl) return null;
      var data = cls("NSData").dataWithContentsOfURL_(nsurl);
      if (!data) return null;
      var len = 0;
      try { len = Number(data.length()); } catch (_) { len = 0; }
      if (len > 0 && len <= 240000) {
        cachedImg = cls("UIImage").imageWithData_(data);
      } else {
        log("[ShimaStyle] image too large for jinsb bridge (" + len + " bytes), use <240KB URL");
      }
    } else {
      cachedImg = cls("UIImage").imageWithContentsOfFile_(path);
    }
  } catch (e) {
    cachedImg = null;
  }
  return cachedImg;
}

function bgOpacity() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  return Math.max(0, Math.min(1, op > 1 ? op / 100 : op));
}

function isOpaqueDark(col) {
  if (!col) return false;
  var s = String(col);
  if (s.indexOf("labelColor") >= 0) return false;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.12 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.12 && n[1] < 0.12 && n[2] < 0.12 && n[3] > 0.5;
}

// Clear opaque pure-black backing inside the island (including waveform & Face ID containers)
// so icons/waveforms blend cleanly over the background photo with NO black square behind them.
function clearInnerBlack(v, clear, clearCG, depth, state) {
  if (!v || depth > 8 || state.count > 160) return;
  try {
    if (v.tag() === BG_TAG) return;
    state.count++;
    var name = className(v).toLowerCase();
    // Skip image/artwork/text views themselves (only clear backgroundColor on views/layers).
    var isImg = /imageview|artwork/.test(name);
    if (!isImg && isOpaqueDark(v.backgroundColor())) {
      var k = ptr(v);
      if (!clearedViews[k]) clearedViews[k] = { v: v, c: v.backgroundColor() };
      v.setBackgroundColor_(clear);
    }
    try {
      var l = v.layer();
      if (l && !isImg && isOpaqueDark(l.backgroundColor())) {
        var lk = ptr(l);
        if (!clearedLayers[lk]) clearedLayers[lk] = { l: l, c: l.backgroundColor() };
        l.setBackgroundColor_(clearCG);
      }
    } catch (_) {}
    var subs = subviewsOf(v);
    for (var i = 0; i < subs.length; i++) {
      clearInnerBlack(subs[i], clear, clearCG, depth + 1, state);
    }
  } catch (_) {}
}

function restoreInnerBlack() {
  var k;
  for (k in clearedViews) { try { clearedViews[k].v.setBackgroundColor_(clearedViews[k].c); } catch (_) {} }
  for (k in clearedLayers) { try { clearedLayers[k].l.setBackgroundColor_(clearedLayers[k].c); } catch (_) {} }
  clearedViews = {};
  clearedLayers = {};
}

function ensureViews(self) {
  var k = ptr(self);
  if (saved[k]) return saved[k];

  var bg = null, iv = null, oldBg = null;
  if (pref("customBackgroundEnabled") !== false && pref("customBackgroundEnabled") !== 0) {
    try { oldBg = self.backgroundColor(); } catch (_) {}
    bg = cls("UIView").alloc().initWithFrame_(self.bounds());
    bg.setTag_(BG_TAG);
    bg.setUserInteractionEnabled_(false);
    bg.setClipsToBounds_(true);
    bg.setAutoresizingMask_(18);
    bg.setBackgroundColor_(cls("UIColor").clearColor());

    iv = cls("UIImageView").alloc().initWithFrame_(bg.bounds());
    iv.setContentMode_(2); // ScaleAspectFill
    iv.setClipsToBounds_(true);
    iv.setAutoresizingMask_(18);
    iv.setAlpha_(bgOpacity());
    var img = loadBgImage();
    if (img) iv.setImage_(img);
    bg.addSubview_(iv);

    self.insertSubview_atIndex_(bg, 0);
  }

  saved[k] = { v: self, bg: bg, iv: iv, oldBg: oldBg };
  return saved[k];
}

function syncLayout(self) {
  if (!enabled || !self) return;
  try {
    var rec = ensureViews(self);
    if (!rec.bg) return;

    var bounds = self.bounds();
    if (!bounds || bounds.length < 4) return;
    var w = bounds[2], h = bounds[3];
    // Treat expanded cards (h >= 50) OR wide compact pills (w > 148) as active.
    var isResting = (w <= 148 && h < 50);
    var showCompact = pref("showWhenCompact") !== false && pref("showWhenCompact") !== 0;
    var showBg = !isResting && (h >= 50 || showCompact);

    if (!showBg) {
      rec.bg.setHidden_(true);
      if (rec.oldBg) {
        try { self.setBackgroundColor_(rec.oldBg); } catch (_) {}
      }
      return;
    }

    rec.bg.setHidden_(false);
    rec.bg.setFrame_(bounds);
    if (rec.iv) {
      rec.iv.setFrame_(rec.bg.bounds());
      rec.iv.setAlpha_(bgOpacity());
      var img = loadBgImage();
      if (img && !rec.iv.image()) rec.iv.setImage_(img);
    }

    var layer = self.layer();
    var r = Number(layer.cornerRadius());
    if (isNaN(r) || r <= 0) r = h / 2.0;
    var bgLayer = rec.bg.layer();
    bgLayer.setCornerRadius_(r);
    bgLayer.setCornerCurve_("continuous");
    bgLayer.setMasksToBounds_(true);
    rec.bg.setClipsToBounds_(true);
    bgLayer.setMask_(null);

    // Optional subtle border directly on bgLayer (NO floating CAShapeLayer sublayer!).
    if (String(pref("borderStyle") || "None") === "White Glass") {
      bgLayer.setBorderWidth_(0.75);
      try { bgLayer.setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.25).CGColor()); } catch (_) {}
    } else {
      bgLayer.setBorderWidth_(0);
    }

    // Clear opaque black backing on container + inner waveform/Face ID boxes.
    var clear = cls("UIColor").clearColor();
    var clearCG = clear.CGColor();
    clearInnerBlack(self, clear, clearCG, 0, { count: 0 });
  } catch (_) {}
}

function restore() {
  for (var k in saved) {
    try {
      if (saved[k].bg) saved[k].bg.removeFromSuperview();
      if (saved[k].oldBg) saved[k].v.setBackgroundColor_(saved[k].oldBg);
    } catch (_) {}
  }
  saved = {};
  restoreInnerBlack();
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  syncLayout(self);
});

function refreshExisting() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) syncLayout(list[i]);
  } catch (_) {}
}

after(0.8, refreshExisting);
every(0.6, refreshExisting);
onPrefs(function () { cachedPath = ""; triedPath = false; cachedImg = null; restore(); refreshExisting(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refreshExisting(); else restore(); });
