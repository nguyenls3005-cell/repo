// CCDump 1.7.0 - Chỉ đọc: ghi cây view Trung tâm điều khiển / Dynamic Island hoặc sự kiện nút Camera Control vào log jinsb.
var on = true, done = false;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function targetMode() {
  var t = String(pref("target") || "Trung tâm điều khiển");
  if (t === "Camera Control") return "camera";
  if (t === "Dynamic Island") return "island";
  return "cc";
}
function layers(l, depth, out, seen) {
  if (!l || depth > 6 || out.n >= 120) return;
  var k = ptr(l);
  if (seen[k]) return;
  seen[k] = 1;
  out.n++;
  var s = "[L] " + depth + " " + className(l);
  try { if (l.name()) s += " name=" + l.name(); } catch (_) {}
  try { if (l.compositingFilter()) s += " comp=" + String(l.compositingFilter()); } catch (_) {}
  try { s += " r=" + Math.round(Number(l.cornerRadius())) + (l.isHidden() ? " ẨN" : ""); } catch (_) {}
  log(s);
  var subs = [];
  try { subs = l.sublayers() || []; } catch (_) { subs = []; }
  for (var i = 0; i < subs.length; i++) layers(subs[i], depth + 1, out, seen);
}

var events = 0;
["Began", "Changed", "Ended", "Cancelled"].forEach(function (phase) {
  hook("SBCaptureHardwareButtonFullPressRecognizer", "_dynamicButtons" + phase + ":withEvent:", function (self, orig, buttons, event) {
    orig();
    if (on && targetMode() === "camera" && events < 150) {
      events++;
      log("[CCDump] nút " + phase + " " + String(buttons) + " | " + String(event));
    }
  });
});
hook("SBCaptureHardwareButtonFullPressRecognizer", "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (on && targetMode() === "camera" && events < 150) {
    events++;
    log("[CCDump] hỏi nút " + String(button) + " -> " + String(answer));
  }
  return answer;
});

function run() {
  if (!on || done) return;
  var mode = targetMode();
  if (mode === "camera") {
    done = true;
    log("[CCDump] Sẵn sàng: hãy nhấn nhẹ, vuốt, rồi nhấn mạnh nút Camera Control");
    return;
  }
  var island = (mode === "island");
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
    log("[CCDump] cửa sổ " + i + " " + className(wins[i]) + " số_dòng=" + lines.length);
    for (var j = 0; j < lines.length && j < 500; j++) log("[CCDump] " + lines[j]);
  }
  var mods = views("CCUIContentModuleContentContainerView") || [];
  log("[CCDump] modules=" + mods.length);
  if (!island && mods.length) layers(mods[0].layer(), 0, { n: 0 }, {});
  log("[CCDump] Hoàn tất quét");
}

log("[CCDump] 1.7.0 sẵn sàng | mục tiêu=" + String(pref("target") || "Trung tâm điều khiển"));
every(3, run);
onPrefs(function () { done = false; events = 0; log("[CCDump] Đổi mục tiêu=" + String(pref("target") || "Trung tâm điều khiển")); });
onSwitch(function (s) { on = !!s; done = false; log("[CCDump] Công tắc: " + (on ? "BẬT" : "TẮT")); });
