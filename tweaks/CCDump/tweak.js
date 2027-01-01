// CCDump 1.9.0 - Chỉ đọc: ghi cây view CC/Island hoặc dò scanMode/sceneOverride Camera Control.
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
      if (kept.length >= 90) break;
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
    ["SBCaptureButtonScanModeResource", null],
    ["SBCaptureButtonScanMode", null],
    ["SBCaptureButtonScanModeController", null],
    ["SBCaptureButtonScanModeAssertion", null],
    ["SBCaptureButtonSceneOverrides", null],
    ["SBPhysicalButtonZStackPolicyAssistant", null],
    ["SBCaptureHardwareButton", /scan|override|scene|mode|resource|assert|active|enable/i],
    ["_UIPhysicalButtonInteraction", /init|config|dynamic|button|delegate|set|enable/i],
    ["UIPhysicalButtonInteraction", /init|config|dynamic|button|delegate|set|enable/i]
  ];
  for (var i = 0; i < targets.length; i++) dumpClassMethods(targets[i][0], targets[i][1]);
  log("[CCDump] === HẾT DANH SÁCH SCANMODE / OVERRIDE ===");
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

// Theo dõi khi SpringBoard đổi trạng thái quét nút Camera Control
try {
  hook("SBCaptureHardwareButton", "_reevaluateButtonScanState", function (self, orig) {
    orig();
    if (on && targetMode() === "camera" && events < 150) {
      events++;
      var res = "";
      try { res = String(self.valueForKey_("_scanModeResource")); } catch (_) {}
      log("[CCDump] _reevaluateButtonScanState scanModeResource=" + res);
    }
  });
} catch (e) { log("[CCDump] không hook được _reevaluateButtonScanState: " + e); }

try {
  hook("SBCaptureHardwareButton", "physicalButtonSceneOverridesDidChange:", function (self, orig, arg) {
    orig();
    if (on && targetMode() === "camera" && events < 150) {
      events++;
      log("[CCDump] physicalButtonSceneOverridesDidChange arg=" + String(arg));
    }
  });
} catch (e) { log("[CCDump] không hook được physicalButtonSceneOverridesDidChange: " + e); }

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

function run() {
  if (!on || done) return;
  var mode = targetMode();
  if (mode === "camera") {
    done = true;
    dumpCameraClasses();
    log("[CCDump] Sẵn sàng: ra Home vuốt thử -> vào Cài đặt/Trợ năng/Camera Control vuốt thử -> gửi log");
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

log("[CCDump] 1.9.0 sẵn sàng | mục tiêu=" + String(pref("target") || "Trung tâm điều khiển"));
every(3, run);
onPrefs(function () { done = false; events = 0; dumpedMethods = false; log("[CCDump] Đổi mục tiêu=" + String(pref("target") || "Trung tâm điều khiển")); });
onSwitch(function (s) { on = !!s; done = false; dumpedMethods = false; log("[CCDump] Công tắc: " + (on ? "BẬT" : "TẮT")); });
