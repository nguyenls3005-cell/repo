// Gravitation 1.0.0 - SpringBoard port of KritantaDev/Gravitation for jinsb
// Faithful UIKit Dynamics core: UIDynamicAnimator + UIGravityBehavior + UICollisionBehavior + UIDynamicItemBehavior on SBIconListView.
// Runs natively at 60/120Hz inside SpringBoard (zero JS polling lag) and restores exact icon positions on disable.
var enabled = true;
var sessions = {}; // listPtr -> { listView, animator, items: [{ v, center, bounds }] }

function ptr(o) {
  try {
    var m = String(o).match(/0x[0-9a-fA-F]+/);
    return m ? m[0] : "";
  } catch (_) { return ""; }
}

function getGravityVector() {
  var dir = String(pref("direction") || "Xuống (Down)");
  var mag = Number(pref("magnitude"));
  if (isNaN(mag) || mag < 0.2) mag = 1.0;
  if (dir === "Lên (Up)") return [0.0, -mag];
  if (dir === "Trái (Left)") return [-mag, 0.0];
  if (dir === "Phải (Right)") return [mag, 0.0];
  if (dir === "Không trọng lực (Zero-G)") return [0.0, 0.0];
  return [0.0, mag];
}

function isDockListView(v) {
  try {
    var d = String(v);
    return d.indexOf("Dock") !== -1;
  } catch (_) { return false; }
}

function isIconView(v, iconCls) {
  if (!v) return false;
  try {
    if (iconCls && v.isKindOfClass_ && v.isKindOfClass_(iconCls)) return true;
    var s = String(v);
    return s.indexOf("SBIconView") !== -1;
  } catch (_) { return false; }
}

function stopAll() {
  for (var k in sessions) {
    var s = sessions[k];
    try {
      if (s.animator) s.animator.removeAllBehaviors();
    } catch (_) {}
    if (s.items) {
      for (var i = 0; i < s.items.length; i++) {
        var rec = s.items[i];
        try {
          // Reset transform to CGAffineTransformIdentity [a, b, c, d, tx, ty]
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
}

function startListView(listView) {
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
    var gv = getGravityVector();
    gravity.setGravityDirection_(gv);
    animator.addBehavior_(gravity);

    var collision = CollisionCls.alloc().initWithItems_(itemObjs);
    collision.setTranslatesReferenceBoundsIntoBoundary_(true);
    animator.addBehavior_(collision);

    if (ItemBehaviorCls) {
      var itemBeh = ItemBehaviorCls.alloc().initWithItems_(itemObjs);
      var elast = Number(pref("elasticity"));
      if (isNaN(elast)) elast = 0.45;
      itemBeh.setElasticity_(Math.max(0.0, Math.min(0.95, elast)));
      itemBeh.setFriction_(0.25);
      itemBeh.setAllowsRotation_(!!pref("allowRotation"));
      animator.addBehavior_(itemBeh);
    }

    sessions[k] = {
      listView: listView,
      animator: animator,
      items: items
    };
  } catch (e) {
    try { log("Gravitation start error: " + e); } catch (_) {}
  }
}

function sync() {
  stopAll();
  if (!enabled || !pref("gravityActive")) return;
  var lists = null;
  try { lists = views("SBIconListView") || []; } catch (_) { return; }
  for (var i = 0; i < lists.length; i++) {
    startListView(lists[i]);
  }
}

sync();

onPrefs(function () {
  sync();
});

onSwitch(function (s) {
  enabled = !!s;
  sync();
});
