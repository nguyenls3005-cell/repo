// AutoUnlock 1.0.0 - Tự động mở khóa màn hình khi Face ID xác thực thành công.
var enabled = true;
var lastUnlock = 0;
var pending = false;

function ulog(msg) { log("[AutoUnlock] " + msg); }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function getDelay() {
  var n = Number(pref("delay"));
  if (isNaN(n) || n < 0) return 0.05;
  return Math.min(0.8, n);
}

function isLocked() {
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}

function hasNotifications() {
  try {
    var list = views("NCNotificationStructuredListViewController") || [];
    if (list.length > 0) return true;
    var cells = views("NCNotificationShortLookView") || [];
    return cells.length > 0;
  } catch (_) { return false; }
}

function doUnlock(reason) {
  if (!enabled || !isLocked()) return;
  var now = Date.now();
  if (now - lastUnlock < 1200) return;
  if (flag("keepOnNotif", false) && hasNotifications()) {
    ulog("Bỏ qua mở khóa (" + reason + ") vì đang có thông báo");
    return;
  }
  lastUnlock = now;
  try {
    var lsm = cls("SBLockScreenManager").sharedInstance();
    if (lsm.respondsToSelector_("unlockUIFromSource:withOptions:")) {
      lsm.unlockUIFromSource_withOptions_(12, null);
      ulog("Đã tự mở khóa qua SBLockScreenManager (" + reason + ")");
      return;
    }
    if (lsm.respondsToSelector_("attemptUnlockWithPasscode:finishUIUnlock:completion:")) {
      // Fallback không cần passcode nếu đã pass biometric
    }
    var dash = lsm.coverSheetViewController();
    if (dash && dash.respondsToSelector_("dismissAnimated:")) {
      dash.dismissAnimated_(true);
      ulog("Đã tự đóng CoverSheet (" + reason + ")");
    }
  } catch (e) {
    ulog("LỖI mở khóa (" + reason + "): " + e);
  }
}

function scheduleUnlock(reason) {
  if (!enabled || pending || !isLocked()) return;
  pending = true;
  var d = getDelay();
  after(d, function () {
    pending = false;
    doUnlock(reason);
  });
}

// Theo dõi các class xác thực Face ID phổ biến trên SpringBoard
var hooked = 0;

if (cls("SBUIBiometricResource")) {
  ["biometricEventMonitor:handleBiometricEvent:", "_setAuthenticated:"].forEach(function (sel) {
    try {
      var ok = hook("SBUIBiometricResource", sel, function (self, orig, a1, a2) {
        orig();
        if (sel === "_setAuthenticated:" && Number(a1) === 1) scheduleUnlock("SBUIBiometricResource._setAuthenticated");
        else if (Number(a2) === 4) scheduleUnlock("SBUIBiometricResource.event4");
      });
      if (ok) hooked++;
    } catch (_) {}
  });
}

if (cls("SBDashBoardBiometricUnlockController")) {
  try {
    var ok2 = hook("SBDashBoardBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
      orig();
      if (Number(ev) === 4) scheduleUnlock("BiometricUnlockController.event4");
    });
    if (ok2) hooked++;
  } catch (_) {}
}

if (cls("CSCoverSheetBiometricUnlockController")) {
  try {
    var ok3 = hook("CSCoverSheetBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
      orig();
      if (Number(ev) === 4) scheduleUnlock("CSBiometricUnlockController.event4");
    });
    if (ok3) hooked++;
  } catch (_) {}
}

if (cls("SBFUserAuthenticationController")) {
  try {
    var ok4 = hook("SBFUserAuthenticationController", "_noteFinishedWithAuthenticationState:forKeybagState:", function (self, orig) {
      orig();
      try {
        if (self.isAuthenticated()) scheduleUnlock("SBFUserAuthenticationController.isAuthenticated");
      } catch (_) {}
    });
    if (ok4) hooked++;
  } catch (_) {}
}

if (cls("SBLockScreenManager")) {
  try {
    var ok5 = hook("SBLockScreenManager", "biometricUnlockBehavior:requestsUnlock:withFeedback:", function (self, orig, b, req) {
      var res = orig();
      if (isLocked()) scheduleUnlock("biometricUnlockBehavior");
      return res;
    });
    if (ok5) hooked++;
  } catch (_) {}
}

ulog("1.0.0 sẵn sàng | số hook=" + hooked + " delay=" + getDelay().toFixed(2) + "s keepOnNotif=" + flag("keepOnNotif", false));
onPrefs(function () {
  ulog("Đổi cài đặt: delay=" + getDelay().toFixed(2) + "s keepOnNotif=" + flag("keepOnNotif", false));
});
onSwitch(function (s) {
  enabled = !!s;
  ulog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
});
