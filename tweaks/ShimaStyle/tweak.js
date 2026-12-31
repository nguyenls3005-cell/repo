// ShimaStyle 3.1.0
// - Không tải ảnh trong layoutSubviews; ảnh URL được lưu đĩa, lần sau khỏi tải.
// - Ảnh tự co giãn theo animation gốc (autoresizing), không tự set frame.
// - Khử nền đen của nội dung đè lên ảnh; viên đen che camera tự ẩn khi đảo hoạt động.
var enabled = true;
var CAP_LI = 770021, CAP_SHIMA = 770055, BG_SHIMA = 770054, BG_LI = 770056;
var MY_CAP = CAP_SHIMA;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor/.test(s)) return true; // đảo luôn ở dark mode
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome/.test(s)) return n.length >= 2 && n[0] < 0.14 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.14 && n[1] < 0.14 && n[2] < 0.14 && n[3] > 0.5;
}

// ---- khử nền đen của nội dung trong đảo (đèn pin, sóng nhạc, pin yếu) ----
var cleared = {}, faded = {}, blended = {}, clearColor = null;
function clearBg(v) {
  var c = v.backgroundColor();
  if (!isBlack(c)) return;
  var k = ptr(v);
  if (!cleared[k]) cleared[k] = { v: v, c: c };
  if (!clearColor) clearColor = cls("UIColor").clearColor();
  v.setBackgroundColor_(clearColor);
}
function fade(v) {
  var k = ptr(v), a = Number(v.alpha());
  if (a === 0) return; // hệ thống hoặc mình đã ẩn
  if (!faded[k]) { faded[k] = { v: v, a: a }; whenGone(v, "setAlpha:", a); }
  v.setAlpha_(0);
}
function blend(v) {
  var k = ptr(v);
  if (blended[k]) return;
  blended[k] = v;
  // screen: điểm ảnh đen thành trong suốt, màu sáng giữ lại
  v.layer().setCompositingFilter_("screenBlendMode");
}
function walk(v, opt, depth, budget) {
  if (!v || depth > 10 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === CAP_SHIMA || tag === BG_SHIMA || tag === BG_LI) return;
    var low = className(v).toLowerCase();
    if (/imageview|uilabel|label|glyph|capackage|artwork|button/.test(low)) return;
    if (/shadow|keyline|border/.test(low)) { if (opt.hideShadow) fade(v); return; }
    clearBg(v);
    // sóng nhạc + nội dung do app khác vẽ (nền đen nằm trong ảnh, không xoá bằng màu được)
    if (/waveform|scenepresentationview|scenehost|layerhost/.test(low)) {
      if (opt.blend) blend(v);
      return;
    }
    var subs = v.subviews() || [];
    // lớp nền thuần: gain map / curtain là thứ giữ đảo đen đặc
    if (/gainmap|curtain/.test(low) ||
        (!subs.length && /background|platter|backdrop|material|jello/.test(low))) {
      fade(v);
      return;
    }
    for (var i = 0; i < subs.length; i++) walk(subs[i], opt, depth + 1, budget);
  } catch (_) {}
}
function restoreBlack() {
  var k;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in faded) { try { faded[k].v.setAlpha_(faded[k].a); } catch (_) {} }
  for (k in blended) { try { blended[k].layer().setCompositingFilter_(null); } catch (_) {} }
  cleared = {}; faded = {}; blended = {};
}
function cornerFor(v, h) {
  var r = 0;
  try { r = Number(v.layer().cornerRadius()); } catch (_) {}
  return (!isNaN(r) && r > 0) ? r : Math.min(h / 2, 44);
}

// ---- viên thuốc đen che camera ----
var idle = { w: 125, h: 37, y: 14, locked: false };
// quét theo tag để gỡ cả viên còn sót từ lần chạy trước
function removeCaps(containers) {
  var seen = {};
  for (var i = 0; i < containers.length; i++) {
    try {
      var win = containers[i].window();
      if (!win || seen[ptr(win)]) continue;
      seen[ptr(win)] = 1;
      var subs = win.subviews() || [];
      for (var j = 0; j < subs.length; j++)
        if (Number(subs[j].tag()) === MY_CAP) subs[j].removeFromSuperview();
    } catch (_) {}
  }
  for (var k in caps) { try { caps[k].v.removeFromSuperview(); } catch (_) {} }
  caps = {};
}
var caps = {}, swept = false;
function updateCap(containers) {
  if (!enabled || !flag("sensorCap", false)) {
    if (!swept && containers.length) { removeCaps(containers); swept = true; }
    return;
  }
  swept = false;
  var active = false, wins = {}, i;
  for (i = 0; i < containers.length; i++) {
    try {
      var c = containers[i], win = c.window();
      if (win) wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var f = c.frame();
      if (!idle.locked && f[2] >= 100 && f[2] <= 135 && f[3] >= 32 && f[3] <= 42) {
        var wf = win ? c.convertRect_toView_(c.bounds(), win) : f;
        idle = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(wf[1]), locked: true };
      }
      if (f[2] > idle.w + 10 || f[3] > idle.h + 6) active = true;
    } catch (_) {}
  }
  for (var k in wins) {
    try {
      var w = wins[k], wb = w.bounds(), rec = caps[k];
      if (!rec) {
        var cap = cls("UIView").alloc().initWithFrame_([(wb[2] - idle.w) / 2, idle.y, idle.w, idle.h]);
        cap.setTag_(MY_CAP);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(idle.h / 2);
        cap.layer().setZPosition_(10000);
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        w.addSubview_(cap);
        rec = caps[k] = { v: cap, hidden: true };
      }
      var hide = active || wb[2] > wb[3]; // có hoạt động hoặc xoay ngang thì ẩn
      if (hide !== rec.hidden) { rec.v.setHidden_(hide); rec.hidden = hide; }
    } catch (_) {}
  }
}

var DEFAULT_URL = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}; // ptr -> {v, bg, iv, key, show}
var image = null, cfg = null, pending = false, retried = false;

function readCfg() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  cfg = {
    on: flag("customBackgroundEnabled", true),
    opacity: Math.max(0, Math.min(1, op > 1 ? op / 100 : op)),
    tapOnly: String(pref("displayMode") || "") === "Bật khi ấn vào",
    border: String(pref("borderStyle") || "None") === "White Glass",
    blend: flag("blendContent", true)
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
    if (len > 0 && len <= 240000) {
      image = UIImage.imageWithData_(data);
      try { data.writeToFile_atomically_(file, true); } catch (_) {}
    } else log("[ShimaStyle] không tải được ảnh hoặc ảnh > 240KB (" + len + " byte)");
  } catch (e) { log("[ShimaStyle] " + e); }
}

function syncLayout(c) {
  if (!enabled || !c || !cfg || !cfg.on || !image) return;
  try {
    var b = c.bounds();
    if (!b || b[2] < 10 || b[3] < 10) return;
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
      var l = bg.layer();
      l.setCornerCurve_("continuous");
      if (cfg.border) {
        l.setBorderWidth_(0.75);
        try { l.setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.25).CGColor()); } catch (_) {}
      }
      whenGone(bg, "setHidden:", 1);
      c.insertSubview_atIndex_(bg, 0);
      rec = saved[k] = { v: c, bg: bg, key: "", show: false };
    }
    var key = Math.round(b[2]) + "x" + Math.round(b[3]);
    if (key === rec.key) return; // thoát sớm, rất rẻ
    rec.key = key;
    rec.show = !cfg.tapOnly || b[3] >= 50;
    rec.bg.setHidden_(!rec.show);
    rec.bg.layer().setCornerRadius_(cornerFor(c, b[3]));
  } catch (_) {}
}

function apply() {
  try {
    var list = views("SBSystemApertureContainerView") || [];
    if (enabled) {
      var shown = false, i;
      for (i = 0; i < list.length; i++) {
        syncLayout(list[i]);
        var rec = saved[ptr(list[i])];
        if (rec && rec.show) {
          shown = true;
          walk(list[i], { hideShadow: false, blend: cfg.blend }, 0, { n: 160 });
        }
      }
      if (!shown) restoreBlack(); // chế độ "ấn vào": trả lại đảo gốc
    }
    updateCap(list);
  } catch (e) { log("[ShimaStyle] " + e); }
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.08, function () { pending = false; apply(); });
}

function restore() {
  for (var k in saved) { try { saved[k].bg.removeFromSuperview(); } catch (_) {} }
  saved = {};
  restoreBlack();
  removeCaps(views("SBSystemApertureContainerView") || []);
  swept = false;
  idle.locked = false;
}

function reload() {
  restore();
  readCfg();
  if (enabled && cfg.on) loadImage();
  apply();
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  syncLayout(self);
  schedule();
});
readCfg();
after(1.0, reload);
after(20.0, function () { if (enabled && cfg.on && !image && !retried) { retried = true; reload(); } });
every(2.0, apply);
onPrefs(function () { retried = false; reload(); });
onSwitch(function (s) { enabled = !!s; if (enabled) reload(); else restore(); });
