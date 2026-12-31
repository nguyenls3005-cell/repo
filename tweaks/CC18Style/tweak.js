// CC18 Style 1.2.0 - corner geometry ONLY (0 hooks, 0 CGColor, 0 valueForKey_)
var enabled = true;

function isInVolumeHUD(v) {
  try {
    var cur = v;
    for (var i = 0; i < 6 && cur; i++) {
      var cn = String(cur.class() || "").toLowerCase();
      if (cn.indexOf("volume") >= 0 && cn.indexOf("hud") >= 0) return true;
      if (cn.indexOf("elasticvolume") >= 0 || cn.indexOf("sbvolume") >= 0) return true;
      cur = cur.superview ? cur.superview() : null;
    }
  } catch (_) {}
  return false;
}

function targetRadius(w, h) {
  var shape = String(pref("shape") || "Round (iOS 18)");
  if (shape === "Square") return 0;
  if (shape === "Soft Rounded") return 18;
  if (shape === "Custom Radius") {
    var cr = Number(pref("customRadius"));
    return isNaN(cr) || cr < 0 ? 24 : cr;
  }
  // Round (iOS 18): 2x2 Connectivity & Media stay squircle (24), 1x1 buttons & sliders are pill/circle
  if (w > 110 && h > 110) return 24.0;
  return Math.min(w, h) / 2.0;
}

function applyModule(v, alpha) {
  if (!v || isInVolumeHUD(v)) return;
  try {
    var f = v.frame();
    if (!f || f[2] < 20 || f[3] < 20) return;
    var r = targetRadius(f[2], f[3]);
    v.setAlpha_(enabled ? alpha : 1.0);
    v.setClipsToBounds_(true);
    var lyr = v.layer();
    if (lyr) lyr.setCornerRadius_(enabled ? r : 22);
  } catch (_) {}
}

function clearBackdropIn(v, clearBg, depth) {
  if (!v || depth > 3) return;
  try {
    var cname = String(v.class() || "");
    if (cname.indexOf("MTMaterialView") >= 0 || cname.indexOf("Backdrop") >= 0) {
      v.setAlpha_(clearBg ? 0.0 : 1.0);
      return;
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      clearBackdropIn(subs[i], clearBg, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  var op = Number(pref("moduleOpacity"));
  if (isNaN(op) || op < 20) op = 100;
  if (op > 100) op = 100;
  var alpha = op / 100.0;
  var clearBg = enabled && !!pref("clearBackdrop");

  var modClasses = [
    "CCUIContentModuleContentContainerView",
    "CCUIContentModuleContainerView",
    "CCUIContinuousSliderView",
    "CCUIButtonModuleView",
    "CCUIRoundButton",
    "MRUPlatterView"
  ];
  for (var c = 0; c < modClasses.length; c++) {
    var list = views(modClasses[c]) || [];
    for (var i = 0; i < list.length; i++) {
      applyModule(list[i], alpha);
    }
  }

  var bgClasses = ["CCUIHeaderPocketView", "CCUIModularControlCenterView"];
  for (var b = 0; b < bgClasses.length; b++) {
    var blist = views(bgClasses[b]) || [];
    for (var j = 0; j < blist.length; j++) {
      clearBackdropIn(blist[j], clearBg, 0);
    }
  }
}

after(1.0, apply);
every(2, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
