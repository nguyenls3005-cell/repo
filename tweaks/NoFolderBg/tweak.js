// NoFolderBg - fades open folder and folder icon backgrounds safely
function apply(on) {
  var openAlpha = on ? (Number(pref("openFolderOpacity")) / 100) : 1;
  var iconAlpha = on ? (Number(pref("iconFolderOpacity")) / 100) : 1;

  var openList = views("SBFolderBackgroundView");
  for (var i = 0; i < openList.length; i++) {
    var v = openList[i];
    if (!v) continue;
    v.setAlpha_(openAlpha);
  }

  var iconList = views("SBFolderIconImageView");
  for (var k = 0; k < iconList.length; k++) {
    var fv = iconList[k];
    if (!fv) continue;
    var subs = fv.subviews() || [];
    for (var j = 0; j < subs.length; j++) {
      var s = subs[j];
      if (!s) continue;
      var cname = String(s.class());
      if (cname.indexOf("Background") >= 0 || cname.indexOf("MTMaterial") >= 0) {
        s.setAlpha_(iconAlpha);
      }
    }
  }
}
var on = true;
apply(on);
onPrefs(function () { apply(on); });
onSwitch(function (s) { on = !!s; apply(on); });
every(3, function () { apply(on); });
