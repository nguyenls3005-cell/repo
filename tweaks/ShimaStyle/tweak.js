// ShimaStyle 4.1.0 - viết lại từ bản gốc 34306/ShimaStyle, ẩn lớp nền đen đè lên ảnh.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, SHADE = 770022;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- lớp nền đen thật của đảo (cách làm của Mineland / TransparentIsland) ----
// Nó KHÔNG nằm trong container mà ở _containerBackgroundParent của controller.
var vcs = {}, ivars = null;
function addVC(o) { if (o && /SystemApertureViewController$/.test(className(o))) vcs[ptr(o)] = o; }
function findVCs(list) {
  if (Object.keys(vcs).length) return;
  for (var i = 0; i < list.length; i++) {
    try {
      var r = list[i];
      for (var n = 0; r && n < 20; n++) { addVC(r); r = r.nextResponder(); }
      var win = list[i].window(), root = win ? win.rootViewController() : null;
      if (root) { addVC(root); var kids = root.childViewControllers() || []; for (var k = 0; k < kids.length; k++) addVC(kids[k]); }
    } catch (_) {}
  }
}
function backgrounds(list) {
  findVCs(list);
  var out = [];
  for (var key in vcs) {
    var vc = vcs[key];
    try {
      if (!ivars) {
        var d = String(vc._ivarDescription());
        ivars = [];
        if (/_containerBackgroundParent\b/.test(d)) ivars.push("containerBackgroundParent");
        if (/_containerSubBackgroundParent\b/.test(d)) ivars.push("containerSubBackgroundParent");
        log("nền đảo: " + (ivars.join(", ") || "KHÔNG TÌM THẤY - hãy gửi log CCDump"));
      }
      for (var i = 0; i < ivars.length; i++) { var v = vc.valueForKey_(ivars[i]); if (v) out.push(v); }
    } catch (e) { log("nền đảo: " + e); }
  }
  return out;
}
var parents = {};
function setParentAlpha(list, a) {
  var bg = backgrounds(list);
  for (var i = 0; i < bg.length; i++) {
    try {
      parents[ptr(bg[i])] = bg[i];
      if (Math.abs(Number(bg[i].alpha()) - a) > 0.01) bg[i].setAlpha_(a);
    } catch (_) {}
  }
}
function restoreParents() {
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
}

// ---- cục đen quanh nội dung (sóng nhạc, đèn pin...): xoá cả nền UIView lẫn nền CALayer ----
var cleared = {}, filled = {}, hidden = {};
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor/.test(s)) return true;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome|White/.test(s)) return n.length >= 2 && n[0] < 0.2 && n[1] > 0.05;
  return n.length >= 4 && n[0] < 0.2 && n[1] < 0.2 && n[2] < 0.2 && n[3] > 0.05;
}
function clearView(v) {
  var c = v.backgroundColor();
  if (!isBlack(c)) return;
  var k = ptr(v);
  cleared[k] = { v: v, c: c };
  v.setBackgroundColor_(cls("UIColor").clearColor());
  if (v.isOpaque()) v.setOpaque_(false);
}
function clearLayer(l, depth, budget) {
  if (!l || depth > 3 || budget.n-- <= 0) return;
  try {
    var cg = l.backgroundColor();
    if (cg) {
      var col = cls("UIColor").colorWithCGColor_(cg);
      if (isBlack(col)) { filled[ptr(l)] = { l: l, c: col }; l.setBackgroundColor_(0); }
    }
    var subs = l.sublayers() || [];
    for (var i = 0; i < subs.length; i++)
      if (!subs[i].delegate()) clearLayer(subs[i], depth + 1, budget); // layer của view con do walk() xử lý
  } catch (_) {}
}
function hide(v) {
  if (v.isHidden()) return;
  hidden[ptr(v)] = v;
  whenGone(v, "setHidden:", 0);
  v.setHidden_(true);
}
function walk(v, depth, budget) {
  if (!v || depth > 14 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === SHADE) return;
    if (parents[ptr(v)]) return; // độ trong của lớp này chỉnh bằng alpha
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|Shadow|Keyline/i.test(name)) { hide(v); return; }
    clearView(v);
    clearLayer(v.layer(), 0, budget);
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, budget);
  } catch (_) {}
}
function clearBlack(list) {
  var seen = {}, budget = { n: 500 };
  (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) { try { hide(v); } catch (_) {} });
  for (var i = 0; i < list.length; i++) {
    try {
      var win = list[i].window();
      if (win && !seen[ptr(win)]) { seen[ptr(win)] = 1; walk(win, 0, budget); }
    } catch (_) {}
  }
}
function restoreBlack() {
  var k;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in filled) { try { filled[k].l.setBackgroundColor_(filled[k].c.CGColor()); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  cleared = {}; filled = {}; hidden = {};
}

// ---- ShimaStyle (dựa trên bản gốc của 34306: ảnh chèn ở đáy container) ----
var DEFAULT_URL = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}, image = null, cfg = null, pending = false, showing = false;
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
    } else log("[ShimaStyle] không tải được ảnh hoặc ảnh > 2MB (" + len + " byte)");
  } catch (e) { log("[ShimaStyle] " + e); }
}
function syncLayout(c) {
  if (!enabled || !flag("customBackgroundEnabled", true) || !image) return false;
  var b = c.bounds();
  if (!b || b[2] < 10 || b[3] < 10) return false;
  var k = ptr(c), rec = saved[k];
  if (!rec) {
    var bg = cls("UIView").alloc().initWithFrame_(b);
    bg.setTag_(BG_SHIMA);
    bg.setUserInteractionEnabled_(false);
    bg.setClipsToBounds_(true);
    bg.setAutoresizingMask_(18);
    var iv = cls("UIImageView").alloc().initWithFrame_(bg.bounds());
    iv.setContentMode_(2);
    iv.setClipsToBounds_(true);
    iv.setAutoresizingMask_(18);
    iv.setAlpha_(cfg.opacity);
    iv.setImage_(image);
    bg.addSubview_(iv);
    bg.layer().setCornerCurve_("continuous");
    if (cfg.border) {
      bg.layer().setBorderWidth_(0.75);
      bg.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.25).CGColor());
    }
    whenGone(bg, "setHidden:", 1);
    c.insertSubview_atIndex_(bg, 0);
    rec = saved[k] = { bg: bg };
  }
  var r = Number(c.layer().cornerRadius());
  rec.bg.layer().setCornerRadius_(r > 0 ? r : Math.min(b[3] / 2, 44));
  var show = !cfg.tapOnly || b[3] >= 60;
  rec.bg.setHidden_(!show);
  return show;
}
function apply() {
  if (!enabled) return;
  try {
    var list = containers(), any = false;
    for (var i = 0; i < list.length; i++) { try { if (syncLayout(list[i])) any = true; } catch (_) {} }
    if (any) { setParentAlpha(list, 0); clearBlack(list); }
    else if (showing) { restoreParents(); restoreBlack(); } // chế độ "ấn vào": trả lại đảo gốc
    showing = any;
  } catch (e) { log("[ShimaStyle] " + e); }
}
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { apply(); after(0.45, function () { pending = false; apply(); }); });
}
function restore() {
  for (var k in saved) { try { saved[k].bg.removeFromSuperview(); } catch (_) {} }
  saved = {}; showing = false;
  restoreParents(); restoreBlack();
}
function reload() { restore(); readCfg(); if (enabled) loadImage(); apply(); }

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) { orig(); schedule(); });
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });
readCfg();
after(1.0, reload);
after(20.0, function () { if (enabled && !image) reload(); });
every(0.5, function () { if (enabled && showing) setParentAlpha(containers(), 0); });
every(2.0, apply);
onPrefs(reload);
onSwitch(function (s) { enabled = !!s; if (enabled) reload(); else restore(); });
