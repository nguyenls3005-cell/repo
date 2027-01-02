// Gravitation 1.3.0 - Port mượt native cho SpringBoard / jinsb
// - UIKit Dynamics 60/120Hz (UIDynamicAnimator + Gravity + Collision + ItemBehavior)
// - Pull-mode CoreMotion (~15Hz, interval 0.066s) để hết lag JS bridge
// - Thu hồi icon mượt (UIView.beginAnimations 0.28s) về đúng center/transform + layout lại lưới SpringBoard
var enabled = true;
var dropped = false;
var sessions = {}; // listPtr -> { listView, animator, gravity, items }
var motionMgr = null;
var motionMode = "none"; // "dm" | "accel" | "none"
var motionGen = 0;
var restoreGen = 0;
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

function forceRelayoutListView(lv) {
  if (!lv) return;
  try { if (lv.respondsToSelector_("setIconsNeedLayout") && lv.setIconsNeedLayout) lv.setIconsNeedLayout(); } catch (_) {}
  try { if (lv.respondsToSelector_("layoutIconsNow") && lv.layoutIconsNow) lv.layoutIconsNow(); } catch (_) {}
  try { if (lv.respondsToSelector_("layoutIconsIfNeeded") && lv.layoutIconsIfNeeded) lv.layoutIconsIfNeeded(); } catch (_) {}
  try { if (lv.setNeedsLayout) lv.setNeedsLayout(); } catch (_) {}
  try { if (lv.layoutIfNeeded) lv.layoutIfNeeded(); } catch (_) {}
}

function stopPhysics(animate) {
  var myRestoreGen = ++restoreGen;
  var saved = [];
  var restoredCount = 0;
  for (var k in sessions) {
    var s = sessions[k];
    try { if (s.animator) s.animator.removeAllBehaviors(); } catch (_) {}
    s.animator = null;
    s.gravity = null;
    saved.push(s);
  }
  sessions = {};
  lastGx = 999; lastGy = 999;

  if (!saved.length) return;

  var UIView = cls("UIView");
  var useAnim = (animate !== false) && UIView && UIView.beginAnimations_context_ && UIView.commitAnimations;

  if (useAnim) {
    try {
      UIView.beginAnimations_context_(null, null);
      if (UIView.setAnimationDuration_) UIView.setAnimationDuration_(0.28);
      if (UIView.setAnimationCurve_) UIView.setAnimationCurve_(2); // EaseOut
      if (UIView.setAnimationBeginsFromCurrentState_) UIView.setAnimationBeginsFromCurrentState_(true);
    } catch (_) { useAnim = false; }
  }

  for (var si = 0; si < saved.length; si++) {
    var items = saved[si].items || [];
    for (var i = 0; i < items.length; i++) {
      var rec = items[i];
      try {
        rec.v.setTransform_([1, 0, 0, 1, 0, 0]);
        if (rec.center) rec.v.setCenter_(rec.center);
        restoredCount++;
      } catch (_) {}
    }
  }

  if (useAnim) {
    try { UIView.commitAnimations(); } catch (_) {}
    after(0.32, function () {
      if (myRestoreGen !== restoreGen || dropped) return;
      for (var si = 0; si < saved.length; si++) {
        var items = saved[si].items || [];
        for (var i = 0; i < items.length; i++) {
          var rec = items[i];
          try {
            rec.v.setTransform_([1, 0, 0, 1, 0, 0]);
            if (rec.center) rec.v.setCenter_(rec.center);
          } catch (_) {}
        }
        forceRelayoutListView(saved[si].listView);
      }
    });
  } else {
    for (var si2 = 0; si2 < saved.length; si2++) forceRelayoutListView(saved[si2].listView);
  }

  glog("Đã dừng vật lý & khôi phục " + restoredCount + " icon (animate=" + !!useAnim + ")");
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
  smoothGx = smoothGx * 0.65 + gx * 0.35;
  smoothGy = smoothGy * 0.65 + gy * 0.35;
  if (Math.abs(smoothGx - lastGx) < 0.04 && Math.abs(smoothGy - lastGy) < 0.04) return;
  lastGx = smoothGx; lastGy = smoothGy;
  for (var k in sessions) {
    try {
      var s = sessions[k];
      if (s && s.gravity) s.gravity.setGravityDirection_([smoothGx, smoothGy]);
    } catch (_) {}
  }
  var now = Date.now();
  if (now - lastGyroLogMs > 3000) {
    lastGyroLogMs = now;
    glog("Gyro vec=(" + smoothGx.toFixed(2) + ", " + smoothGy.toFixed(2) + ") sessions=" + Object.keys(sessions).length);
  }
}

function startPhysics(initVec) {
  restoreGen++;
  stopPhysics(false);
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
      motionMgr.setDeviceMotionUpdateInterval_(0.066);
      motionMgr.startDeviceMotionUpdates();
      motionMode = "dm";
      glog("Sensor: DeviceMotion (15Hz, pull-mode, nhẹ & mượt)");
    } else if (motionMgr.isAccelerometerAvailable && motionMgr.isAccelerometerAvailable()) {
      motionMgr.setAccelerometerUpdateInterval_(0.066);
      motionMgr.startAccelerometerUpdates();
      motionMode = "accel";
      glog("Sensor: Accelerometer fallback (15Hz, low-pass)");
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
            lpX = lpX * 0.78 + acc[0] * 0.22;
            lpY = lpY * 0.78 + acc[1] * 0.22;
            lpZ = lpZ * 0.78 + acc[2] * 0.22;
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
          stopPhysics(true);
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

    after(0.066, tick);
  }
  after(0.08, tick);
}

function sync(isInit) {
  stopMotion();
  stopPhysics(!isInit);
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

glog("1.3.0 sẵn sàng");
after(0.6, function () { sync(true); });

onPrefs(function () {
  var wantDrop = flag("startDropped", true);
  glog("Đổi cài đặt: startDropped=" + wantDrop + " gyro=" + flag("gyroEnabled", true) + " dock=" + flag("includeDock", false));
  if (!enabled) { stopMotion(); stopPhysics(true); return; }
  if (wantDrop && !dropped) startPhysics(getManualVector());
  else if (!wantDrop && dropped && !flag("shakeToToggle", true)) { dropped = false; stopPhysics(true); }
  else if (dropped) startPhysics(flag("gyroEnabled", true) && lastGx < 900 ? [lastGx, lastGy] : getManualVector());
  startMotion();
});

onSwitch(function (s) {
  enabled = !!s;
  glog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  sync(true);
});
