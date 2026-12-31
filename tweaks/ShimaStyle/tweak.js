// ShimaStyle 3.0.0 - clean, zero-lag rewrite faithful to ShimaStyle-main/Tweak.x
// - Exact insertSubview_atIndex_(customBg, 0) architecture from Tweak.x.
// - NO recursive view walking inside layoutSubviews (that was ~800 IPC calls/frame!).
// - NO every() polling loops fighting SpringBoard animations.
// - Early-exit geometry cache: skips layoutSubviews work if w/h/showBg haven't changed.
// - Keeps all working features: Pexels URL optimization (<240KB bridge limit), presets,
//   displayMode ("Bật tất cả mọi nơi" / "Bật khi ấn vào"), opacity, optional subtle border,
//   and optional sensorCap (off by default).
var enabled = true;
var BG_TAG = 770054;
var CAP_TAG = 770055;
var DEFAULT_PEXELS = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}; // container ptr -> {v, bg, iv, oldBg, lastKey}
var cachedPath = "", cachedImg = null, triedPath = false;
var cachedClear = null;
var caps = {}, lockedRect = null;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }

function optimizeUrl(url) {
  var u = String(url || "").trim();
  if (!u) return "";
  var m = u.match(/^https?:\/\/images\.pexels\.com\/photos\/(\d+)\/[^?]+/i);
  if (m) return "https://images.pexels.com/photos/" + m[1] + "/pexels-photo-" + m[1] + ".jpeg?auto=compress&cs=tinysrgb&w=640";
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
  } catch (_) { cachedImg = null; }
  return cachedImg;
}

function bgOpacity() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  return Math.max(0, Math.min(1, op > 1 ? op / 100 : op));
}

function shouldShowForBounds(w, h) {
  if (w < 10 || h < 10) return false;
  if (String(pref("displayMode") || "Bật tất cả mọi nơi") === "Bật khi ấn vào") {
    return h >= 50;
  }
  return true;
}

function ensureViews(self) {
  var k = ptr(self);
  if (saved[k]) return saved[k];
  if (pref("customBackgroundEnabled") === false || pref("customBackgroundEnabled") === 0) return null;

  if (!cachedClear) cachedClear = cls("UIColor").clearColor();
  var oldBg = null;
  try { oldBg = self.backgroundColor(); } catch (_) {}

  var bounds = self.bounds();
  var bg = cls("UIView").alloc().initWithFrame_(bounds);
  bg.setTag_(BG_TAG);
  bg.setUserInteractionEnabled_(false);
  bg.setClipsToBounds_(true);
  bg.setAutoresizingMask_(18);
  bg.setBackgroundColor_(cachedClear);

  var iv = cls("UIImageView").alloc().initWithFrame_(bg.bounds());
  iv.setContentMode_(2); // UIViewContentModeScaleAspectFill
  iv.setClipsToBounds_(true);
  iv.setAutoresizingMask_(18);
  iv.setAlpha_(bgOpacity());
  var img = loadBgImage();
  if (img) iv.setImage_(img);
  bg.addSubview_(iv);

  // Subtle optional border directly on bg layer (never a lagging CAShapeLayer sublayer).
  var bLayer = bg.layer();
  bLayer.setCornerCurve_("continuous");
  bLayer.setMasksToBounds_(true);
  if (String(pref("borderStyle") || "None") === "White Glass") {
    bLayer.setBorderWidth_(0.75);
    try { bLayer.setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.25).CGColor()); } catch (_) {}
  } else {
    bLayer.setBorderWidth_(0);
  }

  // Exact ShimaStyle-main/Tweak.x placement.
  self.insertSubview_atIndex_(bg, 0);
  saved[k] = { v: self, bg: bg, iv: iv, oldBg: oldBg, lastKey: "" };
  return saved[k];
}

// Fast O(1) layout sync — exits immediately when geometry/mode didn't change.
function syncLayout(self) {
  if (!enabled || !self) return;
  try {
    var rec = ensureViews(self);
    if (!rec) return;

    var bounds = self.bounds();
    if (!bounds || bounds.length < 4) return;
    var w = bounds[2], h = bounds[3];
    var showBg = shouldShowForBounds(w, h);
    var stateKey = Math.round(w) + "x" + Math.round(h) + "|" + (showBg ? 1 : 0);
    if (stateKey === rec.lastKey) return;
    rec.lastKey = stateKey;

    if (!showBg) {
      rec.bg.setHidden_(true);
      if (rec.oldBg) {
        try { self.setBackgroundColor_(rec.oldBg); } catch (_) {}
      }
      return;
    }

    // Clear ONLY the container itself (never walk native Flashlight/FaceID/LowBattery/Waveform subviews!).
    try { self.setBackgroundColor_(cachedClear); } catch (_) {}

    rec.bg.setHidden_(false);
    rec.bg.setFrame_(bounds);
    rec.iv.setFrame_([0, 0, w, h]);

    var r = 0;
    try { r = Number(self.layer().cornerRadius()); } catch (_) {}
    if (isNaN(r) || r <= 0) r = h / 2.0;
    rec.bg.layer().setCornerRadius_(r);
  } catch (_) {}
}

function updateCap() {
  if (!enabled) return;
  var on = !!pref("sensorCap");
  if (!on) {
    removeCaps();
    return;
  }
  try {
    var containers = views("SBSystemApertureContainerView") || [];
    if (!lockedRect && containers.length) {
      for (var j = 0; j < containers.length; j++) {
        var b = containers[j];
        if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
        var f = b.frame();
        if (f[2] >= 100 && f[2] <= 135 && f[3] >= 32 && f[3] <= 42) {
          var y = f[1];
          try {
            var bw = b.window();
            if (bw) {
              var wf = b.convertRect_toView_(b.bounds(), bw);
              if (wf && wf.length === 4) y = wf[1];
            }
          } catch (_) {}
          lockedRect = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(y) };
          break;
        }
      }
    }
    var wVal = lockedRect ? lockedRect.w : 125;
    var hVal = lockedRect ? lockedRect.h : 37;
    var yVal = lockedRect ? lockedRect.y : 14;
    var active = false, seen = {}, wins = [];
    for (var m = 0; m < containers.length; m++) {
      var cb = containers[m];
      try {
        var cw = cb.window();
        if (cw && !seen[ptr(cw)]) { seen[ptr(cw)] = 1; wins.push(cw); }
        if (!cb.isHidden() && Number(cb.alpha()) > 0.01) {
          var cf = cb.frame();
          if (cf[2] > wVal + 10 || cf[3] > hVal + 6) active = true;
        }
      } catch (_) {}
    }
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), wb = win.bounds();
      var cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(wb[2] - wVal) / 2, yVal, wVal, hVal]);
        cap.setTag_(CAP_TAG);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(hVal / 2);
        cap.setClipsToBounds_(true);
        cap.layer().setZPosition_(10000);
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        win.addSubview_(cap);
        caps[k] = cap;
      }
      cap.setHidden_(wb[2] > wb[3] || active);
    }
  } catch (_) {}
}

function removeCaps() {
  for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
  caps = {};
  lockedRect = null;
}

function restore() {
  for (var k in saved) {
    try {
      if (saved[k].bg) saved[k].bg.removeFromSuperview();
      if (saved[k].oldBg) saved[k].v.setBackgroundColor_(saved[k].oldBg);
    } catch (_) {}
  }
  saved = {};
  removeCaps();
}

function refreshExisting() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) syncLayout(list[i]);
    if (pref("sensorCap")) updateCap();
  } catch (_) {}
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  syncLayout(self);
});

after(0.8, refreshExisting);
onPrefs(function () { cachedPath = ""; triedPath = false; cachedImg = null; restore(); refreshExisting(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refreshExisting(); else restore(); });
