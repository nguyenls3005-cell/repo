function apply(on) {
  var hide = on && !!pref("hide");
  var list = views("SBFolderTitleTextField") || [];
  for (var i = 0; i < list.length; i++) {
    whenGone(list[i], "setHidden:", 0);
    if (list[i].isHidden() !== hide) list[i].setHidden_(hide);
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
