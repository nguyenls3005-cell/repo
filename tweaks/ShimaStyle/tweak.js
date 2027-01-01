// ShimaStyle 4.2.0 - clean, zero-lag rewrite fixing square expanded banner corners (IMG_0889.png).
// Removes the 500-node recursive window walk that froze SpringBoard every second.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_TAG = 770022;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- Cached controller background parents (O(1) after discovery) ----
var vcs = {}, ivars = null, parents = {};
function addVC(o) { if (o && /SystemApertureViewController$/.test(className(o))) vcs[ptr(o)] = o; }
function findVCs(list) {
  if (Object.keys(vcs).length) return;
  for (var i = 0; i < list.length; i++) {
    try {
      var r = list[i];
      for (var n = 0; r && n < 16; n++) { addVC(r); r = r.nextResponder(); }
      var win = list[i].window(), root = win ? win.rootViewController() : null;
      if (root) { addVC(root); var kids = root.childViewControllers() || []; for (var k = 0; k < kids.length; k++) addVC(kids[k]); }
    } catch (_) {}
  }
}
function setParentAlpha(list, a) {
  findVCs(list);
  for (var key in vcs) {
    var vc = vcs[key];
    try {
      if (!ivars) {
        var d = String(vc._ivarDescription());
        ivars = [];
        if (/_containerBackgroundParent\b/.test(d)) ivars.push("containerBackgroundParent");
        if (/_containerSubBackgroundParent\b/.test(d)) ivars.push("containerSubBackgroundParent");
      }
      for (var i = 0; i < ivars.length; i++) {
        var v = vc.valueForKey_(ivars[i]);
        if (!v) continue;
        parents[ptr(v)] = v;
        if (Math.abs(Number(v.alpha()) - a) > 0.01) v.setAlpha_(a);
      }
    } catch (_) {}
  }
}
function restoreParents() {
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
}

// ---- Shallow, one-shot black curtain cleanup inside containers only ----
var cleared = {}, hidden = {};
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor/.test(s)) return true;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return n.length >= 2 && n[0] < 0.18 && n[1] > 0.05;
  return n.length >= 4 && n[0] < 0.18 && n[1] < 0.18 && n[2] < 0.18 && n[3] > 0.05;
}
function hide(v) {
  if (v.isHidden()) return;
  hidden[ptr(v)] = v;
  whenGone(v, "setHidden:", 0);
  v.setHidden_(true);
}
function clearShallow(v, depth) {
  if (!v || depth > 3) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_TAG) return;
    if (parents[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|UIVisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|BlackFill/i.test(name)) { hide(v); return; }
    var col = v.backgroundColor();
    if (isBlack(col)) {
      var k = ptr(v);
      if (!cleared[k]) cleared[k] = { v: v, c: col };
      v.setBackgroundColor_(cls("UIColor").clearColor());
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) clearShallow(subs[i], depth + 1);
  } catch (_) {}
}
function restoreBlack() {
  for (var k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (var hk in hidden) { try { hidden[hk].setHidden_(false); } catch (_) {} }
  cleared = {}; hidden = {};
}

// ---- Proper continuous squircle corner radius ----
function targetRadius(c, b) {
  if (b[3] <= 46) return b[3] / 2;
  var r = 0;
  try { r = Number(c.layer().cornerRadius()); } catch (_) {}
  var maxR = Math.min(b[3] / 2, 42);
  if (r >= 24 && r <= maxR + 4) return r;
  return maxR;
}

// ---- ShimaStyle background image ----
var DEFAULT_URL = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}, image = null, cfg = null, showing = false, lastExpanded = null, pending = false;

function readCfg() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  cfg = {
    opacity: Math.max(0.05, Math.min(1, op > 1 ? op / 100 : op)),
    tapOnly: String(pref("displayMode") || "") === "Bật khi ấn vào",
    border: String(pref("borderStyle") || "None") === "White Glass"
  };
}
function selectedPath() {
  var preset = String(pref("imagePreset") || "Orange Ocean (Pexels)");
  if (preset === "None") return "";
  if (preset === "Orange Ocean (Pexels)") return DEFAULT_URL;
  var u = String(pref("customBackgroundImagePath") || "").trim();
  var m = u.match(/^https?:\/\/images\.pexels\.com\/photos\/(\d+)\//i);
  if (m) return "https://images.pexels.com/photos/" + m[1] + "/pexels-photo-" + m[1] + ".jpeg?auto=compress&cs=tinysrgb&w=640";
  return u || DEFAULT_URL;
}
function loadImage() {
  image = null;
  var path = selectedPath();
  if (!path) return;
  try {
    var UIImage = cls("UIImage");
    if (!/^https?:\/\//i.test(path)) { image = UIImage.imageWithContentsOfFile_(path); return; }
    var h = 0;
    for (var i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) >>> 0;
    var file = "/var/mobile/Library/Caches/shima_" + h + ".img";
    image = UIImage.imageWithContentsOfFile_(file);
    if (image) return;
    var data = cls("NSData").dataWithContentsOfURL_(cls("NSURL").URLWithString_(path));
    var len = data ? Number(data.length()) : 0;
    if (len > 0 && len <= 2000000) {
      image = UIImage.imageWithData_(data);
      data.writeToFile_atomically_(file, true);
    } else log("[ShimaStyle] không tải được ảnh (" + len + " byte)");
  } catch (e) { log("[ShimaStyle] " + e); }
}

function syncLayout(c) {
  if (!enabled || !flag("customBackgroundEnabled", true) || !image) return false;
  var b = c.bounds();
  if (!b || b[2] < 10 || b[3] < 10) return false;
  var show = !cfg.tapOnly || b[3] > 50;
  var k = ptr(c), rec = saved[k];
  if (!rec) {
    if (!show) return false;
    var bg = cls("UIView").alloc().initWithFrame_(b);
    bg.setTag_(BG_SHIMA);
    bg.setUserInteractionEnabled_(false);
    bg.setClipsToBounds_(true);
    bg.layer().setCornerCurve_("continuous");
    var iv = cls("UIImageView").alloc().initWithFrame_([0, 0, b[2], b[3]]);
    iv.setContentMode_(2); // ScaleAspectFill
    iv.setClipsToBounds_(true);
    iv.setAlpha_(cfg.opacity);
    iv.setImage_(image);
    bg.addSubview_(iv);
    if (cfg.border) {
      bg.layer().setBorderWidth_(0.8);
      bg.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.28).CGColor());
    }
    whenGone(bg, "setHidden:", 1);
    c.insertSubview_atIndex_(bg, 0);
    rec = saved[k] = { bg: bg, iv: iv, key: "", show: null };
  }
  if (rec.show !== show) {
    rec.show = show;
    rec.bg.setHidden_(!show);
  }
  if (!show) return false;

  var r = targetRadius(c, b);
  var key = [Math.round(b[2]), Math.round(b[3]), Math.round(r)].join(",");
  if (rec.key !== key) {
    rec.key = key;
    rec.bg.setFrame_(b);
    rec.bg.layer().setCornerCurve_("continuous");
    rec.bg.layer().setCornerRadius_(r);
    rec.iv.setFrame_([0, 0, b[2], b[3]]);
  }
  return true;
}

function apply() {
  if (!enabled) return;
  try {
    var list = containers(), any = false, exp = false;
    for (var i = 0; i < list.length; i++) {
      try {
        var b = list[i].bounds();
        if (b && b[3] > 50) exp = true;
        if (syncLayout(list[i])) any = true;
      } catch (_) {}
    }
    if (any) {
      setParentAlpha(list, 0);
      if (!showing || exp !== lastExpanded) {
        (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) { try { hide(v); } catch (_) {} });
        for (var j = 0; j < list.length; j++) clearShallow(list[j], 0);
      }
    } else if (showing) {
      restoreParents();
      restoreBlack();
    }
    showing = any;
    lastExpanded = exp;
  } catch (e) { log("[ShimaStyle] " + e); }
}

function restore() {
  for (var k in saved) { try { saved[k].bg.removeFromSuperview(); } catch (_) {} }
  saved = {}; showing = false; lastExpanded = null;
  restoreParents(); restoreBlack();
}
function reload() { restore(); readCfg(); if (enabled) loadImage(); apply(); }

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled || !image) return;
  try {
    syncLayout(self);
  } catch (_) {}
  if (!pending) {
    pending = true;
    after(0.04, function () { pending = false; apply(); });
  }
});
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); });
readCfg();
after(0.8, reload);
after(15.0, function () { if (enabled && !image) reload(); });
every(3.0, apply);
onPrefs(reload);
onSwitch(function (s) { enabled = !!s; if (enabled) reload(); else restore(); });
