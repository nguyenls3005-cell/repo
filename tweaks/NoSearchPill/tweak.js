// NoSearchPill - hides SBHSearchPillView safely with auto-restore on exit
function apply(on) {
  var hide = on && !!pref("hide");
  var list = views("SBHSearchPillView");
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    whenGone(v, "setHidden:", 0);
    if (v.isHidden() !== hide) v.setHidden_(hide);
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
