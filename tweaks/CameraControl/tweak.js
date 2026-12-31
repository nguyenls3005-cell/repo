// Camera Control Flash 0.1.0
// Experimental: Camera Control press type is not publicly documented.
// The default event type (105) is a probe value and may need adjustment on-device.

var ccTorchOn = false;
var ccHUD = null;
var ccImage = null;
var ccLastPress = 0;

function ccPref(key, fallback) {
  try {
    var v = pref(key);
    return v === undefined || v === null ? fallback : v;
  } catch (_) { return fallback; }
}

function ccSetTorch(on) {
  var done = false;
  // Try the SpringBoard flashlight controller first.
  try {
    var C = cls("SBUIFlashlightController");
    var c = C.sharedInstance();
    if (c && c.respondsToSelector_("setFlashlightOn:")) {
      c.setFlashlightOn_(!!on);
      done = true;
    } else if (c && c.respondsToSelector_("setFlashlightLevel:") && on) {
      c.setFlashlightLevel_(1.0);
      done = true;
    }
  } catch (_) {}

  // Fallback for systems exposing AVFlashlight.
  if (!done) {
    try {
      var A = cls("AVFlashlight");
      var a = A.sharedFlashlight ? A.sharedFlashlight() : A.alloc().init();
      if (a && a.respondsToSelector_("setFlashlightOn:")) {
        a.setFlashlightOn_(!!on);
        done = true;
      } else if (a && a.respondsToSelector_("setFlashlightLevel:")) {
        a.setFlashlightLevel_(on ? 1.0 : 0.0);
        done = true;
      }
    } catch (_) {}
  }
  return done;
}

function ccBuildHUD() {
  if (ccHUD) return ccHUD;
  try {
    var wins = views("UIWindow") || [];
    var win = null;
    for (var i = 0; i < wins.length; i++) {
      try { if (wins[i].isKeyWindow()) { win = wins[i]; break; } } catch (_) {}
    }
    if (!win && wins.length) win = wins[0];
    if (!win) return null;

    var b = win.bounds();
    var w = 184, h = 258;
    var x = (b[2] - w) / 2;
    var y = (b[3] - h) / 2;
    var box = cls("UIView").alloc().initWithFrame_([[x, y], [w, h]]);
    box.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.025, 0.94));
    box.layer().setCornerRadius_(43);
    box.layer().setMasksToBounds_(true);
    box.setUserInteractionEnabled_(false);

    var img = null;
    try {
      var ui = cls("UIImage").systemImageNamed_("flashlight.on.fill");
      img = cls("UIImageView").alloc().initWithImage_(ui);
    } catch (_) {}
    if (img) {
      img.setFrame_([[49, 67], [86, 126]]);
      img.setContentMode_(1);
      img.setTintColor_(cls("UIColor").whiteColor());
      box.addSubview_(img);
    }
    win.addSubview_(box);
    ccHUD = box;
    ccImage = img;
    return box;
  } catch (_) { return null; }
}

function ccShowHUD(on) {
  if (!ccPref("showHUD", true)) return;
  try {
    var v = ccBuildHUD();
    if (!v) return;
    v.setHidden_(!on);
    if (ccImage) ccImage.setAlpha_(on ? 1.0 : 0.35);
  } catch (_) {}
}

function ccToggle() {
  var next = !ccTorchOn;
  if (ccSetTorch(next)) {
    ccTorchOn = next;
    ccShowHUD(next);
  }
}

// UIPressesEvent event-type values vary by iOS build. The default 105 is
// deliberately configurable so the correct Camera Control event can be
// identified without changing the tweak source.
hook("SpringBoard", "_handlePhysicalButtonEvent:", function (self, orig, event) {
  try {
    if (ccPref("enabled", true)) {
      var presses = event.allPresses();
      var all = presses ? presses.allObjects() : [];
      if (all && all.length > 0) {
        var p = all[0];
        var type = Number(p.type());
        var force = Number(p.force());
        var wanted = Number(ccPref("pressType", 105));
        var now = Date.now();
        if (type === wanted && force > 0 && now - ccLastPress > 450) {
          ccLastPress = now;
          ccToggle();
        }
      }
    }
  } catch (_) {}
  return orig(event);
});
