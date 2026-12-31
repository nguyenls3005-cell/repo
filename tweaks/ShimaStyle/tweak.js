// ShimaStyle 2.7.0:
// - Display mode choice:
//   * "Bật tất cả mọi nơi" -> shows image on resting pill, compact music/activity pill, AND expanded card.
//   * "Bật khi ấn vào"     -> shows image only when expanded (h >= 50).
// - Clears opaque black/dark-gray backing on SBSystemApertureContainerView AND inner subviews/layers
//   (including waveform/haptic/Face ID boxes) so compact music pills don't stay solid black.
// - No glitchy CAShapeLayer black outline. Optional toggleable sensorCap (off by default).
var enabled = true;
var BG_TAG = 770054;
var CAP_TAG = 770055;
var DEFAULT_PEXELS = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {};         // container ptr -> {v, bg, iv, oldBg}
var clearedViews = {};  // view ptr -> {v, c}
var clearedLayers = {}; // layer ptr -> {l, c}
var caps = {}, lockedRect = null;
var cachedPath = "", cachedImg = null, triedPath = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function subviewsOf(v) { try { return v.subviews() || []; } catch (_) { return []; } }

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

function isOpaqueDark(col) {
  if (!col) return false;
  var s = String(col);
  if (s.indexOf("labelColor") >= 0) return false;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.16 && n[1] > 0.45;
  return n.length >= 4 && n[0] < 0.16 && n[1] < 0.16 && n[2] < 0.16 && n[3] > 0.45;
}

function clearInnerBlack(v, clear, clearCG, depth, state) {
  if (!v || depth > 10 || state.count > 220) return;
  try {
    var t = v.tag();
    if (t === BG_TAG || t === CAP_TAG) return;
    state.count++;
    var name = className(v).toLowerCase();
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
    for (var i = 0; i < subs.length; i++) clearInnerBlack(subs[i], clear, clearCG, depth + 1, state);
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

function shouldShowForBounds(w, h) {
  if (w < 10 || h < 10) return false;
  var mode = String(pref("displayMode") || "Bật tất cả mọi nơi");
  if (mode === "Bật khi ấn vào") {
    return h >= 50;
  }
  // "Bật tất cả mọi nơi": show on resting pill, compact music/activity pill, AND expanded card!
  return true;
}

function syncLayout(self) {
  if (!enabled || !self) return;
  try {
    var rec = ensureViews(self);
    if (!rec.bg) return;

    var bounds = self.bounds();
    if (!bounds || bounds.length < 4) return;
    var w = bounds[2], h = bounds[3];
    var showBg = shouldShowForBounds(w, h);

    if (!showBg) {
      rec.bg.setHidden_(true);
      if (rec.oldBg) {
        try { self.setBackgroundColor_(rec.oldBg); } catch (_) {}
      }
      return;
    }

    // Ensure bg stays at the bottom of self's subview stack even after compact->expanded switches.
    try { self.sendSubviewToBack_(rec.bg); } catch (_) {}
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

    if (String(pref("borderStyle") || "None") === "White Glass") {
      bgLayer.setBorderWidth_(0.75);
      try { bgLayer.setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.25).CGColor()); } catch (_) {}
    } else {
      bgLayer.setBorderWidth_(0);
    }

    var clear = cls("UIColor").clearColor();
    var clearCG = clear.CGColor();
    clearInnerBlack(self, clear, clearCG, 0, { count: 0 });
  } catch (_) {}
}

function updateCap() {
  if (!enabled) return;
  var on = !!pref("sensorCap");
  if (!on) {
    for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
    caps = {};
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
    var active = false;
    var seen = {}, wins = [];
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
      var win = wins[i], k = ptr(win), bounds = win.bounds();
      var cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(bounds[2] - wVal) / 2, yVal, wVal, hVal]);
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
      cap.setHidden_(bounds[2] > bounds[3] || active);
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
  restoreInnerBlack();
  removeCaps();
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

function refreshAll() { refreshExisting(); updateCap(); }

after(0.8, refreshAll);
every(2.0, refreshAll);
onPrefs(function () { cachedPath = ""; triedPath = false; cachedImg = null; restore(); refreshAll(); });
onSwitch(function (s) { enabled = !!s; if (enabled) refreshAll(); else restore(); });
