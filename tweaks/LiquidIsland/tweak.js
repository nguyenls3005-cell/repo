// LiquidIsland 3.1.0
// - Chỉ MỘT lớp tint (nằm dưới cùng) -> độ trong đúng bằng % đã chọn.
// - Chạy theo layoutSubviews, gộp nhiều lần gọi thành một; thêm 1 lượt dự phòng mỗi 2s.
var enabled = true;
var CAP_LI = 770021, CAP_SHIMA = 770055, BG_SHIMA = 770054, BG_LI = 770056;
var MY_CAP = CAP_LI;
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

var tints = {}; // ptr -> {v, bg, key}
var pending = false;

function tintColor() {
  var a = Number(pref("bgOpacity"));
  if (isNaN(a)) a = 25;
  a = Math.max(0, Math.min(100, a)) / 100;
  var UIColor = cls("UIColor"), mode = String(pref("tintMode") || "Black");
  if (mode === "White") return UIColor.colorWithWhite_alpha_(1, a);
  var h = String(pref("customColor") || "").trim().replace(/^#/, "");
  if (mode === "Custom" && /^[0-9a-fA-F]{6}$/.test(h))
    return UIColor.colorWithRed_green_blue_alpha_(parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, a);
  return UIColor.colorWithWhite_alpha_(0, a);
}

function hasShima(subs) {
  for (var i = 0; i < subs.length; i++)
    if (Number(subs[i].tag()) === BG_SHIMA && !subs[i].isHidden()) return true;
  return false;
}

var color = null;
function syncContainer(c, opt) {
  try {
    var k = ptr(c), rec = tints[k], b = c.bounds();
    if (!b || b[2] < 10 || b[3] < 10) return;
    if (!rec) {
      var bg = cls("UIView").alloc().initWithFrame_(b);
      bg.setTag_(BG_LI);
      bg.setUserInteractionEnabled_(false);
      bg.setAutoresizingMask_(18); // tự co giãn theo animation gốc
      bg.layer().setCornerCurve_("continuous");
      whenGone(bg, "setHidden:", 1);
      c.insertSubview_atIndex_(bg, 0);
      rec = tints[k] = { v: c, bg: bg, key: "" };
    }
    var shima = hasShima(c.subviews() || []);
    var key = Math.round(b[2]) + "x" + Math.round(b[3]) + "|" + shima;
    if (key !== rec.key) {
      rec.key = key;
      rec.bg.setBackgroundColor_(color);
      rec.bg.layer().setCornerRadius_(cornerFor(c, b[3]));
      rec.bg.setHidden_(shima); // có ảnh ShimaStyle thì không phủ tint
    }
    walk(c, opt, 0, { n: 160 });
  } catch (_) {}
}

function apply() {
  try {
    var list = views("SBSystemApertureContainerView") || [];
    if (enabled) {
      if (!color) color = tintColor();
      var opt = { hideShadow: flag("hideShadow", true), blend: flag("blendContent", true) };
      for (var i = 0; i < list.length; i++) syncContainer(list[i], opt);
      var curtains = views("SBSystemApertureCurtainView") || [];
      for (var j = 0; j < curtains.length; j++) { clearBg(curtains[j]); fade(curtains[j]); }
    }
    updateCap(list);
  } catch (e) { log("[LiquidIsland] " + e); }
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.08, function () { pending = false; apply(); });
}

function restore() {
  for (var k in tints) { try { tints[k].bg.removeFromSuperview(); } catch (_) {} }
  tints = {};
  color = null;
  restoreBlack();
  removeCaps(views("SBSystemApertureContainerView") || []);
  swept = false;
  idle.locked = false;
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  schedule();
});
after(1.0, apply);
every(2.0, apply);
onPrefs(function () { restore(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
