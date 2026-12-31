// NoLockHint - hides Lock Screen call-to-action label safely
function apply(on) {
  var hide = on && !!pref("hide");
  var clsNames = ["SBUICallToActionLabel", "CSTeachableMomentsContainerView"];
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]);
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      whenGone(v, "setHidden:", 0);
      if (v.isHidden() !== hide) v.setHidden_(hide);
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
