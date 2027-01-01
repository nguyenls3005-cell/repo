// CCDump 1.8.0 - Chỉ đọc: ghi cây view CC/Island hoặc dò toàn bộ hàm thật & sự kiện Camera Control (light press / slide).
var on = true, done = false, events = 0, dumpedMethods = false;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function targetMode() {
  var t = String(pref("target") || "Trung tâm điều khiển");
  if (t === "Camera Control") return "camera";
  if (t === "Dynamic Island") return "island";
  return "cc";
}

function dumpClassMethods(name, filterRe) {
  try {
    var C = cls(name);
    if (!C) { log("[CCDump] lớp không tồn tại: " + name); return; }
    var raw = "";
    try { raw = String(C._shortMethodDescription()); } catch (_) {}
    if (!raw) { try { raw = String(C._methodDescription()); } catch (_) {} }
    if (!raw) { log("[CCDump] không đọc được method description: " + name); return; }
    var lines = raw.split("\n"), kept = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (filterRe && !filterRe.test(l)) continue;
      kept.push(l);
      if (kept.length >= 120) break;
    }
    log("[CCDump] === METHODS " + name + " (" + kept.length + " dòng) ===");
    for (var j = 0; j < kept.length; j++) log("[CCDump] M " + name + ": " + kept[j]);
  } catch (e) {
    log("[CCDump] lỗi đọc methods " + name + ": " + e);
  }
}

function dumpCameraClasses() {
  if (dumpedMethods) return;
  dumpedMethods = true;
  var targets = [
    ["SBCaptureHardwareButton", /dynamic|button|press|light|half|stage|touch|slide|gesture|capture|event|client|consum/i],
    ["SBCaptureHardwareButtonAppActivator", null],
    ["SBCaptureHardwareButtonFullPressRecognizer", null],
    ["SBCaptureButtonRestrictionCoordinator", /dynamic|button|press|light|half|stage|touch|slide|gesture|event/i],
    ["SBCaptureButtonInteraction", /dynamic|button|press|light|half|stage|touch|slide|gesture|event/i],
    ["SBCaptureButtonPolicy", /dynamic|button|press|light|half|stage|touch|slide|gesture|event/i],
    ["_UIDynamicButtonEvent", /init|dispatch|button|phase|stage|touch|pos/i],
    ["_UIDynamicButton", null]
  ];
  for (var i = 0; i < targets.length; i++) dumpClassMethods(targets[i][0], targets[i][1]);
  dumpClassMethods("UIApplication", /DynamicButton|PhysicalButton|CaptureButton/);
  dumpClassMethods("UIWindow", /DynamicButton|PhysicalButton|CaptureButton|sendEvent:/);
  log("[CCDump] === HẾT DANH SÁCH METHODS CAMERA CONTROL ===");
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

// Theo dõi sự kiện nút ở cấp UIApplication (trước khi vào UIWindow)
hook("UIApplication", "sendEvent:", function (self, orig, event) {
  try {
    if (on && targetMode() === "camera" && events < 150 && Number(event.type()) === 16) {
      events++;
      log("[CCDump] UIApp.sendEvent(16) " + String(event));
    }
  } catch (_) {}
  orig();
});

// Theo dõi bộ nhận Full Press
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
    dumpCameraClasses();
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

log("[CCDump] 1.8.0 sẵn sàng | mục tiêu=" + String(pref("target") || "Trung tâm điều khiển"));
every(3, run);
onPrefs(function () { done = false; events = 0; dumpedMethods = false; log("[CCDump] Đổi mục tiêu=" + String(pref("target") || "Trung tâm điều khiển")); });
onSwitch(function (s) { on = !!s; done = false; dumpedMethods = false; log("[CCDump] Công tắc: " + (on ? "BẬT" : "TẮT")); });
