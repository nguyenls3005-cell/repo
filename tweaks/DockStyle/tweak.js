// DockStyle - safe opacity and corner radius for floating & classic dock
function apply(on) {
  var alpha = on ? (Number(pref("opacity")) / 100) : 1;
  var radius = on ? Number(pref("radius")) : -1;
  if (isNaN(alpha) || alpha < 0) alpha = 0;
  if (alpha > 1) alpha = 1;

  var clsNames = ["SBFloatingDockPlatterView", "SBDockView"];
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]);
    for (var i = 0; i < list.length; i++) {
      var dock = list[i];
      if (!dock) continue;
      var subs = dock.subviews() || [];
      for (var j = 0; j < subs.length; j++) {
        var sub = subs[j];
        if (!sub) continue;
        var cname = String(sub.class());
        if (cname.indexOf("MTMaterialView") >= 0 || cname.indexOf("Backdrop") >= 0 || cname.indexOf("Background") >= 0) {
          sub.setAlpha_(alpha);
          if (radius >= 0 && sub.layer) {
            try {
              var lyr = sub.layer();
              if (lyr) lyr.setCornerRadius_(radius);
            } catch (_) {}
          }
        }
      }
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(4, function () { apply(on); });
