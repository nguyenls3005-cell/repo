function colorOf(mode) {
  var UIColor = cls("UIColor");
  if (mode === "Cyan") return UIColor.colorWithRed_green_blue_alpha_(0.35, 0.9, 1.0, 1.0);
  if (mode === "Amber") return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.78, 0.25, 1.0);
  if (mode === "Soft Gray") return UIColor.colorWithRed_green_blue_alpha_(0.72, 0.72, 0.76, 1.0);
  if (mode === "Pure Black") return UIColor.blackColor();
  return UIColor.whiteColor();
}
function apply(on) {
  if (!on) return;
  var c = colorOf(String(pref("mode") || "Pure White"));
  var list = views("_UIStatusBarStringView") || [];
  for (var i = 0; i < list.length; i++) {
    try { list[i].setTextColor_(c); } catch (_) {}
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(8, function () { apply(on); });
