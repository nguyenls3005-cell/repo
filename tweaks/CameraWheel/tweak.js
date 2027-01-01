// CameraWheel 1.0.0 - bấm Camera Control hiện vòng chọn ở mép phải.
var enabled = true, ACT = "SBCaptureHardwareButtonAppActivator";
var wheel = null, ui = null, shown = false, index = 0, turn = 0, lastPress = 0, volume = false;
var BUILTIN = {
  camera: { label: "CAMERA", app: "com.apple.camera" },
  photos: { label: "PHOTOS", app: "com.apple.mobileslideshow" },
  music: { label: "MUSIC", app: "com.apple.Music" },
  facebook: { label: "FACEBOOK", app: "com.facebook.Facebook" },
  messenger: { label: "MESSENGER", app: "com.facebook.Messenger" },
  zalo: { label: "ZALO", app: "vn.com.vng.zingalo" },
  safari: { label: "SAFARI", app: "com.apple.mobilesafari" },
  flashlight: { label: "FLASHLIGHT", symbol: "flashlight.on.fill" },
  screenshot: { label: "SCREENSHOT", symbol: "camera.viewfinder" },
  lock: { label: "LOCK", symbol: "lock.fill" }
};
function items() {
  var raw = String(pref("slots") || "camera,flashlight,photos,screenshot,music,facebook").split(",");
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var s = raw[i].trim(), b = BUILTIN[s.toLowerCase()];
    if (b) { out.push(b); continue; }
    if (s.indexOf(".") < 0) continue;
    var label = s.split(".").pop();
    try {
      var a = cls("SBApplicationController").sharedInstance().applicationWithBundleIdentifier_(s);
      if (a) label = String(a.displayName());
    } catch (_) {}
    out.push({ label: label.toUpperCase(), app: s });
  }
  return out.length ? out : [BUILTIN.camera];
}
function oneButton() { return !volume || String(pref("mode") || "").indexOf("Một nút") === 0; }
function icon(it) {
  var UIImage = cls("UIImage");
  if (it.symbol) return UIImage.systemImageNamed_(it.symbol);
  return UIImage._applicationIconImageForBundleIdentifier_format_scale_(it.app, 2, Number(device.scale) || 3);
}
function build() {
  var list = views("SBSystemApertureContainerView") || [];
  var win = list.length ? list[0].window() : null;
  if (!win) { log("[CameraWheel] không tìm thấy cửa sổ đảo"); return false; }
  var b = win.bounds(), pct = Number(pref("position")) || 63;
  wheel = cls("UIView").alloc().initWithFrame_([b[2] - 220, Math.round(b[3] * pct / 100) - 62, 220, 124]);
  wheel.setUserInteractionEnabled_(false);
  wheel.layer().setZPosition_(10001);
  whenGone(wheel, "setHidden:", 1);
  var white = cls("UIColor").whiteColor();
  function image(frame, alpha) {
    var v = cls("UIImageView").alloc().initWithFrame_(frame);
    v.setContentMode_(1); v.setTintColor_(white); v.setAlpha_(alpha);
    v.layer().setShadowOpacity_(0.7); v.layer().setShadowRadius_(3); v.layer().setShadowOffset_([0, 0]);
    wheel.addSubview_(v);
    return v;
  }
  var label = cls("UILabel").alloc().initWithFrame_([0, 47, 170, 30]);
  label.setTextAlignment_(2);
  label.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
  label.setTextColor_(cls("UIColor").systemYellowColor());
  label.setShadowColor_(cls("UIColor").blackColor());
  label.setShadowOffset_([1, 1]);
  wheel.addSubview_(label);
  ui = { prev: image([190, 8, 22, 22], 0.5), cur: image([180, 46, 32, 32], 1), next: image([190, 94, 22, 22], 0.5), label: label };
  win.addSubview_(wheel);
  return true;
}
function draw(direction) {
  var list = items(), n = list.length;
  index = ((index % n) + n) % n;
  if (direction) {
    try {
      var t = cls("CATransition").animation();
      t.setType_("push"); t.setSubtype_(direction > 0 ? "fromTop" : "fromBottom"); t.setDuration_(0.18);
      wheel.layer().addAnimation_forKey_(t, "step");
    } catch (_) {}
  }
  ui.prev.setImage_(icon(list[(index - 1 + n) % n]));
  ui.cur.setImage_(icon(list[index]));
  ui.next.setImage_(icon(list[(index + 1) % n]));
  ui.label.setText_(list[index].label);
}
function close() {
  shown = false; turn++;
  if (wheel) { try { wheel.removeFromSuperview(); } catch (_) {} }
  wheel = null; ui = null;
}
function arm() {
  var mine = ++turn, single = oneButton();
  var wait = single ? (Number(pref("delay")) || 1.5) : 3.5;
  after(wait, function () {
    if (mine !== turn || !shown) return;
    if (single) run(); else close();
  });
}
function run() {
  var it = items()[index];
  close();
  if (!it) return;
  after(0.05, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.label === "FLASHLIGHT") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        f.setLevel_(Number(f.level()) > 0 ? 0 : 4);
      } else if (it.label === "SCREENSHOT") after(0.3, function () { app.takeScreenshot(); });
      else if (it.label === "LOCK") app._simulateLockButtonPress();
    } catch (e) { log("[CameraWheel] " + it.label + ": " + e); }
  });
}
function step(d) { index += d; draw(d); arm(); }
function press() {
  var now = Date.now();
  if (now - lastPress < 250) return;
  lastPress = now;
  try {
    if (!shown) {
      if (oneButton()) index = 0;
      if (!build()) return;
      shown = true; draw(0); arm();
    } else if (oneButton()) step(1);
    else run();
  } catch (e) { log("[CameraWheel] " + e); close(); }
}
function passThrough() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}
var a = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig, gesture, at, duration) {
  if (passThrough()) { orig(); return; }
  log("[CameraWheel] gesture=" + gesture + " duration=" + duration);
  press();
  return null;
});
hook(ACT, "prepareForGesture:forAppBundleID:atMachAbsoluteTime:suppressionOptions:", function (self, orig) {
  if (passThrough()) { orig(); return; }
  return null;
});
var b = hook(ACT, "_launchCaptureApp", function (self, orig) {
  if (passThrough()) { orig(); return; }
  press();
  return null;
});
function onVolume(d) {
  return function (self, orig) {
    if (!enabled || !shown || oneButton()) { orig(); return; }
    step(d);
    return null;
  };
}
var up = hook("SBVolumeControl", "increaseVolume", onVolume(-1));
var down = hook("SBVolumeControl", "decreaseVolume", onVolume(1));
volume = !!(up && down);
log("[CameraWheel] hook activate=" + a + " launch=" + b + " volume=" + volume);
if (!a && !b) { try { log(String(cls(ACT)._shortMethodDescription())); } catch (_) { log("[CameraWheel] không có class " + ACT); } }
onPrefs(close);
onSwitch(function (s) { enabled = !!s; if (!enabled) close(); });
