// AutoUnlockX 2.1.0 (Safe) - Tự động mở khóa khi Face ID xác thực xong.
// Gỡ poll every(0.45) và các hook có nguy cơ gây crash/đệ quy trên SpringBoard iOS 27.
var enabled = true;
var lastUnlock = 0;
var pending = false;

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
  if (isNaN(n) || n < 0) return 0.1;
  return Math.min(0.8, n);
}

function lsm() {
  try { return cls("SBLockScreenManager").sharedInstance(); } catch (_) { return null; }
}
function isUILocked() {
  try {
    var m = lsm();
    return !!(m && m.isUILocked());
  } catch (_) { return false; }
}
function hasNotifications() {
  try {
    var cells = views("NCNotificationShortLookView") || [];
    return cells.length > 0;
  } catch (_) { return false; }
}

function performUnlock(reason) {
  if (!enabled || !isUILocked()) return;
  var now = Date.now();
  if (now - lastUnlock < 1200) return;
  if (flag("keepOnNotif", false) && hasNotifications()) {
    ulog("Bỏ qua (" + reason + "): đang có thông báo");
    return;
  }
  lastUnlock = now;
  var m = lsm();
  if (!m) { ulog("Không có SBLockScreenManager"); return; }

  try {
    if (m.respondsToSelector_("unlockUIFromSource:withOptions:")) {
      m.unlockUIFromSource_withOptions_(12, null);
      ulog("Gọi unlockUIFromSource(12) từ " + reason);
      return;
    }
    if (m.respondsToSelector_("coverSheetViewController")) {
      var cs = m.coverSheetViewController();
      if (cs && cs.respondsToSelector_("dismissAnimated:")) {
        cs.dismissAnimated_(true);
        ulog("Gọi coverSheet dismiss từ " + reason);
      }
    }
  } catch (e) {
    ulog("Lỗi mở khóa (" + reason + "): " + e);
  }
}

function scheduleUnlock(reason) {
  if (!enabled || pending || !isUILocked()) return;
  pending = true;
  after(getDelay(), function () {
    pending = false;
    performUnlock(reason);
  });
}

function onBioEvent(ev, src) {
  var e = Number(ev);
  if (isNaN(e)) return;
  if (isUILocked()) ulog("event=" + e + " src=" + src);
  // 3 = MatchSuccess (iOS 15-27), 4 = Match/Passcode trên 1 số bản, 6 = BioUnlocked
  if (e === 3 || e === 4 || e === 6) scheduleUnlock(src + ".ev" + e);
}

var diag = [];
function tryHook(cname, sel, fn) {
  try {
    if (!cls(cname)) return false;
    var ok = hook(cname, sel, fn);
    diag.push(cname + "." + sel + "=" + !!ok);
    return !!ok;
  } catch (e) {
    diag.push(cname + "." + sel + "=ERR");
    return false;
  }
}

tryHook("SBUIBiometricResource", "biometricEventMonitor:handleBiometricEvent:", function (self, orig, mon, ev) {
  orig();
  onBioEvent(ev, "BioResource");
});
tryHook("SBUIBiometricResource", "_setAuthenticated:", function (self, orig, auth) {
  orig();
  if (Number(auth) === 1 && isUILocked()) {
    ulog("_setAuthenticated=1");
    scheduleUnlock("BioResource._setAuth");
  }
});
tryHook("SBDashBoardBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
  orig();
  onBioEvent(ev, "DBBioUnlock");
});
tryHook("CSCoverSheetBiometricUnlockController", "handleBiometricEvent:", function (self, orig, ev) {
  orig();
  onBioEvent(ev, "CSBioUnlock");
});
tryHook("SBFUserAuthenticationController", "_noteFinishedWithAuthenticationState:forKeybagState:", function (self, orig) {
  orig();
  try {
    if (Number(self.isAuthenticated()) === 1 && isUILocked()) {
      ulog("AuthCtrl finished authenticated=1");
      scheduleUnlock("AuthCtrl");
    }
  } catch (_) {}
});

ulog("2.1.0 sẵn sàng | delay=" + getDelay().toFixed(2) + "s | " + diag.join(", "));
onPrefs(function () {
  ulog("Cập nhật: delay=" + getDelay().toFixed(2) + "s keepOnNotif=" + flag("keepOnNotif", false));
});
onSwitch(function (s) {
  enabled = !!s;
  ulog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
});
