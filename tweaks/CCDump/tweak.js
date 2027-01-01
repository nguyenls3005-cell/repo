// CCDump 1.6.0 - read-only view tree logger with cycle guard (fixes RangeError: Maximum call stack size exceeded).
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
// Chỉ đọc: ghi các sự kiện nút Camera Control mà SpringBoard nhận được, để tìm light press.
var events = 0;
["Began", "Changed", "Ended", "Cancelled"].forEach(function (phase) {
  hook("SBCaptureHardwareButtonFullPressRecognizer", "_dynamicButtons" + phase + ":withEvent:", function (self, orig, buttons, event) {
    orig();
    if (on && String(pref("target")) === "Camera Control" && events < 80) {
      events++;
      log("[D] nút " + phase + " " + String(buttons) + " | " + String(event));
    }
  });
});
// Bộ nhận được hỏi trước với từng "nút" (mỗi mức lực là một stage). Ghi cả những mức nó từ chối.
hook("SBCaptureHardwareButtonFullPressRecognizer", "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (on && String(pref("target")) === "Camera Control" && events < 80) {
    events++;
    log("[D] hỏi nút " + String(button) + " -> " + String(answer));
  }
  return answer;
});
function run() {
  if (!on || done) return;
  if (String(pref("target")) === "Camera Control") { done = true; log("[D] sẵn sàng: bấm nhẹ, vuốt, rồi bấm hẳn nút Camera Control"); return; }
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
onPrefs(function () { done = false; events = 0; });
onSwitch(function (s) { on = !!s; done = false; });
