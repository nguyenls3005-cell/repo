// Gravitation 1.2.0 - Port mượt native cho SpringBoard / jinsb
// - UIKit Dynamics 60/120Hz (UIDynamicAnimator + Gravity + Collision + ItemBehavior)
// - Pull-mode CoreMotion (~30Hz) kèm lọc làm mượt low-pass (không dùng ObjC blocks)
// - Ghi log [Gravitation] chuẩn mọi bước: class probe, sensor, số SBIconListView, bỏ qua/bắt được, shake, lỗi
var enabled = true;
var dropped = false;
var sessions = {}; // listPtr -> { listView, animator, gravity, items }
var motionMgr = null;
var motionMode = "none"; // "dm" | "accel" | "none"
var motionGen = 0;
var lastShakeMs = 0;
var lastGx = 999, lastGy = 999;
var smoothGx = 0, smoothGy = 1.1;
var lastGyroLogMs = 0;
var lpX = 0, lpY = -1, lpZ = 0;

function glog(m) { log("[Gravitation] " + m); }
function flag(k, def) {
  var v = pref(k);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function ptr(o) {
  try {
    var m = String(o).match(/0x[0-9a-fA-F]+/);
    return m ? m[0] : "";
  } catch (_) { return ""; }
}
function parsePoint(o) {
  if (!o) return null;
  try {
    if (Array.isArray(o) && o.length >= 2) {
      var x = Number(o[0]), y = Number(o[1]);
      if (!isNaN(x) && !isNaN(y)) return [x, y];
    }
    var nums = String(o).match(/-?\d+(\.\d+)?/g);
    if (nums && nums.length >= 2) return [parseFloat(nums[0]), parseFloat(nums[1])];
  } catch (_) {}
  return null;
}
function iterSubviews(v) {
  var out = [];
  if (!v) return out;
  try {
    var subs = v.subviews();
    if (!subs) return out;
    if (Array.isArray(subs)) return subs;
    if (subs.count && subs.objectAtIndex_) {
      var n = Number(subs.count());
      for (var i = 0; i < n; i++) out.push(subs.objectAtIndex_(i));
    }
  } catch (_) {}
  return out;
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
  try { return String(v).toLowerCase().indexOf("dock") !== -1; } catch (_) { return false; }
}
function isIconView(v, iconCls) {
  if (!v) return false;
  try {
    if (iconCls && v.isKindOfClass_ && v.isKindOfClass_(iconCls)) return true;
    return String(v).indexOf("SBIconView") !== -1;
  } catch (_) { return false; }
}

function probeRuntime() {
  var names = ["UIDynamicAnimator", "UIGravityBehavior", "UICollisionBehavior", "UIDynamicItemBehavior", "SBIconListView", "SBIconView", "CMMotionManager"];
  var ok = [], miss = [];
  for (var i = 0; i < names.length; i++) {
    try { if (cls(names[i])) ok.push(names[i]); else miss.push(names[i]); }
    catch (_) { miss.push(names[i]); }
  }
  glog("PROBE OK=[" + ok.join(",") + "]" + (miss.length ? " MISS=[" + miss.join(",") + "]" : ""));
}

function stopPhysics() {
  var restoredCount = 0;
  for (var k in sessions) {
    var s = sessions[k];
    try { if (s.animator) s.animator.removeAllBehaviors(); } catch (_) {}
    if (s.items) {
      for (var i = 0; i < s.items.length; i++) {
        var rec = s.items[i];
        try {
          rec.v.setTransform_([1, 0, 0, 1, 0, 0]);
          if (rec.center) rec.v.setCenter_(rec.center);
          restoredCount++;
        } catch (_) {}
      }
    }
    try {
      if (s.listView && s.listView.setNeedsLayout) s.listView.setNeedsLayout();
      if (s.listView && s.listView.layoutIfNeeded) s.listView.layoutIfNeeded();
    } catch (_) {}
  }
  if (Object.keys(sessions).length > 0) glog("Đã dừng vật lý & khôi phục " + restoredCount + " icon");
  sessions = {};
  lastGx = 999; lastGy = 999;
}

function startListView(listView, initVec) {
  if (!listView) return "null";
  var k = ptr(listView);
  if (!k || sessions[k]) return "dup";
  if (!flag("includeDock", false) && isDockListView(listView)) return "skip_dock";

  try {
    if (!listView.window || !listView.window()) return "skip_nowin";
    if (listView.isHidden && listView.isHidden()) return "skip_hidden";
    var a = Number(listView.alpha ? listView.alpha() : 1);
    if (a < 0.05) return "skip_alpha";
  } catch (_) { return "skip_err"; }

  var AnimatorCls = cls("UIDynamicAnimator");
  var GravityCls = cls("UIGravityBehavior");
  var CollisionCls = cls("UICollisionBehavior");
  var ItemBehaviorCls = cls("UIDynamicItemBehavior");
  var IconCls = cls("SBIconView");
  if (!AnimatorCls || !GravityCls || !CollisionCls) return "missing_dynamics";

  var subs = iterSubviews(listView);
  if (!subs.length) return "skip_nosubs";

  var items = [], itemObjs = [];
  for (var i = 0; i < subs.length; i++) {
    var sv = subs[i];
    if (!isIconView(sv, IconCls)) continue;
    try {
      if (sv.isHidden && sv.isHidden()) continue;
      var c = sv.center ? parsePoint(sv.center()) : null;
      items.push({ v: sv, center: c });
      itemObjs.push(sv);
    } catch (_) {}
  }
  if (itemObjs.length < 2) return "skip_few(" + itemObjs.length + ")";

  try {
    var animator = AnimatorCls.alloc().initWithReferenceView_(listView);
    if (!animator) return "anim_null";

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
      itemBeh.setAllowsRotation_(flag("allowRotation", true));
      animator.addBehavior_(itemBeh);
    }

    sessions[k] = { listView: listView, animator: animator, gravity: gravity, items: items };
    return "ok(" + itemObjs.length + ")";
  } catch (e) {
    glog("Lỗi startListView: " + e);
    return "err";
  }
}

function applyGravityVector(gx, gy) {
  smoothGx = smoothGx * 0.72 + gx * 0.28;
  smoothGy = smoothGy * 0.72 + gy * 0.28;
  if (Math.abs(smoothGx - lastGx) < 0.025 && Math.abs(smoothGy - lastGy) < 0.025) return;
  lastGx = smoothGx; lastGy = smoothGy;
  for (var k in sessions) {
    try {
      var s = sessions[k];
      if (s && s.gravity) s.gravity.setGravityDirection_([smoothGx, smoothGy]);
    } catch (_) {}
  }
  var now = Date.now();
  if (now - lastGyroLogMs > 2500) {
    lastGyroLogMs = now;
    glog("Gyro vec=(" + smoothGx.toFixed(2) + ", " + smoothGy.toFixed(2) + ") sessions=" + Object.keys(sessions).length);
  }
}

function startPhysics(initVec) {
  stopPhysics();
  dropped = true;
  var lists = [];
  try { lists = views("SBIconListView") || []; } catch (e) { glog("Lỗi views(SBIconListView): " + e); return; }
  var vec = initVec || getManualVector();
  smoothGx = vec[0]; smoothGy = vec[1];
  var results = [];
  for (var i = 0; i < lists.length; i++) results.push(startListView(lists[i], vec));
  lastGx = vec[0]; lastGy = vec[1];
  glog("startPhysics lists=" + lists.length + " vec=(" + vec[0].toFixed(2) + "," + vec[1].toFixed(2) + ") -> [" + results.join(", ") + "]");
}

function stopMotion() {
  motionGen++;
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
  var needGyro = flag("gyroEnabled", true);
  var needShake = flag("shakeToToggle", true);
  if (!enabled || (!needGyro && !needShake)) {
    glog("Motion tắt (gyro=" + needGyro + " shake=" + needShake + ")");
    return;
  }

  var CMM = null;
  try { CMM = cls("CMMotionManager"); } catch (_) {}
  if (!CMM) { glog("Không có CMMotionManager trong SpringBoard"); return; }

  try {
    if (!motionMgr) motionMgr = CMM.alloc().init();
    if (!motionMgr) { glog("CMMotionManager init trả null"); return; }

    if (motionMgr.isDeviceMotionAvailable && motionMgr.isDeviceMotionAvailable()) {
      motionMgr.setDeviceMotionUpdateInterval_(0.033);
      motionMgr.startDeviceMotionUpdates();
      motionMode = "dm";
      glog("Sensor: DeviceMotion (30Hz, pull-mode, mượt)");
    } else if (motionMgr.isAccelerometerAvailable && motionMgr.isAccelerometerAvailable()) {
      motionMgr.setAccelerometerUpdateInterval_(0.033);
      motionMgr.startAccelerometerUpdates();
      motionMode = "accel";
      glog("Sensor: Accelerometer fallback (30Hz, low-pass)");
    } else {
      glog("Không có cảm biến chuyển động khả dụng");
      return;
    }
  } catch (e) {
    glog("Lỗi khởi động motion: " + e);
    return;
  }

  var myGen = motionGen;
  function tick() {
    if (myGen !== motionGen || !enabled || !motionMgr) return;
    var ax = 0, ay = -1, shakeMag = 0;
    try {
      if (motionMode === "dm") {
        var dm = motionMgr.deviceMotion();
        if (dm) {
          var g = dm.gravity();
          var ua = dm.userAcceleration();
          if (g && g.length >= 2) { ax = g[0]; ay = g[1]; }
          if (ua && ua.length >= 3) shakeMag = Math.sqrt(ua[0] * ua[0] + ua[1] * ua[1] + ua[2] * ua[2]);
        }
      } else if (motionMode === "accel") {
        var ad = motionMgr.accelerometerData();
        if (ad) {
          var acc = ad.acceleration();
          if (acc && acc.length >= 3) {
            lpX = lpX * 0.8 + acc[0] * 0.2;
            lpY = lpY * 0.8 + acc[1] * 0.2;
            lpZ = lpZ * 0.8 + acc[2] * 0.2;
            ax = lpX; ay = lpY;
            var hx = acc[0] - lpX, hy = acc[1] - lpY, hz = acc[2] - lpZ;
            shakeMag = Math.sqrt(hx * hx + hy * hy + hz * hz);
          }
        }
      }
    } catch (_) {}

    var mag = Number(pref("magnitude"));
    if (isNaN(mag) || mag < 0.2) mag = 1.1;
    var gx = ax * mag, gy = -ay * mag;

    if (flag("shakeToToggle", true)) {
      var thresh = Number(pref("shakeSensitivity"));
      if (isNaN(thresh) || thresh < 0.4) thresh = 1.15;
      var now = Date.now();
      if (shakeMag > thresh && (now - lastShakeMs) > 850) {
        lastShakeMs = now;
        if (dropped) {
          dropped = false;
          stopPhysics();
          glog("SHAKE (" + shakeMag.toFixed(2) + "G > " + thresh.toFixed(2) + "G) -> THU ICON");
        } else {
          startPhysics([gx, gy]);
          glog("SHAKE (" + shakeMag.toFixed(2) + "G > " + thresh.toFixed(2) + "G) -> RỚT ICON");
        }
      }
    }

    if (dropped && flag("gyroEnabled", true)) {
      var hasAny = false;
      for (var k in sessions) { hasAny = true; break; }
      if (!hasAny) startPhysics([gx, gy]);
      else applyGravityVector(gx, gy);
    }

    after(0.033, tick);
  }
  after(0.05, tick);
}

function sync(isInit) {
  stopMotion();
  stopPhysics();
  if (!enabled) { dropped = false; return; }
  if (isInit) probeRuntime();
  if (isInit || flag("startDropped", true)) {
    if (flag("startDropped", true)) startPhysics(getManualVector());
    else dropped = false;
  } else if (dropped) {
    startPhysics(getManualVector());
  }
  startMotion();
}

glog("1.2.0 sẵn sàng");
after(0.6, function () { sync(true); });

onPrefs(function () {
  var wantDrop = flag("startDropped", true);
  glog("Đổi cài đặt: startDropped=" + wantDrop + " gyro=" + flag("gyroEnabled", true) + " dock=" + flag("includeDock", false));
  if (!enabled) { stopMotion(); stopPhysics(); return; }
  if (wantDrop && !dropped) startPhysics(getManualVector());
  else if (!wantDrop && dropped && !flag("shakeToToggle", true)) { dropped = false; stopPhysics(); }
  else if (dropped) startPhysics(flag("gyroEnabled", true) && lastGx < 900 ? [lastGx, lastGy] : getManualVector());
  startMotion();
});

onSwitch(function (s) {
  enabled = !!s;
  glog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  sync(true);
});
