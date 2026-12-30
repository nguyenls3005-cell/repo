// DuoBattery (Stable Pure-UIKit Edition) for jinsb Sources (iOS 27.0 - 27.2.1)
// ZERO hooks, ZERO CAShapeLayer, ZERO CGColor/CGPath pointers.
// Uses pure nested UIViews + UILabel on a lightweight overlay UIWindow.

var enabled = true;
var win = null;
var outerRing = null;
var innerBg = null;
var lbl = null;
var lastKey = "";
var lastFontSize = -1;
var cachedFont = null;
var stopTimer = null;

function fgScene() {
  try {
    var app = cls("UIApplication").sharedApplication();
    if (!app) return null;
    var scenes = app.connectedScenes().allObjects();
    var any = null;
    for (var i = 0; i < scenes.length; i++) {
      var s = scenes[i];
      if (!s) continue;
      if (!s.isKindOfClass_(cls("UIWindowScene"))) continue;
      any = s;
      if (s.activationState() === 0) return s;
    }
    return any;
  } catch (e) {
    return null;
  }
}

function ringColor(level, state) {
  var UIColor = cls("UIColor");
  if (state === 2 || state === 3) {
    return UIColor.colorWithRed_green_blue_alpha_(0.20, 0.84, 0.35, 1.0); // charging / full
  }
  try {
    if (cls("NSProcessInfo").processInfo().isLowPowerModeEnabled()) {
      return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.80, 0.0, 1.0); // Low Power Mode
    }
  } catch (_) {}
  if (level >= 0 && level <= 0.2) {
    return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.23, 0.19, 1.0); // low battery
  }
  return UIColor.whiteColor();
}

function applyStockBatteryHidden(hidden) {
  try {
    var bats = views("_UIBatteryView") || [];
    for (var i = 0; i < bats.length; i++) {
      if (bats[i]) bats[i].setHidden_(!!hidden);
    }
  } catch (e) {
    log("[DuoBattery] stock hide skip: " + e);
  }
}

function ensureUI() {
  if (win && outerRing && innerBg && lbl) return true;
  try {
    var scene = fgScene();
    var w = Number(device.width) || 393;
    var h = Number(device.height) || 852;
    var UIWindow = cls("UIWindow");
    var UIColor = cls("UIColor");
    var UIView = cls("UIView");

    win = scene
      ? UIWindow.alloc().initWithWindowScene_(scene)
      : UIWindow.alloc().initWithFrame_([0, 0, w, h]);
    win.setFrame_([0, 0, w, h]);
    win.setWindowLevel_(100000001.0);
    win.setBackgroundColor_(UIColor.clearColor());
    win.setUserInteractionEnabled_(false);

    var vc = cls("UIViewController").alloc().init();
    vc.view().setBackgroundColor_(UIColor.clearColor());
    vc.view().setUserInteractionEnabled_(false);
    win.setRootViewController_(vc);

    // Outer circle acts as the colored ring (no CGColor/CAShapeLayer needed)
    outerRing = UIView.alloc().initWithFrame_([0, 0, 24, 24]);
    outerRing.setUserInteractionEnabled_(false);
    outerRing.setClipsToBounds_(true);
    vc.view().addSubview_(outerRing);

    // Inner dark circle carves out the ring center cleanly
    innerBg = UIView.alloc().initWithFrame_([3, 3, 18, 18]);
    innerBg.setUserInteractionEnabled_(false);
    innerBg.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.0, 0.78));
    innerBg.setClipsToBounds_(true);
    outerRing.addSubview_(innerBg);

    lbl = cls("UILabel").alloc().initWithFrame_([0, 0, 18, 18]);
    lbl.setTextAlignment_(1);
    lbl.setAdjustsFontSizeToFitWidth_(true);
    lbl.setMinimumScaleFactor_(0.5);
    lbl.setNumberOfLines_(1);
    lbl.setUserInteractionEnabled_(false);
    innerBg.addSubview_(lbl);

    whenGone(win, "setHidden:", 1);
    return true;
  } catch (e) {
    log("[DuoBattery] UI error: " + e);
    win = null;
    outerRing = null;
    innerBg = null;
    lbl = null;
    return false;
  }
}

function numPref(key, fallback, minVal) {
  var v = Number(pref(key));
  if (isNaN(v)) return fallback;
  if (typeof minVal === "number" && v < minVal) return minVal;
  return v;
}

function update(force) {
  try {
    if (!enabled) {
      if (win) win.setHidden_(true);
      return;
    }
    if (!ensureUI()) return;

    var dev = cls("UIDevice").currentDevice();
    if (!dev.isBatteryMonitoringEnabled()) dev.setBatteryMonitoringEnabled_(true);
    var level = Number(dev.batteryLevel());
    if (isNaN(level) || level < 0) level = 1.0;
    var state = Number(dev.batteryState()) || 0;
    var pct = Math.round(level * 100);
    var lpm = false;
    try {
      lpm = !!cls("NSProcessInfo").processInfo().isLowPowerModeEnabled();
    } catch (_) {}

    var px = numPref("posX", 350);
    var py = numPref("posY", 20);
    var sz = numPref("size", 24, 14);
    var sw = numPref("strokeWidth", 2.6, 1.0);
    if (sw > sz * 0.35) sw = sz * 0.35;
    var op = numPref("alpha", 1.0, 0.1);
    var showPct = !!pref("showPercent");
    var hideStock = !!pref("hideStockBattery");

    var key = [pct, state, lpm ? 1 : 0, px, py, sz, sw, op, showPct ? 1 : 0, hideStock ? 1 : 0].join("|");
    if (!force && key === lastKey) return;
    lastKey = key;

    var color = ringColor(level, state);
    var innerSz = sz - sw * 2;
    if (innerSz < 6) innerSz = 6;

    win.setHidden_(false);
    outerRing.setFrame_([px - sz / 2, py - sz / 2, sz, sz]);
    outerRing.layer().setCornerRadius_(sz / 2);
    outerRing.setBackgroundColor_(color);
    outerRing.setAlpha_(op);

    innerBg.setFrame_([sw, sw, innerSz, innerSz]);
    innerBg.layer().setCornerRadius_(innerSz / 2);

    lbl.setFrame_([0, 0, innerSz, innerSz]);
    var fs = Math.round(sz * 0.36);
    if (fs < 7) fs = 7;
    if (fs !== lastFontSize || !cachedFont) {
      cachedFont = cls("UIFont").systemFontOfSize_weight_(fs, 0.4);
      lastFontSize = fs;
      lbl.setFont_(cachedFont);
    }
    lbl.setText_(String(pct));
    lbl.setTextColor_(color);
    lbl.setHidden_(!showPct);

    if (hideStock) {
      applyStockBatteryHidden(true);
    } else if (force) {
      applyStockBatteryHidden(false);
    }
  } catch (e) {
    log("[DuoBattery] update error: " + e);
  }
}

update(true);
stopTimer = every(15, function () { update(false); });
onPrefs(function () { update(true); });
onSwitch(function (on) {
  enabled = !!on;
  if (win) {
    try { win.setHidden_(!enabled); } catch (_) {}
  }
  if (!enabled) {
    lastKey = "";
    applyStockBatteryHidden(false);
  } else {
    update(true);
  }
});
log("[DuoBattery] stable pure-UIKit ready (no hooks)");
