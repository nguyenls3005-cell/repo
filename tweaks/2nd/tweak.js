// 2nd (Free Move - Stable Edition) for jinsb Sources (iOS 27.0 - 27.2.1)
// Cached NSDateFormatter/UIFont (no per-tick leaks), no unsupported CGAffineTransform.
// Uses documented CGPoint center offsets only when non-zero.

var enabled = true;
var lastPlain = "";
var lastStyleKey = "";
var tracked = [];

var dfTime = null;
var dfDate = null;
var fTime = null;
var fDate = null;
var cfgKey = "";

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
  return 1; // Center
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
    var p1 = cls("NSAttributedString").alloc().initWithString_attributes_(t1, { NSFont: fTime });
    var ps = cls("NSAttributedString").alloc().initWithString_(cfg.sep);
    var p2 = cls("NSAttributedString").alloc().initWithString_attributes_(t2, { NSFont: fDate });
    out.appendAttributedString_(p1);
    out.appendAttributedString_(ps);
    out.appendAttributedString_(p2);
    attr = out;
  } catch (e) {
    log("[2nd] attr fallback: " + e);
    attr = null;
  }
  return { attr: attr, plain: plain, sameLine: cfg.sameLine };
}

function trackEntry(v) {
  for (var i = 0; i < tracked.length; i++) {
    if (tracked[i].v === v) return tracked[i];
  }
  var baseCenter = null;
  try { baseCenter = v.center(); } catch (_) {}
  var entry = { v: v, baseCenter: baseCenter, moved: false };
  tracked.push(entry);
  return entry;
}

function styleView(v, entry) {
  var sameLine = !!pref("sameLine");
  var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
  var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;
  var al = alignOf(pref("alignment"));
  var op = Number(pref("alpha")); if (isNaN(op) || op < 0.1) op = 1.0;
  var bgPill = !!pref("bgPill");

  v.setNumberOfLines_(sameLine ? 1 : 2);
  v.setTextAlignment_(al);
  v.setAlpha_(op);

  // Use documented CGPoint center offset (avoids unsupported 6-float CGAffineTransform)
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
    var ba = Number(pref("bgAlpha")); if (isNaN(ba)) ba = 0.35;
    var br = Number(pref("bgCornerRadius")); if (isNaN(br)) br = 5;
    v.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, ba));
    v.layer().setCornerRadius_(br);
    v.setClipsToBounds_(true);
  } else {
    var sk = [sameLine, ox, oy, al, op, bgPill].join("|");
    if (sk !== lastStyleKey) {
      v.setBackgroundColor_(cls("UIColor").clearColor());
      v.layer().setCornerRadius_(0);
    }
  }
}

function applyClock(v, built) {
  if (!enabled || !v) return;
  try {
    var b = built || buildText(true);
    if (!b) return;
    var entry = trackEntry(v);
    styleView(v, entry);
    if (b.attr) {
      v.setAttributedText_(b.attr);
    } else {
      v.setText_(b.plain);
    }
    lastPlain = b.plain;
  } catch (e) {
    log("[2nd] apply error: " + e);
  }
}

function refreshAll(force) {
  if (!enabled) return;
  try {
    var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
    var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;
    var al = alignOf(pref("alignment"));
    var op = Number(pref("alpha")); if (isNaN(op) || op < 0.1) op = 1.0;
    var bgPill = !!pref("bgPill");
    var sameLine = !!pref("sameLine");
    var sk = [sameLine, ox, oy, al, op, bgPill, pref("bgAlpha"), pref("bgCornerRadius")].join("|");
    var styleChanged = sk !== lastStyleKey;

    var b = buildText(force || styleChanged);
    if (!b && !styleChanged) return;
    lastStyleKey = sk;

    var alive = [];
    for (var i = 0; i < tracked.length; i++) {
      var entry = tracked[i];
      var v = entry.v;
      try {
        if (v && (v.window() || v.superview())) {
          styleView(v, entry);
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
  } catch (e) {
    log("[2nd] refresh error: " + e);
  }
}

hook("STUIStatusBarStringView", "setText:", function (self, orig, text) {
  try {
    if (enabled && typeof text === "string" && text.indexOf(":") !== -1) {
      var b = buildText(true);
      if (b) {
        applyClock(self, b);
        return;
      }
    }
  } catch (_) {}
  return orig(self, text);
});

hook("STUIStatusBarStringView", "setAttributedText:", function (self, orig, attr) {
  try {
    if (enabled && attr) {
      var plain = String(attr.string() || "");
      if (plain.indexOf(":") !== -1 && plain.indexOf("\n") === -1) {
        var b = buildText(true);
        if (b) {
          applyClock(self, b);
          return;
        }
      }
    }
  } catch (_) {}
  return orig(self, attr);
});

// Pick up already-present clocks right away
try {
  var list = views("STUIStatusBarStringView") || [];
  var initBuilt = buildText(true);
  for (var i = 0; i < list.length; i++) {
    var t = "";
    try { t = String(list[i].text() || ""); } catch (_) {}
    if (t.indexOf(":") !== -1) applyClock(list[i], initBuilt);
  }
} catch (_) {}

every(15, function () { refreshAll(false); });
onPrefs(function () {
  cfgKey = "";
  lastStyleKey = "";
  refreshAll(true);
});
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) {
    lastStyleKey = "";
    refreshAll(true);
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
  }
});
log("[2nd] stable ready on " + device.model + " (" + device.system + ")");
