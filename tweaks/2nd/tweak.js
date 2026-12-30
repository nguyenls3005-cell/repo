// 2nd (Free Move) for jinsb Sources (iOS 27.0 - 27.2.1)
var enabled = true;
var lastPlain = "";
var tracked = [];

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

function buildText() {
  var fmt1 = pref("timeFormat") || "HH:mm";
  var fmt2 = pref("dateFormat") || "E dd/MM";
  var s1 = Number(pref("timeSize")) || 14;
  var s2 = Number(pref("dateSize")) || 8;
  var w1 = weightOf(pref("timeWeight"), 0.3);
  var w2 = weightOf(pref("dateWeight"), 0.0);
  var sameLine = !!pref("sameLine");
  var sep = sameLine ? String(pref("separator") || " ") : "\n";

  var now = cls("NSDate").date();
  var df1 = cls("NSDateFormatter").alloc().init();
  df1.setDateFormat_(fmt1);
  var t1 = df1.stringFromDate_(now);

  var df2 = cls("NSDateFormatter").alloc().init();
  df2.setDateFormat_(fmt2);
  df2.setLocale_(cls("NSLocale").autoupdatingCurrentLocale());
  var t2 = df2.stringFromDate_(now);

  var f1 = cls("UIFont").systemFontOfSize_weight_(s1, w1);
  var f2 = cls("UIFont").systemFontOfSize_weight_(s2, w2);

  var out = cls("NSMutableAttributedString").alloc().init();
  out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_attributes_(t1, { NSFont: f1 }));
  out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_(sep));
  out.appendAttributedString_(cls("NSAttributedString").alloc().initWithString_attributes_(t2, { NSFont: f2 }));
  return { attr: out, plain: t1 + sep + t2 };
}

function styleView(v) {
  var sameLine = !!pref("sameLine");
  var ox = Number(pref("offsetX")) || 0;
  var oy = Number(pref("offsetY")) || 0;
  var al = alignOf(pref("alignment"));
  var op = Number(pref("alpha"));
  if (isNaN(op) || op < 0.1) op = 1.0;

  v.setNumberOfLines_(sameLine ? 1 : 2);
  v.setTextAlignment_(al);
  v.setAlpha_(op);

  // Free X/Y movement via transform (zero Auto Layout breakage)
  if (ox !== 0 || oy !== 0) {
    v.setTransform_([1, 0, 0, 1, ox, oy]);
  } else {
    v.setTransform_([1, 0, 0, 1, 0, 0]);
  }

  if (pref("bgPill")) {
    var ba = Number(pref("bgAlpha"));
    if (isNaN(ba)) ba = 0.35;
    var br = Number(pref("bgCornerRadius")) || 5;
    v.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0, ba));
    v.layer().setCornerRadius_(br);
    v.setClipsToBounds_(true);
  } else {
    v.setBackgroundColor_(cls("UIColor").clearColor());
    v.layer().setCornerRadius_(0);
  }
}

function applyClock(v, built) {
  if (!enabled || !v) return;
  try {
    var b = built || buildText();
    styleView(v);
    v.setAttributedText_(b.attr);
    lastPlain = b.plain;
    if (tracked.indexOf(v) === -1) tracked.push(v);
  } catch (e) {
    log("[2nd] apply error: " + e);
  }
}

function refreshAll(force) {
  if (!enabled) return;
  var b = buildText();
  if (!force && b.plain === lastPlain) return;
  lastPlain = b.plain;
  var alive = [];
  for (var i = 0; i < tracked.length; i++) {
    var v = tracked[i];
    try {
      if (v && (v.window() || v.superview())) {
        styleView(v);
        v.setAttributedText_(b.attr);
        alive.push(v);
      }
    } catch (_) {}
  }
  tracked = alive;
}

hook("STUIStatusBarStringView", "setText:", function (self, orig, text) {
  if (enabled && typeof text === "string" && text.indexOf(":") !== -1) {
    applyClock(self);
    return;
  }
  return orig(self, text);
});

hook("STUIStatusBarStringView", "setAttributedText:", function (self, orig, attr) {
  if (enabled && attr) {
    var plain = "";
    try { plain = String(attr.string() || ""); } catch (_) {}
    if (plain.indexOf(":") !== -1 && plain.indexOf("\n") === -1) {
      applyClock(self);
      return;
    }
  }
  return orig(self, attr);
});

// Pick up already-present clocks right away
try {
  var list = views("STUIStatusBarStringView") || [];
  var b = buildText();
  for (var i = 0; i < list.length; i++) {
    var t = "";
    try { t = String(list[i].text() || ""); } catch (_) {}
    if (t.indexOf(":") !== -1) applyClock(list[i], b);
  }
} catch (_) {}

every(2, function () { refreshAll(false); });
onPrefs(function () { refreshAll(true); });
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) {
    refreshAll(true);
  } else {
    for (var i = 0; i < tracked.length; i++) {
      try {
        tracked[i].setTransform_([1, 0, 0, 1, 0, 0]);
        tracked[i].setBackgroundColor_(cls("UIColor").clearColor());
        tracked[i].setAlpha_(1.0);
      } catch (_) {}
    }
  }
});
log("[2nd] ready on " + device.model + " (" + device.system + ")");
