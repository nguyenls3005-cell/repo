// PerfectTime + NetSpeed 1.0.0 - combined status bar Time+Date (2nd / PerfectTime style)
// + NetHUD network speed styling in a single crash-free tweak. Zero log spam.
var enabled = true;
var lastPlain = "";
var lastStyleKey = "";
var tracked = [];

var dfTime = null, dfDate = null, fTime = null, fDate = null, cfgKey = "";

function weightOf(name, fallback) {
  if (name === "Regular") return 0.0;
  if (name === "Medium") return 0.23;
  if (name === "Semibold") return 0.3;
  if (name === "Bold") return 0.4;
  return fallback;
}
function alignOf(name) {
  if (name === "Left") return 0;
  if (name === "Right") return 2;
  return 1;
}
function parseHex(hex) {
  try {
    var h = String(hex || "").trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(
      parseInt(h.slice(0, 2), 16) / 255.0,
      parseInt(h.slice(2, 4), 16) / 255.0,
      parseInt(h.slice(4, 6), 16) / 255.0,
      1.0
    );
  } catch (_) { return null; }
}
function netColor() {
  var UIColor = cls("UIColor");
  var m = String(pref("netColorMode") || "White");
  if (m === "Black") return UIColor.blackColor();
  if (m === "Cyan") return UIColor.colorWithRed_green_blue_alpha_(0.0, 0.90, 1.0, 1.0);
  if (m === "Green") return UIColor.colorWithRed_green_blue_alpha_(0.20, 0.85, 0.35, 1.0);
  if (m === "Amber") return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.78, 0.20, 1.0);
  if (m === "Custom") return parseHex(pref("netCustomColor")) || UIColor.whiteColor();
  return UIColor.whiteColor();
}

function ensureConfig() {
  var fmt1 = String(pref("timeFormat") || "HH:mm");
  var fmt2 = String(pref("dateFormat") || "E dd/MM");
  var s1 = Number(pref("timeSize")); if (isNaN(s1) || s1 < 6) s1 = 14;
  var s2 = Number(pref("dateSize")); if (isNaN(s2) || s2 < 5) s2 = 8;
  var w1 = weightOf(pref("timeWeight"), 0.3);
  var w2 = weightOf(pref("dateWeight"), 0.0);
  var sameLine = !!pref("sameLine");
  var sep = sameLine ? String(pref("separator") || " ") : "\n";

  var nextKey = [fmt1, fmt2, s1, s2, w1, w2, sameLine ? 1 : 0, sep].join("|");
  if (nextKey === cfgKey && dfTime && dfDate && fTime && fDate) {
    return { sep: sep, sameLine: sameLine };
  }
  cfgKey = nextKey;
  dfTime = cls("NSDateFormatter").alloc().init();
  dfTime.setDateFormat_(fmt1);
  dfDate = cls("NSDateFormatter").alloc().init();
  dfDate.setDateFormat_(fmt2);
  dfDate.setLocale_(cls("NSLocale").autoupdatingCurrentLocale());
  fTime = cls("UIFont").systemFontOfSize_weight_(s1, w1);
  fDate = cls("UIFont").systemFontOfSize_weight_(s2, w2);
  return { sep: sep, sameLine: sameLine };
}

function buildText(force) {
  var cfg = ensureConfig();
  var now = cls("NSDate").date();
  var t1 = String(dfTime.stringFromDate_(now) || "");
  var t2 = String(dfDate.stringFromDate_(now) || "");
  var plain = t1 + cfg.sep + t2;
  if (!force && plain === lastPlain) return null;

  var attr = null;
  try {
    var out = cls("NSMutableAttributedString").alloc().init();
    out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_attributes_(t1, { NSFont: fTime }));
    out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_(cfg.sep));
    out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_attributes_(t2, { NSFont: fDate }));
    attr = out;
  } catch (_) { attr = null; }
  return { attr: attr, plain: plain, sameLine: cfg.sameLine };
}

function trackEntry(v) {
  for (var i = 0; i < tracked.length; i++) if (tracked[i].v === v) return tracked[i];
  var baseCenter = null;
  try { baseCenter = v.center(); } catch (_) {}
  var entry = { v: v, baseCenter: baseCenter, moved: false };
  tracked.push(entry);
  return entry;
}

function styleClock(v, entry) {
  var sameLine = !!pref("sameLine");
  var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
  var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;
  var al = alignOf(pref("alignment"));
  var op = Number(pref("alpha")); if (isNaN(op) || op < 0.1) op = 1.0;
  var bgPill = !!pref("bgPill");

  v.setNumberOfLines_(sameLine ? 1 : 2);
  v.setTextAlignment_(al);
  v.setAlpha_(op);

  if (entry && entry.baseCenter && entry.baseCenter.length === 2) {
    if (ox !== 0 || oy !== 0) {
      v.setCenter_([entry.baseCenter[0] + ox, entry.baseCenter[1] + oy]);
      entry.moved = true;
    } else if (entry.moved) {
      v.setCenter_([entry.baseCenter[0], entry.baseCenter[1]]);
      entry.moved = false;
    }
  }
  if (bgPill) {
    v.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, 0.4));
    v.layer().setCornerRadius_(5);
    v.setClipsToBounds_(true);
  } else {
    v.setBackgroundColor_(cls("UIColor").clearColor());
    v.layer().setCornerRadius_(0);
  }
}

function applyClock(v, built) {
  if (!enabled || !v) return;
  try {
    var b = built || buildText(true);
    if (!b) return;
    styleClock(v, trackEntry(v));
    if (b.attr) v.setAttributedText_(b.attr);
    else v.setText_(b.plain);
    lastPlain = b.plain;
  } catch (_) {}
}

function refreshClocks(force) {
  if (!enabled) return;
  try {
    var sk = [
      !!pref("sameLine"), Number(pref("offsetX")) || 0, Number(pref("offsetY")) || 0,
      alignOf(pref("alignment")), Number(pref("alpha")) || 1.0, !!pref("bgPill")
    ].join("|");
    var styleChanged = sk !== lastStyleKey;
    var b = buildText(force || styleChanged);
    if (!b && !styleChanged) return;
    lastStyleKey = sk;

    var alive = [];
    for (var i = 0; i < tracked.length; i++) {
      var entry = tracked[i], v = entry.v;
      try {
        if (v && (v.window() || v.superview())) {
          styleClock(v, entry);
          if (b) {
            if (b.attr) v.setAttributedText_(b.attr);
            else v.setText_(b.plain);
          }
          alive.push(entry);
        }
      } catch (_) {}
    }
    tracked = alive;
    if (b) lastPlain = b.plain;
  } catch (_) {}
}

function isNetText(txt) {
  if (!txt) return false;
  return (/(KB|MB|GB|B)\/s/i.test(txt)) || txt.indexOf("↓") >= 0 || txt.indexOf("↑") >= 0;
}

function scanNetBar(v, font, color, bg, pill, hide, depth) {
  if (!v || depth > 4) return;
  try {
    var cname = String(v.class() || "");
    if (cname.indexOf("Label") >= 0) {
      var txt = String(v.text() || "");
      if (isNetText(txt)) {
        whenGone(v, "setHidden:", 0);
        v.setHidden_(hide);
        if (!hide) {
          v.setFont_(font);
          v.setTextColor_(color);
          v.setBackgroundColor_(bg);
          try {
            v.layer().setCornerRadius_(pill ? 4 : 0);
            v.setClipsToBounds_(pill);
          } catch (_) {}
        }
      }
      return;
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) scanNetBar(subs[i], font, color, bg, pill, hide, depth + 1);
  } catch (_) {}
}

function refreshNet() {
  var hide = !enabled || !!pref("hideNetSpeed");
  var fs = Number(pref("netFontSize")); if (isNaN(fs) || fs < 6) fs = 9;
  var bold = pref("netBold") !== false;
  var pill = !!pref("netPillBg");
  var color = netColor();
  var font = cls("UIFont").systemFontOfSize_weight_(fs, bold ? 0.4 : 0.0);
  var bg = pill ? cls("UIColor").colorWithWhite_alpha_(0.0, 0.55) : cls("UIColor").clearColor();
  var bars = views("STUIStatusBar") || [];
  for (var i = 0; i < bars.length; i++) scanNetBar(bars[i], font, color, bg, pill, hide, 0);
}

function isAttrStr(o) {
  try { return !!o && String(o.class() || "").indexOf("AttributedString") >= 0; } catch (_) { return false; }
}

hook("STUIStatusBarStringView", "setText:", function (self, orig, text) {
  try {
    if (enabled && typeof text === "string" && text.indexOf(":") !== -1) {
      var b = buildText(true);
      if (b) { applyClock(self, b); return; }
    }
  } catch (_) {}
  return orig(text);
});

hook("STUIStatusBarStringView", "setAttributedText:", function (self, orig, attr) {
  try {
    if (enabled && isAttrStr(attr)) {
      var plain = String(attr.string() || "");
      if (plain.indexOf(":") !== -1 && plain.indexOf("\n") === -1) {
        var b = buildText(true);
        if (b) { applyClock(self, b); return; }
      }
    }
  } catch (_) {}
  return orig(attr);
});

function initNow() {
  try {
    var list = views("STUIStatusBarStringView") || [];
    var b = buildText(true);
    for (var i = 0; i < list.length; i++) {
      var t = "";
      try { t = String(list[i].text() || ""); } catch (_) {}
      if (t.indexOf(":") !== -1) applyClock(list[i], b);
    }
  } catch (_) {}
  refreshNet();
}

after(1.0, initNow);
every(30, function () { refreshClocks(false); });
every(5, refreshNet);
onPrefs(function () {
  cfgKey = "";
  lastStyleKey = "";
  refreshClocks(true);
  refreshNet();
});
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) {
    lastStyleKey = "";
    refreshClocks(true);
    refreshNet();
  } else {
    for (var i = 0; i < tracked.length; i++) {
      var entry = tracked[i];
      try {
        if (entry.moved && entry.baseCenter && entry.baseCenter.length === 2) {
          entry.v.setCenter_([entry.baseCenter[0], entry.baseCenter[1]]);
          entry.moved = false;
        }
        entry.v.setBackgroundColor_(cls("UIColor").clearColor());
        entry.v.layer().setCornerRadius_(0);
        entry.v.setAlpha_(1.0);
      } catch (_) {}
    }
    refreshNet();
  }
});
