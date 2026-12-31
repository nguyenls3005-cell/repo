function toggleClass(clsName, hide) {
  var list = views(clsName) || [];
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    whenGone(v, "setHidden:", 0);
    if (v.isHidden() !== hide) v.setHidden_(hide);
  }
}
function apply(on) {
  toggleClass("_UIStatusBarIndicatorLocationItemView", on && !!pref("hideLocation"));
  toggleClass("_UIStatusBarIndicatorAlarmItemView", on && !!pref("hideAlarm"));
  toggleClass("_UIStatusBarIndicatorQuietModeItemView", on && !!pref("hideDND"));
  toggleClass("_UIStatusBarIndicatorVPNItemView", on && !!pref("hideVPN"));
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
