// CameraWheel 2.0.0
// Luồng Camera Control theo yêu cầu:
//   - Light press 1 lần: mở menu vòng chọn ở mép phải.
//   - Trượt / kéo Camera Control: cuộn chọn mục (đến đầu/cuối tự dừng, KHÔNG chuyển trang / không nhảy lung tung).
//   - Hard press 2 lần: chạy mục đang chọn.
// Ghi log đầy đủ sự kiện dynamic button (light press / slide / hard press) để debug trên iOS 27.2.1.
var enabled = true;
var ACT = "SBCaptureHardwareButtonAppActivator";
var RECOG = "SBCaptureHardwareButtonFullPressRecognizer";
var HW = "SBCaptureHardwareButton";

var wheel = null, ui = null, shown = false, index = 0, turn = 0;
var lastLight = 0, lastHard = 0, hardCount = 0, lastSlide = 0, slideAnchor = null;
var logBudget = 0, volume = false;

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

function useLightControl() {
  return String(pref("mode") || "").indexOf("Nhấn nhẹ") === 0;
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
  shown = false; turn++; hardCount = 0; slideAnchor = null;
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
  hardCount = 0;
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
  if (next === old) { arm(); return; } // hết danh sách: dừng, KHÔNG chuyển trang
  index = next;
  draw(d);
  arm();
}

function onLightPress() {
  var now = Date.now();
  if (now - lastLight < 220) return;
  lastLight = now;
  if (!shown) openMenu();
  else arm();
}

function onHardPress(source) {
  var now = Date.now();
  if (now - lastHard < 160) return;
  if (!shown) {
    // Nếu chưa mở menu, hard press đầu tiên mở menu; hard press thứ 2 trong 750ms chạy ngay
    lastHard = now;
    hardCount = 1;
    openMenu();
    log("[CameraWheel] hard press #1 (" + source + ") -> open menu");
    return;
  }
  if (now - lastHard <= 750) {
    hardCount++;
  } else {
    hardCount = 1;
  }
  lastHard = now;
  log("[CameraWheel] hard press #" + hardCount + " (" + source + ")");
  if (hardCount >= 2) {
    run();
  } else {
    arm();
  }
}

function passThrough() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}

function dlog(msg) {
  if (!flag("debugLog", true)) return;
  if (logBudget++ > 250) return;
  log("[CameraWheel] " + msg);
}

// Đọc giá trị toạ độ / vị trí / lực từ chuỗi mô tả dynamic button event (an toàn với mọi phiên bản iOS 27.x)
function extractSlideMetric(buttons, event) {
  var s = String(buttons || "") + " " + String(event || "");
  var m = s.match(/(?:stage|position|location|x|y|delta|value|offset)\s*[:=]\s*([-+]?\d+(?:\.\d+)?)/i);
  if (m) return { val: parseFloat(m[1]), raw: s };
  return { val: null, raw: s };
}

function isStageLight(s) { return /stage\s*[:=]\s*[12]\b|light|half/i.test(s); }
function isStageFull(s) { return /stage\s*[:=]\s*[345]\b|full|hard/i.test(s); }

// ---- 1) Hook SBCaptureHardwareButtonFullPressRecognizer: bắt light press + slide + full press ----
["Began", "Changed", "Ended", "Cancelled"].forEach(function (phase) {
  hook(RECOG, "_dynamicButtons" + phase + ":withEvent:", function (self, orig, buttons, event) {
    if (!passThrough() && useLightControl()) {
      var info = extractSlideMetric(buttons, event);
      dlog("dyn=" + phase + " " + info.raw.slice(0, 180));
      var full = false;
      try { full = !!self.isCaptureButtonFullyPressed(); } catch (_) {}

      if (phase === "Began") {
        if (!full) onLightPress();
      } else if (phase === "Changed" && shown && !full) {
        if (info.val !== null) {
          if (slideAnchor === null) slideAnchor = info.val;
          var diff = info.val - slideAnchor;
          var now = Date.now();
          if (Math.abs(diff) >= 0.08 && now - lastSlide > 140) {
            lastSlide = now;
            slideAnchor = info.val;
            step(diff > 0 ? 1 : -1);
          }
        }
      } else if (phase === "Ended" || phase === "Cancelled") {
        slideAnchor = null;
      }
      if (isStageLight(info.raw) && !full && phase === "Began") onLightPress();
      if (isStageFull(info.raw) && phase === "Began") onHardPress("dynFull");
    }
    orig();
  });
});

hook(RECOG, "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (!passThrough()) dlog("shouldReceive btn=" + String(button).slice(0, 140) + " -> " + String(answer));
  return answer;
});

// ---- 2) Hook SBCaptureHardwareButton: ghi nhận down/up/click count ----
hook(HW, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", function (self, orig, ts, isAcc) {
  if (!passThrough()) dlog("hwDown ts=" + ts + " shown=" + shown);
  orig();
});
hook(HW, "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", function (self, orig, ts, downTs, isAcc) {
  if (!passThrough()) dlog("hwUp dt=" + (Number(ts) - Number(downTs)));
  orig();
});

// ---- 3) Hook SBCaptureHardwareButtonAppActivator: chặn mở Camera mặc định & xử lý Hard Press 2x ----
var a = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig, gesture, at, duration) {
  if (passThrough()) { orig(); return; }
  dlog("activate gesture=" + gesture + " duration=" + duration);
  if (useLightControl()) onHardPress("activate");
  else {
    // Chế độ phụ: âm lượng để chọn
    if (!shown) openMenu(); else run();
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

// ---- 4) Backup: Volume Up/Down để chọn khi menu đang mở ----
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

log("[CameraWheel] 2.0.0 ready activate=" + a + " launch=" + b + " volume=" + volume + " mode=" + String(pref("mode")));
onPrefs(function () { logBudget = 0; close(); });
onSwitch(function (s) { enabled = !!s; if (!enabled) close(); });
