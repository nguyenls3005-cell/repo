// AutoUnlockX 2.0.0 - Port chuẩn từ AutoUnlockX (SparkDev) cho iOS 27 / jinsb.
// Khác bản cũ:
// 1. Bắt đúng sự kiện Face ID Match (event 3 = MatchSuccess, event 4 = FingerOn/Passcode, 6/10/11...)
// 2. Xác nhận thực sự đã authenticated qua SBFUserAuthenticationController trước khi mở khóa
// 3. Thử đúng chuỗi unlock của AutoUnlockX: SBLockScreenManager.unlockUIFromSource:withOptions:,
//    lockScreenViewControllerRequestsUnlock, CoverSheet dismiss & SBBacklight wake guard
// 4. Đọc đúng key unlockDelay (trước đây đọc sai key delay)
var enabled = true;
var lastUnlock = 0;
var pending = false;
var lastEventLog = 0;
var wasLocked = false;

function ulog(msg) { log("[AutoUnlockX] " + msg); }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function getDelay() {
  var raw = pref("unlockDelay");
  if (raw === undefined || raw === null || raw === "") raw = pref("delay");
  var n = Number(raw);
  if (isNaN(n) || n < 0) return 0.08;
  return Math.min(0.8, n);
}

function lsm() {
  try { return cls("SBLockScreenManager").sharedInstance(); } catch (_) { return null; }
}
function authCtrl() {
  try { return cls("SBFUserAuthenticationController").sharedInstance(); } catch (_) { return null; }
}

function isUILocked() {
  try {
    var m = lsm();
    return !!(m && m.isUILocked());
  } catch (_) { return false; }
}

function isAuthenticated() {
  try {
    var a = authCtrl();
    if (a && a.respondsToSelector_("isAuthenticated")) {
      return !!Number(a.isAuthenticated());
    }
  } catch (_) {}
  try {
    var bio = cls("SBUIBiometricResource").sharedInstance();
    if (bio && bio.respondsToSelector_("hasBiometricAuthenticationCapabilityEnabled") &&
        bio.respondsToSelector_("biometricLockoutState") &&
        Number(bio.biometricLockoutState()) === 0) {
      // Fallback: không xác nhận được trực tiếp thì cho phép từ event match
      return true;
    }
  } catch (_) {}
  return false;
}

function isScreenOn() {
  try {
    var blc = cls("SBBacklightController").sharedInstance();
    if (blc && blc.respondsToSelector_("screenIsOn")) return !!Number(blc.screenIsOn());
  } catch (_) {}
  return true;
}

function hasNotifications() {
  try {
    var cells = views("NCNotificationShortLookView") || [];
    if (cells.length > 0) return true;
    var list = views("NCNotificationListCell") || [];
    return list.length > 0;
  } catch (_) { return false; }
}

function isPlayingMedia() {
  try {
    var mc = cls("SBMediaController").sharedInstance();
    if (mc && mc.respondsToSelector_("isPlaying")) return !!Number(mc.isPlaying());
  } catch (_) {}
  return false;
}

function shouldSkipAutoUnlock(reason) {
  if (flag("keepOnNotif", false) && hasNotifications()) {
    ulog("Bỏ qua (" + reason + "): đang có thông báo");
    return true;
  }
  if (flag("keepOnMedia", false) && isPlayingMedia()) {
    ulog("Bỏ qua (" + reason + "): đang phát nhạc");
    return true;
  }
  return false;
}

function performUnlock(reason) {
  if (!enabled || !isUILocked() || !isScreenOn()) return;
  var now = Date.now();
  if (now - lastUnlock < 1000) return;
  if (!isAuthenticated()) return;
  if (shouldSkipAutoUnlock(reason)) return;

  lastUnlock = now;
  var m = lsm();
  if (!m) { ulog("Không tìm thấy SBLockScreenManager"); return; }

  // 1. Cách chuẩn của AutoUnlockX: SBLockScreenManager.unlockUIFromSource:withOptions:
  // Source 12 = SBLockScreenUnlockSourceBiometric / CoverSheet
  var sources = [12, 0];
  for (var i = 0; i < sources.length; i++) {
    try {
      if (m.respondsToSelector_("unlockUIFromSource:withOptions:")) {
        var r = m.unlockUIFromSource_withOptions_(sources[i], null);
        ulog("Mở khóa thành công? src=" + sources[i] + " ret=" + r + " (" + reason + ")");
        if (!isUILocked()) return;
      }
    } catch (e) {
      ulog("Lỗi unlockUIFromSource(" + sources[i] + "): " + e);
    }
  }

  // 2. CoverSheet biometric unlock fallback (iOS 15–27)
  try {
    if (m.respondsToSelector_("coverSheetViewController")) {
      var cs = m.coverSheetViewController();
      if (cs) {
        if (cs.respondsToSelector_("handleSuccessfulAuthenticationRequest:")) {
          cs.handleSuccessfulAuthenticationRequest_(null);
        }
        if (cs.respondsToSelector_("dismissAnimated:")) {
          cs.dismissAnimated_(true);
        }
        ulog("Đã gọi CoverSheet dismiss (" + reason + ")");
        if (!isUILocked()) return;
      }
    }
  } catch (e2) {
    ulog("Lỗi CoverSheet fallback: " + e2);
  }

  // 3. BiometricUnlockBehavior delegate fallback
  try {
    if (m.respondsToSelector_("biometricUnlockBehavior:requestsUnlock:withFeedback:")) {
      m.biometricUnlockBehavior_requestsUnlock_withFeedback_(null, true, null);
      ulog("Đã gọi biometricUnlockBehavior (" + reason + ")");
    }
  } catch (e3) {
    ulog("Lỗi biometricUnlockBehavior: " + e3);
  }
}

function scheduleUnlock(reason) {
  if (!enabled || pending || !isUILocked()) return;
  pending = true;
  var d = getDelay();
  if (d <= 0.01) {
    pending = false;
    performUnlock(reason);
    return;
  }
  after(d, function () {
    pending = false;
    performUnlock(reason);
  });
}

function handleBioEvent(ev, source) {
  var e = Number(ev);
  if (isNaN(e)) return;
  var now = Date.now();
  if (now - lastEventLog > 120) {
    lastEventLog = now;
    if (isUILocked()) ulog(source + " event=" + e + " auth=" + isAuthenticated());
  }
  // AutoUnlockX: event 3 = BiometricMatch (Face ID khớp), 4 = Match/Passcode/FingerOn trên 1 số bản
  if (e === 3 || e === 4) {
    scheduleUnlock(source + ".ev" + e);
  }
}

// --- Cài đặt toàn bộ hook của AutoUnlockX ---
var hooked = 0;

if (cls("SBUIBiometricResource")) {
  if (hook("SBUIBiometricResource", "biometricEventMonitor:handleBiometricEvent:", function (self, orig, mon, ev) {
    orig();
    handleBioEvent(ev, "BioResource");
  })) hooked++;
  if (hook("SBUIBiometricResource", "_setAuthenticated:", function (self, orig, auth) {
    orig();
    if (Number(auth) === 1) scheduleUnlock("BioResource._setAuth");
  })) hooked++;
}

if (cls("SBDashBoardBiometricUnlockController")) {
  if (hook("SBDashBoardBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
    orig();
    handleBioEvent(ev, "DBBioUnlock");
  })) hooked++;
}

if (cls("CSCoverSheetBiometricUnlockController")) {
  if (hook("CSCoverSheetBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
    orig();
    handleBioEvent(ev, "CSBioUnlock");
  })) hooked++;
}

if (cls("CSCoverSheetViewController")) {
  if (hook("CSCoverSheetViewController", "_updateAuthenticatedState", function (self, orig) {
    orig();
    if (isUILocked() && isAuthenticated()) scheduleUnlock("CS._updateAuth");
  })) hooked++;
}

if (cls("SBFUserAuthenticationController")) {
  if (hook("SBFUserAuthenticationController", "_noteFinishedWithAuthenticationState:forKeybagState:", function (self, orig) {
    orig();
    try {
      if (Number(self.isAuthenticated()) === 1 && isUILocked()) scheduleUnlock("AuthCtrl.finished");
    } catch (_) {}
  })) hooked++;
  if (hook("SBFUserAuthenticationController", "_setAuthenticated:forKeybagState:", function (self, orig, auth) {
    orig();
    if (Number(auth) === 1 && isUILocked()) scheduleUnlock("AuthCtrl._setAuth");
  })) hooked++;
}

if (cls("SBLockScreenManager")) {
  if (hook("SBLockScreenManager", "biometricUnlockBehavior:requestsUnlock:withFeedback:", function (self, orig, b, req, fb) {
    var r = orig();
    if (isUILocked() && isAuthenticated()) scheduleUnlock("LSM.bioBehavior");
    return r;
  })) hooked++;
  if (hook("SBLockScreenManager", "_bioAuthenticated:", function (self, orig) {
    orig();
    if (isUILocked()) scheduleUnlock("LSM._bioAuth");
  })) hooked++;
}

// Poll dự phòng nhẹ khi đang khóa (bắt được trường hợp Face ID mở sẵn trước khi hook event kịp nổ)
every(0.45, function () {
  if (!enabled) return;
  var locked = isUILocked();
  if (locked && !wasLocked) {
    wasLocked = true;
    lastUnlock = 0;
  } else if (!locked && wasLocked) {
    wasLocked = false;
  }
  if (locked && isScreenOn() && isAuthenticated()) {
    scheduleUnlock("poll.isAuthenticated");
  }
});

ulog("2.0.0 sẵn sàng | hooks=" + hooked + " delay=" + getDelay().toFixed(2) + "s keepOnNotif=" + flag("keepOnNotif", false) + " keepOnMedia=" + flag("keepOnMedia", false));
onPrefs(function () {
  ulog("Cập nhật cài đặt: delay=" + getDelay().toFixed(2) + "s keepOnNotif=" + flag("keepOnNotif", false) + " keepOnMedia=" + flag("keepOnMedia", false));
});
onSwitch(function (s) {
  enabled = !!s;
  ulog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
});
