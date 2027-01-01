// CameraWheel 4.2.0 - Native & mượt hơn, đọc chuẩn % hiện tại, sửa lỗi âm chuông và độ sáng.
var ACT = "SBCaptureHardwareButtonAppActivator", HW = "SBCaptureHardwareButton";
var enabled = true, wheel = null, ui = null, shown = false, index = 0, holdTurn = 0;
var holding = false, touching = false, anchor = null, lastSlide = 0, pressAt = 0, ranAt = 0;
var openedAt = 0, firstPress = 0, downSerial = 0, countedSerial = -1, scan = null, hwBtn = null, lastScanTry = 0;
var adjustMode = null, adjustValue = 0, lastAdjApply = 0, lastInteractAt = 0, idleTimerRunning = false;
var lastKnown = { brightness: 0.5, volume: 0.5, ringervol: 0.5 };
var loggedOnce = {};
var cache = {
  av: null,
  bsc: null,
  bc: null,
  blc: null,
  vc: null,
  mc: null,
  aas: null,
  rc: null,
  mpSlider: null,
  win: null
};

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
function sayOnce(key, m) {
  if (loggedOnce[key]) return;
  loggedOnce[key] = true;
  say(m);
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

// --- Lazy-cached native controllers (zero repeated probing during drag) ---
function getAV() {
  if (!cache.av) try { cache.av = cls("AVSystemController").sharedAVSystemController(); } catch (_) {}
  return cache.av;
}
function getBSC() {
  if (!cache.bsc) try {
    var C = cls("BrightnessSystemClient");
    if (C) cache.bsc = C.alloc().init();
  } catch (_) {}
  return cache.bsc;
}
function getBC() {
  if (!cache.bc) try { cache.bc = cls("SBBrightnessController").sharedInstance(); } catch (_) {}
  return cache.bc;
}
function getBLC() {
  if (!cache.blc) try { cache.blc = cls("SBBacklightController").sharedInstance(); } catch (_) {}
  return cache.blc;
}
function getVC() {
  if (!cache.vc) try { cache.vc = cls("SBVolumeControl").sharedInstance(); } catch (_) {}
  return cache.vc;
}
function getMC() {
  if (!cache.mc) try { cache.mc = cls("SBMediaController").sharedInstance(); } catch (_) {}
  return cache.mc;
}
function getAAS() {
  if (!cache.aas) try { cache.aas = cls("AVAudioSession").sharedInstance(); } catch (_) {}
  return cache.aas;
}
function ringer() {
  if (cache.rc) return cache.rc;
  var o = null;
  try {
    var app = cls("UIApplication").sharedApplication();
    if (app && app.respondsToSelector_("ringerControl")) o = app.ringerControl();
  } catch (_) {}
  if (!o) o = getMC();
  if (!o) o = getVC();
  cache.rc = o;
  return o;
}

function getMPSlider() {
  if (cache.mpSlider) return cache.mpSlider;
  try {
    var MP = cls("MPVolumeView");
    if (!MP) return null;
    var mv = MP.alloc().initWithFrame_([0, 0, 10, 10]);
    var subs = mv.subviews();
    if (subs) {
      var count = Number(subs.count());
      for (var i = 0; i < count; i++) {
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
  try {
    var rc = ringer();
    if (rc && rc.respondsToSelector_("isRingerMuted")) return !!Number(rc.isRingerMuted());
  } catch (_) {}
  try {
    var mc = getMC();
    if (mc && mc.respondsToSelector_("isRingerMuted")) return !!Number(mc.isRingerMuted());
  } catch (_) {}
  try {
    var vc = getVC();
    if (vc && vc.respondsToSelector_("isRingerMuted")) return !!Number(vc.isRingerMuted());
  } catch (_) {}
  sayOnce("muted_err", "Không đọc được trạng thái tắt chuông trên bản iOS này");
  return false;
}

function extractBrightnessFromObj(prop) {
  if (prop === null || prop === undefined) return null;
  try {
    if (typeof prop === "number") return numValid(prop);
    if (prop.respondsToSelector_ && prop.respondsToSelector_("objectForKey:")) {
      var b = prop.objectForKey_("Brightness");
      if (b !== null && b !== undefined) return numValid(b.floatValue ? b.floatValue() : b);
      var nits = prop.objectForKey_("Nits");
      if (nits !== null && nits !== undefined) return null;
    }
    if (prop.floatValue) return numValid(prop.floatValue());
  } catch (_) {}
  return null;
}

// --- Đọc giá trị thực tế hiện tại (KHÔNG dùng out-pointer mảng JS [0] vì sẽ luôn trả 0%) ---
function readBrightness() {
  // 1. BrightnessSystemClient (chính xác nhất trên SpringBoard iOS hiện đại)
  try {
    var bsc = getBSC();
    if (bsc && bsc.respondsToSelector_("copyPropertyForKey:")) {
      var val = extractBrightnessFromObj(bsc.copyPropertyForKey_("DisplayBrightness"));
      if (val !== null) { sayOnce("br_get", "Đọc sáng qua BrightnessSystemClient: " + Math.round(val * 100) + "%"); return val; }
    }
  } catch (_) {}
  // 2. SBBrightnessController
  try {
    var bc = getBC();
    if (bc) {
      if (bc.respondsToSelector_("brightnessLevel")) {
        var v2 = numValid(bc.brightnessLevel());
        if (v2 !== null) { sayOnce("br_get", "Đọc sáng qua SBBrightnessController.brightnessLevel"); return v2; }
      }
      if (bc.respondsToSelector_("_brightnessLevel")) {
        var v2b = numValid(bc._brightnessLevel());
        if (v2b !== null) { sayOnce("br_get", "Đọc sáng qua SBBrightnessController._brightnessLevel"); return v2b; }
      }
    }
  } catch (_) {}
  // 3. UIScreen.mainScreen.brightness (lưu ý: nếu trả đúng 0 trong khi có khả năng đang sáng, kiểm tra tiếp)
  var screenVal = null;
  try {
    var sc = cls("UIScreen").mainScreen();
    if (sc && sc.respondsToSelector_("brightness")) screenVal = numValid(sc.brightness());
  } catch (_) {}
  // 4. SBBacklightController
  try {
    var blc = getBLC();
    if (blc && blc.respondsToSelector_("backlightFactor")) {
      var v4 = numValid(blc.backlightFactor());
      if (v4 !== null && (v4 > 0.001 || screenVal === null)) {
        sayOnce("br_get", "Đọc sáng qua SBBacklightController.backlightFactor");
        return v4;
      }
    }
  } catch (_) {}
  if (screenVal !== null) {
    sayOnce("br_get", "Đọc sáng qua UIScreen.brightness");
    return screenVal;
  }
  return lastKnown.brightness;
}

function readMediaVolume() {
  // 1. AVAudioSession.outputVolume (trả trực tiếp float, luôn chính xác)
  try {
    var aas = getAAS();
    if (aas && aas.respondsToSelector_("outputVolume")) {
      var v1 = numValid(aas.outputVolume());
      if (v1 !== null) { sayOnce("vol_get", "Đọc âm lượng qua AVAudioSession.outputVolume"); return v1; }
    }
  } catch (_) {}
  // 2. SBMediaController.volume
  try {
    var mc = getMC();
    if (mc && mc.respondsToSelector_("volume")) {
      var v2 = numValid(mc.volume());
      if (v2 !== null) { sayOnce("vol_get", "Đọc âm lượng qua SBMediaController.volume"); return v2; }
    }
  } catch (_) {}
  // 3. SBVolumeControl
  try {
    var vc = getVC();
    if (vc) {
      if (vc.respondsToSelector_("_effectiveVolume")) {
        var v3 = numValid(vc._effectiveVolume());
        if (v3 !== null) { sayOnce("vol_get", "Đọc âm lượng qua SBVolumeControl._effectiveVolume"); return v3; }
      }
      if (vc.respondsToSelector_("volume")) {
        var v3b = numValid(vc.volume());
        if (v3b !== null) { sayOnce("vol_get", "Đọc âm lượng qua SBVolumeControl.volume"); return v3b; }
      }
    }
  } catch (_) {}
  // 4. MPVolumeView slider fallback
  try {
    var sl = getMPSlider();
    if (sl) {
      var v4 = numValid(sl.value());
      if (v4 !== null) { sayOnce("vol_get", "Đọc âm lượng qua MPVolumeView"); return v4; }
    }
  } catch (_) {}
  return lastKnown.volume;
}

function readRingerVolume() {
  // 1. SBVolumeControl ringer getters
  try {
    var vc = getVC();
    if (vc) {
      var sels = ["_ringerVolume", "ringerVolume", "lastKnownRingerVolume"];
      for (var i = 0; i < sels.length; i++) {
        if (vc.respondsToSelector_(sels[i] + "") || vc.respondsToSelector_(sels[i])) {
          var v = numValid(vc[sels[i]]());
          if (v !== null) { sayOnce("rng_get", "Đọc âm chuông qua SBVolumeControl." + sels[i]); return v; }
        }
      }
      if (vc.respondsToSelector_("volumeForCategory:")) {
        var vCat = numValid(vc.volumeForCategory_("Ringtone"));
        if (vCat !== null) { sayOnce("rng_get", "Đọc âm chuông qua SBVolumeControl.volumeForCategory:"); return vCat; }
      }
    }
  } catch (_) {}
  // 2. ringerControl / SBMediaController
  try {
    var rc = ringer();
    if (rc && rc.respondsToSelector_("volume")) {
      var vr = numValid(rc.volume());
      if (vr !== null) { sayOnce("rng_get", "Đọc âm chuông qua ringerControl.volume"); return vr; }
    }
    var mc = getMC();
    if (mc && mc.respondsToSelector_("ringerVolume")) {
      var vm = numValid(mc.ringerVolume());
      if (vm !== null) { sayOnce("rng_get", "Đọc âm chuông qua SBMediaController.ringerVolume"); return vm; }
    }
  } catch (_) {}
  // 3. Nếu đang tắt chuông thật thì trả 0, còn lại giữ giá trị biết gần nhất (tránh tụt về 0% giả)
  if (muted()) return 0;
  sayOnce("rng_fallback", "Không tìm thấy getter âm chuông trực tiếp, giữ mức " + Math.round(lastKnown.ringervol * 100) + "%");
  return lastKnown.ringervol;
}

function getAdjustValue(kind) {
  var v = 0.5;
  if (kind === "brightness") v = readBrightness();
  else if (kind === "ringervol") v = readRingerVolume();
  else v = readMediaVolume();
  if (v === null) v = lastKnown[kind] !== undefined ? lastKnown[kind] : 0.5;
  lastKnown[kind] = v;
  return v;
}

// --- Ghi giá trị xuống phần cứng (nhanh, bỏ qua lỗi, cache) ---
function setBrightness(val) {
  var ok = false;
  try {
    var bsc = getBSC();
    if (bsc && bsc.respondsToSelector_("setProperty:forKey:")) {
      var dict = cls("NSDictionary").dictionaryWithObject_forKey_(
        cls("NSNumber").numberWithFloat_(val), "Brightness"
      );
      bsc.setProperty_forKey_(dict, "DisplayBrightness");
      ok = true;
      sayOnce("br_set", "Chỉnh sáng qua BrightnessSystemClient");
    }
  } catch (_) {}
  try {
    var bc = getBC();
    if (bc) {
      if (bc.respondsToSelector_("setBrightnessLevel:animated:")) {
        bc.setBrightnessLevel_animated_(val, false);
        ok = true;
        sayOnce("br_set2", "Chỉnh sáng qua SBBrightnessController.setBrightnessLevel:animated:");
      } else if (bc.respondsToSelector_("setBrightnessLevel:")) {
        bc.setBrightnessLevel_(val);
        ok = true;
        sayOnce("br_set2", "Chỉnh sáng qua SBBrightnessController.setBrightnessLevel:");
      }
      if (bc.respondsToSelector_("_setBrightnessLevel:showHUD:")) {
        bc._setBrightnessLevel_showHUD_(val, false);
        ok = true;
      }
    }
  } catch (_) {}
  if (!ok) {
    try {
      var blc = getBLC();
      if (blc && blc.respondsToSelector_("setBacklightFactor:")) {
        blc.setBacklightFactor_(val);
        ok = true;
        sayOnce("br_set3", "Chỉnh sáng qua SBBacklightController");
      }
    } catch (_) {}
  }
  if (!ok) {
    try {
      cls("UIScreen").mainScreen().setBrightness_(val);
      sayOnce("br_set4", "Chỉnh sáng qua UIScreen.setBrightness:");
    } catch (e) {
      sayOnce("br_err", "Lỗi chỉnh độ sáng: " + e);
    }
  }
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
    if (av && av.respondsToSelector_("setVolumeTo:forCategory:")) {
      av.setVolumeTo_forCategory_(val, cat);
      done = true;
    }
  } catch (e) { sayOnce("av_err_" + cat, "Lỗi AVSystemController(" + cat + "): " + e); }

  if (kind === "volume") {
    try {
      var vc = getVC();
      if (vc && vc.respondsToSelector_("setActiveCategoryVolume:")) {
        vc.setActiveCategoryVolume_(val);
        done = true;
      }
    } catch (_) {}
    if (!done) {
      try {
        var mc = getMC();
        if (mc && mc.respondsToSelector_("setVolume:")) { mc.setVolume_(val); done = true; }
      } catch (_) {}
    }
    if (!done) {
      try {
        var sl = getMPSlider();
        if (sl) { sl.setValue_animated_(val, false); done = true; }
      } catch (_) {}
    }
  } else if (kind === "ringervol") {
    try {
      var vc2 = getVC();
      if (vc2 && vc2.respondsToSelector_("_setRingerVolume:")) {
        vc2._setRingerVolume_(val);
        done = true;
      } else if (vc2 && vc2.respondsToSelector_("setRingerVolume:")) {
        vc2.setRingerVolume_(val);
        done = true;
      }
    } catch (_) {}
    try {
      var rc = ringer();
      if (rc && rc.respondsToSelector_("setRingerMuted:")) {
        rc.setRingerMuted_(val <= 0.01);
      }
    } catch (_) {}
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
  if (val < 0.5) return "speaker.wave.1.fill";
  return "speaker.wave.2.fill";
}

function items() {
  var out = [];
  String(pref("menu") || "camera,photos,flashlight,screenshot,ringer,brightness,volume,ringervol").split(",").forEach(function (raw) {
    var s = raw.trim(), key = s.toLowerCase();
    if (key === "ringer" && muted()) out.push({ label: "SILENT", symbol: "bell.slash.fill" });
    else if (BUILTIN[key]) out.push(BUILTIN[key]);
    else if (s.indexOf(".") > 0) out.push({ label: s.split(".").pop().toUpperCase(), app: s });
  });
  return out.length ? out : [BUILTIN.camera];
}

function icon(it) {
  var UIImage = cls("UIImage");
  if (it.symbol) return UIImage.systemImageNamed_(it.symbol);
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
  wheel = cls("UIView").alloc().initWithFrame_([b[2] - 230, Math.round(b[3] * pct / 100) - 82, 230, 164]);
  wheel.setUserInteractionEnabled_(false);
  wheel.layer().setZPosition_(10001);
  whenGone(wheel, "setHidden:", 1);

  function add(v) {
    v.layer().setShadowOpacity_(0.55);
    v.layer().setShadowRadius_(2);
    v.layer().setShadowOffset_([0, 0]);
    wheel.addSubview_(v);
    return v;
  }

  var icons = all.map(function (it) {
    var v = cls("UIImageView").alloc().initWithFrame_([196, 72, 22, 22]);
    v.setContentMode_(1);
    v.setTintColor_(cls("UIColor").whiteColor());
    v.setAlpha_(0);
    v.setImage_(icon(it));
    return add(v);
  });

  var label = cls("UILabel").alloc().initWithFrame_([0, 67, 174, 30]);
  label.setTextAlignment_(2);
  label.setFont_(cls("UIFont").boldSystemFontOfSize_(15));
  label.setTextColor_(cls("UIColor").systemYellowColor());

  // Capsule HUD native khi chỉnh Độ sáng / Âm lượng / Âm chuông
  var hud = cls("UIView").alloc().initWithFrame_([188, 12, 34, 140]);
  hud.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(0.08, 0.78));
  hud.layer().setCornerRadius_(17);
  hud.layer().setBorderWidth_(1);
  hud.layer().setBorderColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.16).CGColor());
  hud.layer().setMasksToBounds_(true);
  hud.setHidden_(true);

  var hudIcon = cls("UIImageView").alloc().initWithFrame_([9, 10, 16, 16]);
  hudIcon.setContentMode_(1);
  hudIcon.setTintColor_(cls("UIColor").systemYellowColor());
  hud.addSubview_(hudIcon);

  var barBg = cls("UIView").alloc().initWithFrame_([13, 34, 8, 94]);
  barBg.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1, 0.22));
  barBg.layer().setCornerRadius_(4);
  barBg.layer().setMasksToBounds_(true);
  var barFill = cls("UIView").alloc().initWithFrame_([0, 47, 8, 47]);
  barFill.setBackgroundColor_(cls("UIColor").systemYellowColor());
  barFill.layer().setCornerRadius_(4);
  barBg.addSubview_(barFill);
  hud.addSubview_(barBg);

  wheel.addSubview_(hud);

  ui = {
    items: all,
    icons: icons,
    label: add(label),
    hud: hud,
    hudIcon: hudIcon,
    barFill: barFill,
    lastSym: ""
  };
  win.addSubview_(wheel);
  return true;
}

function drawAdjust() {
  if (!ui || !adjustMode) return;
  var v = clamp01(adjustValue);
  if (v === null) v = 0;
  for (var i = 0; i < ui.icons.length; i++) ui.icons[i].setAlpha_(0);
  ui.hud.setHidden_(false);

  var h = Math.round(94 * v);
  ui.barFill.setFrame_([0, 94 - h, 8, h]);

  var sym = adjustSymbol(adjustMode, v);
  if (sym !== ui.lastSym) {
    ui.lastSym = sym;
    try { ui.hudIcon.setImage_(cls("UIImage").systemImageNamed_(sym)); } catch (_) {}
  }

  var pct = Math.round(v * 100);
  var txt = (adjustMode === "ringervol" && muted() && pct === 0)
    ? "IM LẶNG"
    : (adjustLabel(adjustMode) + " " + pct + "%");
  ui.label.setText_(txt);
}

function draw(animated) {
  if (!ui) return;
  if (adjustMode) { drawAdjust(); return; }
  if (ui.hud) ui.hud.setHidden_(true);
  index = Math.max(0, Math.min(ui.items.length - 1, index));

  function applyLayout() {
    for (var i = 0; i < ui.icons.length; i++) {
      var slot = Math.max(-2, Math.min(2, i - index));
      var size = slot === 0 ? 28 : 20;
      ui.icons[i].setFrame_([206 - size / 2, 82 + slot * 50 - size / 2, size, size]);
      ui.icons[i].setAlpha_(slot === 0 ? 1 : (Math.abs(slot) === 1 ? 0.52 : 0));
    }
  }

  if (animated) {
    try {
      var UIView = cls("UIView");
      if (UIView.respondsToSelector_("animateWithDuration:delay:usingSpringWithDamping:initialSpringVelocity:options:animations:completion:")) {
        UIView.animateWithDuration_delay_usingSpringWithDamping_initialSpringVelocity_options_animations_completion_(
          0.26, 0, 0.82, 0.4, 0, applyLayout, null
        );
      } else {
        UIView.animateWithDuration_animations_(0.18, applyLayout);
      }
    } catch (_) {
      applyLayout();
    }
  } else {
    applyLayout();
  }
  ui.label.setText_(ui.items[index].label);
}

function cancelHold() { holdTurn++; holding = false; }
function close() {
  cancelHold();
  shown = false; adjustMode = null; firstPress = 0; anchor = null;
  if (wheel) try { wheel.removeFromSuperview(); } catch (_) {}
  wheel = null; ui = null;
}

// Một bộ đếm idle duy nhất thay vì tạo hàng chục timer mỗi lần vuốt
function touchActivity() {
  lastInteractAt = Date.now();
  if (idleTimerRunning) return;
  idleTimerRunning = true;
  function tick() {
    if (!shown) { idleTimerRunning = false; return; }
    var timeout = adjustMode ? 5000 : 3800;
    var remain = timeout - (Date.now() - lastInteractAt);
    if (remain <= 0) {
      idleTimerRunning = false;
      close();
      return;
    }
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
  after(0.03, function () {
    try {
      var app = cls("UIApplication").sharedApplication();
      if (it.app) app.launchApplicationWithIdentifier_suspended_(it.app, false);
      else if (it.symbol === "flashlight.on.fill") {
        var f = cls("SBUIFlashlightController").sharedInstance();
        f.setLevel_(Number(f.level()) > 0 ? 0 : 4);
      } else if (it.symbol === "camera.viewfinder") after(0.25, function () { app.takeScreenshot(); });
      else {
        var to = !muted();
        ringer().setRingerMuted_(to);
        say("Chuông: " + (to ? "TẮT" : "BẬT"));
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
    // Cập nhật UI ngay lập tức cho cảm giác 1:1 native
    drawAdjust();
    // Chỉ ghi xuống phần cứng ~33Hz để tránh lag
    if (now - lastAdjApply >= 30) {
      lastAdjApply = now;
      setAdjustValue(adjustMode, adjustValue);
    }
    return;
  }

  if (Math.abs(diff) < 0.11 || now - lastSlide < 190) return;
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
    else {
      // Ghi lại giá trị cuối cùng ngay khi nhả tay nếu đang chỉnh
      if (adjustMode) setAdjustValue(adjustMode, adjustValue);
      touchEnded();
    }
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
say("4.2.0 sẵn sàng | activate=" + !!ok + " | native HUD + fixed brightness/volume/ringer");
