// LockClockFade - safely adjusts CSProminentDisplayView alpha
function apply(on) {
  var alpha = on ? (Number(pref("opacity")) / 100) : 1;
  if (isNaN(alpha) || alpha < 0.1) alpha = 0.1;
  if (alpha > 1) alpha = 1;
  var clsNames = ["CSProminentDisplayView", "SBFLockScreenDateView"];
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]);
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      v.setAlpha_(alpha);
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
