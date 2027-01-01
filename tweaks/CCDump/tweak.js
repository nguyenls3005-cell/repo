// CCDump 1.4.0 - read-only view tree logger with cycle guard (fixes RangeError: Maximum call stack size exceeded).
var on = true, done = false;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function layers(l, depth, out, seen) {
  if (!l || depth > 6 || out.n >= 120) return;
  var k = ptr(l);
  if (seen[k]) return;
  seen[k] = 1;
  out.n++;
  var s = "[L] " + depth + " " + className(l);
  try { if (l.name()) s += " name=" + l.name(); } catch (_) {}
  try { if (l.compositingFilter()) s += " comp=" + String(l.compositingFilter()); } catch (_) {}
  try { s += " r=" + Math.round(Number(l.cornerRadius())) + (l.isHidden() ? " HIDDEN" : ""); } catch (_) {}
  log(s);
  var subs = [];
  try { subs = l.sublayers() || []; } catch (_) { subs = []; }
  for (var i = 0; i < subs.length; i++) layers(subs[i], depth + 1, out, seen);
}
function dumpText(title, text) {
  var lines = String(text).split("\n");
  log("[D] == " + title + " lines=" + lines.length);
  for (var j = 0; j < lines.length && j < 400; j++) log("[D] " + lines[j]);
}
// Chỉ đọc: liệt kê method/ivar của nút Camera Control để tìm chỗ bắt light press và vuốt.
function camera() {
  ["SBCaptureHardwareButtonFullPressRecognizer", "_UIAbstractDynamicButtonGestureRecognizer", "SBCaptureHardwareButton", "SBCaptureHardwareButtonAppActivator", "SBCaptureButtonDispatchingDeferrer",
   "SBCaptureButtonSuppressionManager", "SBCaptureButtonAppConfigurationCoordinator"].forEach(function (name) {
    try {
      var c = cls(name);
      if (c) dumpText(name + " methods", c._shortMethodDescription()); else log("[D] không có " + name);
    } catch (e) { log("[D] " + name + ": " + e); }
  });
  try {
    var button = cls("UIApplication").sharedApplication().captureHardwareButton();
    var ivars = String(button._ivarDescription());
    dumpText("button ivars", ivars);
    dumpText("recognizer ivars", button.valueForKey_("captureButtonRecognizer")._ivarDescription());
    var found, re = /(_\w*(?:Recognizer|Gesture|Interaction|Observer|Monitor)\w*)/g, seen = {};
    while ((found = re.exec(ivars))) {
      if (seen[found[1]]) continue;
      seen[found[1]] = 1;
      try { log("[D] " + found[1] + " = " + String(button.valueForKey_(found[1].slice(1)))); } catch (_) {}
    }
  } catch (e) { log("[D] captureHardwareButton: " + e); }
  log("[D] end");
}
function run() {
  if (!on || done) return;
  if (String(pref("target")) === "Camera Control") { done = true; camera(); return; }
  var island = String(pref("target")) === "Dynamic Island";
  var want = island ? /Aperture/ : /ControlCenter|CCUI/;
  var all = views("UIWindow") || [], wins = [], i;
  for (i = 0; i < all.length; i++) {
    if (!want.test(className(all[i]))) continue;
    if (!island && (all[i].isHidden() || Number(all[i].alpha()) < 0.01)) continue;
    wins.push(all[i]);
  }
  if (!wins.length) return;
  done = true;
  for (i = 0; i < wins.length; i++) {
    var lines = String(wins[i].recursiveDescription()).split("\n");
    log("[D] window " + i + " " + className(wins[i]) + " lines=" + lines.length);
    for (var j = 0; j < lines.length && j < 500; j++) log("[D] " + lines[j]);
  }
  var mods = views("CCUIContentModuleContentContainerView") || [];
  log("[D] modules=" + mods.length);
  if (!island && mods.length) layers(mods[0].layer(), 0, { n: 0 }, {});
  log("[D] end");
}
every(3, run);
onPrefs(function () { done = false; });
onSwitch(function (s) { on = !!s; done = false; });
