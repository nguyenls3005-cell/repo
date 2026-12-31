// CC18 Style - safe Control Center module corner radius & opacity (0 hooks, 0 CGColor)
var enabled = true;

function targetRadius(w, h) {
  var shape = String(pref("shape") || "Round (iOS 18)");
  if (shape === "Square") return 0;
  if (shape === "Soft Rounded") return 18;
  if (shape === "Custom Radius") {
    var cr = Number(pref("customRadius"));
    return isNaN(cr) || cr < 0 ? 24 : cr;
  }
  // Round (iOS 18): half of smaller side for 1x1 / pill modules
  return Math.min(w, h) / 2.0;
}

function applyModule(v, alpha) {
  if (!v) return;
  try {
    var f = v.frame();
    if (!f || f[2] < 20 || f[3] < 20) return;
    var r = targetRadius(f[2], f[3]);
    v.setAlpha_(enabled ? alpha : 1.0);
    try {
      v.setClipsToBounds_(true);
      var lyr = v.layer();
      if (lyr) lyr.setCornerRadius_(enabled ? r : 18);
    } catch (_) {}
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
    "CCUIContinuousSliderView",
    "CCUIToggleViewController",
    "CCUIMenuModuleViewController",
    "CCUIButtonModuleView"
  ];
  for (var c = 0; c < modClasses.length; c++) {
    var list = views(modClasses[c]) || [];
    for (var i = 0; i < list.length; i++) {
      applyModule(list[i], alpha);
    }
  }

  // Optional transparent CC background overlay
  var bgClasses = ["CCUIModularControlCenterOverlayViewController", "CCUIHeaderPocketView"];
  for (var b = 0; b < bgClasses.length; b++) {
    var blist = views(bgClasses[b]) || [];
    for (var j = 0; j < blist.length; j++) {
      var bv = blist[j];
      if (!bv) continue;
      try {
        var subs = bv.subviews() || [];
        for (var k = 0; k < subs.length; k++) {
          var s = subs[k];
          if (!s) continue;
          var cname = String(s.class() || "");
          if (cname.indexOf("MTMaterialView") >= 0 || cname.indexOf("Backdrop") >= 0) {
            s.setAlpha_(clearBg ? 0.0 : 1.0);
          }
        }
      } catch (_) {}
    }
  }
}

after(1.5, apply);
every(8, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
