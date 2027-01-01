// CameraWheel 3.1.0
// Theo log iPhone thật: light press / vuốt đi vào UIWindow sendEvent: (event type 16), stage 1-2;
// bấm mạnh là stage 4 rồi activateForGesture:. Một lần vuốt đo được chỉ lệch y khoảng 0.05.
// Bấm mạnh 2 lần mới chạy; bấm mạnh 1 lần khi menu đang mở = sang mục kế.
var enabled = true;
var ACT = "SBCaptureHardwareButtonAppActivator";
var RECOG = "SBCaptureHardwareButtonFullPressRecognizer";
var HW = "SBCaptureHardwareButton";

var wheel = null, ui = null, shown = false, index = 0, turn = 0;
var lastLight = 0, lastHard = 0, hardCount = 0, lastSlide = 0, slideAnchor = null;
var logBudget = 0, volume = false;
var downSerial = 0, countedSerial = -1, openedAt = 0, ranAt = 0, lastPressAt = 0, lastAny = 0, tapTurn = 0;
var lastArm = 0;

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

function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}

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

// Mặc định dùng Light Press / Slide / Hard Press 2x (kể cả khi còn dính chuỗi pref cũ từ bản 1.x)
function useLightControl() {
  var m = String(pref("mode") || "");
  return m.indexOf("Âm lượng") !== 0;
}
function noWrap() { return !flag("wrap", false); }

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
  label.setFont_(cls("UIFont").systemFontOfSize_(15));
  label.setTextColor_(cls("UIColor").systemYellowColor());
  wheel.addSubview_(label);
  ui = { prev: image([190, 8, 22, 22], 0.5), cur: image([180, 46, 32, 32], 1), next: image([190, 94, 22, 22], 0.5), label: label };
  win.addSubview_(wheel);
  return true;
}

function draw(direction) {
  var list = items(), n = list.length;
  if (noWrap()) index = Math.max(0, Math.min(n - 1, index));
  else index = ((index % n) + n) % n;

  if (direction) {
    try {
      var t = cls("CATransition").animation();
      t.setType_("push"); t.setSubtype_(direction > 0 ? "fromTop" : "fromBottom"); t.setDuration_(0.16);
      wheel.layer().addAnimation_forKey_(t, "step");
    } catch (_) {}
  }
  var prevIdx = index - 1, nextIdx = index + 1;
  if (noWrap()) {
    ui.prev.setImage_(prevIdx >= 0 ? icon(list[prevIdx]) : null);
    ui.next.setImage_(nextIdx < n ? icon(list[nextIdx]) : null);
  } else {
    ui.prev.setImage_(icon(list[(prevIdx + n) % n]));
    ui.next.setImage_(icon(list[nextIdx % n]));
  }
  ui.cur.setImage_(icon(list[index]));
  ui.label.setText_(list[index].label);
}

function close() {
  shown = false; turn++; tapTurn++; lastPressAt = 0; slideAnchor = null;
  if (wheel) { try { wheel.removeFromSuperview(); } catch (_) {} }
  wheel = null; ui = null;
}

function arm() {
  var mine = ++turn;
  var wait = Number(pref("idleClose")) || 4.0;
  after(wait, function () {
    if (mine !== turn || !shown) return;
    close();
  });
}

function run() {
  var it = items()[index];
  log("[CameraWheel] RUN index=" + index + " item=" + (it ? it.label : "none"));
  close();
  if (!it) return;
  after(0.04, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.label === "FLASHLIGHT") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        f.setLevel_(Number(f.level()) > 0 ? 0 : 4);
      } else if (it.label === "SCREENSHOT") after(0.25, function () { app.takeScreenshot(); });
      else if (it.label === "LOCK") app._simulateLockButtonPress();
    } catch (e) { log("[CameraWheel] run error: " + e); }
  });
}

function openMenu() {
  if (shown) { arm(); return; }
  index = 0;
  if (!build()) return;
  shown = true;
  openedAt = Date.now();
  lastPressAt = 0;
  slideAnchor = null;
  draw(0);
  arm();
  log("[CameraWheel] menu opened");
}

function step(d) {
  if (!shown) return;
  var list = items(), old = index;
  var next = index + d;
  if (noWrap()) next = Math.max(0, Math.min(list.length - 1, next));
  else next = ((next % list.length) + list.length) % list.length;
  if (next === old) { arm(); return; }
  index = next;
  draw(d);
  arm();
}

function onLightPress() {
  var now = Date.now();
  if (now - lastLight < 220) return;
  lastLight = now;
  if (now - ranAt < 700) return; // nhả nút sau khi chạy app đi ngang stage 1, không mở lại menu
  if (!shown) openMenu();
  else arm();
}

function nextItem() {
  var n = items().length;
  index = (index + 1) % n;
  draw(1);
  arm();
}

function onHardPress(source) {
  var now = Date.now();
  if (downSerial > 0 && countedSerial === downSerial) { dlog("bỏ qua " + source + " trùng cú bấm #" + downSerial); return; }
  if (now - lastAny < 120) return;
  countedSerial = downSerial;
  lastAny = now;
  if (!shown) { openMenu(); return; }
  if (now - openedAt < 450) return; // chính cú bấm vừa mở menu
  if (lastPressAt && now - lastPressAt <= 750) {
    lastPressAt = 0; tapTurn++; ranAt = now;
    run();
    return;
  }
  lastPressAt = now;
  arm();
  dlog("bấm mạnh lần 1 (" + source + "), chờ lần 2");
  if (flag("tapNext", true)) {
    var mine = ++tapTurn;
    after(0.78, function () {
      if (mine !== tapTurn || !shown) return;
      lastPressAt = 0;
      nextItem();
    });
  }
}

function passThrough() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}

function dlog(msg) {
  if (!flag("debugLog", true)) return;
  if (logBudget++ > 300) return;
  log("[CameraWheel] " + msg);
}

// Parse chính xác cấu trúc _UIDynamicButton trên iOS 27.2.1:
// "<_UIDynamicButton: ...; button: cameraCapture; stage: 1; phase: began; isTouching: YES; position: {nan, -0.309}; positionDelta: ...>"
function parseDynamicButton(rawObj) {
  var s = String(rawObj || "");
  var stageM = s.match(/stage\s*[:=]\s*(\d+)/i);
  var stage = stageM ? parseInt(stageM[1], 10) : -1;
  var phaseM = s.match(/phase\s*[:=]\s*([a-z]+)/i);
  var phase = phaseM ? phaseM[1].toLowerCase() : "";
  var touching = /isTouching\s*[:=]\s*(YES|1|true)/i.test(s);
  var pos = null;
  var posM = s.match(/position\s*[:=]\s*\{\s*([^,}]+)\s*,\s*([^}]+)\s*\}/i);
  if (posM) {
    var py = parseFloat(posM[2]);
    if (!isNaN(py)) pos = py;
  }
  if (pos === null) {
    var yM = s.match(/positionDelta\s*[:=]\s*\{\s*([^,}]+)\s*,\s*([^}]+)\s*\}/i);
    if (yM) {
      var dy = parseFloat(yM[2]);
      if (!isNaN(dy)) pos = dy;
    }
  }
  return { raw: s, stage: stage, phase: phase, touching: touching, pos: pos };
}

function handleSlideValue(pos) {
  if (!shown || pos === null) return;
  if (Date.now() - lastArm > 500) { lastArm = Date.now(); arm(); } // đang chạm thì không tự đóng
  if (slideAnchor === null) { slideAnchor = pos; return; }
  var unit = (Number(pref("slideStep")) || 3) / 100;
  var diff = pos - slideAnchor;
  if (Math.abs(diff) < unit || Date.now() - lastSlide < 90) return;
  var dir = diff > 0 ? 1 : -1;
  lastSlide = Date.now();
  slideAnchor += dir * unit;
  if (flag("reverse", false)) dir = -dir;
  dlog("vuốt y=" + pos.toFixed(3) + " -> " + dir);
  step(dir);
}

function onDynamicEvent(event) {
  var s = String(event);
  var m = s.match(/dynamicButtonForDispatch:\s*(<[^>]*>[^>]*>|[^\n]*)/);
  var info = parseDynamicButton(m ? m[1] : s);
  if (info.stage !== 1 && info.stage !== 2) return;
  if (info.phase === "began") {
    onLightPress();
    slideAnchor = info.pos;
  } else if (info.phase === "changed" || info.phase === "stationary") {
    handleSlideValue(info.pos);
  } else {
    slideAnchor = null;
  }
}

// Nguồn chính của light press và vuốt
var win = hook("UIWindow", "sendEvent:", function (self, orig, event) {
  orig();
  try {
    if (Number(event.type()) !== 16) return;
    if (passThrough() || !useLightControl()) return;
    onDynamicEvent(event);
  } catch (e) { dlog("sendEvent: " + e); }
});

// ---- 1) Dự phòng mở menu bằng light press (không can thiệp kết quả của bộ nhận diện) ----
hook(RECOG, "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (passThrough() || !useLightControl()) return answer;
  var info = parseDynamicButton(button);
  dlog("shouldReceive stage=" + info.stage + " " + info.phase + " -> " + answer);
  if ((info.stage === 1 || info.stage === 2) && info.phase === "began") onLightPress();
  return answer;
});

// ---- 3) Hook SBCaptureHardwareButton: ghi nhận down/up ----
hook(HW, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", function (self, orig, ts, isAcc) {
  downSerial++;
  if (!passThrough()) dlog("hwDown ts=" + ts + " shown=" + shown);
  orig();
});
hook(HW, "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", function (self, orig, ts, downTs, isAcc) {
  if (!passThrough()) dlog("hwUp dt=" + (Number(ts) - Number(downTs)));
  orig();
});

// ---- 4) Hook SBCaptureHardwareButtonAppActivator: chặn mở Camera mặc định & bắt buộc Hard Press 2x ----
var a = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig, gesture, at, duration) {
  if (passThrough()) { orig(); return; }
  dlog("activate gesture=" + gesture + " duration=" + duration);
  if (useLightControl()) onHardPress("activate");
  else {
    // Chế độ phụ: âm lượng để chọn, nhấn mạnh 2 lần để chạy
    onHardPress("activate-volmode");
  }
  return null;
});
hook(ACT, "prepareForGesture:forAppBundleID:atMachAbsoluteTime:suppressionOptions:", function (self, orig) {
  if (passThrough()) { orig(); return; }
  return null;
});
var b = hook(ACT, "_launchCaptureApp", function (self, orig) {
  if (passThrough()) { orig(); return; }
  dlog("_launchCaptureApp blocked");
  return null;
});

// ---- 5) Backup: Volume Up/Down để chọn khi menu đang mở ----
function onVolume(d) {
  return function (self, orig) {
    if (!enabled || !shown) { orig(); return; }
    step(d);
    return null;
  };
}
var up = hook("SBVolumeControl", "increaseVolume", onVolume(-1));
var down = hook("SBVolumeControl", "decreaseVolume", onVolume(1));
volume = !!(up && down);

log("[CameraWheel] 3.1.0 ready window=" + win + " activate=" + a + " launch=" + b + " volume=" + volume + " lightMode=" + useLightControl() + " mode=" + String(pref("mode")));
onPrefs(function () { logBudget = 0; close(); });
onSwitch(function (s) { enabled = !!s; if (!enabled) close(); });
