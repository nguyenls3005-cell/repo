// ShimaStyle 4.2.0 - Ảnh nền Dynamic Island, ẩn nền đen đè lên ảnh, ổn định với LiquidIsland và ghi log đầy đủ.
var enabled = true;
var CAP_LI = 770021, BG_SHIMA = 770054, GLASS_HOST = 770022;
var errCount = 0;

function slog(msg) { log("[ShimaStyle] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function containers() { return views("SBSystemApertureContainerView") || []; }

// ---- Lớp nền đen gốc của đảo ----
var vcs = {}, ivars = null, parents = {};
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
        slog("Nền đảo (ivars): " + (ivars.join(", ") || "KHÔNG TÌM THẤY"));
      }
      for (var i = 0; i < ivars.length; i++) { var v = vc.valueForKey_(ivars[i]); if (v) out.push(v); }
    } catch (e) { slog("Lỗi đọc nền đảo: " + e); }
  }
  return out;
}
function setParentAlpha(list, a) {
  var bg = backgrounds(list), changed = 0;
  for (var i = 0; i < bg.length; i++) {
    try {
      parents[ptr(bg[i])] = bg[i];
      if (Math.abs(Number(bg[i].alpha()) - a) > 0.01) { bg[i].setAlpha_(a); changed++; }
    } catch (_) {}
  }
  if (changed > 0) slog("Đặt alpha=" + a + " cho " + changed + " lớp nền gốc");
}
function restoreParents() {
  var n = Object.keys(parents).length;
  for (var k in parents) { try { parents[k].setAlpha_(1); } catch (_) {} }
  parents = {};
  if (n > 0) slog("Đã khôi phục alpha=1 cho " + n + " lớp nền gốc");
}

// ---- Xoá nền đen quanh nội dung ----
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
function hide(v) {
  if (v.isHidden()) return false;
  hidden[ptr(v)] = v;
  whenGone(v, "setHidden:", 0);
  v.setHidden_(true);
  return true;
}
function walk(v, depth, budget, stats) {
  if (!v || depth > 14 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_LI || tag === BG_SHIMA || tag === GLASS_HOST) return;
    if (parents[ptr(v)]) return;
    var name = className(v);
    if (/Label|ImageView|Glyph|Artwork|Privacy|Camera|Microphone|Indicator|Slider|Button|Knob|VisualEffect/i.test(name)) return;
    if (/GainMapView|MagiciansCurtain|Shadow|Keyline/i.test(name)) {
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
  var seen = {}, budget = { n: 500 }, stats = { hidden: 0, views: 0, layers: 0 };
  (views("_SBSystemApertureMagiciansCurtainView") || []).forEach(function (v) { if (hide(v)) stats.hidden++; });
  for (var i = 0; i < list.length; i++) {
    try {
      var win = list[i].window();
      if (win && !seen[ptr(win)]) { seen[ptr(win)] = 1; walk(win, 0, budget, stats); }
    } catch (_) {}
  }
  if (stats.hidden || stats.views || stats.layers) {
    slog("Xoá nền đen: ẩn=" + stats.hidden + " view=" + stats.views + " layer=" + stats.layers);
  }
}
function restoreBlack() {
  var k, nc = Object.keys(cleared).length, nf = Object.keys(filled).length, nh = Object.keys(hidden).length;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in filled) { try { filled[k].l.setBackgroundColor_(filled[k].c.CGColor()); } catch (_) {} }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  cleared = {}; filled = {}; hidden = {};
  if (nc + nf + nh > 0) slog("Đã khôi phục nền đen: view=" + nc + " layer=" + nf + " ẩn=" + nh);
}

// ---- ShimaStyle ảnh nền ----
var DEFAULT_URL = "https://images.pexels.com/photos/31288311/pexels-photo-31288311.jpeg?auto=compress&cs=tinysrgb&w=640";
var saved = {}, image = null, cfg = null, pending = false, showing = false;

function readCfg() {
  var op = Number(pref("backgroundOpacity"));
  if (isNaN(op)) op = 0.85;
  var bs = String(pref("borderStyle") || "Không viền");
  cfg = {
    opacity: Math.max(0.05, Math.min(1, op > 1 ? op / 100 : op)),
    tapOnly: String(pref("displayMode") || "") === "Bật khi ấn vào",
    border: (bs === "Viền kính trắng" || bs === "White Glass")
  };
}
function selectedPath() {
  var preset = String(pref("imagePreset") || "Đại dương cam (Pexels)");
  if (preset === "Không dùng" || preset === "None") return "";
  if (preset === "Đại dương cam (Pexels)" || preset === "Orange Ocean (Pexels)") return DEFAULT_URL;
  var u = String(pref("customBackgroundImagePath") || "").trim();
  var m = u.match(/^https?:\/\/images\.pexels\.com\/photos\/(\d+)\//i);
  if (m) return "https://images.pexels.com/photos/" + m[1] + "/pexels-photo-" + m[1] + ".jpeg?auto=compress&cs=tinysrgb&w=640";
  return u || DEFAULT_URL;
}
function loadImage() {
  image = null;
  var path = selectedPath();
  if (!path) { slog("Không chọn ảnh nền"); return; }
  try {
    var UIImage = cls("UIImage");
    if (!/^https?:\/\//i.test(path)) {
      image = UIImage.imageWithContentsOfFile_(path);
      slog(image ? ("Đã nạp ảnh local: " + path) : ("Không đọc được ảnh local: " + path));
      return;
    }
    var h = 0;
    for (var i = 0; i < path.length; i++) h = (h * 31 + path.charCodeAt(i)) >>> 0;
    var file = "/var/mobile/Library/Caches/shima_" + h + ".img";
    image = UIImage.imageWithContentsOfFile_(file);
    if (image) { slog("Đã dùng ảnh cache: " + file); return; }
    slog("Đang tải ảnh từ URL: " + path);
    var data = cls("NSData").dataWithContentsOfURL_(cls("NSURL").URLWithString_(path));
    var len = data ? Number(data.length()) : 0;
    if (len > 0 && len <= 2000000) {
      image = UIImage.imageWithData_(data);
      data.writeToFile_atomically_(file, true);
      slog("Tải ảnh thành công (" + len + " byte)");
    } else slog("Không tải được ảnh hoặc ảnh > 2MB (" + len + " byte)");
  } catch (e) { slog("Lỗi loadImage: " + e); }
}
function removeOrphans(c) {
  try {
    var subs = c.subviews() || [];
    for (var i = subs.length - 1; i >= 0; i--) {
      if (Number(subs[i].tag()) === BG_SHIMA) subs[i].removeFromSuperview();
    }
  } catch (_) {}
}
function syncLayout(c) {
  if (!enabled || !flag("customBackgroundEnabled", true) || !image) return false;
  var b = c.bounds();
  if (!b || b[2] < 10 || b[3] < 10) return false;
  var k = ptr(c), rec = saved[k];
  if (!rec) {
    removeOrphans(c);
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
    rec = saved[k] = { bg: bg, show: null };
    slog("Tạo view ảnh nền trên container " + k + " " + Math.round(b[2]) + "x" + Math.round(b[3]));
  }
  var r = Number(c.layer().cornerRadius());
  rec.bg.layer().setCornerRadius_(r > 0 ? r : Math.min(b[3] / 2, 44));
  var show = !cfg.tapOnly || b[3] >= 60;
  if (rec.show !== show) {
    rec.show = show;
    rec.bg.setHidden_(!show);
    slog("Ảnh nền -> " + (show ? "HIỆN" : "ẨN") + " (" + Math.round(b[2]) + "x" + Math.round(b[3]) + ")");
  }
  return show;
}
function apply() {
  if (!enabled) return;
  try {
    var list = containers(), any = false;
    for (var i = 0; i < list.length; i++) {
      try { if (syncLayout(list[i])) any = true; } catch (e) { if (errCount++ < 20) slog("Lỗi syncLayout: " + e); }
    }
    if (any) { setParentAlpha(list, 0); clearBlack(list); }
    else if (showing) { restoreParents(); restoreBlack(); }
    showing = any;
  } catch (e) { if (errCount++ < 20) slog("Lỗi apply: " + e); }
}
function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.05, function () { apply(); after(0.45, function () { pending = false; apply(); }); });
}
function restore() {
  var n = Object.keys(saved).length;
  for (var k in saved) { try { saved[k].bg.removeFromSuperview(); } catch (_) {} }
  saved = {}; showing = false;
  restoreParents(); restoreBlack();
  if (n > 0) slog("Đã gỡ " + n + " ảnh nền đảo");
}
function reload() {
  restore();
  readCfg();
  slog("Tải lại | opacity=" + cfg.opacity + " tapOnly=" + cfg.tapOnly + " border=" + cfg.border);
  if (enabled) loadImage();
  apply();
}

hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) { orig(); schedule(); });
hook("SBSystemApertureViewController", "viewWillAppear:", function (self, orig) { orig(); addVC(self); schedule(); });
readCfg();
slog("4.2.0 sẵn sàng");
after(1.0, reload);
after(20.0, function () { if (enabled && !image) reload(); });
every(0.5, function () { if (enabled && showing) setParentAlpha(containers(), 0); });
every(2.0, apply);
onPrefs(reload);
onSwitch(function (s) {
  enabled = !!s;
  slog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) reload(); else restore();
});
