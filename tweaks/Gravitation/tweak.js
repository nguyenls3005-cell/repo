// Gravitation 1.1.0 - SpringBoard port of KritantaDev/Gravitation for jinsb
// Uses native UIKit Dynamics (60/120Hz) + pull-mode CoreMotion (NO ObjC blocks needed!):
// - startDeviceMotionUpdates() -> gravity() + userAcceleration()
// - fallback: startAccelerometerUpdates() -> acceleration() with low-pass filter
var enabled = true;
var dropped = false;
var sessions = {}; // listPtr -> { listView, animator, gravity, items }
var motionMgr = null;
var motionMode = "none"; // "dm" | "accel" | "none"
var stopTimer = null;
var lastShakeMs = 0;
var lastGx = 999;
var lastGy = 999;
var lpX = 0, lpY = -1, lpZ = 0; // low-pass gravity estimate for accel fallback

function ptr(o) {
  try {
    var m = String(o).match(/0x[0-9a-fA-F]+/);
    return m ? m[0] : "";
  } catch (_) { return ""; }
}

function getManualVector() {
  var dir = String(pref("direction") || "Xuống (Down)");
  var mag = Number(pref("magnitude"));
  if (isNaN(mag) || mag < 0.2) mag = 1.1;
  if (dir === "Lên (Up)") return [0.0, -mag];
  if (dir === "Trái (Left)") return [-mag, 0.0];
  if (dir === "Phải (Right)") return [mag, 0.0];
  if (dir === "Không trọng lực (Zero-G)") return [0.0, 0.0];
  return [0.0, mag];
}

function isDockListView(v) {
  try {
    return String(v).indexOf("Dock") !== -1;
  } catch (_) { return false; }
}

function isIconView(v, iconCls) {
  if (!v) return false;
  try {
    if (iconCls && v.isKindOfClass_ && v.isKindOfClass_(iconCls)) return true;
    return String(v).indexOf("SBIconView") !== -1;
  } catch (_) { return false; }
}

function stopPhysics() {
  for (var k in sessions) {
    var s = sessions[k];
    try {
      if (s.animator) s.animator.removeAllBehaviors();
    } catch (_) {}
    if (s.items) {
      for (var i = 0; i < s.items.length; i++) {
        var rec = s.items[i];
        try {
          rec.v.setTransform_([1, 0, 0, 1, 0, 0]);
          if (rec.center) rec.v.setCenter_(rec.center);
        } catch (_) {}
      }
    }
    try {
      if (s.listView && s.listView.setNeedsLayout) s.listView.setNeedsLayout();
      if (s.listView && s.listView.layoutIfNeeded) s.listView.layoutIfNeeded();
    } catch (_) {}
  }
  sessions = {};
  lastGx = 999;
  lastGy = 999;
}

function startListView(listView, initVec) {
  if (!listView) return;
  var k = ptr(listView);
  if (!k || sessions[k]) return;
  if (!pref("includeDock") && isDockListView(listView)) return;

  try {
    if (!listView.window || !listView.window()) return;
    if (listView.isHidden && listView.isHidden()) return;
    var a = Number(listView.alpha ? listView.alpha() : 1);
    if (a < 0.05) return;
  } catch (_) { return; }

  var AnimatorCls = cls("UIDynamicAnimator");
  var GravityCls = cls("UIGravityBehavior");
  var CollisionCls = cls("UICollisionBehavior");
  var ItemBehaviorCls = cls("UIDynamicItemBehavior");
  var IconCls = cls("SBIconView");
  if (!AnimatorCls || !GravityCls || !CollisionCls) return;

  var subs = null;
  try { subs = listView.subviews(); } catch (_) { return; }
  if (!subs || subs.length === 0) return;

  var items = [];
  var itemObjs = [];
  for (var i = 0; i < subs.length; i++) {
    var sv = subs[i];
    if (!isIconView(sv, IconCls)) continue;
    try {
      if (sv.isHidden && sv.isHidden()) continue;
      var c = sv.center ? sv.center() : null;
      items.push({ v: sv, center: c });
      itemObjs.push(sv);
    } catch (_) {}
  }
  if (itemObjs.length < 2) return;

  try {
    var animator = AnimatorCls.alloc().initWithReferenceView_(listView);
    if (!animator) return;

    var gravity = GravityCls.alloc().initWithItems_(itemObjs);
    gravity.setGravityDirection_(initVec || getManualVector());
    animator.addBehavior_(gravity);

    var collision = CollisionCls.alloc().initWithItems_(itemObjs);
    collision.setTranslatesReferenceBoundsIntoBoundary_(true);
    animator.addBehavior_(collision);

    if (ItemBehaviorCls) {
      var itemBeh = ItemBehaviorCls.alloc().initWithItems_(itemObjs);
      var elast = Number(pref("elasticity"));
      if (isNaN(elast)) elast = 0.45;
      itemBeh.setElasticity_(Math.max(0.0, Math.min(0.95, elast)));
      itemBeh.setFriction_(0.15);
      itemBeh.setAllowsRotation_(!!pref("allowRotation"));
      animator.addBehavior_(itemBeh);
    }

    sessions[k] = {
      listView: listView,
      animator: animator,
      gravity: gravity,
      items: items
    };
  } catch (e) {
    try { log("Gravitation start error: " + e); } catch (_) {}
  }
}

function applyGravityVector(gx, gy) {
  if (Math.abs(gx - lastGx) < 0.03 && Math.abs(gy - lastGy) < 0.03) return;
  lastGx = gx;
  lastGy = gy;
  for (var k in sessions) {
    var s = sessions[k];
    try {
      if (s && s.gravity) s.gravity.setGravityDirection_([gx, gy]);
    } catch (_) {}
  }
}

function startPhysics(initVec) {
  stopPhysics();
  dropped = true;
  var lists = null;
  try { lists = views("SBIconListView") || []; } catch (_) { return; }
  var vec = initVec || getManualVector();
  for (var i = 0; i < lists.length; i++) {
    startListView(lists[i], vec);
  }
  if (vec && vec.length === 2) {
    lastGx = vec[0];
    lastGy = vec[1];
  }
}

function stopMotion() {
  if (stopTimer) {
    try { stopTimer(); } catch (_) {}
    stopTimer = null;
  }
  if (motionMgr) {
    try {
      if (motionMode === "dm") motionMgr.stopDeviceMotionUpdates();
      else if (motionMode === "accel") motionMgr.stopAccelerometerUpdates();
    } catch (_) {}
  }
  motionMode = "none";
}

function startMotion() {
  stopMotion();
  var needGyro = !!pref("gyroEnabled");
  var needShake = !!pref("shakeToToggle");
  if (!enabled || (!needGyro && !needShake)) return;

  var CMM = cls("CMMotionManager");
  if (!CMM) {
    log("Gravitation: CMMotionManager not available in SpringBoard");
    return;
  }
  try {
    if (!motionMgr) motionMgr = CMM.alloc().init();
    if (!motionMgr) return;

    if (motionMgr.isDeviceMotionAvailable && motionMgr.isDeviceMotionAvailable()) {
      motionMgr.setDeviceMotionUpdateInterval_(0.05);
      motionMgr.startDeviceMotionUpdates();
      motionMode = "dm";
      log("Gravitation: using pull-mode DeviceMotion (gyro + shake)");
    } else if (motionMgr.isAccelerometerAvailable && motionMgr.isAccelerometerAvailable()) {
      motionMgr.setAccelerometerUpdateInterval_(0.05);
      motionMgr.startAccelerometerUpdates();
      motionMode = "accel";
      log("Gravitation: using pull-mode Accelerometer fallback");
    } else {
      log("Gravitation: no motion sensor available");
      return;
    }
  } catch (e) {
    log("Gravitation motion error: " + e);
    return;
  }

  stopTimer = every(0.08, function () {
    if (!enabled || !motionMgr) return;
    var ax = 0, ay = -1, az = 0;
    var shakeMag = 0;

    try {
      if (motionMode === "dm") {
        var dm = motionMgr.deviceMotion();
        if (!dm) return;
        var g = dm.gravity();
        var ua = dm.userAcceleration();
        if (g && g.length >= 3) {
          ax = g[0];
          ay = g[1];
          az = g[2];
        }
        if (ua && ua.length >= 3) {
          shakeMag = Math.sqrt(ua[0] * ua[0] + ua[1] * ua[1] + ua[2] * ua[2]);
        }
      } else if (motionMode === "accel") {
        var ad = motionMgr.accelerometerData();
        if (!ad) return;
        var acc = ad.acceleration();
        if (!acc || acc.length < 3) return;
        // Low-pass filter separates gravity from shake
        lpX = lpX * 0.8 + acc[0] * 0.2;
        lpY = lpY * 0.8 + acc[1] * 0.2;
        lpZ = lpZ * 0.8 + acc[2] * 0.2;
        ax = lpX;
        ay = lpY;
        az = lpZ;
        var hx = acc[0] - lpX;
        var hy = acc[1] - lpY;
        var hz = acc[2] - lpZ;
        shakeMag = Math.sqrt(hx * hx + hy * hy + hz * hz);
      }
    } catch (_) { return; }

    var mag = Number(pref("magnitude"));
    if (isNaN(mag) || mag < 0.2) mag = 1.1;

    // UIKit coordinates: +x = right (same as CoreMotion), +y = down (opposite of CoreMotion)
    var gx = ax * mag;
    var gy = -ay * mag;

    // 1. Shake detection (toggle drop / restore with 0.85s cooldown)
    if (pref("shakeToToggle")) {
      var thresh = Number(pref("shakeSensitivity"));
      if (isNaN(thresh) || thresh < 0.4) thresh = 1.15;
      var now = Date.now();
      if (shakeMag > thresh && (now - lastShakeMs) > 850) {
        lastShakeMs = now;
        if (dropped) {
          dropped = false;
          stopPhysics();
          log("Gravitation: shake -> restored icons");
        } else {
          startPhysics([gx, gy]);
          log("Gravitation: shake -> dropped icons");
        }
        return;
      }
    }

    // 2. Live gyro gravity update when icons are dropped
    if (dropped && pref("gyroEnabled")) {
      // If somehow no session is active (e.g. user scrolled to Home Screen), try attaching
      var hasAny = false;
      for (var k in sessions) { hasAny = true; break; }
      if (!hasAny) {
        startPhysics([gx, gy]);
      } else {
        applyGravityVector(gx, gy);
      }
    }
  });
}

function sync(isInit) {
  stopMotion();
  stopPhysics();
  if (!enabled) {
    dropped = false;
    return;
  }
  if (isInit || pref("startDropped")) {
    if (pref("startDropped")) {
      startPhysics(getManualVector());
    } else {
      dropped = false;
    }
  } else if (dropped) {
    startPhysics(getManualVector());
  }
  startMotion();
}

sync(true);

onPrefs(function () {
  var wantDrop = !!pref("startDropped");
  if (!enabled) {
    stopMotion();
    stopPhysics();
    return;
  }
  if (wantDrop && !dropped) {
    startPhysics(getManualVector());
  } else if (!wantDrop && dropped && !pref("shakeToToggle")) {
    dropped = false;
    stopPhysics();
  } else if (dropped) {
    // Re-apply physics params (elasticity, rotation, dock, magnitude)
    startPhysics(pref("gyroEnabled") && lastGx < 900 ? [lastGx, lastGy] : getManualVector());
  }
  startMotion();
});

onSwitch(function (s) {
  enabled = !!s;
  sync(true);
});
