// LiquidIsland 8.0.0 - Native Liquid Glass (giống ảnh mẫu IMG_0861) + bgOpacity 0-100 hoạt động thật.
// Không dùng 28 UIView strips nữa: 1 UIVisualEffectView + 1 CAGradientLayer + 1 viền kính bo tròn continuous.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_HOST = 770022;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function numRaw(key, def, min, max) {
  var raw = pref(key);
  if (raw === undefined || raw === null || raw === "") return def;
  var a = Number(raw);
  if (isNaN(a)) return def;
  return Math.max(min, Math.min(max, a));
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- Lấy lớp nền đen gốc của đảo (_containerBackgroundParent / _containerSubBackgroundParent) ----
var vcs = {}, ivars = null;
function addVC(o) { if (o && /SystemApertureViewController$/.test(className(o))) vcs[ptr(o)] = o; }
function findVCs(list) {
  if (Object.keys(vcs).length) return;
  for (var i = 0; i < list.length; i++) {
    try {
      var r = list[i];
      for (var n = 0; r && n < 20; n++) { addVC(r); r = r.nextResponder(); }
      var win = list[i].window(), root = win ? win.rootViewController() : null;
      if (root) {
        addVC(root);
        var kids = root.childViewControllers() || [];
        for (var k = 0; k < kids.length; k++) addVC(kids[k]);
      }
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
        log("[LiquidIsland] nền đảo: " + (ivars.join(", ") || "KHÔNG TÌM THẤY"));
      }
      for (var i = 0; i < ivars.length; i++) {
        var v = vc.valueForKey_(ivars[i]);
        if (v) out.push(v);
      }
    } catch (e) { log("[LiquidIsland] nền đảo lỗi: " + e); }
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

// ---- Xoá nền đen phụ quanh nội dung (sóng nhạc, đèn pin, GainMap, MagiciansCurtain...) ----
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
      if (!subs[i].delegate()) clearLayer(subs[i], depth + 1, budget);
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
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_HOST) return;
    if (parents[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|VisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|BlackFill/i.test(name)) { hide(v); return; }
    clearView(v);
    clearLayer(v.layer(), 0, budget);
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, budget);
  } catch (_) {}
}
function clearBlack(list) {
  var seen = {}, budget = { n: 450 };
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

// ---- Chọn UIBlurEffectStyle mượt theo pref "glass" ----
function blurStyleCode() {
  var g = String(pref("glass") || "Mỏng tối (Liquid Dark)");
  if (g.indexOf("Không") === 0) return -1;
  if (g.indexOf("Sáng") >= 0) return 11; // UIBlurEffectStyleSystemUltraThinMaterialLight
  if (g.indexOf("Mờ (Regular)") >= 0 || g.indexOf("Vừa") >= 0) return 18; // SystemMaterialDark
  return 16; // UIBlurEffectStyleSystemUltraThinMaterialDark (giống IMG_0861)
}
function makeGradientColors(topA, midA, botA, whiteRim) {
  var UIColor = cls("UIColor");
  var c0 = UIColor.colorWithWhite_alpha_(0, topA).CGColor();
  var c1 = UIColor.colorWithWhite_alpha_(0, midA).CGColor();
  var c2 = UIColor.colorWithWhite_alpha_(whiteRim ? 0.14 : 0, botA).CGColor();
  var c3 = UIColor.colorWithWhite_alpha_(whiteRim ? 0.28 : 0, Math.min(0.6, botA + (whiteRim ? 0.08 : 0))).CGColor();
  return [c0, c1, c2, c3];
}

// ---- Glass Host: 1 UIView chứa UIVisualEffectView + 1 CAGradientLayer + viền kính sáng ----
var hosts = {}, lastLogKey = "";
function makeGlassHost(c, b) {
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setTag_(GLASS_HOST);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(true);
  host.layer().setMasksToBounds_(true);
  host.layer().setCornerCurve_("continuous");

  var style = blurStyleCode();
  var blurView = null;
  if (style >= 0) {
    try {
      var eff = cls("UIBlurEffect").effectWithStyle_(style);
      blurView = cls("UIVisualEffectView").alloc().initWithEffect_(eff);
      blurView.setFrame_([0, 0, b[2], b[3]]);
      blurView.setUserInteractionEnabled_(false);
      blurView.setClipsToBounds_(true);
      blurView.layer().setCornerCurve_("continuous");
      host.addSubview_(blurView);
    } catch (e) { log("[LiquidIsland] blur init: " + e); }
  }

  var grad = null;
  try {
    grad = cls("CAGradientLayer").layer();
    grad.setFrame_([0, 0, b[2], b[3]]);
    grad.setStartPoint_([0.5, 0.0]);
    grad.setEndPoint_([0.5, 1.0]);
    grad.setLocations_([0.0, 0.36, 0.78, 1.0]);
    grad.setCornerCurve_("continuous");
    grad.setMasksToBounds_(true);
    host.layer().addSublayer_(grad);
  } catch (e) { log("[LiquidIsland] grad init: " + e); }

  // Lớp viền phản sáng kiểu Liquid Glass (sáng nhẹ ở cạnh dưới/quanh góc bo tròn)
  var rim = null;
  try {
    rim = cls("CAGradientLayer").layer();
    rim.setFrame_([0, 0, b[2], b[3]]);
    rim.setStartPoint_([0.5, 0.0]);
    rim.setEndPoint_([0.5, 1.0]);
    rim.setLocations_([0.0, 0.5, 1.0]);
    var UIColor = cls("UIColor");
    rim.setColors_([
      UIColor.colorWithWhite_alpha_(1, 0.16).CGColor(),
      UIColor.colorWithWhite_alpha_(1, 0.06).CGColor(),
      UIColor.colorWithWhite_alpha_(1, 0.32).CGColor()
    ]);
    rim.setCornerCurve_("continuous");
    rim.setMasksToBounds_(true);
    var mask = cls("CAShapeLayer").layer();
    mask.setFillColor_(0);
    mask.setStrokeColor_(UIColor.whiteColor().CGColor());
    mask.setLineWidth_(2.2);
    rim.setMask_(mask);
    host.layer().addSublayer_(rim);
    rim._liMask = mask;
  } catch (_) {}

  whenGone(host, "setHidden:", 1);
  c.insertSubview_atIndex_(host, 0);
  return { host: host, blurView: blurView, grad: grad, rim: rim, style: style, key: "", show: null };
}

function removeHosts() {
  for (var k in hosts) {
    try { hosts[k].host.removeFromSuperview(); } catch (_) {}
  }
  hosts = {};
}

function updateGlass(c, b) {
  var k = ptr(c), rec = hosts[k];
  var isExp = b[3] > 60;
  var bgPct = numRaw("bgOpacity", 25, 0, 100);
  var bg = bgPct / 100; // 0 = trong nhất, 1 = đen đặc
  var solidPct = numRaw("solid", 30, 0, 60) / 100;
  var styleMode = String(pref("style") || "Gradient kính");
  var glassCode = blurStyleCode();
  var applyCollapsed = flag("applyCollapsed", true);
  var show = enabled && !shima && (isExp || applyCollapsed || !flag("sensorCap", true));

  // Nếu đổi kiểu blur thì tạo lại host sạch sẽ
  if (rec && rec.style !== glassCode) {
    try { rec.host.removeFromSuperview(); } catch (_) {}
    delete hosts[k];
    rec = null;
  }
  if (!rec) {
    if (!show) return;
    rec = hosts[k] = makeGlassHost(c, b);
  }
  if (rec.show !== show) {
    rec.show = show;
    rec.host.setHidden_(!show);
  }
  if (!show) return;

  var radius = Number(c.layer().cornerRadius());
  if (!(radius > 0)) radius = isExp ? Math.min(b[3] / 2, 44) : b[3] / 2;
  var key = [Math.round(b[2]), Math.round(b[3]), Math.round(radius), bgPct, Math.round(solidPct * 100), glassCode, styleMode, isExp ? 1 : 0].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var full = [0, 0, b[2], b[3]];
  rec.host.setFrame_(b);
  rec.host.layer().setCornerRadius_(radius);

  // Điều chỉnh độ mờ kính theo bgOpacity (giảm blur khi bgPct rất cao để đen đặc thật)
  if (rec.blurView) {
    rec.blurView.setFrame_(full);
    rec.blurView.layer().setCornerRadius_(radius);
    var blurAlpha = glassCode < 0 ? 0 : Math.max(0.08, Math.min(1.0, 0.92 - bg * 0.55));
    if (!isExp) blurAlpha = Math.max(0.15, blurAlpha * 0.85);
    rec.blurView.setAlpha_(blurAlpha);
  }

  // Tính alpha gradient thực sự bám sát bgOpacity 0..100 (KHÔNG khóa chết top = 1.0 nữa!)
  var isUniform = styleMode.indexOf("Trong đều") >= 0;
  var topA, midA, botA, whiteRim = !isUniform && isExp && bg < 0.75;
  if (isUniform) {
    // Trong đều: toàn bộ island đổi độ đục trực tiếp theo bgOpacity
    topA = bg;
    midA = bg;
    botA = bg;
  } else {
    // Gradient kính (mặc định giống IMG_0861): đỉnh tối dịu cho camera, thân giữa và đáy trong suốt/kính theo bgOpacity
    var topFloor = isExp ? (0.18 + solidPct * 0.75) : 0.25;
    topA = Math.min(1.0, Math.max(bg, topFloor * Math.max(0.25, bg + 0.35)));
    midA = Math.min(1.0, bg * 0.85 + 0.06);
    botA = Math.min(1.0, bg * 0.65);
  }

  if (rec.grad) {
    rec.grad.setFrame_(full);
    rec.grad.setCornerRadius_(radius);
    if (!isUniform) {
      rec.grad.setLocations_([0.0, Math.max(0.18, Math.min(0.65, solidPct + 0.15)), 0.78, 1.0]);
    } else {
      rec.grad.setLocations_([0.0, 0.33, 0.66, 1.0]);
    }
    rec.grad.setColors_(makeGradientColors(topA, midA, botA, whiteRim));
  }

  // Cập nhật viền phản sáng continuous rounded rect
  if (rec.rim) {
    rec.rim.setFrame_(full);
    rec.rim.setCornerRadius_(radius);
    var showRim = isExp && bg < 0.9;
    rec.rim.setHidden_(!showRim);
    if (showRim && rec.rim._liMask) {
      try {
        var path = cls("UIBezierPath").bezierPathWithRoundedRect_cornerRadius_(full, radius);
        rec.rim._liMask.setPath_(path.CGPath());
      } catch (_) {}
    }
  }

  // Viền tinh tế quanh host để nổi khối trên nền sáng/tối
  rec.host.layer().setBorderWidth_(isExp ? 0.75 : 0.5);
  rec.host.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1.0, isExp ? Math.max(0.08, 0.28 * (1 - bg * 0.6)) : 0.14).CGColor());

  var lk = [bgPct, glassCode, styleMode, isExp ? 1 : 0].join("/");
  if (lk !== lastLogKey) {
    lastLogKey = lk;
    log("[LiquidIsland] apply opacity=" + bgPct + "% exp=" + isExp + " top=" + topA.toFixed(2) + " bot=" + botA.toFixed(2) + " blur=" + glassCode);
  }
}

// ---- Viên đen che camera + cảm biến (chỉ hiện khi đảo thu gọn) ----
var idle = { w: 125, h: 37, measured: false }, spot = { x: null, y: 14 }, caps = {};
function removeCaps() {
  for (var k in caps) { try { caps[k].view.removeFromSuperview(); } catch (_) {} }
  caps = {};
}
function scan(list) {
  var out = { expanded: false, size: "", wins: {} };
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (!win) continue;
      out.wins[ptr(win)] = win;
      if (c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var b = c.bounds();
      if (b[3] > 60) { out.expanded = true; out.size = Math.round(b[2]) + "x" + Math.round(b[3]); continue; }
      var f = c.convertRect_toView_(b, win);
      if (f[2] < 100 || f[3] < 30) continue;
      if (f[2] <= 135 && f[3] <= 42 && (!idle.measured || f[2] < idle.w)) idle = { w: f[2], h: f[3], measured: true };
      var mid = Number(win.bounds()[2]) / 2;
      spot.x = (f[0] <= mid && f[0] + f[2] >= mid) ? null : f[0] + f[2] / 2;
      spot.y = f[1];
    } catch (_) {}
  }
  return out;
}
function updateCaps(state) {
  if (!enabled || !flag("sensorCap", false)) { removeCaps(); return; }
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

// ---- Vòng lặp áp dụng nhẹ & tức thì ----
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
var shima = false, expanded = false, pending = false, busy = false, big = {};
function seeThrough() {
  return shima || expanded || flag("applyCollapsed", true) || !flag("sensorCap", false);
}
function apply() {
  if (!enabled || busy) return;
  busy = true;
  try {
    var list = containers();
    shima = hasShima(list);
    var state = scan(list);
    if (state.expanded !== expanded) {
      expanded = state.expanded;
      log("[LiquidIsland] " + (expanded ? "mở rộng " + state.size : "thu gọn"));
    }
    var bgAlpha = numRaw("bgOpacity", 25, 0, 100) / 100;
    if (seeThrough()) {
      // Ẩn hẳn nền đen gốc để Glass Host quyết định 100% độ đục 0-100%
      setParentAlpha(list, shima ? 0 : 0);
      clearBlack(list);
    } else {
      restoreParents();
      restoreBlack();
    }
    for (var i = 0; i < list.length; i++) {
      try {
        // Đảm bảo container bo tròn đúng chuẩn (fix lỗi góc vuông)
        var cb = list[i].bounds();
        if (cb[3] > 60) {
          var cr = Number(list[i].layer().cornerRadius());
          if (!(cr > 0)) list[i].layer().setCornerRadius_(Math.min(cb[3] / 2, 44));
          list[i].layer().setCornerCurve_("continuous");
        }
        updateGlass(list[i], cb);
      } catch (e) { log("[LiquidIsland] glass: " + e); }
    }
    updateCaps(state);
    // Nếu Shima bật thì vẫn cập nhật parent alpha = 0 để không đè ảnh nền
    if (shima && bgAlpha > 0) setParentAlpha(list, 0);
  } catch (e) { log("[LiquidIsland] " + e); }
  busy = false;
}
function keep() {
  if (!enabled || !seeThrough()) return;
  try { setParentAlpha(containers(), 0); } catch (_) {}
}
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.04, function () { apply(); after(0.35, function () { pending = false; apply(); }); });
}
function restore() {
  restoreParents(); restoreBlack(); removeCaps(); removeHosts();
  idle.measured = false; expanded = false; big = {}; lastLogKey = "";
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled || busy) return;
  try {
    var b = self.bounds(), k = ptr(self), now = b[3] > 60;
    if (big[k] !== now) { big[k] = now; apply(); }
    else updateGlass(self, b);
  } catch (e) { log("[LiquidIsland] " + e); }
  schedule();
});
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });

after(0.6, apply);
every(0.5, keep);
every(1.0, apply);
onPrefs(function () {
  lastLogKey = "";
  for (var k in hosts) { try { hosts[k].key = ""; } catch (_) {} }
  restoreBlack(); removeCaps(); apply();
});
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
