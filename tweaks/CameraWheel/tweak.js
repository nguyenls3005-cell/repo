// CameraWheel 4.1.0 - Giữ nguyên nền 4.0.0 gọn mượt, thêm 3 mục chỉnh trực tiếp:
// brightness (Độ sáng), volume (Âm lượng), ringervol (Âm chuông): ấn 2 lần vào mục để vào chế độ kéo tăng/giảm.
var ACT = "SBCaptureHardwareButtonAppActivator", HW = "SBCaptureHardwareButton";
var enabled = true, wheel = null, ui = null, shown = false, index = 0, turn = 0, holdTurn = 0;
var holding = false, touching = false, anchor = null, lastSlide = 0, pressAt = 0, ranAt = 0;
var openedAt = 0, firstPress = 0, downSerial = 0, countedSerial = -1, scan = null, hwBtn = null, lastScanTry = 0;
var adjustMode = null, adjustValue = 0, lastAdjApply = 0;

var BUILTIN = {
  camera: { label: "CAMERA", app: "com.apple.camera" },
  photos: { label: "PHOTOS", app: "com.apple.mobileslideshow" },
  flashlight: { label: "FLASHLIGHT", symbol: "flashlight.on.fill" },
  screenshot: { label: "SCREENSHOT", symbol: "camera.viewfinder" },
  ringer: { label: "RING", symbol: "bell.fill" },
  brightness: { label: "ĐỘ SÁNG", symbol: "sun.max.fill", adjust: "brightness" },
  volume: { label: "ÂM LƯỢNG", symbol: "speaker.wave.2.fill", adjust: "volume" },
  ringervol: { label: "ÂM CHUÔNG", symbol: "bell.and.waves.left.and.right.fill", adjust: "ringervol" },
  music: { label: "MUSIC", app: "com.apple.Music" },
  facebook: { label: "FACEBOOK", app: "com.facebook.Facebook" },
  zalo: { label: "ZALO", app: "vn.com.vng.zingalo" }
};

function say(m) { log("[CameraWheel] " + m); }
function hardOnly() { return String(pref("openMode") || "").indexOf("Phải bấm") === 0; }
function locked() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}

function ringer() {
  var o = null;
  try { o = cls("UIApplication").sharedApplication().ringerControl(); } catch (_) {}
  if (!o || !o.respondsToSelector_("setRingerMuted:")) o = cls("SBMediaController").sharedInstance();
  return o;
}
function muted() {
  try { return !!Number(ringer().isRingerMuted()); } catch (e) { say("Không đọc được chuông: " + e); return false; }
}

function avController() {
  try { return cls("AVSystemController").sharedAVSystemController(); } catch (_) { return null; }
}

function clamp01(v) {
  v = Number(v);
  if (isNaN(v)) return 0.5;
  return Math.max(0, Math.min(1, v));
}

function getAdjustValue(kind) {
  if (kind === "brightness") {
    try {
      var bc = cls("SBBrightnessController").sharedInstance();
      if (bc && bc.respondsToSelector_("brightnessLevel")) return clamp01(bc.brightnessLevel());
    } catch (_) {}
    try { return clamp01(cls("UIScreen").mainScreen().brightness()); } catch (_) { return 0.5; }
  }
  var av = avController();
  var cat = kind === "ringervol" ? "Ringtone" : "Audio/Video";
  if (av && av.respondsToSelector_("volumeCategoryForAudioCategory:")) {
    // try direct float getter if available
  }
  try {
    if (av && av.respondsToSelector_("getVolume:forCategory:")) {
      var out = [0];
      av.getVolume_forCategory_(out, cat);
      return clamp01(out[0]);
    }
  } catch (_) {}
  try {
    if (kind === "volume") {
      var mc = cls("SBMediaController").sharedInstance();
      if (mc && mc.respondsToSelector_("volume")) return clamp01(mc.volume());
    }
  } catch (_) {}
  return 0.5;
}

function setAdjustValue(kind, val) {
  val = clamp01(val);
  if (kind === "brightness") {
    var ok = false;
    try {
      var bc = cls("SBBrightnessController").sharedInstance();
      if (bc && bc.respondsToSelector_("setBrightnessLevel:")) {
        bc.setBrightnessLevel_(val);
        ok = true;
      }
    } catch (_) {}
    try {
      cls("UIScreen").mainScreen().setBrightness_(val);
      ok = true;
    } catch (e) { if (!ok) say("Lỗi chỉnh độ sáng: " + e); }
    return;
  }
  var cat = kind === "ringervol" ? "Ringtone" : "Audio/Video";
  var done = false;
  try {
    var av = avController();
    if (av && av.respondsToSelector_("setVolumeTo:forCategory:")) {
      av.setVolumeTo_forCategory_(val, cat);
      done = true;
    }
  } catch (e) { say("Lỗi AVSystemController(" + cat + "): " + e); }
  if (!done && kind === "volume") {
    try {
      var mc = cls("SBMediaController").sharedInstance();
      if (mc && mc.respondsToSelector_("setVolume:")) mc.setVolume_(val);
    } catch (e2) { say("Lỗi chỉnh âm lượng: " + e2); }
  }
  if (!done && kind === "ringervol") {
    try {
      var rc = ringer();
      if (rc && rc.respondsToSelector_("setRingerMuted:")) rc.setRingerMuted_(val <= 0.01);
    } catch (_) {}
  }
}

function adjustLabel(kind) {
  if (kind === "brightness") return "ĐỘ SÁNG";
  if (kind === "ringervol") return "ÂM CHUÔNG";
  return "ÂM LƯỢNG";
}

function items() {
  var out = [];
  String(pref("menu") || "camera,photos,flashlight,screenshot,ringer,brightness,volume,ringervol").split(",").forEach(function (raw) {
    var s = raw.trim(), key = s.toLowerCase();
    if (key === "ringer" && muted()) out.push({ label: "SILENT", symbol: "bell.slash.fill" });
    else if (BUILTIN[key]) out.push(BUILTIN[key]);
    else if (s.indexOf(".") > 0) out.push({ label: s.split(".").pop().toUpperCase(), app: s });
  });
  return out.length ? out : [BUILTIN.camera];
}

function icon(it) {
  var UIImage = cls("UIImage");
  if (it.symbol) return UIImage.systemImageNamed_(it.symbol);
  return UIImage._applicationIconImageForBundleIdentifier_format_scale_(it.app, 2, Number(device.scale) || 3);
}

function build() {
  var list = views("SBSystemApertureContainerView") || [];
  var win = list.length ? list[0].window() : null;
  if (!win) { say("Không tìm thấy cửa sổ để gắn menu"); return false; }
  var b = win.bounds(), pct = Number(pref("posY")) || 68, all = items();
  wheel = cls("UIView").alloc().initWithFrame_([b[2] - 220, Math.round(b[3] * pct / 100) - 70, 220, 140]);
  wheel.setUserInteractionEnabled_(false);
  wheel.layer().setZPosition_(10001);
  whenGone(wheel, "setHidden:", 1);
  function add(v) {
    v.layer().setShadowOpacity_(0.6); v.layer().setShadowRadius_(2); v.layer().setShadowOffset_([0, 0]);
    wheel.addSubview_(v);
    return v;
  }
  var icons = all.map(function (it) {
    var v = cls("UIImageView").alloc().initWithFrame_([190, 60, 20, 20]);
    v.setContentMode_(1); v.setTintColor_(cls("UIColor").whiteColor()); v.setAlpha_(0); v.setImage_(icon(it));
    return add(v);
  });
  var label = cls("UILabel").alloc().initWithFrame_([0, 55, 166, 30]);
  label.setTextAlignment_(2);
  label.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
  label.setTextColor_(cls("UIColor").systemYellowColor());

  // Thanh trượt mảnh khi đang trong chế độ chỉnh Độ sáng / Âm lượng / Âm chuông
  var barBg = cls("UIView").alloc().initWithFrame_([196, 16, 8, 108]);
  barBg.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.25));
  barBg.layer().setCornerRadius_(4);
  barBg.layer().setMasksToBounds_(true);
  barBg.setHidden_(true);
  var barFill = cls("UIView").alloc().initWithFrame_([0, 54, 8, 54]);
  barFill.setBackgroundColor_(cls("UIColor").systemYellowColor());
  barFill.layer().setCornerRadius_(4);
  barBg.addSubview_(barFill);
  wheel.addSubview_(barBg);

  ui = { items: all, icons: icons, label: add(label), barBg: barBg, barFill: barFill };
  win.addSubview_(wheel);
  return true;
}

function drawAdjust() {
  if (!ui || !adjustMode) return;
  ui.icons.forEach(function (v) { v.setAlpha_(0); });
  ui.barBg.setHidden_(false);
  var h = Math.round(108 * clamp01(adjustValue));
  ui.barFill.setFrame_([0, 108 - h, 8, h]);
  ui.label.setText_(adjustLabel(adjustMode) + " " + Math.round(clamp01(adjustValue) * 100) + "%");
}

function draw(animated) {
  if (adjustMode) { drawAdjust(); return; }
  if (ui && ui.barBg) ui.barBg.setHidden_(true);
  index = Math.max(0, Math.min(ui.items.length - 1, index));
  var UIView = null;
  if (animated) try {
    UIView = cls("UIView");
    UIView.beginAnimations_context_(null, null);
    UIView.setAnimationDuration_(0.22);
  } catch (_) { UIView = null; }
  ui.icons.forEach(function (v, i) {
    var slot = Math.max(-2, Math.min(2, i - index)), size = slot === 0 ? 28 : 20;
    v.setFrame_([200 - size / 2, 70 + slot * 52 - size / 2, size, size]);
    v.setAlpha_(slot === 0 ? 1 : (Math.abs(slot) === 1 ? 0.55 : 0));
  });
  if (UIView) try { UIView.commitAnimations(); } catch (_) {}
  ui.label.setText_(ui.items[index].label);
}

function cancelHold() { holdTurn++; holding = false; }
function close() {
  cancelHold();
  shown = false; adjustMode = null; turn++; firstPress = 0; anchor = null;
  if (wheel) try { wheel.removeFromSuperview(); } catch (_) {}
  wheel = null; ui = null;
}
function keepAlive() {
  var mine = ++turn;
  after(adjustMode ? 5 : 4, function () { if (mine === turn && shown) close(); });
}
function open() {
  cancelHold();
  if (shown || !build()) return;
  shown = true; adjustMode = null; openedAt = Date.now(); firstPress = 0; anchor = null;
  draw(false);
  keepAlive();
}

function enterAdjust(kind) {
  adjustMode = kind;
  adjustValue = getAdjustValue(kind);
  anchor = null;
  firstPress = 0;
  keepAlive();
  drawAdjust();
  say("Vào chế độ chỉnh " + adjustLabel(kind) + " (" + Math.round(adjustValue * 100) + "%)");
}

function run() {
  if (adjustMode) {
    say("Thoát chế độ chỉnh " + adjustLabel(adjustMode) + " ở " + Math.round(adjustValue * 100) + "%");
    close();
    return;
  }
  var it = ui.items[index];
  if (it && it.adjust) {
    enterAdjust(it.adjust);
    return;
  }
  close();
  ranAt = Date.now();
  after(0.04, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.symbol === "flashlight.on.fill") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        f.setLevel_(Number(f.level()) > 0 ? 0 : 4);
      } else if (it.symbol === "camera.viewfinder") after(0.25, function () { app.takeScreenshot(); });
      else {
        var to = !muted();
        ringer().setRingerMuted_(to);
        say("Chuông: " + (to ? "TẮT" : "BẬT"));
      }
    } catch (e) { say("Lỗi chạy " + it.label + ": " + e); }
  });
}

function hardPress() {
  var now = Date.now();
  if (downSerial > 0 && countedSerial === downSerial) return;
  countedSerial = downSerial;
  pressAt = now;
  cancelHold();
  if (!shown) { open(); return; }
  if (now - openedAt < 400) return;
  keepAlive();
  if (firstPress && now - firstPress <= 850) run();
  else firstPress = now;
}

function touchBegan(pos) {
  touching = true;
  anchor = pos;
  if (shown) { keepAlive(); return; }
  if (hardOnly() || holding || Date.now() - ranAt < 800) return;
  var wait = Number(pref("openHold"));
  if (!(wait >= 0)) wait = 0.35;
  if (wait <= 0.04) { open(); return; }
  holding = true;
  var mine = ++holdTurn;
  after(wait, function () { if (mine === holdTurn && touching && !locked()) open(); });
}
function touchEnded() { touching = false; anchor = null; cancelHold(); }

function slide(pos) {
  if (!shown || pos === null) return;
  var now = Date.now();
  keepAlive();
  if (anchor === null || now - pressAt < 250) { anchor = pos; return; }
  var diff = pos - anchor;

  if (adjustMode) {
    if (Math.abs(diff) < 0.015 || now - lastAdjApply < 35) return;
    var rev = (pref("reverse") === true || pref("reverse") === 1 || pref("reverse") === "1");
    var delta = (rev ? diff : -diff) * 1.15;
    anchor = pos;
    lastAdjApply = now;
    adjustValue = clamp01(adjustValue + delta);
    setAdjustValue(adjustMode, adjustValue);
    drawAdjust();
    return;
  }

  if (Math.abs(diff) < 0.12 || now - lastSlide < 220) return;
  var dir = diff > 0 ? -1 : 1;
  if (pref("reverse") === true || pref("reverse") === 1 || pref("reverse") === "1") dir = -dir;
  anchor = pos; lastSlide = now;
  var next = Math.max(0, Math.min(ui.items.length - 1, index + dir));
  if (next !== index) { index = next; draw(true); }
}

function parse(raw) {
  var s = String(raw || "");
  var stage = s.match(/stage\s*[:=]\s*(\d+)/i), phase = s.match(/phase\s*[:=]\s*([a-z]+)/i);
  var at = s.match(/position\s*[:=]\s*\{\s*[^,}]+,\s*([^}]+)\}/i) || s.match(/positionDelta\s*[:=]\s*\{\s*[^,}]+,\s*([^}]+)\}/i);
  var y = at ? parseFloat(at[1]) : NaN;
  return { ok: !!stage && (stage[1] === "1" || stage[1] === "2"), phase: phase ? phase[1].toLowerCase() : "", y: isNaN(y) ? null : y };
}

hook("UIWindow", "sendEvent:", function (self, orig, event) {
  orig();
  try {
    if (Number(event.type()) !== 16 || locked()) return;
    var s = String(event), m = s.match(/dynamicButtonForDispatch:\s*(<[^>]*>[^>]*>|[^\n]*)/);
    var e = parse(m ? m[1] : s);
    if (!e.ok) return;
    if (e.phase === "began") touchBegan(e.y);
    else if (e.phase === "changed" || e.phase === "stationary") { touching = true; slide(e.y); }
    else touchEnded();
  } catch (err) { say("Lỗi sendEvent: " + err); }
});
hook("SBCaptureHardwareButtonFullPressRecognizer", "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (locked()) return answer;
  var e = parse(button);
  if (e.ok && e.phase === "began" && !touching) touchBegan(e.y);
  else if (e.ok && (e.phase === "ended" || e.phase === "cancelled")) touchEnded();
  return answer;
});

function activeScan() {
  if (!enabled || !hwBtn || scan || Date.now() - lastScanTry < 2000) return;
  lastScanTry = Date.now();
  try {
    if (hwBtn.respondsToSelector_("requestActiveScanningModeForReason:"))
      scan = hwBtn.requestActiveScanningModeForReason_("CameraWheel") || null;
  } catch (e) { say("Lỗi bật quét cảm ứng: " + e); }
}
hook(HW, "_reevaluateButtonScanState", function (self, orig) { hwBtn = self; orig(); activeScan(); });
hook(HW, "physicalButtonSceneOverridesDidChange:", function (self, orig) { hwBtn = self; orig(); activeScan(); });
hook(HW, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", function (self, orig) {
  hwBtn = self; downSerial++; pressAt = Date.now(); orig(); activeScan();
});

var ok = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig) {
  if (locked()) { orig(); return; }
  hardPress();
  return null;
});
hook(ACT, "prepareForGesture:forAppBundleID:atMachAbsoluteTime:suppressionOptions:", function (self, orig) {
  if (locked()) { orig(); return; }
  return null;
});
hook(ACT, "_launchCaptureApp", function (self, orig) {
  if (locked()) { orig(); return; }
  return null;
});

after(1.5, activeScan);
onPrefs(function () { close(); activeScan(); });
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) { activeScan(); return; }
  close();
  try { if (scan) scan.invalidate(); } catch (_) {}
  scan = null;
});
say("4.1.0 sẵn sàng | activate=" + !!ok + " | hỗ trợ brightness/volume/ringervol");
