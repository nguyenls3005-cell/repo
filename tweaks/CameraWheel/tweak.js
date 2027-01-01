// CameraWheel 3.7.0 - Giao diện theo video mẫu: bánh xe icon trượt mượt, chữ vàng đậm, nhớ mục đã chọn.
// 3.6.0 - Bấm 1 lần chỉ mở menu, bấm 2 lần mở app; khoá vuốt 250ms quanh cú bấm.
// 3.5.0 - Thêm độ nhạy gọi menu (openHold), đảo chiều vuốt (kéo xuống = lên, kéo lên = xuống),
// kéo từ từ hơn (slideStep mặc định 12, cooldown 220ms), và bấm mạnh 2 lần chạy ngay không bị nhảy mục.
var enabled = true;
var ACT = "SBCaptureHardwareButtonAppActivator";
var RECOG = "SBCaptureHardwareButtonFullPressRecognizer";
var HW = "SBCaptureHardwareButton";

var wheel = null, ui = null, shown = false, index = 0, turn = 0;
var lastLight = 0, lastHard = 0, lastSlide = 0, slideAnchor = null, slideLocked = false;
var logBudget = 0, volume = false, lastPosLog = 0;
var downSerial = 0, countedSerial = -1, openedAt = 0, ranAt = 0, lastPressAt = 0, lastAny = 0, tapTurn = 0;
var lastArm = 0, pressAt = 0;
var hwBtn = null, scanAssertion = null, lastScanTry = 0;
var openTurn = 0, openPending = false, touchActive = false, touchBeganPos = null;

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

function getOpenHold() {
  var v = pref("openHold");
  if (v === undefined || v === null || v === "") return 0.35;
  var n = Number(v);
  if (isNaN(n) || n < 0) return 0.35;
  return Math.min(1.5, n);
}

function getSlideUnit() {
  var n = Number(pref("slideStep"));
  if (!(n >= 4 && n <= 40)) n = 12;
  return n / 100;
}

function dlog(msg, force) {
  if (!force && !flag("debugLog", true)) return;
  if (!force && logBudget++ > 2500) return;
  log("[CameraWheel] " + msg);
}

function useLightControl() {
  var m = String(pref("mode") || "");
  return m.indexOf("Âm lượng") !== 0;
}

function releaseScanAssertion(reason) {
  if (!scanAssertion) return;
  try {
    if (scanAssertion.respondsToSelector_("invalidate")) scanAssertion.invalidate();
    dlog("Đã giải phóng scanAssertion (lý do=" + (reason || "?") + ")", true);
  } catch (e) { dlog("LỖI invalidate scanAssertion: " + e, true); }
  scanAssertion = null;
}

function ensureActiveScan(reason) {
  if (!enabled || !useLightControl()) {
    releaseScanAssertion("tắt hoặc chế độ âm lượng");
    return;
  }
  if (!hwBtn || scanAssertion) return;
  var now = Date.now();
  if (now - lastScanTry < 2000) return;
  lastScanTry = now;
  try {
    if (hwBtn.respondsToSelector_("requestActiveScanningModeForReason:")) {
      var a = hwBtn.requestActiveScanningModeForReason_("CameraWheel");
      if (a) {
        scanAssertion = a;
        dlog("BẬT ActiveScanningMode THÀNH CÔNG (" + (reason || "?") + ") -> " + String(a), true);
      } else {
        dlog("requestActiveScanningModeForReason: trả về null (" + (reason || "?") + ")", true);
      }
    } else {
      dlog("SBCaptureHardwareButton không hỗ trợ requestActiveScanningModeForReason:", true);
    }
  } catch (e) {
    dlog("LỖI requestActiveScanningModeForReason: " + e, true);
  }
}

function items() {
  var raw = String(pref("slots") || "photos,flashlight,screenshot,facebook,music").split(",");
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

function noWrap() { return !flag("wrap", false); }
function isSingleStepSlide() { return String(pref("slideMode") || "Kéo liên tục") === "Kéo một cái chuyển một mục"; }

function icon(it) {
  var UIImage = cls("UIImage");
  if (it.symbol) return UIImage.systemImageNamed_(it.symbol);
  return UIImage._applicationIconImageForBundleIdentifier_format_scale_(it.app, 2, Number(device.scale) || 3);
}

function build() {
  var list = views("SBSystemApertureContainerView") || [];
  var win = list.length ? list[0].window() : null;
  if (!win) { dlog("KHÔNG tìm thấy cửa sổ Dynamic Island để gắn menu", true); return false; }
  var b = win.bounds(), pct = Number(pref("position")) || 68;
  wheel = cls("UIView").alloc().initWithFrame_([b[2] - 220, Math.round(b[3] * pct / 100) - 70, 220, 140]);
  wheel.setUserInteractionEnabled_(false);
  wheel.layer().setZPosition_(10001);
  whenGone(wheel, "setHidden:", 1);
  var white = cls("UIColor").whiteColor();
  function shadow(v) {
    v.layer().setShadowOpacity_(0.6); v.layer().setShadowRadius_(2); v.layer().setShadowOffset_([0, 0]);
    wheel.addSubview_(v);
    return v;
  }
  var icons = items().map(function (it) {
    var v = cls("UIImageView").alloc().initWithFrame_([190, 60, 20, 20]);
    v.setContentMode_(1); v.setTintColor_(white); v.setAlpha_(0); v.setImage_(icon(it));
    return shadow(v);
  });
  var label = cls("UILabel").alloc().initWithFrame_([0, 55, 166, 30]);
  label.setTextAlignment_(2);
  label.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
  label.setTextColor_(cls("UIColor").systemYellowColor());
  shadow(label);
  ui = { icons: icons, label: label };
  win.addSubview_(wheel);
  return true;
}

// Mỗi mục có một icon riêng, trượt giữa các vị trí: trên (nhỏ) - giữa (to) - dưới (nhỏ)
function place(n) {
  for (var i = 0; i < ui.icons.length; i++) {
    var d = i - index;
    if (!noWrap()) { d = ((d % n) + n) % n; if (d > n / 2) d -= n; }
    var slot = Math.max(-2, Math.min(2, d)), size = slot === 0 ? 28 : 20;
    ui.icons[i].setFrame_([200 - size / 2, 70 + slot * 52 - size / 2, size, size]);
    ui.icons[i].setAlpha_(slot === 0 ? 1 : (Math.abs(slot) === 1 ? 0.55 : 0));
  }
}

function draw(direction) {
  var list = items(), n = list.length;
  if (noWrap()) index = Math.max(0, Math.min(n - 1, index));
  else index = ((index % n) + n) % n;

  var anim = null;
  if (direction) {
    try {
      anim = cls("UIView");
      anim.beginAnimations_context_(null, null);
      anim.setAnimationDuration_(0.22);
    } catch (e) { anim = null; dlog("Không tạo được hiệu ứng: " + e); }
  }
  place(n);
  if (anim) { try { anim.commitAnimations(); } catch (_) {} }
  ui.label.setText_(list[index].label);
}

function cancelPendingOpen(reason) {
  if (openPending) {
    openTurn++;
    openPending = false;
    if (reason) dlog("Huỷ chờ mở menu (" + reason + ")");
  }
}

function close(reason) {
  var was = shown;
  cancelPendingOpen();
  shown = false; turn++; tapTurn++; lastPressAt = 0; slideAnchor = null; slideLocked = false;
  if (wheel) { try { wheel.removeFromSuperview(); } catch (_) {} }
  wheel = null; ui = null;
  if (was) dlog("Đóng menu (lý do=" + (reason || "?") + ")", true);
}

function arm() {
  var mine = ++turn;
  var wait = Number(pref("idleClose")) || 4.0;
  after(wait, function () {
    if (mine !== turn || !shown) return;
    close("hết giờ chờ " + wait + "s");
  });
}

function run() {
  var it = items()[index];
  dlog("CHẠY mục index=" + index + " tên=" + (it ? it.label : "none") + " app=" + (it && it.app ? it.app : "-"), true);
  close("chạy mục");
  if (!it) return;
  after(0.04, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.symbol === "flashlight.on.fill") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        var lv = Number(f.level()) > 0 ? 0 : 4;
        f.setLevel_(lv);
        dlog("Đèn pin -> level=" + lv, true);
      } else if (it.symbol === "camera.viewfinder") {
        after(0.25, function () { app.takeScreenshot(); dlog("Đã chụp màn hình", true); });
      } else if (it.symbol === "lock.fill") {
        app._simulateLockButtonPress();
        dlog("Đã khóa máy", true);
      }
    } catch (e) { dlog("LỖI chạy mục: " + e, true); }
  });
}

function openMenu(source, initPos) {
  cancelPendingOpen();
  if (shown) {
    dlog("openMenu bỏ qua (menu đang mở, nguồn=" + (source || "?") + ") -> gia hạn thời gian chờ");
    arm();
    return;
  }
  logBudget = 0;
  if (!build()) return;
  shown = true;
  openedAt = Date.now();
  lastPressAt = 0;
  slideAnchor = (initPos !== undefined && initPos !== null) ? initPos : null;
  slideLocked = false;
  draw(0);
  arm();
  dlog("MỞ menu (nguồn=" + (source || "?") + ") tổng=" + items().length + " mục, đang chọn=" + items()[index].label, true);
}

function scheduleOpenMenu(source, pos) {
  var now = Date.now();
  if (now - ranAt < 800) {
    dlog("Bỏ qua chạm vì vừa chạy app " + (now - ranAt) + "ms trước");
    return;
  }
  if (shown) {
    arm();
    return;
  }
  var hold = getOpenHold();
  if (hold <= 0.04) {
    openMenu("lightPress/" + source, pos);
    return;
  }
  if (openPending) return;
  openPending = true;
  var mine = ++openTurn;
  dlog("Đang giữ nhẹ để mở menu (cần " + hold.toFixed(2) + "s, nguồn=" + source + ")");
  after(hold, function () {
    if (mine !== openTurn || !openPending || !touchActive || !enabled || passThrough()) return;
    openPending = false;
    openMenu("lightHold/" + source + "(" + hold.toFixed(2) + "s)", touchBeganPos);
  });
}

function step(d, source) {
  if (!shown) { dlog("step(" + d + ") bỏ qua vì menu đang đóng"); return; }
  var list = items(), old = index;
  var next = index + d;
  if (noWrap()) next = Math.max(0, Math.min(list.length - 1, next));
  else next = ((next % list.length) + list.length) % list.length;
  if (next === old) {
    dlog("Chạm biên danh sách index=" + index + " (wrap=" + !noWrap() + ", nguồn=" + (source || "?") + ")");
    arm();
    return;
  }
  index = next;
  draw(d);
  arm();
  dlog("Chuyển mục " + old + "->" + index + " (" + list[index].label + ") dir=" + d + " nguồn=" + (source || "?"), true);
}

function onLightPress(source, pos) {
  var now = Date.now();
  if (now - lastLight < 180) return;
  lastLight = now;
  scheduleOpenMenu(source, pos);
}

function nextItem(source) {
  step(1, source || "tapNext");
}

function onHardPress(source) {
  var now = Date.now();
  if (downSerial > 0 && countedSerial === downSerial) {
    dlog("hardPress BỎ QUA (" + source + ") trùng cú bấm #" + downSerial);
    return;
  }
  if (now - lastAny < 120) {
    dlog("hardPress BỎ QUA (" + source + ") chống dội " + (now - lastAny) + "ms");
    return;
  }
  countedSerial = downSerial;
  lastAny = now;
  pressAt = now;
  cancelPendingOpen("hardPress");
  if (!shown) {
    dlog("hardPress khi menu đóng (" + source + ") -> mở menu", true);
    openMenu("hardPress/" + source, null);
    return;
  }
  if (now - openedAt < 400) {
    dlog("hardPress BỎ QUA (chính cú bấm vừa mở menu " + (now - openedAt) + "ms trước)");
    return;
  }
  if (lastPressAt && now - lastPressAt <= 850) {
    var gap = now - lastPressAt;
    lastPressAt = 0;
    tapTurn++;
    ranAt = now;
    slideAnchor = null;
    slideLocked = true;
    dlog("BẤM MẠNH LẦN 2 (" + source + ", cách lần 1=" + gap + "ms) -> CHẠY (không nhảy mục)!", true);
    run();
    return;
  }
  lastPressAt = now;
  arm();
  dlog("BẤM MẠNH LẦN 1 (" + source + ") -> chờ lần 2 trong 850ms", true);
  if (flag("tapNext", false)) {
    var mine = ++tapTurn;
    after(0.90, function () {
      if (mine !== tapTurn || !shown || lastPressAt === 0) return;
      lastPressAt = 0;
      nextItem("tapNext(1-lần)");
    });
  }
}

function passThrough() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}

function parseDynamicButton(rawObj) {
  var s = String(rawObj || "");
  var stageM = s.match(/stage\s*[:=]\s*(\d+)/i);
  var stage = stageM ? parseInt(stageM[1], 10) : -1;
  var phaseM = s.match(/phase\s*[:=]\s*([a-z]+)/i);
  var phase = phaseM ? phaseM[1].toLowerCase() : "";
  var touching = /isTouching\s*[:=]\s*(YES|1|true)/i.test(s);
  var pos = null, posSrc = "none";
  var posM = s.match(/position\s*[:=]\s*\{\s*([^,}]+)\s*,\s*([^}]+)\s*\}/i);
  if (posM) {
    var py = parseFloat(posM[2]);
    if (!isNaN(py)) { pos = py; posSrc = "pos"; }
  }
  if (pos === null) {
    var yM = s.match(/positionDelta\s*[:=]\s*\{\s*([^,}]+)\s*,\s*([^}]+)\s*\}/i);
    if (yM) {
      var dy = parseFloat(yM[2]);
      if (!isNaN(dy)) { pos = dy; posSrc = "delta"; }
    }
  }
  return { raw: s, stage: stage, phase: phase, touching: touching, pos: pos, posSrc: posSrc };
}

function handleSlideValue(pos, posSrc) {
  if (!shown || pos === null) return;
  var now = Date.now();
  if (now - lastArm > 500) { lastArm = now; arm(); }
  // Ngón tay hay trượt nhẹ lúc bấm: không đổi mục, chỉ đặt lại mốc
  if (now - pressAt < 250) { slideAnchor = pos; return; }
  var single = isSingleStepSlide();
  if (single && slideLocked) return;
  if (slideAnchor === null) {
    slideAnchor = pos;
    dlog("Đặt mốc vuốt anchor=" + pos.toFixed(3) + " (" + posSrc + ", kiểu=" + (single ? "1-mục" : "liên-tục") + ")");
    return;
  }
  var unit = getSlideUnit();
  var diff = pos - slideAnchor;
  if (now - lastPosLog > 250) {
    lastPosLog = now;
    dlog("Vuốt " + posSrc + "=" + pos.toFixed(3) + " anchor=" + slideAnchor.toFixed(3) + " diff=" + diff.toFixed(3) + " unit=" + unit.toFixed(2) + " single=" + single);
  }
  // Kéo êm hơn: ngưỡng mặc định 0.12 và cooldown 220ms
  if (Math.abs(diff) < unit || now - lastSlide < 220) return;
  // Đảo chiều tự nhiên: kéo xuống = lên, kéo lên = xuống
  var dir = diff > 0 ? -1 : 1;
  lastSlide = now;
  if (single) {
    slideLocked = true;
    slideAnchor = pos;
  } else {
    slideAnchor = pos; // neo lại tại vị trí hiện tại để kéo từ từ, không giật nhiều mục
  }
  if (flag("reverse", false)) dir = -dir;
  step(dir, single ? "vuốt(1-mục)" : "vuốt(liên-tục)");
}

function onDynamicEvent(event) {
  var s = String(event);
  var m = s.match(/dynamicButtonForDispatch:\s*(<[^>]*>[^>]*>|[^\n]*)/);
  var info = parseDynamicButton(m ? m[1] : s);
  dlog("sendEvent(16) stage=" + info.stage + " phase=" + info.phase + " touch=" + info.touching + " " + info.posSrc + "=" + (info.pos === null ? "null" : info.pos.toFixed(3)) + " shown=" + shown);
  if (info.stage !== 1 && info.stage !== 2) return;
  if (info.phase === "began") {
    touchActive = true;
    touchBeganPos = info.pos;
    onLightPress("sendEvent", info.pos);
    slideAnchor = info.pos;
    slideLocked = false;
  } else if (info.phase === "changed" || info.phase === "stationary") {
    touchActive = true;
    if (info.pos !== null) touchBeganPos = info.pos;
    handleSlideValue(info.pos, info.posSrc);
  } else {
    touchActive = false;
    touchBeganPos = null;
    cancelPendingOpen("thả tay trước khi đủ thời gian");
    dlog("Kết thúc chạm stage=" + info.stage + " phase=" + info.phase + " -> xoá mốc vuốt");
    slideAnchor = null;
    slideLocked = false;
  }
}

var win = hook("UIWindow", "sendEvent:", function (self, orig, event) {
  orig();
  try {
    if (Number(event.type()) !== 16) return;
    if (passThrough() || !useLightControl()) return;
    onDynamicEvent(event);
  } catch (e) { dlog("LỖI sendEvent: " + e, true); }
});

hook(RECOG, "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (passThrough() || !useLightControl()) return answer;
  var info = parseDynamicButton(button);
  dlog("shouldReceive stage=" + info.stage + " phase=" + info.phase + " touch=" + info.touching + " -> " + answer);
  if (info.stage === 1 || info.stage === 2) {
    if (info.phase === "began") {
      touchActive = true;
      onLightPress("shouldReceive", info.pos);
    } else if (info.phase === "ended" || info.phase === "cancelled") {
      touchActive = false;
      cancelPendingOpen("shouldReceive/" + info.phase);
    }
  }
  return answer;
});

hook(HW, "_reevaluateButtonScanState", function (self, orig) {
  hwBtn = self;
  orig();
  ensureActiveScan("_reevaluateButtonScanState");
});
hook(HW, "physicalButtonSceneOverridesDidChange:", function (self, orig, arg) {
  hwBtn = self;
  orig();
  ensureActiveScan("sceneOverridesDidChange");
});
hook(HW, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", function (self, orig, ts, isAcc) {
  hwBtn = self;
  downSerial++;
  pressAt = Date.now();
  if (!passThrough()) dlog("hwDown #" + downSerial + " ts=" + ts + " isAcc=" + isAcc + " shown=" + shown, true);
  orig();
  ensureActiveScan("hwDown");
});
hook(HW, "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", function (self, orig, ts, downTs, isAcc) {
  if (!passThrough()) dlog("hwUp #" + downSerial + " dt=" + (Number(ts) - Number(downTs)), true);
  orig();
});

var a = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig, gesture, at, duration) {
  if (passThrough()) { dlog("activateForGesture passThrough (khóa/tắt)"); orig(); return; }
  dlog("CHẶN activateForGesture gesture=" + gesture + " duration=" + duration + " mode=" + (useLightControl() ? "light" : "vol"), true);
  if (useLightControl()) onHardPress("activate");
  else onHardPress("activate-volmode");
  return null;
});
hook(ACT, "prepareForGesture:forAppBundleID:atMachAbsoluteTime:suppressionOptions:", function (self, orig, gesture, bid) {
  if (passThrough()) { orig(); return; }
  dlog("CHẶN prepareForGesture gesture=" + gesture + " bid=" + String(bid || ""));
  return null;
});
var b = hook(ACT, "_launchCaptureApp", function (self, orig) {
  if (passThrough()) { orig(); return; }
  dlog("CHẶN _launchCaptureApp", true);
  return null;
});

function onVolume(d) {
  return function (self, orig) {
    if (!enabled || !shown) { orig(); return; }
    dlog("Nút Âm lượng " + (d < 0 ? "TĂNG" : "GIẢM") + " -> chọn mục", true);
    step(d, "volume");
    return null;
  };
}
var up = hook("SBVolumeControl", "increaseVolume", onVolume(-1));
var down = hook("SBVolumeControl", "decreaseVolume", onVolume(1));
volume = !!(up && down);

dlog("3.7.0 sẵn sàng | openHold=" + getOpenHold().toFixed(2) + "s slideMode=" + String(pref("slideMode") || "Kéo liên tục") + " slideStep=" + Math.round(getSlideUnit() * 100) + " tapNext=" + flag("tapNext", false) + " wrap=" + !noWrap() + " window=" + !!win + " activate=" + !!a + " launch=" + !!b + " volume=" + volume, true);
after(1.5, function () { ensureActiveScan("startup"); });
onPrefs(function () {
  logBudget = 0;
  dlog("Đổi cài đặt: openHold=" + getOpenHold().toFixed(2) + "s mode=" + String(pref("mode")) + " slideMode=" + String(pref("slideMode") || "Kéo liên tục") + " slideStep=" + Math.round(getSlideUnit() * 100) + " tapNext=" + flag("tapNext", false) + " wrap=" + !noWrap(), true);
  close("đổi cài đặt");
  ensureActiveScan("onPrefs");
});
onSwitch(function (s) {
  enabled = !!s;
  dlog("Công tắc: " + (enabled ? "BẬT" : "TẮT"), true);
  if (!enabled) { close("tắt tweak"); releaseScanAssertion("tắt tweak"); }
  else ensureActiveScan("bật tweak");
});
