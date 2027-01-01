// Debug All Tweaks 1.1.0
// Ghi log toàn diện mọi tweak đang chạy (an toàn, giới hạn tốc độ chống lag/crash).
var enabled = true;
var winStart = Date.now(), logCount = 0, MAX_LOGS_PER_MIN = 240;
var lastState = { locked: null, ccOpen: null, overlaySig: "", auth: null, sbSig: "" };

function flag(k, def) {
  var v = pref(k);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function dlog(tag, msg) {
  if (!enabled) return;
  var now = Date.now();
  if (now - winStart > 60000) { winStart = now; logCount = 0; }
  if (++logCount > MAX_LOGS_PER_MIN) return;
  log("[DBG:" + tag + "] " + msg);
}
function safeCls(n) { try { return cls(n); } catch (_) { return null; } }
function cname(o) { try { return o && o.class ? String(o.class()) : "?"; } catch (_) { return "?"; } }
function parseFrame(v) {
  try {
    var f = v.frame();
    if (!f) return null;
    if (Array.isArray(f) && f.length === 4) return [Number(f[0]), Number(f[1]), Number(f[2]), Number(f[3])];
    var nums = String(f).match(/-?\d+(\.\d+)?/g);
    if (nums && nums.length >= 4) return [parseFloat(nums[0]), parseFloat(nums[1]), parseFloat(nums[2]), parseFloat(nums[3])];
  } catch (_) {}
  return null;
}
function fmtFrame(v) {
  var f = parseFrame(v);
  if (!f) return "?";
  return Math.round(f[0]) + "," + Math.round(f[1]) + "," + Math.round(f[2]) + "x" + Math.round(f[3]);
}
function hasSel(obj, sel) {
  try { return !!(obj && obj.respondsToSelector_ && obj.respondsToSelector_(sel)); } catch (_) { return false; }
}

function readLock() {
  try { var m = safeCls("SBLockScreenManager"); return !!(m && m.sharedInstance().isUILocked()); } catch (_) { return null; }
}
function readAuth() {
  try {
    var a = safeCls("SBFUserAuthenticationController");
    if (a && hasSel(a.sharedInstance(), "isAuthenticated")) return !!Number(a.sharedInstance().isAuthenticated());
  } catch (_) {}
  return null;
}

function readBrightnessInfo() {
  var out = [];
  try {
    var BSC = safeCls("BrightnessSystemClient");
    if (BSC) {
      var bsc = BSC.alloc().init();
      if (hasSel(bsc, "copyPropertyForKey:")) {
        var p = bsc.copyPropertyForKey_("DisplayBrightness");
        if (p && hasSel(p, "objectForKey:")) out.push("BSC=" + Number(p.objectForKey_("Brightness")).toFixed(2));
        else out.push("BSC=" + String(p).slice(0, 20));
      }
    }
  } catch (_) { out.push("BSC=ERR"); }
  try { var bc = safeCls("SBBrightnessController").sharedInstance(); if (hasSel(bc, "brightnessLevel")) out.push("BC=" + Number(bc.brightnessLevel()).toFixed(2)); } catch (_) {}
  try { var sc = safeCls("UIScreen").mainScreen(); if (sc) out.push("Screen=" + Number(sc.brightness()).toFixed(2)); } catch (_) {}
  return out.join(" ") || "n/a";
}

function readVolumeInfo() {
  var out = [];
  try { var aas = safeCls("AVAudioSession").sharedInstance(); if (hasSel(aas, "outputVolume")) out.push("AAS=" + Number(aas.outputVolume()).toFixed(2)); } catch (_) {}
  try {
    var mc = safeCls("SBMediaController").sharedInstance();
    if (hasSel(mc, "volume")) out.push("MC=" + Number(mc.volume()).toFixed(2));
    if (hasSel(mc, "isRingerMuted")) out.push("MC.Muted=" + !!Number(mc.isRingerMuted()));
  } catch (_) {}
  try {
    var rc = safeCls("UIApplication").sharedApplication().ringerControl();
    if (rc) {
      if (hasSel(rc, "isRingerMuted")) out.push("RC.Muted=" + !!Number(rc.isRingerMuted()));
      if (hasSel(rc, "volume")) out.push("RC.Vol=" + Number(rc.volume()).toFixed(2));
    }
  } catch (_) {}
  try {
    var vc = safeCls("SBVolumeControl").sharedInstance();
    if (vc) {
      if (hasSel(vc, "_effectiveVolume")) out.push("VC.eff=" + Number(vc._effectiveVolume()).toFixed(2));
      if (hasSel(vc, "_ringerVolume")) out.push("VC.rng=" + Number(vc._ringerVolume()).toFixed(2));
      if (hasSel(vc, "ringerVolume")) out.push("VC.rng2=" + Number(vc.ringerVolume()).toFixed(2));
      if (hasSel(vc, "setRingerMuted:")) out.push("VC.setMute=OK");
    }
  } catch (_) {}
  return out.join(" ") || "n/a";
}

function dumpStatusBarItems(force) {
  if (!flag("dumpStatusBar", true)) return;
  var items = [];
  try {
    var sv = views("_UIStatusBarStringView") || [];
    for (var i = 0; i < Math.min(20, sv.length); i++) {
      var v = sv[i];
      var t = "";
      try { t = String(v.text() || ""); } catch (_) {}
      items.push('["' + t.replace(/\n/g, "\\n").slice(0, 24) + '" @' + fmtFrame(v) + "]");
    }
  } catch (_) {}
  var sig = items.join(" ");
  if (!force && flag("onlyChanges", true) && sig === lastState.sbSig) return;
  lastState.sbSig = sig;
  dlog("SB", "StringViews(" + items.length + "): " + (sig || "(none)"));
}

function probeAllClasses() {
  if (!flag("dumpClasses", true)) return;
  dlog("SYS", "model=" + (device && device.model) + " iOS=" + (device && device.system) + " scale=" + (device && device.scale));
  dlog("SYS", "locked=" + readLock() + " auth=" + readAuth());
  dlog("HW", "BRIGHTNESS: " + readBrightnessInfo());
  dlog("HW", "VOLUME/RINGER: " + readVolumeInfo());

  var probes = [
    ["SBLockScreenBiometricAuthenticationCoordinator", ["biometricEventMonitor:handleBiometricEvent:", "handleBiometricEvent:"]],
    ["SBUIBiometricResource", ["biometricEventMonitor:handleBiometricEvent:", "_setAuthenticated:"]],
    ["SBDashBoardBiometricUnlockController", ["handleBiometricEvent:"]],
    ["CSCoverSheetBiometricUnlockController", ["handleBiometricEvent:"]],
    ["CSCoverSheetViewController", ["handleBiometricEvent:", "setAuthenticated:"]],
    ["SBFUserAuthenticationController", ["isAuthenticated", "_noteFinishedWithAuthenticationState:forKeybagState:"]],
    ["SBLockScreenManager", ["isUILocked", "unlockUIFromSource:withOptions:", "coverSheetViewController", "lockScreenViewControllerRequestsUnlock"]],
    ["SBCaptureHardwareButton", ["requestActiveScanningModeForReason:", "_handleButtonDownAtTimestamp:isAccessibilityEvent:"]],
    ["SBCaptureHardwareButtonAppActivator", ["activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:"]],
    ["BrightnessSystemClient", ["copyPropertyForKey:", "setProperty:forKey:"]],
    ["SBBrightnessController", ["brightnessLevel", "setBrightnessLevel:", "setBrightnessLevel:animated:"]],
    ["SBVolumeControl", ["_effectiveVolume", "_ringerVolume", "ringerVolume", "setActiveCategoryVolume:", "_setRingerVolume:", "setRingerMuted:"]],
    ["AVSystemController", ["setVolumeTo:forCategory:"]],
    ["CCUIContentModuleContentContainerView", ["setBackgroundColor:"]],
    ["SBDockView", ["layoutSubviews"]],
    ["MTMaterialView", ["layoutSubviews", "recipeName"]],
    ["_UIStatusBarStringView", ["text", "setText:"]],
    ["_UIStatusBarCellularSignalView", ["setNumberOfActiveBars:", "setDualSubscriber:"]]
  ];

  for (var i = 0; i < probes.length; i++) {
    var cn = probes[i][0], sels = probes[i][1];
    var c = safeCls(cn);
    if (!c) { dlog("PROBE", cn + " = MISSING"); continue; }
    var inst = null;
    try { if (hasSel(c, "sharedInstance")) inst = c.sharedInstance(); } catch (_) {}
    try { if (!inst && hasSel(c, "sharedAVSystemController")) inst = c.sharedAVSystemController(); } catch (_) {}
    var target = inst || c;
    var okSels = [], missSels = [];
    for (var s = 0; s < sels.length; s++) {
      var sel = sels[s];
      var found = hasSel(target, sel);
      if (!found && hasSel(c, "instancesRespondToSelector:")) {
        try { found = !!c.instancesRespondToSelector_(sel); } catch (_) {}
      }
      if (found) okSels.push(sel); else missSels.push(sel);
    }
    dlog("PROBE", cn + " OK=[" + okSels.join(",") + "]" + (missSels.length ? " MISS=[" + missSels.join(",") + "]" : ""));
  }
}

function allWindows() {
  var seen = {}, out = [];
  function add(w) { if (!w) return; var s = String(w); if (seen[s]) return; seen[s] = true; out.push(w); }
  try { var l = views("UIWindow") || []; for (var i = 0; i < l.length; i++) add(l[i]); } catch (_) {}
  try {
    var app = safeCls("UIApplication").sharedApplication();
    if (hasSel(app, "connectedScenes")) {
      var sc = app.connectedScenes().allObjects();
      for (var j = 0; j < Number(sc.count()); j++) {
        var ws = sc.objectAtIndex_(j).windows();
        for (var k = 0; k < Number(ws.count()); k++) add(ws.objectAtIndex_(k));
      }
    }
  } catch (_) {}
  return out;
}

function collectTopLabels(v, depth, out) {
  if (!v || depth > 5 || out.length >= 24) return;
  var n = cname(v);
  if (n.indexOf("Label") >= 0 || n.indexOf("StringView") >= 0) {
    var f = parseFrame(v);
    var txt = "";
    try { txt = String(v.text() || "").replace(/\n/g, "\\n"); } catch (_) {}
    if (f && f[1] < 140 && txt.length > 0) {
      var id = "";
      try { if (hasSel(v, "accessibilityIdentifier")) id = String(v.accessibilityIdentifier() || ""); } catch (_) {}
      out.push(n + "[" + fmtFrame(v) + "]" + (id ? " id=" + id : "") + '="' + txt.slice(0, 28) + '"');
    }
  }
  try {
    var subs = v.subviews();
    if (!subs) return;
    var cnt = Math.min(24, Number(subs.count()));
    for (var i = 0; i < cnt; i++) collectTopLabels(subs.objectAtIndex_(i), depth + 1, out);
  } catch (_) {}
}

function scanOverlays(force) {
  if (!flag("dumpOverlays", true)) return;
  var wins = allWindows();
  var items = [];
  for (var i = 0; i < wins.length; i++) {
    var w = wins[i];
    var f = parseFrame(w);
    var lvl = 0, tag = 0;
    try { lvl = Number(w.windowLevel()); } catch (_) {}
    try { tag = Number(w.tag()); } catch (_) {}
    var isSmall = f && (f[3] < 160 || f[2] < 280);
    if (isSmall || lvl >= 1000 || tag > 0) {
      var id = "";
      try { if (hasSel(w, "accessibilityIdentifier")) id = String(w.accessibilityIdentifier() || ""); } catch (_) {}
      var labels = [];
      collectTopLabels(w, 0, labels);
      items.push(cname(w) + " lvl=" + lvl + " tag=" + tag + " [" + fmtFrame(w) + "]" + (id ? " id=" + id : "") + (labels.length ? " -> " + labels.slice(0, 5).join(" ; ") : ""));
    }
  }
  var sig = items.join(" | ");
  if (!force && flag("onlyChanges", true) && sig === lastState.overlaySig) return;
  lastState.overlaySig = sig;
  dlog("OVERLAY", "totalWin=" + wins.length + " matches=" + items.length);
  for (var j = 0; j < Math.min(16, items.length); j++) dlog("OVERLAY", "  " + items[j]);
}

function checkState(force) {
  var onlyChg = flag("onlyChanges", true);
  if (flag("watchLock", true)) {
    var l = readLock(), a = readAuth();
    if (force || !onlyChg || l !== lastState.locked || a !== lastState.auth) {
      lastState.locked = l; lastState.auth = a;
      dlog("LOCK", "locked=" + l + " auth=" + a);
    }
  }
  if (flag("watchCC", true)) {
    var ccMods = [], mats = [];
    try { ccMods = views("CCUIContentModuleContentContainerView") || []; } catch (_) {}
    try { mats = views("MTMaterialView") || []; } catch (_) {}
    var open = false;
    try {
      var ws = views("UIWindow") || [];
      for (var i = 0; i < ws.length; i++) {
        if (/ControlCenter|CCUI/i.test(cname(ws[i])) && !ws[i].isHidden() && Number(ws[i].alpha()) > 0.05) { open = true; break; }
      }
    } catch (_) {}
    if (force || !onlyChg || open !== lastState.ccOpen) {
      lastState.ccOpen = open;
      dlog("CC", "open=" + open + " containers=" + ccMods.length + " materials=" + mats.length);
    }
  }
  dumpStatusBarItems(force);
  scanOverlays(force);
}

function installBioHooks() {
  if (!flag("watchBio", true)) return;
  var targets = [
    ["SBLockScreenBiometricAuthenticationCoordinator", "biometricEventMonitor:handleBiometricEvent:", 1],
    ["SBUIBiometricResource", "biometricEventMonitor:handleBiometricEvent:", 1],
    ["SBDashBoardBiometricUnlockController", "handleBiometricEvent:", 0],
    ["CSCoverSheetBiometricUnlockController", "handleBiometricEvent:", 0],
    ["CSCoverSheetViewController", "handleBiometricEvent:", 0]
  ];
  var count = 0;
  for (var i = 0; i < targets.length; i++) {
    (function (t) {
      try {
        if (!safeCls(t[0])) return;
        var ok = hook(t[0], t[1], function (self, orig, a1, a2) {
          orig();
          var ev = t[2] === 1 ? a2 : a1;
          dlog("BIO", t[0] + " event=" + Number(ev) + " locked=" + readLock() + " auth=" + readAuth());
        });
        if (ok) count++;
      } catch (_) {}
    })(targets[i]);
  }
  dlog("BIO", "installed " + count + " bio watch hook(s)");
}

var timer = 0;
function startLoop() {
  var iv = Number(pref("dumpInterval"));
  if (isNaN(iv)) iv = 8;
  if (iv <= 0) return;
  var mine = ++timer;
  function tick() {
    if (mine !== timer || !enabled) return;
    checkState(false);
    after(Math.max(2, iv), tick);
  }
  after(Math.max(2, iv), tick);
}

dlog("INIT", "DebugAll 1.1.0 started");
after(1.0, function () {
  probeAllClasses();
  checkState(true);
  installBioHooks();
  startLoop();
});

onPrefs(function () {
  dlog("INIT", "Prefs changed -> re-running full snapshot");
  probeAllClasses();
  checkState(true);
  startLoop();
});
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) { probeAllClasses(); checkState(true); startLoop(); }
  else { timer++; }
});
