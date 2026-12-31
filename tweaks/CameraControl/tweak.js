// CameraControl 1.0.0
// Rebuild sạch: opacity thực sự ăn, khử mạnh cục đen trong đảo (đèn pin / control / waveform),
// hành vi floating pill giống video.
// - 1 lớp tint duy nhất, luôn cập nhật opacity từ pref
// - Walk mạnh hơn + re-apply khi đảo expand
// - Sensor cap tự ẩn khi có activity

var enabled = true;
var CAP_TAG = 770088;
var BG_TAG  = 770089;

function ptr(o) {
  var m = String(o).match(/0x[0-9a-fA-F]+/);
  return m ? m[0] : String(o);
}
function className(o) {
  try { return String(o.class() || ""); } catch (_) { return ""; }
}
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function num(key, def) {
  var v = Number(pref(key));
  return isNaN(v) ? def : v;
}

function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (/systemBackgroundColor|labelColor|blackColor/.test(s)) return true;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (/Gray|Monochrome/.test(s)) return n.length >= 2 && n[0] < 0.18 && n[1] > 0.45;
  return n.length >= 4 && n[0] < 0.18 && n[1] < 0.18 && n[2] < 0.18 && n[3] > 0.4;
}

// ---------- khử đen mạnh ----------
var cleared = {}, faded = {}, blended = {};
var clearColor = null;

function ensureClear() {
  if (!clearColor) clearColor = cls("UIColor").clearColor();
  return clearColor;
}

function clearBg(v) {
  try {
    var c = v.backgroundColor();
    if (!isBlack(c)) return;
    var k = ptr(v);
    if (!cleared[k]) cleared[k] = { v: v, c: c };
    v.setBackgroundColor_(ensureClear());
    // cũng thử clear layer nếu có
    try {
      var ly = v.layer();
      if (ly) {
        var bgc = ly.backgroundColor();
        if (bgc) ly.setBackgroundColor_(null);
      }
    } catch (_) {}
  } catch (_) {}
}

function fade(v) {
  try {
    var k = ptr(v);
    var a = Number(v.alpha());
    if (a === 0) return;
    if (!faded[k]) {
      faded[k] = { v: v, a: a };
      whenGone(v, "setAlpha:", a);
    }
    v.setAlpha_(0);
  } catch (_) {}
}

function blend(v) {
  try {
    var k = ptr(v);
    if (blended[k]) return;
    blended[k] = v;
    v.layer().setCompositingFilter_("screenBlendMode");
  } catch (_) {}
}

function walk(v, opt, depth, budget) {
  if (!v || depth > 12 || budget.n-- <= 0) return;
  try {
    var tag = Number(v.tag());
    if (tag === CAP_TAG || tag === BG_TAG) return;

    var low = className(v).toLowerCase();

    // giữ icon / text / artwork
    if (/imageview|uilabel|label|glyph|capackage|artwork|uibutton|button/.test(low)) return;

    // ẩn shadow / keyline
    if (/shadow|keyline|border|separator/.test(low)) {
      if (opt.hideShadow) fade(v);
      return;
    }

    clearBg(v);

    // content do app / system vẽ (waveform, scene, live activity)
    if (/waveform|scenepresentationview|scenehost|layerhost|liveactivity|activity/.test(low)) {
      if (opt.blend) blend(v);
      return;
    }

    // lớp nền thuần / material / curtain / gainmap → ẩn
    if (/gainmap|curtain|visualeffect|uivisualeffect|material|backdrop|platter|jello|continuouscorner|aperturecontent|systemaperture/.test(low) ||
        (!((v.subviews() || []).length) && /background|container|content/.test(low))) {
      fade(v);
      return;
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) walk(subs[i], opt, depth + 1, budget);
  } catch (_) {}
}

function restoreBlack() {
  var k;
  for (k in cleared) { try { cleared[k].v.setBackgroundColor_(cleared[k].c); } catch (_) {} }
  for (k in faded)   { try { faded[k].v.setAlpha_(faded[k].a); } catch (_) {} }
  for (k in blended) { try { blended[k].layer().setCompositingFilter_(null); } catch (_) {} }
  cleared = {}; faded = {}; blended = {};
}

// ---------- sensor cap (viên đen che camera) ----------
var idle = { w: 125, h: 37, y: 14, locked: false };
var caps = {}, swept = false;

function removeCaps(containers) {
  var seen = {};
  for (var i = 0; i < containers.length; i++) {
    try {
      var win = containers[i].window();
      if (!win || seen[ptr(win)]) continue;
      seen[ptr(win)] = 1;
      var subs = win.subviews() || [];
      for (var j = 0; j < subs.length; j++)
        if (Number(subs[j].tag()) === CAP_TAG) subs[j].removeFromSuperview();
    } catch (_) {}
  }
  for (var k in caps) { try { caps[k].v.removeFromSuperview(); } catch (_) {} }
  caps = {};
}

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
      if (!idle.locked && f[2] >= 100 && f[2] <= 140 && f[3] >= 30 && f[3] <= 45) {
        var wf = win ? c.convertRect_toView_(c.bounds(), win) : f;
        idle = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(wf[1]), locked: true };
      }
      if (f[2] > idle.w + 8 || f[3] > idle.h + 5) active = true;
    } catch (_) {}
  }
  for (var k in wins) {
    try {
      var w = wins[k], wb = w.bounds(), rec = caps[k];
      if (!rec) {
        var cap = cls("UIView").alloc().initWithFrame_([(wb[2] - idle.w) / 2, idle.y, idle.w, idle.h]);
        cap.setTag_(CAP_TAG);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(idle.h / 2);
        cap.layer().setZPosition_(10000);
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        w.addSubview_(cap);
        rec = caps[k] = { v: cap, hidden: true };
      }
      var hide = active || wb[2] > wb[3];
      if (hide !== rec.hidden) {
        rec.v.setHidden_(hide);
        rec.hidden = hide;
      }
    } catch (_) {}
  }
}

// ---------- tint + opacity (luôn cập nhật) ----------
var tints = {};
var lastOpacity = -1;
var lastTintKey = "";

function tintColor() {
  var mode = String(pref("tintMode") || "Black");
  var op = num("bgOpacity", 25);
  if (op > 1) op = op / 100; // slider 0-100
  op = Math.max(0, Math.min(1, op));
  lastOpacity = op;

  if (mode === "White") {
    return cls("UIColor").colorWithWhite_alpha_(1, op);
  }
  if (mode === "Custom") {
    var hex = String(pref("customColor") || "#000000").replace("#", "");
    if (hex.length === 6) {
      try {
        return cls("UIColor").colorWithRed_green_blue_alpha_(
          parseInt(hex.slice(0, 2), 16) / 255,
          parseInt(hex.slice(2, 4), 16) / 255,
          parseInt(hex.slice(4, 6), 16) / 255,
          op
        );
      } catch (_) {}
    }
  }
  // default black
  return cls("UIColor").colorWithWhite_alpha_(0, op);
}

function cornerFor(v, h) {
  var r = 0;
  try { r = Number(v.layer().cornerRadius()); } catch (_) {}
  return (!isNaN(r) && r > 0) ? r : Math.min(h / 2, 44);
}

function syncContainer(c, opt) {
  try {
    var k = ptr(c);
    var rec = tints[k];
    var b = c.bounds();
    if (!b || b[2] < 8 || b[3] < 8) return;

    if (!rec) {
      var bg = cls("UIView").alloc().initWithFrame_(b);
      bg.setTag_(BG_TAG);
      bg.setUserInteractionEnabled_(false);
      bg.setAutoresizingMask_(18); // flexible width + height
      bg.layer().setCornerCurve_("continuous");
      whenGone(bg, "setHidden:", 1);
      c.insertSubview_atIndex_(bg, 0);
      rec = tints[k] = { v: c, bg: bg, key: "" };
    }

    // luôn cập nhật màu + opacity (fix lỗi chỉnh độ trong không ăn)
    var color = tintColor();
    var sizeKey = Math.round(b[2]) + "x" + Math.round(b[3]);
    var fullKey = sizeKey + "|" + lastOpacity + "|" + String(pref("tintMode") || "Black");

    if (fullKey !== rec.key) {
      rec.key = fullKey;
      rec.bg.setBackgroundColor_(color);
      rec.bg.layer().setCornerRadius_(cornerFor(c, b[3]));
      rec.bg.setHidden_(false);
    } else {
      // vẫn force set màu để chắc chắn opacity mới được áp
      rec.bg.setBackgroundColor_(color);
    }

    // khử đen content
    walk(c, opt, 0, { n: 220 });
  } catch (_) {}
}

var pending = false;

function apply() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    var opt = {
      hideShadow: flag("hideShadow", true),
      blend: flag("blendContent", true)
    };

    for (var i = 0; i < list.length; i++) {
      syncContainer(list[i], opt);
    }

    // curtain / material ngoài container
    var curtains = views("SBSystemApertureCurtainView") || [];
    for (var j = 0; j < curtains.length; j++) {
      clearBg(curtains[j]);
      fade(curtains[j]);
    }

    // một số view content hay giữ đen
    var extras = views("SBSystemApertureView") || [];
    for (var x = 0; x < extras.length; x++) {
      walk(extras[x], opt, 0, { n: 80 });
    }

    updateCap(list);
  } catch (e) {
    log("[CameraControl] " + e);
  }
}

function schedule() {
  if (pending || !enabled) return;
  pending = true;
  after(0.06, function () {
    pending = false;
    apply();
  });
}

function restore() {
  for (var k in tints) {
    try { tints[k].bg.removeFromSuperview(); } catch (_) {}
  }
  tints = {};
  restoreBlack();
  removeCaps(views("SBSystemApertureContainerView") || []);
  swept = false;
  idle.locked = false;
  lastOpacity = -1;
  lastTintKey = "";
}

// hooks
hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  schedule();
});

// một số content view cũng cần theo
try {
  hook("SBSystemApertureView", "layoutSubviews", function (self, orig) {
    orig();
    schedule();
  });
} catch (_) {}

after(0.8, apply);
every(1.5, apply); // re-apply định kỳ vì system hay vẽ lại nền đen

onPrefs(function () {
  restore();
  after(0.15, apply);
});

onSwitch(function (s) {
  enabled = !!s;
  if (enabled) apply();
  else restore();
});
