// LiquidIsland 4.0.0 - viết lại: chỉnh alpha đúng lớp nền của đảo (cách của Mineland, 34306).
var MY_CAP = 770021;
var enabled = true;
var CAP_LI = 770021, CAP_SHIMA = 770055, BG_SHIMA = 770054;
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
    if (tag === CAP_LI || tag === CAP_SHIMA || tag === BG_SHIMA) return;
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

// ---- viên đen che camera + cảm biến (để ảnh chụp màn hình không bị thủng) ----
var idle = { w: 125, h: 37, y: 14, locked: false }, caps = {};
function removeCaps() {
  for (var k in caps) { try { caps[k].removeFromSuperview(); } catch (_) {} }
  caps = {};
}
function updateCap(list) {
  if (!enabled || !flag("sensorCap", true)) { removeCaps(); return; }
  var expanded = false, wins = {}, i;
  for (i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (win) wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var f = c.frame();
      if (!idle.locked && f[2] >= 100 && f[2] <= 135 && f[3] >= 32 && f[3] <= 42) {
        var wf = win ? c.convertRect_toView_(c.bounds(), win) : f;
        idle = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(wf[1]), locked: true };
      }
      if (f[3] > 60) expanded = true;
    } catch (_) {}
  }
  for (var k in wins) {
    try {
      var w = wins[k], wb = w.bounds(), cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(wb[2] - idle.w) / 2, idle.y, idle.w, idle.h]);
        cap.setTag_(MY_CAP);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(idle.h / 2);
        cap.layer().setZPosition_(10000);
        whenGone(cap, "setHidden:", 1);
        w.addSubview_(cap);
        caps[k] = cap;
      }
      cap.setHidden_(expanded || wb[2] > wb[3]);
    } catch (_) {}
  }
}
// ---- LiquidIsland ----
function level() {
  var a = Number(pref("bgOpacity"));
  if (isNaN(a)) a = 25;
  return Math.max(0, Math.min(100, a)) / 100;
}
function hasShima(list) {
  for (var i = 0; i < list.length; i++) {
    try {
      var subs = list[i].subviews() || [];
      for (var j = 0; j < subs.length; j++)
        if (Number(subs[j].tag()) === BG_SHIMA && !subs[j].isHidden()) return true;
    } catch (_) {}
  }
  return false;
}
var shima = false, pending = false;
function apply() {
  if (!enabled) return;
  try {
    var list = containers();
    shima = hasShima(list);
    var a = level();
    setParentAlpha(list, shima ? 0 : a);
    if (a < 1) clearBlack(list); else restoreBlack();
    updateCap(list);
  } catch (e) { log("[LiquidIsland] " + e); }
}
function keep() { if (enabled) try { setParentAlpha(containers(), shima ? 0 : level()); } catch (_) {} }
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { apply(); after(0.45, function () { pending = false; apply(); }); });
}
function restore() { restoreParents(); restoreBlack(); removeCaps(); idle.locked = false; }

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) { orig(); schedule(); });
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });
after(0.8, apply);
every(0.5, keep);
every(2.0, apply);
onPrefs(function () { restoreBlack(); removeCaps(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
