// AutoUnlock for jinsb Sources (iOS 27.0 - 27.2.1)
var enabled = true;
var pending = false;

function isLocked() {
  try {
    var lsm = cls("SBLockScreenManager");
    if (!lsm) return false;
    var mgr = lsm.sharedInstance();
    return mgr ? !!mgr.isUILocked() : false;
  } catch (_) {
    return false;
  }
}

function hasNotifications() {
  if (!pref("stayIfNotifications")) return false;
  try {
    var lsm = cls("SBLockScreenManager").sharedInstance();
    var cs = lsm && lsm.coverSheetViewController ? lsm.coverSheetViewController() : null;
    if (cs && cs.hasContent) return !!cs.hasContent();
  } catch (_) {}
  return false;
}

function performUnlock() {
  try {
    var lsm = cls("SBLockScreenManager").sharedInstance();
    if (!lsm) return;
    if (lsm.call) {
      try {
        lsm.call("_finishUIUnlockFromSource:withOptions:", 12, null);
        log("[AutoUnlock] unlocked (_finishUIUnlockFromSource:)");
        return;
      } catch (_) {}
      try {
        lsm.call("unlockUIFromSource:withOptions:", 12, null);
        log("[AutoUnlock] unlocked (unlockUIFromSource:)");
        return;
      } catch (_) {}
    }
    var csMgrCls = cls("SBCoverSheetPresentationManager");
    if (csMgrCls) {
      var csMgr = csMgrCls.sharedInstance();
      if (csMgr) {
        csMgr.setCoverSheetPresented_animated_withCompletion_(false, true, null);
        log("[AutoUnlock] dismissed CoverSheet");
      }
    }
  } catch (e) {
    log("[AutoUnlock] unlock error: " + e);
  }
}

function scheduleUnlock() {
  if (!enabled || pending || !isLocked() || hasNotifications()) return;
  pending = true;
  var delay = Number(pref("unlockDelay"));
  if (isNaN(delay) || delay < 0) delay = 0.15;
  after(delay, function () {
    pending = false;
    if (enabled && isLocked()) performUnlock();
  });
}

hook("SBDashBoardBiometricUnlockController", "setAuthenticated:", function (self, orig, auth) {
  var r = orig(self, auth);
  if (auth) scheduleUnlock();
  return r;
});

hook("CSBiometricUnlockController", "setAuthenticated:", function (self, orig, auth) {
  var r = orig(self, auth);
  if (auth) scheduleUnlock();
  return r;
});

hook("SBLockScreenManager", "biometricEventMonitor:handleBiometricEvent:", function (self, orig, monitor, event) {
  var r = orig(self, monitor, event);
  if (event === 4) scheduleUnlock(); // BiometricMatchSucceeded
  return r;
});

onSwitch(function (on) {
  enabled = !!on;
  log("[AutoUnlock] " + (enabled ? "enabled" : "disabled"));
});
log("[AutoUnlock] ready");
