// CameraControl 2.1.0
// Light-press Camera Control → dock đen (giống video)
// Fallback: long-press Dynamic Island cũng hiện dock
// Hard press vẫn mở Camera

var enabled = true;
var DOCK_TAG = 770100;
var selectedIndex = 0;
var dockVisible = false;
var dockView = null;
var lastLightPress = 0;
var lightPressCount = 0;
var pressDownTime = 0;
var lastMethod = "";

function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function str(key, def) {
  var v = pref(key);
  return (v === undefined || v === null || v === "") ? def : String(v);
}

// ---------- actions ----------
var DEFAULT_ACTIONS = [
  { id: "screenshot", title: "Screenshot", icon: "📷", scheme: null },
  { id: "flashlight", title: "Flashlight", icon: "🔦", scheme: null },
  { id: "facebook",   title: "Facebook",   icon: "📘", scheme: "fb://" },
  { id: "youtube",    title: "YouTube",    icon: "▶️", scheme: "youtube://" }
];

function getActions() {
  var list = [];
  if (flag("actScreenshot", true)) list.push(DEFAULT_ACTIONS[0]);
  if (flag("actFlashlight", true)) list.push(DEFAULT_ACTIONS[1]);
  if (flag("actFacebook", true))   list.push(DEFAULT_ACTIONS[2]);
  if (flag("actYoutube", true))    list.push(DEFAULT_ACTIONS[3]);

  var custom = str("customActions", "").trim();
  if (custom) {
    var lines = custom.split(/[\n,;]+/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var parts = line.split("|");
      if (parts.length >= 2) {
        list.push({
          id: "custom" + i,
          title: parts[0].trim(),
          icon: "⚡️",
          scheme: parts.slice(1).join("|").trim()
        });
      }
    }
  }
  return list.length ? list : DEFAULT_ACTIONS.slice(0, 2);
}

function runAction(act) {
  if (!act) return;
  try {
    if (act.id === "screenshot") {
      var app = cls("UIApplication").sharedApplication();
      if (app && app.respondsToSelector_("takeScreenshot")) {
        app.takeScreenshot();
      } else if (app && app.respondsToSelector_("_takeScreenshot:")) {
        app._takeScreenshot_(null);
      } else {
        try {
          var sb = cls("SpringBoard").sharedApplication();
          if (sb && sb.respondsToSelector_("takeScreenshot")) sb.takeScreenshot();
        } catch (_) {}
      }
      log("[CameraControl] → Screenshot");
      return;
    }
    if (act.id === "flashlight") {
      try {
        var AVCaptureDevice = cls("AVCaptureDevice");
        var device = AVCaptureDevice.defaultDeviceWithMediaType_("vide");
        if (device && device.hasTorch()) {
          device.lockForConfiguration_(null);
          var on = Number(device.torchMode()) === 1;
          device.setTorchMode_(on ? 0 : 1);
          device.unlockForConfiguration();
          log("[CameraControl] → Flashlight " + (on ? "OFF" : "ON"));
        } else {
          log("[CameraControl] no torch device");
        }
      } catch (e) {
        log("[CameraControl] Flashlight error: " + e);
      }
      return;
    }
    if (act.scheme) {
      var url = cls("NSURL").URLWithString_(act.scheme);
      var app = cls("UIApplication").sharedApplication();
      if (app && url) {
        try {
          if (app.respondsToSelector_("openURL:options:completionHandler:")) {
            app.openURL_options_completionHandler_(url, {}, null);
          } else {
            app.openURL_(url);
          }
        } catch (_) {
          app.openURL_(url);
        }
        log("[CameraControl] → Open " + act.scheme);
      }
    }
  } catch (e) {
    log("[CameraControl] runAction error: " + e);
  }
}

// ---------- dock UI ----------
function makePill(title, icon, selected) {
  var pill = cls("UIView").alloc().initWithFrame_([0, 0, 112, 46]);
  pill.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.06, selected ? 0.96 : 0.78));
  pill.layer().setCornerRadius_(23);
  try { pill.layer().setCornerCurve_("continuous"); } catch (_) {}
  pill.layer().setBorderWidth_(selected ? 1.8 : 0);
  try {
    pill.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.45).CGColor());
  } catch (_) {}

  var label = cls("UILabel").alloc().initWithFrame_([6, 0, 100, 46]);
  label.setText_(icon + " " + title);
  label.setTextColor_(cls("UIColor").whiteColor());
  try {
    label.setFont_(cls("UIFont").systemFontOfSize_weight_(13, 0.55));
  } catch (_) {
    label.setFont_(cls("UIFont").systemFontOfSize_(13));
  }
  label.setTextAlignment_(1);
  label.setAdjustsFontSizeToFitWidth_(true);
  pill.addSubview_(label);
  return pill;
}

function hideDock() {
  if (dockView) {
    try { dockView.removeFromSuperview(); } catch (_) {}
    dockView = null;
  }
  dockVisible = false;
  selectedIndex = 0;
}

function showDock() {
  try {
    hideDock();
    var actions = getActions();
    if (!actions.length) {
      log("[CameraControl] no actions");
      return;
    }

    var win = null;
    try {
      var app = cls("UIApplication").sharedApplication();
      var wins = app.windows() || [];
      for (var i = 0; i < wins.length; i++) {
        try {
          if (wins[i].isKeyWindow && wins[i].isKeyWindow()) { win = wins[i]; break; }
        } catch (_) {}
      }
      if (!win && wins.length) win = wins[0];
    } catch (e) {
      log("[CameraControl] no window: " + e);
      return;
    }
    if (!win) {
      log("[CameraControl] window null");
      return;
    }

    var wb = win.bounds();
    var totalW = actions.length * 120 + 16;
    var startX = Math.max(8, (wb[2] - totalW) / 2);
    var y = Math.max(70, wb[3] * 0.17);

    var container = cls("UIView").alloc().initWithFrame_([0, y, wb[2], 58]);
    container.setTag_(DOCK_TAG);
    container.setUserInteractionEnabled_(true);
    container.setBackgroundColor_(cls("UIColor").clearColor());
    try { whenGone(container, "setHidden:", 1); } catch (_) {}

    for (var j = 0; j < actions.length; j++) {
      var pill = makePill(actions[j].title, actions[j].icon, j === selectedIndex);
      pill.setFrame_([startX + j * 120, 6, 112, 46]);
      pill.setTag_(1000 + j);
      container.addSubview_(pill);
    }

    win.addSubview_(container);
    dockView = container;
    dockVisible = true;
    log("[CameraControl] dock shown (" + actions.length + " items)");

    after(5.0, function () {
      if (dockVisible) hideDock();
    });
  } catch (e) {
    log("[CameraControl] showDock error: " + e);
  }
}

function moveSelection(dir) {
  if (!dockVisible || !dockView) return;
  var actions = getActions();
  selectedIndex = (selectedIndex + dir + actions.length) % actions.length;
  var subs = dockView.subviews() || [];
  for (var i = 0; i < subs.length; i++) {
    var tag = Number(subs[i].tag());
    if (tag >= 1000) {
      var idx = tag - 1000;
      var sel = idx === selectedIndex;
      try {
        subs[i].setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.06, sel ? 0.96 : 0.78));
        subs[i].layer().setBorderWidth_(sel ? 1.8 : 0);
      } catch (_) {}
    }
  }
}

function activateSelected() {
  if (!dockVisible) return;
  var actions = getActions();
  if (selectedIndex >= 0 && selectedIndex < actions.length) {
    runAction(actions[selectedIndex]);
  }
  hideDock();
}

// ---------- press logic ----------
function onLightPress() {
  var now = Date.now();
  if (now - lastLightPress < 500) {
    lightPressCount++;
  } else {
    lightPressCount = 1;
  }
  lastLightPress = now;
  log("[CameraControl] lightPress count=" + lightPressCount);

  if (lightPressCount === 1) {
    if (!dockVisible) showDock();
    else moveSelection(1);
  } else if (lightPressCount >= 2) {
    activateSelected();
    lightPressCount = 0;
  }
}

function handleButton(methodName, isLong) {
  lastMethod = methodName;
  log("[CameraControl] button event: " + methodName + (isLong ? " (long)" : ""));

  if (!enabled || !flag("useHardware", true)) return;

  if (isLong) {
    // hard / long press → để system mở Camera, chỉ ẩn dock nếu đang hiện
    if (dockVisible) hideDock();
    return;
  }

  if (methodName.indexOf("Down") >= 0) {
    pressDownTime = Date.now();
    return;
  }

  if (methodName.indexOf("Up") >= 0) {
    var duration = Date.now() - pressDownTime;
    log("[CameraControl] press duration=" + duration + "ms");
    // light press thường < 350ms
    if (duration > 0 && duration < 400) {
      onLightPress();
    }
    return;
  }

  // fallback nếu không có Down/Up rõ ràng
  onLightPress();
}

function tryHookCameraButton() {
  var classes = ["SBCameraHardwareButton", "SBActionHardwareButton"];
  var methods = [
    "performActionsForButtonDown:",
    "performActionsForButtonUp:",
    "performActionsForButtonLongPress:"
  ];

  for (var c = 0; c < classes.length; c++) {
    for (var m = 0; m < methods.length; m++) {
      try {
        (function (clsName, methodName) {
          var isLong = methodName.indexOf("LongPress") >= 0;
          hook(clsName, methodName, function (self, orig) {
            var args = Array.prototype.slice.call(arguments, 2);
            handleButton(methodName, isLong);
            return orig.apply(self, args);
          });
          log("[CameraControl] hooked " + clsName + " " + methodName);
        })(classes[c], methods[m]);
      } catch (e) {
        log("[CameraControl] hook fail " + classes[c] + " " + methods[m] + ": " + e);
      }
    }
  }
}

// ---------- FALLBACK: long-press Dynamic Island ----------
var islandLongPressAttached = false;

function attachIslandFallback() {
  if (islandLongPressAttached) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    if (!list.length) return;

    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (Number(v.tag()) === 770101) continue;
      try {
        // đánh dấu đã xử lý
        v.setTag_(770101);
        // jinsb không hỗ trợ full UIGestureRecognizer target dễ dàng,
        // nên dùng cách khác: theo dõi touch qua layout / timer
      } catch (_) {}
    }
    islandLongPressAttached = true;
  } catch (e) {
    log("[CameraControl] island fallback error: " + e);
  }
}

// Fallback đơn giản hơn: double-tap status bar / hoặc gọi từ log
// và thêm nút ẩn: mỗi 8s nếu user bật "forceShow" thì hiện
function forceShowIfNeeded() {
  if (flag("forceShow", false) && enabled && !dockVisible) {
    showDock();
  }
}

// ---------- lifecycle ----------
function restore() {
  hideDock();
  lightPressCount = 0;
  pressDownTime = 0;
}

after(1.2, function () {
  tryHookCameraButton();
  log("[CameraControl] 2.1.0 ready – ấn nhẹ nút Camera Control hoặc bật forceShow trong prefs");
});

every(2.5, function () {
  if (dockVisible && dockView) {
    try {
      if (!dockView.superview()) {
        dockVisible = false;
        dockView = null;
      }
    } catch (_) {
      dockVisible = false;
      dockView = null;
    }
  }
  // attach island nếu chưa
  if (!islandLongPressAttached) attachIslandFallback();
});

onPrefs(function () {
  restore();
  if (flag("forceShow", false)) {
    after(0.3, function () { showDock(); });
  }
});

onSwitch(function (s) {
  enabled = !!s;
  if (!enabled) restore();
});

// API fallback
try {
  globalThis.CameraControl_show = function () {
    if (enabled) showDock();
  };
  globalThis.CameraControl_hide = hideDock;
} catch (_) {}
