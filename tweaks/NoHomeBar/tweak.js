// NoHomeBar - adjusts Home Indicator pill opacity safely
function apply(on) {
  var alpha = on ? (Number(pref("opacity")) / 100) : 1;
  if (isNaN(alpha) || alpha < 0) alpha = 0;
  if (alpha > 1) alpha = 1;
  var clsNames = ["MTLumaDodgePillView", "MTStaticColorPillView", "SBHomeGrabberView"];
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]);
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      whenGone(v, "setHidden:", 0);
      v.setAlpha_(alpha);
      v.setHidden_(alpha === 0);
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
