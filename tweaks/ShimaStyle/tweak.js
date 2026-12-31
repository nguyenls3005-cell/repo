// ShimaStyle 2.4.0 - 1:1 port of ShimaStyle-main/Tweak.x (SBSystemApertureContainerView)
// Fixes jinsb's "cannot send a OS_dispatch_data to SpringBoard" error (Bridge.m drops NSData > 256 KB
// and fails NSKeyedArchiver on OS_dispatch_data) by auto-downsizing Pexels URLs (?auto=compress&w=640)
// and skipping unsendable >240 KB NSData objects before calling UIImage.imageWithData_.
var enabled = true;
var BG_TAG = 770054;
var DEFAULT_PEXELS = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}; // container ptr -> {v, bg, iv, border, oldBg, lastMaskKey}
var cachedPath = "";
var cachedImg = null;
var triedPath = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }

function optimizeUrl(url) {
  var u = String(url || "").trim();
  if (!u) return "";
  // Rewrite full-size Pexels URLs so the JPEG stays well under jinsb's 256 KB bridge limit.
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
      if (!data) { log("[ShimaStyle] download returned nil for " + path); return null; }
      var len = 0;
      try { len = Number(data.length()); } catch (_) { len = 0; }
      if (len > 0 && len <= 240000) {
        cachedImg = cls("UIImage").imageWithData_(data);
      } else {
        // Fallback: encode in SpringBoard to NSString base64 if too big for raw NSData bridge.
        log("[ShimaStyle] image too large for raw bridge (" + len + " bytes), use a smaller URL (<240KB)");
      }
      if (!cachedImg) {
        log("[ShimaStyle] UIImage decode failed for " + path + " (bytes=" + len + ")");
      }
    } else {
      cachedImg = cls("UIImage").imageWithContentsOfFile_(path);
      if (!cachedImg) log("[ShimaStyle] image not found at " + path);
    }
  } catch (e) {
    cachedImg = null;
    log("[ShimaStyle] load error: " + e);
  }
  return cachedImg;
}

function bgOpacity() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  return Math.max(0, Math.min(1, op > 1 ? op / 100 : op));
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
    iv.setContentMode_(2); // UIViewContentModeScaleAspectFill
    iv.setClipsToBounds_(true);
    iv.setAutoresizingMask_(18);
    iv.setAlpha_(bgOpacity());
    var img = loadBgImage();
    if (img) iv.setImage_(img);
    bg.addSubview_(iv);

    self.insertSubview_atIndex_(bg, 0);
  }

  var border = cls("CAShapeLayer").layer();
  border.setFillColor_(cls("UIColor").clearColor().CGColor());
  border.setStrokeColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.15).CGColor());
  border.setLineWidth_(1.5);
  self.layer().addSublayer_(border);

  saved[k] = { v: self, bg: bg, iv: iv, border: border, oldBg: oldBg, lastMaskKey: "" };
  return saved[k];
}

// Mirrors -[SBSystemApertureContainerView layoutSubviews] in ShimaStyle-main/Tweak.x
function syncLayout(self) {
  if (!enabled || !self) return;
  try {
    var rec = ensureViews(self);
    var bounds = self.bounds();
    if (!bounds || bounds.length < 4) return;
    var w = bounds[2], h = bounds[3];
    var expanded = h >= 50.0;
    var showCompact = !!pref("showWhenCompact");

    var layer = self.layer();
    var mask = null;
    try { mask = layer.mask(); } catch (_) {}
    var isShapeMask = mask && className(mask).indexOf("CAShapeLayer") >= 0;
    var maskKey = [Math.round(w), Math.round(h), isShapeMask ? 1 : 0, Math.round(Number(layer.cornerRadius()) || 0)].join("|");

    if (rec.bg) {
      var showBg = expanded || showCompact;
      rec.bg.setHidden_(!showBg);
      if (showBg) {
        rec.bg.setFrame_(bounds);
        if (rec.iv) {
          rec.iv.setFrame_(rec.bg.bounds());
          rec.iv.setAlpha_(bgOpacity());
          var img = loadBgImage();
          if (img && !rec.iv.image()) rec.iv.setImage_(img);
        }
        // Clear opaque container background when showing our image so it isn't covered.
        try { self.setBackgroundColor_(cls("UIColor").clearColor()); } catch (_) {}
        if (maskKey !== rec.lastMaskKey) {
          rec.lastMaskKey = maskKey;
          if (isShapeMask) {
            var bgMask = cls("CAShapeLayer").layer();
            bgMask.setFrame_(bounds);
            bgMask.setPath_(mask.path());
            rec.bg.layer().setMask_(bgMask);
          } else {
            var r = Number(layer.cornerRadius());
            if (isNaN(r) || r <= 0) r = h / 2.0;
            rec.bg.layer().setCornerRadius_(r);
            rec.bg.layer().setCornerCurve_("continuous");
            rec.bg.setClipsToBounds_(true);
            rec.bg.layer().setMask_(null);
          }
        }
      }
    }

    var border = rec.border;
    if (!border) return;
    if (!expanded) {
      border.setHidden_(true);
      return;
    }
    border.setHidden_(false);
    border.setFrame_(bounds);
    if (isShapeMask) {
      border.setPath_(mask.path());
    } else {
      var br = Number(layer.cornerRadius());
      if (isNaN(br) || br <= 0) br = h / 2.0;
      var path = cls("UIBezierPath").bezierPathWithRoundedRect_cornerRadius_(bounds, br);
      border.setPath_(path.CGPath());
    }
  } catch (_) {}
}

function restore() {
  for (var k in saved) {
    try {
      if (saved[k].bg) saved[k].bg.removeFromSuperview();
      if (saved[k].border) saved[k].border.removeFromSuperlayer();
      if (saved[k].oldBg) saved[k].v.setBackgroundColor_(saved[k].oldBg);
    } catch (_) {}
  }
  saved = {};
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
onPrefs(function () { cachedPath = ""; triedPath = false; cachedImg = null; restore(); refreshExisting(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refreshExisting(); else restore(); });
