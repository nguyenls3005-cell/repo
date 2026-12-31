// CameraControl 2.0.0
// Light-press Camera Control button → floating black dock (giống video)
// Vuốt chọn → double light-press kích hoạt
// Hard press vẫn mở Camera bình thường
// Actions mặc định: Screenshot, Flashlight, Facebook, YouTube + custom

var enabled = true;
var DOCK_TAG = 770100;
var selectedIndex = 0;
var dockVisible = false;
var dockView = null;
var lastLightPress = 0;
var lightPressCount = 0;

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

  // custom: mỗi dòng "Title|scheme://" hoặc "Title|https://..."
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
      log("[CameraControl] Screenshot");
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
          log("[CameraControl] Flashlight " + (on ? "OFF" : "ON"));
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
        log("[CameraControl] Open " + act.scheme);
      }
    }
  } catch (e) {
    log("[CameraControl] runAction error: " + e);
  }
}

// ---------- dock UI (black continuous pill giống video) ----------
function makePill(title, icon, selected) {
  var pill = cls("UIView").alloc().initWithFrame_([0, 0, 110, 44]);
  pill.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.07, selected ? 0.95 : 0.72));
  pill.layer().setCornerRadius_(22);
  try { pill.layer().setCornerCurve_("continuous"); } catch (_) {}
  pill.layer().setBorderWidth_(selected ? 1.5 : 0);
  try {
    pill.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.4).CGColor());
  } catch (_) {}

  var label = cls("UILabel").alloc().initWithFrame_([6, 0, 98, 44]);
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
  hideDock();
  var actions = getActions();
  if (!actions.length) return;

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
  } catch (_) {}
  if (!win) return;

  var wb = win.bounds();
  var totalW = actions.length * 118 + 20;
  var startX = Math.max(10, (wb[2] - totalW) / 2);
  var y = Math.max(60, wb[3] * 0.16);

  var container = cls("UIView").alloc().initWithFrame_([0, y, wb[2], 56]);
  container.setTag_(DOCK_TAG);
  container.setUserInteractionEnabled_(true);
  container.setBackgroundColor_(cls("UIColor").clearColor());
  try { whenGone(container, "setHidden:", 1); } catch (_) {}

  for (var j = 0; j < actions.length; j++) {
    var pill = makePill(actions[j].title, actions[j].icon, j === selectedIndex);
    pill.setFrame_([startX + j * 118, 6, 110, 44]);
    pill.setTag_(1000 + j);
    container.addSubview_(pill);
  }

  win.addSubview_(container);
  dockView = container;
  dockVisible = true;

  after(4.5, function () {
    if (dockVisible) hideDock();
  });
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
        subs[i].setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.07, sel ? 0.95 : 0.72));
        subs[i].layer().setBorderWidth_(sel ? 1.5 : 0);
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

// ---------- light-press logic ----------
function onLightPress() {
  var now = Date.now();
  if (now - lastLightPress < 450) {
    lightPressCount++;
  } else {
    lightPressCount = 1;
  }
  lastLightPress = now;

  if (lightPressCount === 1) {
    if (!dockVisible) showDock();
    else moveSelection(1);
  } else if (lightPressCount >= 2) {
    activateSelected();
    lightPressCount = 0;
  }
}

function tryHookCameraButton() {
  var classes = [
    "SBCameraHardwareButton",
    "SBActionHardwareButton",
    "SBRingerHardwareButton"
  ];
  var methods = [
    "performActionsForButtonDown:",
    "performActionsForButtonUp:",
    "performActionsForButtonLongPress:",
    "singlePressUp:",
    "singlePressDown:"
  ];

  for (var c = 0; c < classes.length; c++) {
    for (var m = 0; m < methods.length; m++) {
      try {
        (function (clsName, methodName) {
          hook(clsName, methodName, function (self, orig) {
            var args = Array.prototype.slice.call(arguments, 2);
            if (enabled && flag("useHardware", true)) {
              if (methodName.indexOf("LongPress") < 0) {
                onLightPress();
              }
            }
            return orig.apply(self, args);
          });
          log("[CameraControl] hooked " + clsName + " " + methodName);
        })(classes[c], methods[m]);
      } catch (_) {}
    }
  }
}

// ---------- lifecycle ----------
function restore() {
  hideDock();
  lightPressCount = 0;
}

after(1.5, function () {
  tryHookCameraButton();
  log("[CameraControl] 2.0.0 ready");
});

every(3.0, function () {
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
});

onPrefs(function () {
  restore();
});

onSwitch(function (s) {
  enabled = !!s;
  if (!enabled) restore();
});

// Fallback: nếu hardware không bắt được, có thể gọi từ ngoài
try {
  globalThis.CameraControl_show = function () { if (enabled) showDock(); };
  globalThis.CameraControl_hide = hideDock;
} catch (_) {}
