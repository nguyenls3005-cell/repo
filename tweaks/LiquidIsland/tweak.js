// LiquidIsland 6.0.0 - kính Liquid Glass của iOS + gradient khi mở rộng, viên đen bám theo vị trí đảo (alpha nền: cách của Mineland, 34306).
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

// ---- đảo mở rộng: lớp kính của iOS ở dưới, gradient đen (che cảm biến) phủ lên trên ----
// Gradient ghép từ các dải UIView mỏng, vì chỉ cần màu nền nên không phải truyền mảng CGColor qua cầu JS.
var STRIPS = 28, shades = {}, said = {};
function once(msg) { if (!said[msg]) { said[msg] = 1; log("[LiquidIsland] " + msg); } }
function level() {
  var a = Number(pref("bgOpacity"));
  if (isNaN(a)) a = 25;
  return Math.max(0, Math.min(100, a)) / 100;
}
function gradientOn() { return String(pref("style") || "Gradient").indexOf("Gradient") === 0; }
function glassKind() { return String(pref("glass") || "Trong (Clear)"); }
function px(v) { return Math.round(v * 3) / 3; }
function makeGlass() {
  var kind = glassKind();
  if (kind.indexOf("Tắt") === 0) return null;
  try {
    var effect = cls("UIGlassEffect").effectWithStyle_(kind.indexOf("Mờ") === 0 ? 0 : 1);
    var v = cls("UIVisualEffectView").alloc().initWithEffect_(effect);
    v.setUserInteractionEnabled_(false);
    once("kính: đã tạo");
    return v;
  } catch (e) { once("kính: không tạo được - " + e); return null; }
}
function round(view, r) {
  view.layer().setCornerRadius_(r);
  // kính iOS 26+ bỏ qua layer.cornerRadius, phải đặt cornerConfiguration
  try {
    view.setCornerConfiguration_(cls("UICornerConfiguration").configurationWithRadius_(cls("UICornerRadius").fixedRadius_(r)));
  } catch (e) { once("bo góc kính: " + e); }
}
function shade(c, b) {
  var k = ptr(c), rec = shades[k], i;
  var show = enabled && !shima && b[3] > 60;
  if (!rec) {
    if (!show) return;
    var host = cls("UIView").alloc().initWithFrame_(b);
    host.setTag_(SHADE);
    host.setUserInteractionEnabled_(false);
    host.setClipsToBounds_(true);
    host.layer().setCornerCurve_("continuous");
    var glass = makeGlass();
    if (glass) host.addSubview_(glass);
    var black = cls("UIColor").blackColor(), strips = [];
    for (i = 0; i < STRIPS; i++) {
      var v = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
      v.setBackgroundColor_(black);
      host.addSubview_(v);
      strips.push(v);
    }
    whenGone(host, "setHidden:", 1);
    c.insertSubview_atIndex_(host, 0);
    rec = shades[k] = { host: host, glass: glass, strips: strips, key: "", show: null };
  }
  if (rec.show !== show) { rec.show = show; rec.host.setHidden_(!show); }
  if (!show) return;
  var low = level(), grad = gradientOn(), key = [b[2], b[3], low, grad].join();
  if (rec.key === key) return;
  rec.key = key;
  rec.host.setFrame_(b);
  var radius = Number(c.layer().cornerRadius());
  radius = radius > 0 ? radius : Math.min(b[3] / 2, 44);
  rec.host.layer().setCornerRadius_(radius);
  if (rec.glass) { rec.glass.setFrame_([0, 0, b[2], b[3]]); round(rec.glass, radius); }
  for (i = 0; i < STRIPS; i++) {
    var y0 = px(b[3] * i / STRIPS), y1 = px(b[3] * (i + 1) / STRIPS);
    var t = (i + 0.5) / STRIPS;
    var m = grad ? Math.max(0, Math.min(1, (t - 0.25) / 0.4)) : 1; // 0-25% đen đặc, từ 65% trong nhất
    m = m * m * (3 - 2 * m);
    rec.strips[i].setFrame_([0, y0, b[2], y1 - y0]);
    rec.strips[i].setAlpha_(1 - (1 - low) * m);
  }
}
function removeShades() {
  for (var k in shades) { try { shades[k].host.removeFromSuperview(); } catch (_) {} }
  shades = {};
}

// ---- viên đen che camera + cảm biến: đo kích thước lúc đảo nghỉ, vị trí bám theo đảo hiện tại ----
var idle = { w: 125, h: 37, measured: false }, spot = { x: null, y: 14 }, caps = {};
function removeCaps() {
  for (var k in caps) { try { caps[k].view.removeFromSuperview(); } catch (_) {} }
  caps = {};
}
function scan(list) {
  var out = { expanded: false, wins: {} };
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (!win) continue;
      out.wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var f = c.convertRect_toView_(c.bounds(), win);
      if (f[3] > 60) { out.expanded = true; continue; }
      if (f[2] < 100 || f[3] < 30) continue; // bong bóng phụ
      if (f[2] <= 135 && f[3] <= 42 && (!idle.measured || f[2] < idle.w)) idle = { w: f[2], h: f[3], measured: true };
      var mid = Number(win.bounds()[2]) / 2;
      // đảo đang phủ giữa màn hình thì giữ ở giữa; nếu bị dời đi thì đi theo nó
      spot.x = (f[0] <= mid && f[0] + f[2] >= mid) ? null : f[0] + f[2] / 2;
      spot.y = f[1];
    } catch (_) {}
  }
  return out;
}
function updateCaps(state) {
  if (!enabled || !flag("sensorCap", true)) { removeCaps(); return; }
  for (var k in state.wins) {
    try {
      var w = state.wins[k], wb = w.bounds(), rec = caps[k];
      if (!rec) {
        var cap = cls("UIView").alloc().initWithFrame_([0, 0, idle.w, idle.h]);
        cap.setTag_(CAP_LI);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setZPosition_(10000);
        whenGone(cap, "setHidden:", 1);
        w.addSubview_(cap);
        rec = caps[k] = { view: cap, key: "" };
      }
      var x = (spot.x === null ? wb[2] / 2 : spot.x) - idle.w / 2;
      var key = [x, spot.y, idle.w, idle.h].join();
      if (rec.key !== key) {
        rec.key = key;
        rec.view.setFrame_([x, spot.y, idle.w, idle.h]);
        rec.view.layer().setCornerRadius_(idle.h / 2);
      }
      rec.view.setHidden_(state.expanded || wb[2] > wb[3]);
    } catch (_) {}
  }
}

// ---- LiquidIsland ----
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
var shima = false, expanded = false, pending = false;
// Tắt viên đen thì lúc thu gọn không để lại lớp đen nào, ảnh chụp sẽ không có viên thuốc.
function parentAlpha() {
  if (shima || expanded) return 0; // lúc mở rộng, nền do lớp kính + gradient ở trên vẽ
  return flag("sensorCap", true) ? level() : 0;
}
function apply() {
  if (!enabled) return;
  try {
    var list = containers();
    shima = hasShima(list);
    if (shima) once("ShimaStyle đang vẽ ảnh nền nên kính + gradient bị tắt");
    var state = scan(list);
    expanded = state.expanded;
    for (var i = 0; i < list.length; i++) { try { shade(list[i], list[i].bounds()); } catch (e) { log("[LiquidIsland] gradient: " + e); } }
    var a = parentAlpha();
    setParentAlpha(list, a);
    if (a < 1) clearBlack(list); else restoreBlack();
    updateCaps(state);
  } catch (e) { log("[LiquidIsland] " + e); }
}
function keep() { if (enabled) try { setParentAlpha(containers(), parentAlpha()); } catch (_) {} }
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { apply(); after(0.45, function () { pending = false; apply(); }); });
}
function restore() { restoreParents(); restoreBlack(); removeCaps(); removeShades(); idle.measured = false; }

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled) return;
  try { shade(self, self.bounds()); } catch (_) {} // đổi cỡ ngay cùng lúc với đảo
  schedule();
});
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });
after(0.8, apply);
every(0.5, keep);
every(1.0, apply);
onPrefs(function () { restoreBlack(); removeCaps(); removeShades(); apply(); });
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
