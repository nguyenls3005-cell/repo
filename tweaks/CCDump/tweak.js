// CCDump 1.1.0 - read-only: logs the full view tree of Control Center or the Dynamic Island.
var on = true, done = false;
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function layers(l, depth, out) {
  if (!l || depth > 8 || out.n >= 150) return;
  out.n++;
  var s = "[L] " + depth + " " + className(l);
  try { if (l.name()) s += " name=" + l.name(); } catch (_) {}
  try { if (l.compositingFilter()) s += " comp=" + String(l.compositingFilter()); } catch (_) {}
  try { s += " r=" + Math.round(Number(l.cornerRadius())) + (l.isHidden() ? " HIDDEN" : ""); } catch (_) {}
  log(s);
  var subs = l.sublayers() || [];
  for (var i = 0; i < subs.length; i++) layers(subs[i], depth + 1, out);
}
function run() {
  if (!on || done) return;
  var island = String(pref("target")) === "Dynamic Island";
  var want = island ? /Aperture/ : /ControlCenter|CCUI/;
  var all = views("UIWindow") || [], wins = [], i;
  for (i = 0; i < all.length; i++) {
    if (!want.test(className(all[i]))) continue;
    // Control Center is only dumped while it is open
    if (!island && (all[i].isHidden() || Number(all[i].alpha()) < 0.01)) continue;
    wins.push(all[i]);
  }
  if (!wins.length) return;
  done = true;
  for (i = 0; i < wins.length; i++) {
    var lines = String(wins[i].recursiveDescription()).split("\n");
    log("[D] window " + i + " " + className(wins[i]) + " lines=" + lines.length);
    for (var j = 0; j < lines.length && j < 700; j++) log("[D] " + lines[j]);
  }
  var mods = views("CCUIContentModuleContentContainerView") || [];
  log("[D] modules=" + mods.length);
  if (!island && mods.length) layers(mods[0].layer(), 0, { n: 0 });
  log("[D] end");
}
every(3, run);
onPrefs(function () { done = false; });
onSwitch(function (s) { on = !!s; done = false; });
