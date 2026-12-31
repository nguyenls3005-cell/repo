// IslandWave 1.0.0 - runs inside MediaRemoteUI, which draws the music wave of the island.
// The wave comes as an opaque black view with the bars punched out of it (destOut); draw plain bars instead.
var enabled = true, logged = false;
var done = {};   // view pointer -> {v, color}

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function isBlack(col) {
  if (!col) return false;
  var s = String(col), n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n[0] < 0.08 && n[1] > 0.9;
  return n.length >= 4 && n[0] < 0.08 && n[1] < 0.08 && n[2] < 0.08 && n[3] > 0.9;
}
function plain(bars) {
  var k = ptr(bars);
  if (!done[k]) {
    var c = bars.backgroundColor();
    if (!isBlack(c)) return;
    done[k] = { v: bars, color: c };
  }
  bars.setBackgroundColor_(null);
  var layer = bars.layer();
  var kids = layer.sublayers() || [];
  for (var i = 0; i < kids.length; i++) kids[i].setCompositingFilter_(null);
  // the color layers under the bars would otherwise show as a colored square
  var up = layer.superlayer(), all = up ? up.sublayers() || [] : [];
  for (var j = 0; j < all.length; j++) if (ptr(all[j]) !== ptr(layer)) all[j].setHidden_(true);
  if (!logged) { logged = true; log("[IslandWave] black box removed, bars=" + kids.length); }
}
function apply() {
  if (!enabled) return;
  try {
    var list = views("MRUWaveformView") || [];
    for (var i = 0; i < list.length; i++) {
      var subs = list[i].subviews() || [];
      for (var j = 0; j < subs.length; j++) plain(subs[j]);
    }
  } catch (e) { log("[IslandWave] " + e); }
}
function restore() {
  for (var k in done) {
    try {
      var bars = done[k].v, layer = bars.layer();
      bars.setBackgroundColor_(done[k].color);
      var kids = layer.sublayers() || [];
      for (var i = 0; i < kids.length; i++) kids[i].setCompositingFilter_("destOut");
      var all = layer.superlayer().sublayers() || [];
      for (var j = 0; j < all.length; j++) all[j].setHidden_(false);
    } catch (_) {}
  }
  done = {};
}
after(0.5, apply);
every(1.0, apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
