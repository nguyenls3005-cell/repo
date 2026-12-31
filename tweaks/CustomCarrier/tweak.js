// CustomCarrier - safely overrides carrier string view text
var originals = {};
function isLikelyCarrier(txt) {
  if (!txt) return false;
  if (txt.indexOf(":") >= 0) return false;
  if (txt.indexOf("%") >= 0) return false;
  if (txt.indexOf("\n") >= 0) return false;
  if (/^[0-9.:\/\s]+$/.test(txt)) return false;
  if (txt === "5G" || txt === "4G" || txt === "LTE" || txt === "3G" || txt === "E") return false;
  return txt.length >= 2 && txt.length <= 24;
}
function apply(on) {
  var custom = String(pref("text") || "");
  var list = views("_UIStatusBarStringView");
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    try {
      var cur = String(v.text() || "");
      var key = String(v);
      if (!on) {
        if (originals[key]) {
          v.setText_(originals[key]);
          delete originals[key];
        }
        continue;
      }
      if (!custom) continue;
      if (originals[key]) {
        if (cur !== custom) v.setText_(custom);
      } else if (isLikelyCarrier(cur) && cur !== custom) {
        originals[key] = cur;
        v.setText_(custom);
      }
    } catch (_) {}
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(5, function () { apply(on); });
