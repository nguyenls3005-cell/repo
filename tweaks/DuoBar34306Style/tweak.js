// DuoBar 2.0.0 - Safe pure-UIKit ring attached directly inside STUIStatusBar.
var enabled = true;
var hostBar = null;
var ring = null;
var inner = null;
var lbl = null;
var lastPct = 100;
var lastKey = "";

function parseHex(hex) {
  try {
    if (typeof hex !== "string") return null;
    var h = hex.trim().replace(/^#/, "");
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16) / 255.0;
    var g = parseInt(h.slice(2, 4), 16) / 255.0;
    var b = parseInt(h.slice(4, 6), 16) / 255.0;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, 1.0);
  } catch (_) { return null; }
}

function readBatteryPct() {
  try {
    var list = views("_UIStatusBarStringView") || [];
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      var t = String(v.text() || "").trim();
      if (/^\d{1,3}%$/.test(t)) {
        var n = parseInt(t, 10);
        if (!isNaN(n) && n >= 0 && n <= 100) {
          lastPct = n;
          return n;
        }
      }
    }
  } catch (_) {}
  return lastPct;
}

function isLPM() {
  try { return !!cls("NSProcessInfo").processInfo().isLowPowerModeEnabled(); } catch (_) { return false; }
}

function setStockHidden(hide) {
  try {
    var list = views("_UIBatteryView") || [];
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      whenGone(v, "setHidden:", 0);
      if (v.isHidden() !== hide) v.setHidden_(hide);
    }
  } catch (_) {}
}

function ensureRing() {
  var bars = views("STUIStatusBar") || [];
  if (!bars.length) return false;
  var bar = bars[0];
  if (!bar) return false;

  if (ring && hostBar === bar) return true;
  try {
    if (ring) { try { ring.removeFromSuperview(); } catch (_) {} }
    hostBar = bar;
    var UIView = cls("UIView");
    var UIColor = cls("UIColor");

    ring = UIView.alloc().initWithFrame_([0, 0, 24, 24]);
    ring.setUserInteractionEnabled_(false);
    ring.setClipsToBounds_(true);
    whenGone(ring, "setHidden:", 1);

    inner = UIView.alloc().initWithFrame_([2, 2, 20, 20]);
    inner.setUserInteractionEnabled_(false);
    inner.setClipsToBounds_(true);
    inner.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.0, 0.78));
    ring.addSubview_(inner);

    lbl = cls("UILabel").alloc().initWithFrame_([0, 0, 20, 20]);
    lbl.setTextAlignment_(1);
    lbl.setAdjustsFontSizeToFitWidth_(true);
    lbl.setMinimumScaleFactor_(0.5);
    lbl.setNumberOfLines_(1);
    lbl.setUserInteractionEnabled_(false);
    inner.addSubview_(lbl);

    bar.addSubview_(ring);
    return true;
  } catch (e) {
    ring = null; inner = null; lbl = null; hostBar = null;
    log("[DuoBar] attach error: " + e);
    return false;
  }
}

function update(force) {
  if (!enabled) {
    if (ring) try { ring.setHidden_(true); } catch (_) {}
    setStockHidden(false);
    return;
  }
  if (!ensureRing()) return;
  try {
    var pct = readBatteryPct();
    var lpm = isLPM();
    var showPct = !!pref("showPercent");
    var mode = String(pref("colorMode") || "White");
    var customHex = String(pref("customColor") || "#FFFFFF");
    var scale = Number(pref("scale")); if (isNaN(scale) || scale < 0.6) scale = 1.0;
    if (scale > 1.6) scale = 1.6;
    var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
    var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;
    var hideStock = !!pref("hideStockBattery");

    var key = [pct, lpm ? 1 : 0, showPct ? 1 : 0, mode, customHex, scale, ox, oy, hideStock ? 1 : 0].join("|");
    if (!force && key === lastKey) return;
    lastKey = key;

    var UIColor = cls("UIColor");
    var tint = UIColor.whiteColor();
    if (mode === "Black") tint = UIColor.blackColor();
    else if (mode === "Custom") tint = parseHex(customHex) || UIColor.whiteColor();

    var ringColor = tint;
    if (lpm) ringColor = UIColor.colorWithRed_green_blue_alpha_(1.0, 0.80, 0.0, 1.0);
    else if (pct <= 20) ringColor = UIColor.colorWithRed_green_blue_alpha_(1.0, 0.23, 0.19, 1.0);

    var bf = hostBar.bounds() || [0, 0, device.width || 393, 44];
    var sz = Math.round(24 * scale);
    var sw = Math.max(2, Math.round(sz * 0.1));
    var isz = sz - sw * 2;
    var x = bf[2] - sz - 18 + ox;
    var y = Math.round((bf[3] - sz) / 2) + oy;

    ring.setHidden_(false);
    ring.setFrame_([x, y, sz, sz]);
    ring.setBackgroundColor_(ringColor);
    try { ring.layer().setCornerRadius_(sz / 2); } catch (_) {}

    inner.setFrame_([sw, sw, isz, isz]);
    inner.setBackgroundColor_(mode === "Black"
      ? UIColor.colorWithWhite_alpha_(1.0, 0.82)
      : UIColor.colorWithWhite_alpha_(0.0, 0.82));
    try { inner.layer().setCornerRadius_(isz / 2); } catch (_) {}

    lbl.setFrame_([0, 0, isz, isz]);
    lbl.setFont_(cls("UIFont").systemFontOfSize_weight_(Math.max(7, Math.round(isz * 0.48)), 0.35));
    lbl.setText_(String(pct));
    lbl.setTextColor_(tint);
    lbl.setHidden_(!showPct);

    setStockHidden(hideStock);
  } catch (e) {
    log("[DuoBar] update error: " + e);
  }
}

after(3.0, function () { update(true); });
every(10, function () { update(false); });
onPrefs(function () { update(true); });
onSwitch(function (on) { enabled = !!on; lastKey = ""; update(true); });
