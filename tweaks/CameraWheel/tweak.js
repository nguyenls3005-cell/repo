// CameraWheel 4.4.0
// - Sửa dứt điểm lỗi không tắt/bật được chuông (thử ringerControl, SBMediaController, SBVolumeControl, fallback AVSystemController)
// - Nút & icon đẹp hơn: nền kính tròn mờ dưới icon đang chọn + SF Symbols sắc nét
// - Thêm tuỳ chọn hideLabel ("Ẩn tên") để ẩn tên các mục khi cuộn chọn
// - Giữ animation cuộn mượt bằng UIView.beginAnimations_context_
var ACT = "SBCaptureHardwareButtonAppActivator", HW = "SBCaptureHardwareButton";
var enabled = true, wheel = null, ui = null, shown = false, index = 0, holdTurn = 0;
var holding = false, touching = false, anchor = null, lastSlide = 0, pressAt = 0, ranAt = 0;
var openedAt = 0, firstPress = 0, downSerial = 0, countedSerial = -1, scan = null, hwBtn = null, lastScanTry = 0;
var adjustMode = null, adjustValue = 0, lastAdjApply = 0, lastInteractAt = 0, idleTimerRunning = false;
var lastKnown = { brightness: 0.5, volume: 0.5, ringervol: 0.7 };
var lastRingerMuted = false;
var loggedOnce = {};
var cache = { av: null, bsc: null, bc: null, blc: null, vc: null, mc: null, aas: null, rc: null, mpSlider: null, win: null };

var BUILTIN = {
  camera: { label: "CAMERA", app: "com.apple.camera" },
  photos: { label: "PHOTOS", app: "com.apple.mobileslideshow" },
  flashlight: { label: "FLASHLIGHT", symbol: "flashlight.on.fill" },
  screenshot: { label: "SCREENSHOT", symbol: "camera.viewfinder" },
  ringer: { label: "RING", symbol: "bell.fill" },
  brightness: { label: "ĐỘ SÁNG", symbol: "sun.max.fill", adjust: "brightness" },
  volume: { label: "ÂM LƯỢNG", symbol: "speaker.wave.2.fill", adjust: "volume" },
  ringervol: { label: "ÂM CHUÔNG", symbol: "bell.and.waves.left.and.right.fill", adjust: "ringervol" },
  music: { label: "MUSIC", app: "com.apple.Music" },
  facebook: { label: "FACEBOOK", app: "com.facebook.Facebook" },
  zalo: { label: "ZALO", app: "vn.com.vng.zingalo" }
};

function say(m) { log("[CameraWheel] " + m); }
function sayOnce(key, m) { if (!loggedOnce[key]) { loggedOnce[key] = true; say(m); } }
function flag(key, def) {
  var v = pref(key);
  if (v === undefined || v === null || v === "") return def;
  return !(v === false || v === 0 || v === "0" || v === "false");
}
function hardOnly() { return String(pref("openMode") || "").indexOf("Phải bấm") === 0; }
function locked() {
  if (!enabled) return true;
  try { return !!cls("SBLockScreenManager").sharedInstance().isUILocked(); } catch (_) { return false; }
}
function clamp01(v) {
  v = Number(v);
  if (isNaN(v) || !isFinite(v)) return null;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}
function numValid(v) {
  if (v === null || v === undefined || v === "") return null;
  var n = Number(v);
  if (isNaN(n) || !isFinite(n)) return null;
  return clamp01(n);
}

function parseHexColor(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return cls("UIColor").colorWithRed_green_blue_alpha_(
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
    1.0
  );
}

function accentColor() {
  var UIColor = cls("UIColor");
  var choice = String(pref("labelColor") || "Trắng");
  if (choice === "Vàng") return UIColor.systemYellowColor();
  if (choice === "Xanh dương") return UIColor.systemCyanColor ? UIColor.systemCyanColor() : UIColor.systemBlueColor();
  if (choice === "Xanh lá") return UIColor.systemGreenColor();
  if (choice === "Hồng") return UIColor.systemPinkColor();
  if (choice === "Cam") return UIColor.systemOrangeColor();
  if (choice === "Tùy chỉnh (HEX)") {
    var parsed = parseHexColor(pref("labelColorHex"));
    if (parsed) return parsed;
  }
  return UIColor.whiteColor();
}

function getAV() { if (!cache.av) try { cache.av = cls("AVSystemController").sharedAVSystemController(); } catch (_) {} return cache.av; }
function getBSC() { if (!cache.bsc) try { var C = cls("BrightnessSystemClient"); if (C) cache.bsc = C.alloc().init(); } catch (_) {} return cache.bsc; }
function getBC() { if (!cache.bc) try { cache.bc = cls("SBBrightnessController").sharedInstance(); } catch (_) {} return cache.bc; }
function getBLC() { if (!cache.blc) try { cache.blc = cls("SBBacklightController").sharedInstance(); } catch (_) {} return cache.blc; }
function getVC() { if (!cache.vc) try { cache.vc = cls("SBVolumeControl").sharedInstance(); } catch (_) {} return cache.vc; }
function getMC() { if (!cache.mc) try { cache.mc = cls("SBMediaController").sharedInstance(); } catch (_) {} return cache.mc; }
function getAAS() { if (!cache.aas) try { cache.aas = cls("AVAudioSession").sharedInstance(); } catch (_) {} return cache.aas; }
function ringer() {
  if (cache.rc) return cache.rc;
  var o = null;
  try { var app = cls("UIApplication").sharedApplication(); if (app && app.respondsToSelector_("ringerControl")) o = app.ringerControl(); } catch (_) {}
  cache.rc = o || getMC() || getVC();
  return cache.rc;
}
function getMPSlider() {
  if (cache.mpSlider) return cache.mpSlider;
  try {
    var MP = cls("MPVolumeView");
    if (!MP) return null;
    var mv = MP.alloc().initWithFrame_([0, 0, 10, 10]);
    var subs = mv.subviews();
    if (subs) {
      for (var i = 0; i < Number(subs.count()); i++) {
        var sv = subs.objectAtIndex_(i);
        if (sv && sv.respondsToSelector_("value") && sv.respondsToSelector_("setValue:")) {
          cache.mpSlider = sv;
          return sv;
        }
      }
    }
  } catch (_) {}
  return null;
}

function muted() {
  var list = [ringer(), getMC(), getVC()];
  for (var i = 0; i < list.length; i++) {
    try {
      var o = list[i];
      if (o && o.respondsToSelector_("isRingerMuted")) {
        var res = !!Number(o.isRingerMuted());
        lastRingerMuted = res;
        return res;
      }
    } catch (_) {}
  }
  return lastRingerMuted;
}

function setRingerMutedSafe(to) {
  to = !!to;
  var ok = false;
  var objs = [
    ["ringerControl", ringer()],
    ["SBMediaController", getMC()],
    ["SBVolumeControl", getVC()]
  ];
  for (var i = 0; i < objs.length; i++) {
    var name = objs[i][0], o = objs[i][1];
    try {
      if (o && o.respondsToSelector_("setRingerMuted:")) {
        o.setRingerMuted_(to);
        ok = true;
        say("Đã " + (to ? "TẮT" : "BẬT") + " chuông qua " + name);
        break;
      }
    } catch (e) {
      say("Lỗi " + name + ".setRingerMuted_: " + e);
    }
  }
  // Fallback phần cứng qua AVSystemController Ringtone
  if (!ok) {
    try {
      var av = getAV();
      if (av && av.respondsToSelector_("setVolumeTo:forCategory:")) {
        var targetVol = to ? 0.0 : (lastKnown.ringervol > 0.05 ? lastKnown.ringervol : 0.7);
        av.setVolumeTo_forCategory_(targetVol, "Ringtone");
        ok = true;
        say("Fallback AVSystemController(Ringtone)=" + targetVol.toFixed(2));
      }
    } catch (e2) { say("Lỗi fallback Ringtone: " + e2); }
  }
  if (!ok) {
    try {
      var vc = getVC();
      if (vc && vc.respondsToSelector_("toggleMute")) { vc.toggleMute(); ok = true; say("Đã toggleMute qua SBVolumeControl"); }
    } catch (_) {}
  }
  lastRingerMuted = to;
  return ok;
}

function extractBrightnessFromObj(prop) {
  if (prop === null || prop === undefined) return null;
  try {
    if (typeof prop === "number") return numValid(prop);
    if (prop.respondsToSelector_ && prop.respondsToSelector_("objectForKey:")) {
      var b = prop.objectForKey_("Brightness");
      if (b !== null && b !== undefined) return numValid(b.floatValue ? b.floatValue() : b);
    }
    if (prop.floatValue) return numValid(prop.floatValue());
  } catch (_) {}
  return null;
}

function readBrightness() {
  try {
    var bsc = getBSC();
    if (bsc && bsc.respondsToSelector_("copyPropertyForKey:")) {
      var val = extractBrightnessFromObj(bsc.copyPropertyForKey_("DisplayBrightness"));
      if (val !== null) return val;
    }
  } catch (_) {}
  try {
    var bc = getBC();
    if (bc) {
      if (bc.respondsToSelector_("brightnessLevel")) { var v2 = numValid(bc.brightnessLevel()); if (v2 !== null) return v2; }
      if (bc.respondsToSelector_("_brightnessLevel")) { var v2b = numValid(bc._brightnessLevel()); if (v2b !== null) return v2b; }
    }
  } catch (_) {}
  var sv = null;
  try { var sc = cls("UIScreen").mainScreen(); if (sc && sc.respondsToSelector_("brightness")) sv = numValid(sc.brightness()); } catch (_) {}
  try {
    var blc = getBLC();
    if (blc && blc.respondsToSelector_("backlightFactor")) {
      var v4 = numValid(blc.backlightFactor());
      if (v4 !== null && (v4 > 0.001 || sv === null)) return v4;
    }
  } catch (_) {}
  return sv !== null ? sv : lastKnown.brightness;
}

function readMediaVolume() {
  try { var aas = getAAS(); if (aas && aas.respondsToSelector_("outputVolume")) { var v1 = numValid(aas.outputVolume()); if (v1 !== null) return v1; } } catch (_) {}
  try { var mc = getMC(); if (mc && mc.respondsToSelector_("volume")) { var v2 = numValid(mc.volume()); if (v2 !== null) return v2; } } catch (_) {}
  try {
    var vc = getVC();
    if (vc) {
      if (vc.respondsToSelector_("_effectiveVolume")) { var v3 = numValid(vc._effectiveVolume()); if (v3 !== null) return v3; }
      if (vc.respondsToSelector_("volume")) { var v3b = numValid(vc.volume()); if (v3b !== null) return v3b; }
    }
  } catch (_) {}
  try { var sl = getMPSlider(); if (sl) { var v4 = numValid(sl.value()); if (v4 !== null) return v4; } } catch (_) {}
  return lastKnown.volume;
}

function readRingerVolume() {
  try {
    var vc = getVC();
    if (vc) {
      var sels = ["_ringerVolume", "ringerVolume", "lastKnownRingerVolume"];
      for (var i = 0; i < sels.length; i++) {
        if (vc.respondsToSelector_(sels[i])) {
          var v = numValid(vc[sels[i]]());
          if (v !== null) return v;
        }
      }
      if (vc.respondsToSelector_("volumeForCategory:")) {
        var vCat = numValid(vc.volumeForCategory_("Ringtone"));
        if (vCat !== null) return vCat;
      }
    }
  } catch (_) {}
  try {
    var rc = ringer();
    if (rc && rc.respondsToSelector_("volume")) { var vr = numValid(rc.volume()); if (vr !== null) return vr; }
    var mc = getMC();
    if (mc && mc.respondsToSelector_("ringerVolume")) { var vm = numValid(mc.ringerVolume()); if (vm !== null) return vm; }
  } catch (_) {}
  if (muted()) return 0;
  return lastKnown.ringervol;
}

function getAdjustValue(kind) {
  var v = kind === "brightness" ? readBrightness() : (kind === "ringervol" ? readRingerVolume() : readMediaVolume());
  if (v === null) v = lastKnown[kind] !== undefined ? lastKnown[kind] : 0.5;
  lastKnown[kind] = v;
  return v;
}

function setBrightness(val) {
  var ok = false;
  try {
    var bsc = getBSC();
    if (bsc && bsc.respondsToSelector_("setProperty:forKey:")) {
      var dict = cls("NSDictionary").dictionaryWithObject_forKey_(cls("NSNumber").numberWithFloat_(val), "Brightness");
      bsc.setProperty_forKey_(dict, "DisplayBrightness");
      ok = true;
    }
  } catch (_) {}
  try {
    var bc = getBC();
    if (bc) {
      if (bc.respondsToSelector_("setBrightnessLevel:animated:")) { bc.setBrightnessLevel_animated_(val, false); ok = true; }
      else if (bc.respondsToSelector_("setBrightnessLevel:")) { bc.setBrightnessLevel_(val); ok = true; }
      if (bc.respondsToSelector_("_setBrightnessLevel:showHUD:")) { bc._setBrightnessLevel_showHUD_(val, false); ok = true; }
    }
  } catch (_) {}
  if (!ok) try { var blc = getBLC(); if (blc && blc.respondsToSelector_("setBacklightFactor:")) { blc.setBacklightFactor_(val); ok = true; } } catch (_) {}
  if (!ok) try { cls("UIScreen").mainScreen().setBrightness_(val); } catch (e) { sayOnce("br_err", "Lỗi chỉnh sáng: " + e); }
}

function setAdjustValue(kind, val) {
  val = clamp01(val);
  if (val === null) return;
  lastKnown[kind] = val;
  if (kind === "brightness") { setBrightness(val); return; }
  var cat = kind === "ringervol" ? "Ringtone" : "Audio/Video";
  var done = false;
  try {
    var av = getAV();
    if (av && av.respondsToSelector_("setVolumeTo:forCategory:")) { av.setVolumeTo_forCategory_(val, cat); done = true; }
  } catch (_) {}
  if (kind === "volume") {
    try { var vc = getVC(); if (vc && vc.respondsToSelector_("setActiveCategoryVolume:")) { vc.setActiveCategoryVolume_(val); done = true; } } catch (_) {}
    if (!done) try { var mc = getMC(); if (mc && mc.respondsToSelector_("setVolume:")) { mc.setVolume_(val); done = true; } } catch (_) {}
    if (!done) try { var sl = getMPSlider(); if (sl) { sl.setValue_animated_(val, false); done = true; } } catch (_) {}
  } else {
    try {
      var vc2 = getVC();
      if (vc2 && vc2.respondsToSelector_("_setRingerVolume:")) { vc2._setRingerVolume_(val); done = true; }
      else if (vc2 && vc2.respondsToSelector_("setRingerVolume:")) { vc2.setRingerVolume_(val); done = true; }
    } catch (_) {}
    setRingerMutedSafe(val <= 0.01);
  }
}

function adjustLabel(kind) {
  if (kind === "brightness") return "ĐỘ SÁNG";
  if (kind === "ringervol") return "ÂM CHUÔNG";
  return "ÂM LƯỢNG";
}
function adjustSymbol(kind, val) {
  if (kind === "brightness") return val < 0.35 ? "sun.min.fill" : "sun.max.fill";
  if (kind === "ringervol") return val <= 0.01 ? "bell.slash.fill" : "bell.and.waves.left.and.right.fill";
  if (val <= 0.01) return "speaker.slash.fill";
  return val < 0.5 ? "speaker.wave.1.fill" : "speaker.wave.2.fill";
}

function items() {
  var out = [];
  String(pref("menu") || "camera,photos,flashlight,screenshot,ringer,brightness,volume,ringervol").split(",").forEach(function (raw) {
    var s = raw.trim(), key = s.toLowerCase();
    if (key === "ringer" && muted()) out.push({ label: "IM LẶNG", symbol: "bell.slash.fill", isRinger: true });
    else if (key === "ringer") out.push({ label: "CHUÔNG", symbol: "bell.fill", isRinger: true });
    else if (BUILTIN[key]) out.push(BUILTIN[key]);
    else if (s.indexOf(".") > 0) out.push({ label: s.split(".").pop().toUpperCase(), app: s });
  });
  return out.length ? out : [BUILTIN.camera];
}

function icon(it) {
  var UIImage = cls("UIImage");
  if (it.symbol) {
    try {
      var img = UIImage.systemImageNamed_(it.symbol);
      var CFG = cls("UIImageSymbolConfiguration");
      if (CFG && img && img.respondsToSelector_("imageByApplyingSymbolConfiguration:")) {
        var cfg = CFG.configurationWithPointSize_weight_(19, 6);
        var styled = img.imageByApplyingSymbolConfiguration_(cfg);
        if (styled) return styled;
      }
      return img;
    } catch (_) {
      return UIImage.systemImageNamed_(it.symbol);
    }
  }
  return UIImage._applicationIconImageForBundleIdentifier_format_scale_(it.app, 2, Number(device.scale) || 3);
}

function build() {
  var win = cache.win;
  if (!win) {
    var list = views("SBSystemApertureContainerView") || [];
    win = list.length ? list[0].window() : null;
    if (win) cache.win = win;
  }
  if (!win) { sayOnce("no_win", "Không tìm thấy cửa sổ để gắn menu"); return false; }

  var b = win.bounds(), pct = Number(pref("posY")) || 68, all = items();
  var accent = accentColor();
  var UIView = cls("UIView"), UIColor = cls("UIColor");

  wheel = UIView.alloc().initWithFrame_([b[2] - 230, Math.round(b[3] * pct / 100) - 82, 230, 164]);
  wheel.setUserInteractionEnabled_(false);
  wheel.layer().setZPosition_(10001);
  whenGone(wheel, "setHidden:", 1);

  function add(v) {
    v.layer().setShadowOpacity_(0.5);
    v.layer().setShadowRadius_(4);
    v.layer().setShadowOffset_([0, 1]);
    wheel.addSubview_(v);
    return v;
  }

  // Nền kính tròn nổi bật sau icon đang chọn
  var badge = UIView.alloc().initWithFrame_([184, 60, 44, 44]);
  badge.setBackgroundColor_(UIColor.colorWithWhite_alpha_(0.08, 0.58));
  badge.layer().setCornerRadius_(22);
  badge.layer().setBorderWidth_(0.5);
  badge.layer().setBorderColor_(UIColor.colorWithWhite_alpha_(1, 0.2).CGColor());
  badge.layer().setShadowOpacity_(0.45);
  badge.layer().setShadowRadius_(6);
  badge.layer().setShadowOffset_([0, 2]);
  wheel.addSubview_(badge);

  var icons = all.map(function (it) {
    var v = cls("UIImageView").alloc().initWithFrame_([193, 69, 26, 26]);
    v.setContentMode_(1);
    v.setTintColor_(it.symbol ? accent : UIColor.whiteColor());
    v.setAlpha_(0);
    v.setImage_(icon(it));
    if (!it.symbol) {
      v.layer().setCornerRadius_(7);
      v.layer().setMasksToBounds_(true);
    }
    return add(v);
  });

  // Nhãn chính (ẩn khi bật hideLabel)
  var label = cls("UILabel").alloc().initWithFrame_([0, 66, 174, 32]);
  label.setTextAlignment_(2);
  label.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
  label.setTextColor_(accent);

  // Thanh trượt tối giản kiểu native khi chỉnh Độ sáng / Âm lượng / Âm chuông
  var adjIcon = cls("UIImageView").alloc().initWithFrame_([196, 10, 20, 20]);
  adjIcon.setContentMode_(1);
  adjIcon.setTintColor_(accent);
  adjIcon.setHidden_(true);
  add(adjIcon);

  var barBg = UIView.alloc().initWithFrame_([201, 36, 10, 114]);
  barBg.setBackgroundColor_(UIColor.colorWithWhite_alpha_(1, 0.24));
  barBg.layer().setCornerRadius_(5);
  barBg.layer().setMasksToBounds_(true);
  barBg.setHidden_(true);

  var barFill = UIView.alloc().initWithFrame_([0, 57, 10, 57]);
  barFill.setBackgroundColor_(accent);
  barFill.layer().setCornerRadius_(5);
  barBg.addSubview_(barFill);
  add(barBg);

  ui = { items: all, icons: icons, badge: badge, label: add(label), adjIcon: adjIcon, barBg: barBg, barFill: barFill, lastSym: "", accent: accent };
  win.addSubview_(wheel);
  return true;
}

function drawAdjust() {
  if (!ui || !adjustMode) return;
  var v = clamp01(adjustValue);
  if (v === null) v = 0;
  for (var i = 0; i < ui.icons.length; i++) ui.icons[i].setAlpha_(0);
  if (ui.badge) ui.badge.setHidden_(true);
  ui.barBg.setHidden_(false);
  ui.adjIcon.setHidden_(false);

  var h = Math.round(114 * v);
  ui.barFill.setFrame_([0, 114 - h, 10, h]);

  var sym = adjustSymbol(adjustMode, v);
  if (sym !== ui.lastSym) {
    ui.lastSym = sym;
    try { ui.adjIcon.setImage_(cls("UIImage").systemImageNamed_(sym)); } catch (_) {}
  }

  var pct = Math.round(v * 100);
  ui.label.setHidden_(false);
  ui.label.setText_(flag("hideLabel", false) ? (pct + "%") : (adjustLabel(adjustMode) + "  " + pct + "%"));
}

function draw(animated) {
  if (!ui) return;
  if (adjustMode) { drawAdjust(); return; }
  if (ui.barBg) ui.barBg.setHidden_(true);
  if (ui.adjIcon) ui.adjIcon.setHidden_(true);
  if (ui.badge) ui.badge.setHidden_(false);
  index = Math.max(0, Math.min(ui.items.length - 1, index));

  var UIView = null;
  if (animated) try {
    UIView = cls("UIView");
    UIView.beginAnimations_context_(null, null);
    UIView.setAnimationDuration_(0.22);
  } catch (_) { UIView = null; }

  for (var i = 0; i < ui.icons.length; i++) {
    var slot = Math.max(-2, Math.min(2, i - index));
    var size = slot === 0 ? 28 : 20;
    ui.icons[i].setFrame_([206 - size / 2, 82 + slot * 52 - size / 2, size, size]);
    ui.icons[i].setAlpha_(slot === 0 ? 1 : (Math.abs(slot) === 1 ? 0.5 : 0));
  }

  if (UIView) try { UIView.commitAnimations(); } catch (_) {}

  var hide = flag("hideLabel", false);
  ui.label.setHidden_(hide);
  if (!hide) ui.label.setText_(ui.items[index].label);
}

function cancelHold() { holdTurn++; holding = false; }
function close() {
  cancelHold();
  shown = false; adjustMode = null; firstPress = 0; anchor = null;
  if (wheel) try { wheel.removeFromSuperview(); } catch (_) {}
  wheel = null; ui = null;
}

function touchActivity() {
  lastInteractAt = Date.now();
  if (idleTimerRunning) return;
  idleTimerRunning = true;
  function tick() {
    if (!shown) { idleTimerRunning = false; return; }
    var timeout = adjustMode ? 5000 : 4000;
    var remain = timeout - (Date.now() - lastInteractAt);
    if (remain <= 0) { idleTimerRunning = false; close(); return; }
    after(Math.max(0.25, remain / 1000), tick);
  }
  after(1.0, tick);
}

function open() {
  cancelHold();
  if (shown || !build()) return;
  shown = true; adjustMode = null; openedAt = Date.now(); firstPress = 0; anchor = null;
  draw(false);
  touchActivity();
}

function enterAdjust(kind) {
  adjustMode = kind;
  adjustValue = getAdjustValue(kind);
  anchor = null;
  firstPress = 0;
  lastAdjApply = 0;
  touchActivity();
  drawAdjust();
  say("Chỉnh " + adjustLabel(kind) + ": " + Math.round(adjustValue * 100) + "%");
}

function run() {
  if (adjustMode) {
    say("Xong " + adjustLabel(adjustMode) + " ở " + Math.round(adjustValue * 100) + "%");
    close();
    return;
  }
  var it = ui && ui.items[index];
  if (!it) return;
  if (it.adjust) { enterAdjust(it.adjust); return; }
  close();
  ranAt = Date.now();
  after(0.04, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.symbol === "flashlight.on.fill") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        f.setLevel_(Number(f.level()) > 0 ? 0 : 4);
      } else if (it.symbol === "camera.viewfinder") after(0.25, function () { app.takeScreenshot(); });
      else if (it.isRinger) {
        setRingerMutedSafe(!muted());
      }
    } catch (e) { say("Lỗi chạy " + it.label + ": " + e); }
  });
}

function hardPress() {
  var now = Date.now();
  if (downSerial > 0 && countedSerial === downSerial) return;
  countedSerial = downSerial;
  pressAt = now;
  cancelHold();
  if (!shown) { open(); return; }
  if (now - openedAt < 380) return;
  touchActivity();
  if (firstPress && now - firstPress <= 850) run();
  else firstPress = now;
}

function touchBegan(pos) {
  touching = true;
  anchor = pos;
  if (shown) { touchActivity(); return; }
  if (hardOnly() || holding || Date.now() - ranAt < 750) return;
  var wait = Number(pref("openHold"));
  if (!(wait >= 0)) wait = 0.35;
  if (wait <= 0.04) { open(); return; }
  holding = true;
  var mine = ++holdTurn;
  after(wait, function () { if (mine === holdTurn && touching && !locked()) open(); });
}
function touchEnded() { touching = false; anchor = null; cancelHold(); }

function slide(pos) {
  if (!shown || pos === null) return;
  var now = Date.now();
  lastInteractAt = now;
  if (anchor === null || now - pressAt < 220) { anchor = pos; return; }
  var diff = pos - anchor;

  if (adjustMode) {
    if (Math.abs(diff) < 0.01) return;
    var rev = (pref("reverse") === true || pref("reverse") === 1 || pref("reverse") === "1");
    var spd = Number(pref("adjustSpeed"));
    if (!(spd >= 0.3 && spd <= 3.0)) spd = 1.15;
    var delta = (rev ? diff : -diff) * spd;
    anchor = pos;
    adjustValue = clamp01(adjustValue + delta);
    if (adjustValue === null) adjustValue = 0;
    drawAdjust();
    if (now - lastAdjApply >= 30) {
      lastAdjApply = now;
      setAdjustValue(adjustMode, adjustValue);
    }
    return;
  }

  if (Math.abs(diff) < 0.12 || now - lastSlide < 220) return;
  var dir = diff > 0 ? -1 : 1;
  if (pref("reverse") === true || pref("reverse") === 1 || pref("reverse") === "1") dir = -dir;
  anchor = pos; lastSlide = now;
  var next = Math.max(0, Math.min(ui.items.length - 1, index + dir));
  if (next !== index) { index = next; draw(true); }
}

function parse(raw) {
  var s = String(raw || "");
  var stage = s.match(/stage\s*[:=]\s*(\d+)/i), phase = s.match(/phase\s*[:=]\s*([a-z]+)/i);
  var at = s.match(/position\s*[:=]\s*\{\s*[^,}]+,\s*([^}]+)\}/i) || s.match(/positionDelta\s*[:=]\s*\{\s*[^,}]+,\s*([^}]+)\}/i);
  var y = at ? parseFloat(at[1]) : NaN;
  return { ok: !!stage && (stage[1] === "1" || stage[1] === "2"), phase: phase ? phase[1].toLowerCase() : "", y: isNaN(y) ? null : y };
}

hook("UIWindow", "sendEvent:", function (self, orig, event) {
  orig();
  try {
    if (Number(event.type()) !== 16 || locked()) return;
    var s = String(event), m = s.match(/dynamicButtonForDispatch:\s*(<[^>]*>[^>]*>|[^\n]*)/);
    var e = parse(m ? m[1] : s);
    if (!e.ok) return;
    if (e.phase === "began") touchBegan(e.y);
    else if (e.phase === "changed" || e.phase === "stationary") { touching = true; slide(e.y); }
    else { if (adjustMode) setAdjustValue(adjustMode, adjustValue); touchEnded(); }
  } catch (err) { sayOnce("send_err", "Lỗi sendEvent: " + err); }
});

hook("SBCaptureHardwareButtonFullPressRecognizer", "_shouldReceiveDynamicButton:", function (self, orig, button) {
  var answer = orig();
  if (locked()) return answer;
  var e = parse(button);
  if (e.ok && e.phase === "began" && !touching) touchBegan(e.y);
  else if (e.ok && (e.phase === "ended" || e.phase === "cancelled")) {
    if (adjustMode) setAdjustValue(adjustMode, adjustValue);
    touchEnded();
  }
  return answer;
});

function activeScan() {
  if (!enabled || !hwBtn || scan || Date.now() - lastScanTry < 2000) return;
  lastScanTry = Date.now();
  try {
    if (hwBtn.respondsToSelector_("requestActiveScanningModeForReason:"))
      scan = hwBtn.requestActiveScanningModeForReason_("CameraWheel") || null;
  } catch (e) { say("Lỗi bật quét cảm ứng: " + e); }
}
hook(HW, "_reevaluateButtonScanState", function (self, orig) { hwBtn = self; orig(); activeScan(); });
hook(HW, "physicalButtonSceneOverridesDidChange:", function (self, orig) { hwBtn = self; orig(); activeScan(); });
hook(HW, "_handleButtonDownAtTimestamp:isAccessibilityEvent:", function (self, orig) {
  hwBtn = self; downSerial++; pressAt = Date.now(); orig(); activeScan();
});

var ok = hook(ACT, "activateForGesture:atMachAbsoluteTime:pressDuration:suppressionOptions:", function (self, orig) {
  if (locked()) { orig(); return; }
  hardPress();
  return null;
});
hook(ACT, "prepareForGesture:forAppBundleID:atMachAbsoluteTime:suppressionOptions:", function (self, orig) {
  if (locked()) { orig(); return; }
  return null;
});
hook(ACT, "_launchCaptureApp", function (self, orig) {
  if (locked()) { orig(); return; }
  return null;
});

after(1.5, activeScan);
onPrefs(function () { close(); cache.win = null; activeScan(); });
onSwitch(function (on) {
  enabled = !!on;
  if (enabled) { activeScan(); return; }
  close();
  try { if (scan) scan.invalidate(); } catch (_) {}
  scan = null;
});
say("4.4.0 sẵn sàng | activate=" + !!ok + " | fix tắt chuông + icon kính tròn + ẩn tên");
