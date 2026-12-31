function apply(on) {
  var hide = on && !!pref("hide");
  var list = views("SBFloatingDockPlatterView") || [];
  for (var i = 0; i < list.length; i++) {
    var subs = list[i].subviews() || [];
    for (var j = 0; j < subs.length; j++) {
      var s = subs[j];
      var f = s ? s.frame() : null;
      if (f && f[2] > 0 && f[2] <= 3 && f[3] >= 20) {
        whenGone(s, "setHidden:", 0);
        if (s.isHidden() !== hide) s.setHidden_(hide);
      }
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(4, function () { apply(on); });
