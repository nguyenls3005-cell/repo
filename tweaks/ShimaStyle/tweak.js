// ShimaStyle 2.3.0 - direct 1:1 jinsb port of ShimaStyle-main/Tweak.x (SBSystemApertureContainerView)
// No invented heuristics, no blend-mode hacks, no log spam.
var enabled = true;
var BG_TAG = 770054;
var saved = {}; // container ptr -> {v, bg, iv, border}
var cachedPath = "";
var cachedImg = null;
var triedPath = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }

function loadBgImage() {
  var path = String(pref("customBackgroundImagePath") || "").trim();
  if (!path) { cachedPath = ""; cachedImg = null; triedPath = false; return null; }
  if (path === cachedPath && triedPath) return cachedImg;
  cachedPath = path;
  triedPath = true;
  cachedImg = null;
  try {
    if (/^https?:\/\//i.test(path)) {
      var data = cls("NSData").dataWithContentsOfURL_(cls("NSURL").URLWithString_(path));
      if (data) cachedImg = cls("UIImage").imageWithData_(data);
    } else {
      cachedImg = cls("UIImage").imageWithContentsOfFile_(path);
    }
  } catch (_) { cachedImg = null; }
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

  var bg = null, iv = null;
  if (pref("customBackgroundEnabled") !== false && pref("customBackgroundEnabled") !== 0) {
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

  saved[k] = { v: self, bg: bg, iv: iv, border: border };
  return saved[k];
}

// Mirrors -[SBSystemApertureContainerView layoutSubviews] in ShimaStyle-main/Tweak.x
function syncLayout(self) {
  if (!enabled || !self) return;
  try {
    var rec = ensureViews(self);
    var bounds = self.bounds();
    var layer = self.layer();
    var mask = null;
    try { mask = layer.mask(); } catch (_) {}
    var isShapeMask = mask && className(mask).indexOf("CAShapeLayer") >= 0;

    if (rec.bg) {
      rec.bg.setFrame_(bounds);
      if (rec.iv) {
        rec.iv.setFrame_(rec.bg.bounds());
        rec.iv.setAlpha_(bgOpacity());
        var img = loadBgImage();
        if (img) rec.iv.setImage_(img);
      }
      if (isShapeMask) {
        var bgMask = cls("CAShapeLayer").layer();
        bgMask.setFrame_(bounds);
        bgMask.setPath_(mask.path());
        rec.bg.layer().setMask_(bgMask);
      } else {
        var r = Number(layer.cornerRadius());
        if (isNaN(r) || r <= 0) r = bounds[3] / 2.0;
        rec.bg.layer().setCornerRadius_(r);
        rec.bg.layer().setCornerCurve_("continuous");
        rec.bg.setClipsToBounds_(true);
        rec.bg.layer().setMask_(null);
      }
      rec.bg.setHidden_(false);
    }

    var border = rec.border;
    if (!border) return;
    if (bounds[3] < 50.0) {
      border.setHidden_(true);
      return;
    }
    border.setHidden_(false);
    border.setFrame_(bounds);
    if (isShapeMask) {
      border.setPath_(mask.path());
    } else {
      var br = Number(layer.cornerRadius());
      if (isNaN(br) || br <= 0) br = bounds[3] / 2.0;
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
