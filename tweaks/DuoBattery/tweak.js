// DuoBattery for jinsb Sources (iOS 27.0 - 27.2.1)
var enabled = true;
var win = null;
var box = null;
var track = null;
var ring = null;
var lbl = null;

function fgScene() {
  var app = cls("UIApplication").sharedApplication();
  var scenes = app.connectedScenes().allObjects();
  var any = null;
  for (var i = 0; i < scenes.length; i++) {
    var s = scenes[i];
    if (!s.isKindOfClass_(cls("UIWindowScene"))) continue;
    any = s;
    if (s.activationState() === 0) return s;
  }
  return any;
}

function ringColor(level, state) {
  var UIColor = cls("UIColor");
  if (state === 2 || state === 3) {
    return UIColor.colorWithRed_green_blue_alpha_(0.20, 0.84, 0.35, 1.0); // charging/full
  }
  if (cls("NSProcessInfo").processInfo().isLowPowerModeEnabled()) {
    return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.80, 0.0, 1.0); // LPM
  }
  if (level >= 0 && level <= 0.2) {
    return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.23, 0.19, 1.0); // low
  }
  return UIColor.whiteColor();
}

function ensureUI() {
  if (win && box && track && ring && lbl) return true;
  try {
    var scene = fgScene();
    var w = device.width || 393;
    var h = device.height || 852;
    var UIWindow = cls("UIWindow");
    win = scene ? UIWindow.alloc().initWithWindowScene_(scene) : UIWindow.alloc().initWithFrame_([0, 0, w, h]);
    win.setFrame_([0, 0, w, h]);
    win.setWindowLevel_(100000001.0);
    win.setBackgroundColor_(cls("UIColor").clearColor());
    win.setUserInteractionEnabled_(false);

    var vc = cls("UIViewController").alloc().init();
    vc.view().setBackgroundColor_(cls("UIColor").clearColor());
    vc.view().setUserInteractionEnabled_(false);
    win.setRootViewController_(vc);

    box = cls("UIView").alloc().initWithFrame_([0, 0, 24, 24]);
    box.setUserInteractionEnabled_(false);
    vc.view().addSubview_(box);

    var CAShapeLayer = cls("CAShapeLayer");
    track = CAShapeLayer.layer();
    track.setFillColor_(cls("UIColor").clearColor().CGColor());
    track.setStrokeColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.28).CGColor());
    box.layer().addSublayer_(track);

    ring = CAShapeLayer.layer();
    ring.setFillColor_(cls("UIColor").clearColor().CGColor());
    ring.setLineCap_("round");
    box.layer().addSublayer_(ring);

    lbl = cls("UILabel").alloc().initWithFrame_([1, 0, 22, 24]);
    lbl.setTextAlignment_(1);
    lbl.setAdjustsFontSizeToFitWidth_(true);
    lbl.setMinimumScaleFactor_(0.5);
    lbl.setNumberOfLines_(1);
    box.addSubview_(lbl);

    whenGone(win, "setHidden:", 1);
    return true;
  } catch (e) {
    log("[DuoBattery] UI error: " + e);
    return false;
  }
}

function update() {
  if (!ensureUI()) return;
  win.setHidden_(!enabled);
  if (!enabled) return;

  var dev = cls("UIDevice").currentDevice();
  if (!dev.isBatteryMonitoringEnabled()) dev.setBatteryMonitoringEnabled_(true);
  var level = Number(dev.batteryLevel());
  if (isNaN(level) || level < 0) level = 1.0;
  var state = Number(dev.batteryState()) || 0;
  var pct = Math.round(level * 100);
  var color = ringColor(level, state);

  var px = Number(pref("posX")); if (isNaN(px)) px = 350;
  var py = Number(pref("posY")); if (isNaN(py)) py = 20;
  var sz = Number(pref("size")); if (isNaN(sz) || sz < 14) sz = 24;
  var sw = Number(pref("strokeWidth")); if (isNaN(sw) || sw < 1) sw = 2.6;
  var op = Number(pref("alpha")); if (isNaN(op) || op < 0.1) op = 1.0;

  box.setFrame_([px - sz / 2, py - sz / 2, sz, sz]);
  box.setAlpha_(op);

  var path = cls("UIBezierPath").bezierPathWithArcCenter_radius_startAngle_endAngle_clockwise_(
    [sz / 2, sz / 2],
    (sz - sw) / 2,
    -Math.PI / 2,
    Math.PI * 1.5,
    true
  );

  track.setFrame_([0, 0, sz, sz]);
  track.setPath_(path.CGPath());
  track.setLineWidth_(sw);

  ring.setFrame_([0, 0, sz, sz]);
  ring.setPath_(path.CGPath());
  ring.setLineWidth_(sw);
  ring.setStrokeEnd_(level);
  ring.setStrokeColor_(color.CGColor());

  lbl.setFrame_([1, 0, sz - 2, sz]);
  lbl.setFont_(cls("UIFont").systemFontOfSize_weight_(Math.round(sz * 0.36), 0.4));
  lbl.setText_(String(pct));
  lbl.setTextColor_(color);
  lbl.setHidden_(!pref("showPercent"));
}

hook("_UIBatteryView", "layoutSubviews", function (self, orig) {
  var r = orig(self);
  if (enabled && pref("hideStockBattery")) {
    self.setHidden_(true);
  }
  return r;
});

update();
every(5, update);
onPrefs(update);
onSwitch(function (on) {
  enabled = !!on;
  if (win) win.setHidden_(!enabled);
  if (!enabled) {
    try {
      var bats = views("_UIBatteryView") || [];
      for (var i = 0; i < bats.length; i++) bats[i].setHidden_(false);
    } catch (_) {}
  } else {
    update();
  }
});
log("[DuoBattery] ready");
