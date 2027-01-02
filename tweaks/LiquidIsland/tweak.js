// LiquidIsland 12.5.0 - Mặc định dùng Lớp kính riêng ổn định (đã bỏ tuỳ chọn Cách gắn kính).
// Có UIGlassEffect (fallback UIBlurEffect), gradient đỉnh đen, lớp độ đục thật theo TransparencyPercent (0-100%),
// viên đen che camera tự đo, ẩn nền đen phía sau đảo, và ghi log đầy đủ mọi hoạt động.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_HOST = 770022;
var switchOn = true, cfg = {}, hosts = {}, caps = {}, said = {};
var vcs = {}, ivars = null, parents = {};
var cleared = {}, filled = {}, hidden = {};
var island = null, islandLogged = false;
var shima = false, lastShima = null, expanded = false, pending = false, busy = false, big = {};
var lastEffectType = "", errCount = 0;

function ilog(msg) { log("[LiquidIsland] " + msg); }
function once(key, msg) { if (!said[key]) { said[key] = 1; ilog(msg); } }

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

function readPrefs() {
  cfg = {
    t: numRaw("TransparencyPercent", 98, 0, 100) / 100,
    idle: numRaw("GradientIdle", 0.03, 0, 1),
    compact: numRaw("GradientCompact", 0.08, 0, 1),
    expanded: numRaw("GradientExpanded", 0.06, 0, 1),
    cap: flag("sensorCap", true),
    swap: flag("replaceIcons", true),
    shift: numRaw("waveShift", 4, 0, 10)
  };
  enabled = switchOn && flag("Enabled", true);
}

// ---- Nền đen gốc của đảo (_containerBackgroundParent / _containerSubBackgroundParent) ----
function addVC(o) {
  if (o && /SystemApertureViewController$/.test(className(o))) {
    var k = ptr(o);
    if (!vcs[k]) {
      vcs[k] = o;
      ilog("Phát hiện VC đảo: " + className(o));
    }
  }
}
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
        ilog("Nền đảo (ivars): " + (ivars.join(", ") || "KHÔNG TÌM THẤY"));
      }
      for (var i = 0; i < ivars.length; i++) {
        var v = vc.valueForKey_(ivars[i]);
        if (v) out.push(v);
      }
    } catch (e) { once("bgerr" + e, "Lỗi đọc nền đảo: " + e); }
  }
  return out;
}
function setParentAlpha(list, a) {
  var bg = backgrounds(list);
  var changed = 0;
  for (var i = 0; i < bg.length; i++) {
    try {
      parents[ptr(bg[i])] = bg[i];
      if (Math.abs(Number(bg[i].alpha()) - a) > 0.01) {
        bg[i].setAlpha_(a);
        changed++;
      }
    } catch (_) {}
  }
  if (changed > 0) ilog("Đặt alpha=" + a + " cho " + changed + " lớp nền gốc đảo");
}
function restoreParents() {
  var n = Object.keys(parents).length;
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
  if (n > 0) ilog("Đã khôi phục alpha=1 cho " + n + " lớp nền gốc đảo");
}

// ---- Ẩn các private subviews đen của đảo ----
function hide(v) {
  if (!v) return false;
  try {
    if (v.isHidden()) return false;
    hidden[ptr(v)] = v;
    whenGone(v, "setHidden:", 0);
    v.setHidden_(true);
    return true;
  } catch (_) { return false; }
}
function hidePrivateFills(c) {
  var keys = ["_blobEnablingBlackFillView", "_gainMapView", "_clonedGainMapSubstituteView"];
  var n = 0;
  for (var i = 0; i < keys.length; i++) {
    try {
      var sub = c.valueForKey_(keys[i]);
      if (sub && hide(sub)) n++;
    } catch (_) {}
  }
  if (n > 0) ilog("Đã ẩn " + n + " private black fill view");
}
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
  if (!isBlack(c)) return false;
  var k = ptr(v);
  if (!cleared[k]) cleared[k] = { v: v, c: c };
  v.setBackgroundColor_(cls("UIColor").clearColor());
  if (v.isOpaque()) v.setOpaque_(false);
  return true;
}
function clearLayer(l, depth, budget, stats) {
  if (!l || depth > 3 || budget.n-- <= 0) return;
  try {
    var cg = l.backgroundColor();
    if (cg) {
      var col = cls("UIColor").colorWithCGColor_(cg);
      if (isBlack(col)) {
        if (!filled[ptr(l)]) filled[ptr(l)] = { l: l, c: col };
        l.setBackgroundColor_(0);
        stats.layers++;
      }
    }
    var subs = l.sublayers() || [];
    for (var i = 0; i < subs.length; i++)
      if (!subs[i].delegate()) clearLayer(subs[i], depth + 1, budget, stats);
  } catch (_) {}
}
function walk(v, depth, budget, stats) {
  if (!v || depth > 12 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_HOST) return;
    if (parents[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|VisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|BlackFill/i.test(name)) {
      if (hide(v)) stats.hidden++;
      return;
    }
    if (clearView(v)) stats.views++;
    clearLayer(v.layer(), 0, budget, stats);
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) walk(subs[i], depth + 1, budget, stats);
  } catch (_) {}
}
function clearBlack(list) {
  var seen = {}, budget = { n: 380 }, stats = { hidden: 0, views: 0, layers: 0 };
  (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) {
    if (hide(v)) stats.hidden++;
  });
  for (var i = 0; i < list.length; i++) {
    try {
      hidePrivateFills(list[i]);
      var win = list[i].window();
      if (win && !seen[ptr(win)]) { seen[ptr(win)] = 1; walk(win, 0, budget, stats); }
    } catch (_) {}
  }
  if (stats.hidden || stats.views || stats.layers) {
    ilog("Xoá nền đen: ẩn=" + stats.hidden + " view=" + stats.views + " layer=" + stats.layers);
  }
}
function restoreBlack() {
  var k, nc = Object.keys(cleared).length, nf = Object.keys(filled).length, nh = Object.keys(hidden).length;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in filled) { try { filled[k].l.setBackgroundColor_(filled[k].c.CGColor()); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  cleared = {}; filled = {}; hidden = {};
  if (nc + nf + nh > 0) ilog("Đã khôi phục nền đen gốc: view=" + nc + " layer=" + nf + " ẩn=" + nh);
}

// ---- Lớp kính riêng ổn định: UIGlassEffect (Clear) + UIBlurEffect fallback + lớp độ đục thật + gradient đỉnh ----
function removeTagSubviews(c, tag) {
  try {
    var subs = c.subviews() || [];
    for (var i = subs.length - 1; i >= 0; i--) {
      if (Number(subs[i].tag()) === tag) subs[i].removeFromSuperview();
    }
  } catch (_) {}
}

function makeEffect(clarity) {
  var UIColor = cls("UIColor"), e = null, type = "";
  try {
    var G = cls("UIGlassEffect");
    if (G) {
      e = G.effectWithStyle_(1); // Clear
      try { e.setInteractive_(false); } catch (_) {}
      if (1 - clarity > 0.001) {
        try { e.setTintColor_(UIColor.colorWithWhite_alpha_(0, (1 - clarity) * 0.92)); } catch (_) {}
      }
      type = "UIGlassEffect(Clear)";
    }
  } catch (err) {
    once("noglass", "Không tạo được UIGlassEffect, dùng blur fallback: " + err);
  }
  if (!e) {
    e = cls("UIBlurEffect").effectWithStyle_(16);
    type = "UIBlurEffect(16)";
  }
  if (type !== lastEffectType) {
    lastEffectType = type;
    ilog("Hiệu ứng kính đang dùng: " + type + " clarity=" + Math.round(clarity * 100) + "%");
  }
  return e;
}

function makeGlassHost(c, b, clarity) {
  removeTagSubviews(c, GLASS_HOST);
  var UIColor = cls("UIColor");
  var host = cls("UIView").alloc().initWithFrame_(b);
  host.setTag_(GLASS_HOST);
  host.setUserInteractionEnabled_(false);
  host.setClipsToBounds_(true);
  host.setAutoresizingMask_(18); // co giãn theo đảo trong lúc animation
  host.setOverrideUserInterfaceStyle_(2); // luôn tối để tránh kính trắng đục ở Light Mode
  host.layer().setCornerCurve_("continuous");
  // Lớp độ đục thật giúp kéo thanh 0-100% có khác biệt rõ ràng kể cả khi UIGlassEffect giữ nguyên khúc xạ
  var dimAlpha = Math.max(0, Math.min(0.88, (1 - clarity) * 0.82));
  host.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0, dimAlpha));

  var fx = cls("UIVisualEffectView").alloc().initWithEffect_(makeEffect(clarity));
  fx.setUserInteractionEnabled_(false);
  fx.setClipsToBounds_(true);
  fx.setAutoresizingMask_(18);
  fx.layer().setCornerCurve_("continuous");
  host.addSubview_(fx);

  var grad = cls("CAGradientLayer").layer();
  grad.setStartPoint_([0.5, 0]);
  grad.setEndPoint_([0.5, 1]);
  grad.setColors_([
    UIColor.blackColor().CGColor(),
    UIColor.colorWithWhite_alpha_(0, 0.92).CGColor(),
    UIColor.clearColor().CGColor()
  ]);
  host.layer().addSublayer_(grad);

  whenGone(host, "setHidden:", 1);
  c.insertSubview_atIndex_(host, 0);
  ilog("Tạo lớp kính riêng " + ptr(host) + " trong " + ptr(c) + " size=" + Math.round(b[2]) + "x" + Math.round(b[3]) + " dimAlpha=" + dimAlpha.toFixed(2));
  return { host: host, fx: fx, grad: grad, clarity: clarity, key: "", show: null };
}

function removeHosts() {
  var n = Object.keys(hosts).length;
  for (var k in hosts) { try { hosts[k].host.removeFromSuperview(); } catch (_) {} }
  hosts = {};
  if (n > 0) ilog("Đã gỡ " + n + " lớp kính riêng");
}

function gradientStop(w, h) {
  if (w <= 140) return cfg.idle;
  return h < 50 ? cfg.compact : cfg.expanded;
}

function updateGlass(c, b) {
  if (!b || b[2] < 10 || b[3] < 10) return;
  var k = ptr(c), rec = hosts[k];
  var show = enabled && !shima;
  var clarity = cfg.t;
  if (rec && Math.abs(rec.clarity - clarity) > 0.005) {
    try { rec.host.removeFromSuperview(); } catch (_) {}
    delete hosts[k];
    rec = null;
  }
  if (!rec) {
    if (!show) return;
    rec = hosts[k] = makeGlassHost(c, b, clarity);
  }
  if (rec.show !== show) {
    rec.show = show;
    rec.host.setHidden_(!show);
    ilog("Lớp kính riêng -> " + (show ? "HIỆN" : "ẨN (nhường ShimaStyle)"));
  }
  if (!show) return;

  var radius = Number(c.layer().cornerRadius());
  if (!(radius > 0)) radius = b[3] > 60 ? 44 : b[3] / 2;
  radius = Math.min(radius, b[2] / 2, b[3] / 2);
  var g = gradientStop(b[2], b[3]);
  var key = [Math.round(b[2]), Math.round(b[3]), Math.round(radius * 10), Math.round(g * 100), Math.round(clarity * 100)].join("|");
  if (rec.key === key) return;
  rec.key = key;

  var full = [0, 0, b[2], b[3]];
  rec.host.setFrame_(b);
  rec.host.layer().setCornerRadius_(radius);
  rec.fx.setFrame_(full);
  rec.fx.layer().setCornerRadius_(radius);
  var CT = cls("CATransaction");
  CT.begin();
  CT.setDisableActions_(true);
  // Rộng dư hai bên, host tự cắt theo hình đảo -> không lộ mép khi đảo đang co giãn
  rec.grad.setFrame_([-300, 0, b[2] + 600, b[3]]);
  rec.grad.setLocations_([0, g, Math.min(1, g + 0.5)]);
  CT.commit();
  try { c.sendSubviewToBack_(rec.host); } catch (_) {}
  ilog("Cập nhật kính: " + Math.round(b[2]) + "x" + Math.round(b[3]) + " r=" + radius.toFixed(1) + " gradStop=" + g.toFixed(2) + " trong=" + Math.round(clarity * 100) + "%");
}

// ---- Viên đen che camera ----
function sane(f, win) {
  return f && f[2] >= 90 && f[2] <= 140 && f[3] >= 28 && f[3] <= 42 &&
    Math.abs(f[0] + f[2] / 2 - Number(win.bounds()[2]) / 2) < 3 && f[1] >= 0 && f[1] < 30;
}
function measureIsland(c, b, win) {
  if (island && island.sure) return island;
  var list = views("_SBSystemApertureMagiciansCurtainView") || [];
  for (var i = 0; i < list.length; i++) {
    try {
      var w = list[i].window();
      if (!w) continue;
      var f = list[i].convertRect_toView_(list[i].bounds(), w);
      if (sane(f, w)) return (island = { f: [f[0], f[1], f[2], f[3]], sure: true, from: "curtain" });
    } catch (_) {}
  }
  var g = c.convertRect_toView_(b, win);
  if (sane(g, win) && (!island || g[2] < island.f[2])) island = { f: [g[0], g[1], g[2], g[3]], sure: false, from: "đảo thu gọn" };
  return island;
}
function insertCap(c, cap) {
  var subs = c.subviews() || [], at = 0;
  for (var i = 0; i < subs.length; i++) {
    var tg = Number(subs[i].tag());
    if (tg === GLASS_HOST || tg === BG_SHIMA) at = i + 1;
  }
  c.insertSubview_atIndex_(cap, at);
}
function placeCap(c, b) {
  var k = ptr(c), cap = caps[k], win = c.window();
  var show = enabled && !!win && b[3] < 50 && cfg.cap && Number(win.bounds()[2]) < Number(win.bounds()[3]);
  var m = show ? measureIsland(c, b, win) : null;
  if (!m) { if (cap && !cap.isHidden()) cap.setHidden_(true); return; }
  if (!cap) {
    removeTagSubviews(c, CAP_LI);
    cap = caps[k] = cls("UIView").alloc().initWithFrame_([0, 0, 1, 1]);
    cap.setTag_(CAP_LI);
    cap.setUserInteractionEnabled_(false);
    cap.setBackgroundColor_(cls("UIColor").blackColor());
    cap.layer().setCornerCurve_("continuous");
    whenGone(cap, "setHidden:", 1);
    insertCap(c, cap);
  }
  var r = c.convertRect_fromView_(m.f, win);
  cap.setFrame_(r);
  cap.layer().setCornerRadius_(r[3] / 2);
  if (cap.isHidden()) cap.setHidden_(false);
  if (!islandLogged) {
    islandLogged = true;
    ilog("Đo kích thước đảo: " + m.f.map(function (v) { return Math.round(v * 10) / 10; }).join(",") + " (nguồn=" + m.from + ")");
  }
}
function removeCaps() {
  var n = Object.keys(caps).length;
  for (var k in caps) { try { caps[k].removeFromSuperview(); } catch (_) {} }
  caps = {};
  if (n > 0) ilog("Đã gỡ " + n + " viên đen che camera");
}

// ---- Sóng âm & Face ID: ẩn lớp gốc (kèm ô đen) và tự vẽ bản trong suốt ----
// Log máy thật: sóng âm = _SAUIProvidedViewContainerView chứa PortalView (bản sao từ tiến trình khác, nền đen),
// Face ID = SBLockElementTrailingContentView chứa BSUICAPackageView.
var OWN_TAG = 770023, swaps = {};
var HOLDERS = { "_SAUIProvidedViewContainerView": "wave", "SBLockElementTrailingContentView": "face" };

function media() {
  try {
    var m = cls("SBMediaController").sharedInstance();
    var playing = !!Number(m.isPlaying());
    return { playing: playing, any: playing || !!m.nowPlayingApplication() };
  } catch (e) { once("media" + e, "Không đọc được trạng thái nhạc: " + e); return { playing: true, any: true }; }
}
function hasPortal(v, depth) {
  if (depth > 3) return false;
  var subs = v.subviews() || [];
  for (var i = 0; i < subs.length; i++)
    if (/PortalView/.test(className(subs[i])) || hasPortal(subs[i], depth + 1)) return true;
  return false;
}
function isCompact(v) {
  for (var p = v.superview(); p; p = p.superview())
    if (className(p) === "SBSystemApertureContainerView") return Number(p.bounds()[3]) < 70;
  return true;
}
function unswapOne(k) {
  var r = swaps[k];
  if (!r) return;
  delete swaps[k];
  try { r.own.removeFromSuperview(); } catch (_) {}
  for (var h in r.hidden) { try { r.hidden[h].setHidden_(false); } catch (_) {} }
}
function unswap() { for (var k in swaps) unswapOne(k); }
function makeOwn(kind) {
  var own;
  if (kind === "face") {
    own = cls("UIImageView").alloc().initWithFrame_([0, 0, 24, 24]);
    own.setImage_(cls("UIImage").systemImageNamed_("faceid"));
    own.setTintColor_(cls("UIColor").systemGreenColor());
    own.setContentMode_(1);
  } else {
    own = cls("UIView").alloc().initWithFrame_([0, 0, 20, 20]);
    for (var i = 0; i < 5; i++) {
      var bar = cls("UIView").alloc().initWithFrame_([0, 0, 2, 2]);
      bar.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.92));
      own.addSubview_(bar);
    }
  }
  own.setTag_(OWN_TAG);
  own.setUserInteractionEnabled_(false);
  whenGone(own, "setHidden:", 1);
  return own;
}
function drawBars(own, w, h, playing) {
  var heights = [0.45, 0.8, 1, 0.65, 0.4], bw = w / 9;
  var bars = own.subviews() || [];
  for (var i = 0; i < bars.length && i < 5; i++) {
    var bh = playing ? Math.max(bw, h * 0.8 * heights[i]) : bw;
    bars[i].setFrame_([i * 2 * bw, (h - bh) / 2, bw, bh]);
    var l = bars[i].layer();
    l.setCornerRadius_(bw / 2);
    try {
      if (!playing) l.removeAnimationForKey_("li");
      else if (!l.animationForKey_("li")) {
        var a = cls("CABasicAnimation").animationWithKeyPath_("transform.scale.y");
        a.setFromValue_(1);
        a.setToValue_(0.3);
        a.setDuration_(0.32 + i * 0.07);
        a.setAutoreverses_(true);
        a.setRepeatCount_(100000);
        a.setRemovedOnCompletion_(false);
        l.addAnimation_forKey_(a, "li");
      }
    } catch (e) { once("anim" + e, "Không tạo được chuyển động sóng: " + e); }
  }
}
function swap(holder, kind) {
  var k = ptr(holder);
  try {
    var win = holder.window();
    if (!enabled || !cfg.swap || !win || !/Aperture/.test(className(win))) return unswapOne(k);
    var b = holder.bounds(), f = holder.convertRect_toView_(b, win);
    // chỉ phần bên phải đảo, cỡ icon (bỏ qua ảnh bìa bên trái)
    if (!(b[2] >= 12 && b[2] <= 50 && b[3] >= 12 && b[3] <= 50 && f[0] + f[2] / 2 > Number(win.bounds()[2]) / 2)) return unswapOne(k);
    var m = kind === "wave" ? media() : null;
    if (kind === "wave" && !(m.any && (swaps[k] || hasPortal(holder, 0)))) return unswapOne(k);
    var r = swaps[k];
    if (!r) {
      r = swaps[k] = { holder: holder, own: makeOwn(kind), hidden: {}, added: false };
      ilog("THAY " + (kind === "face" ? "Face ID" : "sóng âm") + " " + Math.round(b[2]) + "x" + Math.round(b[3]) + " (ẩn lớp gốc có nền đen)");
    }
    var subs = holder.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      var v = subs[i];
      if (Number(v.tag()) === OWN_TAG || v.isHidden()) continue;
      var p = ptr(v);
      if (!r.hidden[p]) { r.hidden[p] = v; whenGone(v, "setHidden:", 0); }
      v.setHidden_(true);
    }
    if (!r.added) { r.added = true; holder.setClipsToBounds_(false); holder.addSubview_(r.own); }
    if (kind === "face") {
      r.own.setFrame_([(b[2] - 24) / 2, (b[3] - 24) / 2, 24, 24]);
    } else {
      var w = Math.min(b[2], 20), h = Math.min(b[3], 20), dx = isCompact(holder) ? cfg.shift : 0;
      r.own.setFrame_([(b[2] - w) / 2 + dx, (b[3] - h) / 2, w, h]);
      drawBars(r.own, w, h, m.playing);
    }
  } catch (e) { once("swap" + e, "Lỗi thay " + kind + ": " + e); }
}
function replaceContent() {
  if (!enabled || busy) return;
  try {
    for (var k in swaps) if (!swaps[k].holder.window()) unswapOne(k);
    for (var name in HOLDERS) {
      var list = views(name) || [];
      for (var i = 0; i < list.length; i++) swap(list[i], HOLDERS[name]);
    }
  } catch (e) { once("rep" + e, "Lỗi thay nội dung: " + e); }
}

// ---- Quét trạng thái đảo ----
function scan(list) {
  var out = { expanded: false, size: "" };
  for (var i = 0; i < list.length; i++) {
    try {
      var c = list[i], win = c.window();
      if (!win || c.isHidden() || Number(c.alpha()) <= 0.01) continue;
      var b = c.bounds();
      if (b[3] > 60) { out.expanded = true; out.size = Math.round(b[2]) + "x" + Math.round(b[3]); }
    } catch (_) {}
  }
  return out;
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

function apply() {
  if (!enabled || busy) return;
  busy = true;
  try {
    var list = containers();
    if (!list.length) { busy = false; return; }
    shima = hasShima(list);
    if (shima !== lastShima) {
      lastShima = shima;
      ilog("Phát hiện ShimaStyle đang " + (shima ? "BẬT (ẩn kính LiquidIsland)" : "TẮT (bật kính LiquidIsland)"));
    }
    var state = scan(list);
    if (state.expanded !== expanded) {
      expanded = state.expanded;
      ilog(expanded ? ("Đảo MỞ RỘNG " + state.size) : "Đảo THU GỌN");
    }
    setParentAlpha(list, 0);
    clearBlack(list);
    for (var i = 0; i < list.length; i++) {
      try {
        var cb = list[i].bounds();
        if (cb[3] > 60) {
          var cr = Number(list[i].layer().cornerRadius());
          if (!(cr > 0)) list[i].layer().setCornerRadius_(Math.min(cb[3] / 2, 44));
          list[i].layer().setCornerCurve_("continuous");
        }
        updateGlass(list[i], cb);
        placeCap(list[i], cb);
      } catch (e) { if (errCount++ < 30) ilog("Lỗi cập nhật đảo: " + e); }
    }
    replaceContent();
  } catch (e) { if (errCount++ < 30) ilog("Lỗi apply: " + e); }
  busy = false;
}

function keep() {
  if (!enabled) return;
  try { setParentAlpha(containers(), 0); } catch (_) {}
}
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.04, function () { apply(); after(0.35, function () { pending = false; apply(); }); });
}
function restore() {
  restoreParents(); restoreBlack(); removeHosts(); removeCaps(); unswap();
  islandLogged = false; expanded = false; big = {}; lastShima = null;
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  if (!enabled || busy) return;
  try {
    var b = self.bounds(), k = ptr(self), now = b[3] > 60;
    if (big[k] !== now) { big[k] = now; apply(); }
    else {
      updateGlass(self, b);
      placeCap(self, b);
    }
  } catch (e) { if (errCount++ < 30) ilog("Lỗi layoutSubviews: " + e); }
  schedule();
});
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) {
  orig();
  addVC(self);
  schedule();
});

readPrefs();
ilog("12.5.0 sẵn sàng | chế độ=Lớp kính riêng (mặc định) | trong=" + Math.round(cfg.t * 100) + "% | grad=(" + cfg.idle + "," + cfg.compact + "," + cfg.expanded + ") | cap=" + cfg.cap);
after(0.6, apply);
every(0.5, keep);
every(1.0, apply);
every(0.3, replaceContent);
Object.keys(HOLDERS).forEach(function (name) {
  try {
    hook(name, "layoutSubviews", function (self, orig) {
      orig();
      if (enabled) swap(self, HOLDERS[name]);
    });
  } catch (e) { ilog("Không hook được " + name + ": " + e); }
});
onPrefs(function () {
  readPrefs();
  ilog("Đổi cài đặt: trong=" + Math.round(cfg.t * 100) + "% | grad=(" + cfg.idle + "," + cfg.compact + "," + cfg.expanded + ") | cap=" + cfg.cap + " | enabled=" + enabled);
  restore();
  apply();
});
onSwitch(function (s) {
  switchOn = !!s;
  readPrefs();
  ilog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) apply(); else restore();
});
