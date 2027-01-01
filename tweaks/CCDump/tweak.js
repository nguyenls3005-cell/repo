// CCDump 1.7.0 - read-only logger for CC/Island view trees & ALL Camera Control events (light press, swipe, full press).
var on = true, done = false, events = 0;
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }
function isCC() { return on && String(pref("target") || "Control Center") === "Camera Control"; }
function maxEv() {
  var m = Number(pref("maxEvents"));
  return (isNaN(m) || m < 40) ? 400 : m;
}
function safeLogEvent(tag, obj) {
  if (!isCC() || events >= maxEv()) return;
  events++;
  log("[CC] #" + events + " " + tag + " " + obj);
}
function describeBtn(b) {
  if (!b) return "nil";
  var parts = [String(b)];
  ["stage", "_stage", "phase", "_phase", "state", "normalizedPosition", "position", "touchPosition", "force", "interaction"].forEach(function (sel) {
    try {
      if (b[sel]) {
        var v = b[sel]();
        if (v !== undefined && v !== null && String(v).length < 120) parts.push(sel + "=" + String(v));
      }
    } catch (_) {}
  });
  return parts.join(" | ");
}
function describeButtons(buttons) {
  if (!buttons) return "nil";
  try {
    var arr = buttons.allObjects ? buttons.allObjects() : buttons;
    if (arr && arr.length !== undefined) {
      var out = [];
      for (var i = 0; i < arr.length && i < 6; i++) out.push(describeBtn(arr[i]));
      return "[" + arr.length + "] " + out.join(" ; ");
    }
  } catch (_) {}
  return String(buttons);
}

var hookedList = [];
function tryHook(clsName, sel, fn) {
  if (!cls(clsName)) return false;
  try {
    hook(clsName, sel, fn);
    hookedList.push(clsName + "." + sel);
    return true;
  } catch (_) { return false; }
}

// 1. Dynamic button recognizers (full press, light press, all dynamic buttons)
var dynClasses = [
  "SBCaptureHardwareButtonFullPressRecognizer",
  "SBCaptureHardwareButtonAllPressRecognizer",
  "SBCaptureHardwareButtonLightPressRecognizer",
  "SBCaptureButtonGestureRecognizer",
  "_UIButtonFeedbackGenerator",
  "_UIPhysicalButtonInteraction"
];
dynClasses.forEach(function (c) {
  ["Began", "Changed", "Ended", "Cancelled"].forEach(function (phase) {
    tryHook(c, "_dynamicButtons" + phase + ":withEvent:", function (self, orig, buttons, event) {
      orig(buttons, event);
      safeLogEvent(c + ".dyn" + phase, "btns=" + describeButtons(buttons) + " evt=" + String(event));
    });
  });
  tryHook(c, "_shouldReceiveDynamicButton:", function (self, orig, button) {
    var ans = orig(button);
    safeLogEvent(c + ".shouldReceive", "btn=" + describeBtn(button) + " -> " + String(ans));
    return ans;
  });
  tryHook(c, "dynamicButtonsBegan:withEvent:", function (self, orig, buttons, event) {
    orig(buttons, event);
    safeLogEvent(c + ".Began", "btns=" + describeButtons(buttons) + " evt=" + String(event));
  });
});

// 2. Hardware button handlers for Camera Control / Capture button
var hwClasses = [
  "SBCaptureHardwareButton",
  "SBCaptureHardwareButtonActions",
  "SBCaptureButtonRestrictionCoordinator",
  "SBCaptureButtonInteraction",
  "SBCaptureButtonPolicy",
  "SBHardwareButtonService"
];
var hwSels = [
  "performActionsForButtonDown:",
  "performActionsForButtonUp:",
  "performActionsForButtonLongPress:",
  "handleButtonEvent:",
  "_handleCaptureButtonEvent:",
  "singlePressUp:",
  "singlePressDown:",
  "lightPressBegan:",
  "lightPressEnded:",
  "buttonStateChanged:",
  "_dynamicButtonChanged:",
  "setActive:"
];
hwClasses.forEach(function (c) {
  hwSels.forEach(function (sel) {
    tryHook(c, sel, function (self, orig, a1, a2) {
      var r = orig(a1, a2);
      safeLogEvent(c + "." + sel, "a1=" + describeBtn(a1) + (a2 !== undefined ? " a2=" + String(a2) : ""));
      return r;
    });
  });
});

// 3. Direct gesture state / UIPhysicalButtonEvent dispatch hooks (light press & slide/scroll)
[
  ["SBCaptureHardwareButtonFullPressRecognizer", "setState:"],
  ["SBCaptureHardwareButtonFullPressRecognizer", "touchesBegan:withEvent:"],
  ["SBCaptureHardwareButtonFullPressRecognizer", "touchesMoved:withEvent:"],
  ["SBCaptureHardwareButtonFullPressRecognizer", "touchesEnded:withEvent:"],
  ["SBBannerManager", "_presentBannerForContext:"],
  ["SBBannerController", "presentBannerViewController:"]
].forEach(function (pair) {
  if (/Banner/.test(pair[0])) return;
  tryHook(pair[0], pair[1], function (self, orig, a1, a2) {
    var r = orig(a1, a2);
    safeLogEvent(pair[0] + "." + pair[1], "a1=" + String(a1) + (a2 !== undefined ? " a2=" + String(a2) : ""));
    return r;
  });
});

// 4. Hook physical button event class getters/init if present (very low rate - only fires on button press/slide)
tryHook("UIWindow", "_sendPhysicalButtonEvent:", function (self, orig, event) {
  orig(event);
  safeLogEvent("UIWindow.sendPhysBtn", describeBtn(event));
});
tryHook("UIWindow", "sendEvent:", function (self, orig, event) {
  orig(event);
  // Only log non-touch events (physical button / dynamic button = type != 0)
  if (!isCC() || events >= maxEv() || !event) return;
  try {
    var t = Number(event.type());
    if (t !== 0) safeLogEvent("UIWindow.event", "type=" + t + " " + String(event));
  } catch (_) {}
});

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

function run() {
  if (!on || done) return;
  if (String(pref("target") || "Control Center") === "Camera Control") {
    done = true;
    log("[CC] === Sẵn sàng ghi log Camera Control (tối đa " + maxEv() + " dòng) ===");
    log("[CC] Đã hook " + hookedList.length + " hàm: " + hookedList.join(", "));
    log("[CC] Hãy thử: 1) Ấn nhẹ (light press)  2) Vuốt/cuộn  3) Ấn nhẹ 2 lần  4) Ấn mạnh (full press)");
    return;
  }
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
onPrefs(function () { done = false; events = 0; run(); });
onSwitch(function (s) { on = !!s; done = false; events = 0; });
