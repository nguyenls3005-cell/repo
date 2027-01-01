// CleanStatusBar 1.1.0 - Ẩn các biểu tượng thừa trên thanh trạng thái.
var lastState = {};
function toggleClass(clsName, hide, label) {
  var list = views(clsName) || [];
  var changed = 0;
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    whenGone(v, "setHidden:", 0);
    if (!!v.isHidden() !== hide) {
      v.setHidden_(hide);
      changed++;
    }
  }
  if (changed > 0 || lastState[clsName] !== hide) {
    lastState[clsName] = hide;
    if (list.length > 0) log("[CleanStatusBar] " + label + " (" + clsName + ") -> " + (hide ? "ẨN" : "HIỆN") + " (" + list.length + " view)");
  }
}
function apply(on) {
  toggleClass("_UIStatusBarIndicatorLocationItemView", on && !!pref("hideLocation"), "Định vị");
  toggleClass("_UIStatusBarIndicatorAlarmItemView", on && !!pref("hideAlarm"), "Báo thức");
  toggleClass("_UIStatusBarIndicatorQuietModeItemView", on && !!pref("hideDND"), "Tập trung/DND");
  toggleClass("_UIStatusBarIndicatorVPNItemView", on && !!pref("hideVPN"), "VPN");
}
var on = true;
log("[CleanStatusBar] 1.1.0 sẵn sàng");
apply(on);
onPrefs(function () { log("[CleanStatusBar] Đổi cài đặt"); apply(on); });
onSwitch(function (s) { on = !!s; log("[CleanStatusBar] Công tắc: " + (on ? "BẬT" : "TẮT")); apply(on); });
every(8, function () { apply(on); });
