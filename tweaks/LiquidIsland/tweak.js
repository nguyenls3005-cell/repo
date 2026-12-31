// LiquidIsland 3.0.0 - rebuilt directly from the original LiquidIsland 1.3.0 core.
// Targets SBSystemApertureContainerView + SBSystemApertureCurtainView + shallow (depth <= 3)
// background / platter / backdrop / material / curtain / jello / fill layers.
// Opacity 0% -> 100% now clearly changes transparency because BOTH backgroundColor alpha
// and the backing layer's view alpha are updated (content/icons/labels stay untouched and sharp).
var enabled = true;
var painted = {}; // view ptr -> {v, c, a}
var hidden = {};  // view ptr -> v
var CAP = 770021, SHIMA_BG = 770054;
var caps = {}, lockedRect = null;

function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function className(o) { try { return String(o.class() || ""); } catch (_) { return ""; } }

function parseHex(hex, a) {
  try {
    var h = String(hex || "").trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(
      parseInt(h.slice(0, 2), 16) / 255.0,
      parseInt(h.slice(2, 4), 16) / 255.0,
      parseInt(h.slice(4, 6), 16) / 255.0,
      a
    );
  } catch (_) { return null; }
}

function getOpacity() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op)) op = 25;
  return Math.max(0, Math.min(100, op)) / 100.0;
}

function tintColor(a) {
  var UIColor = cls("UIColor");
  var mode = String(pref("tintMode") || "Black");
  if (mode === "White") return UIColor.colorWithWhite_alpha_(1.0, a);
  if (mode === "Custom") return parseHex(pref("customColor"), a) || UIColor.colorWithWhite_alpha_(0.0, a);
  return UIColor.colorWithWhite_alpha_(0.0, a);
}

function isBlack(col) {
  if (!col) return false;
  var s = String(col);
  if (s.indexOf("labelColor") >= 0) return false;
  var n = s.split(" ").slice(1).map(parseFloat);
  if (s.indexOf("Gray") >= 0) return n.length >= 2 && n[0] < 0.14 && n[1] > 0.5;
  return n.length >= 4 && n[0] < 0.14 && n[1] < 0.14 && n[2] < 0.14 && n[3] > 0.5;
}

function saveAndPaint(v, bgColor, viewAlpha) {
  var k = ptr(v);
  if (!painted[k]) {
    painted[k] = { v: v, c: v.backgroundColor(), a: Number(v.alpha()) };
  }
  v.setBackgroundColor_(bgColor);
  v.setAlpha_(viewAlpha);
}

function hideView(v, on) {
  var k = ptr(v);
  if (on) {
    if (!hidden[k]) { whenGone(v, "setHidden:", 0); hidden[k] = v; }
    v.setHidden_(true);
  } else if (hidden[k]) {
    try { v.setHidden_(false); } catch (_) {}
    delete hidden[k];
  }
}

function isBackingClass(low) {
  return low.indexOf("background") >= 0 ||
         low.indexOf("platter") >= 0 ||
         low.indexOf("backdrop") >= 0 ||
         low.indexOf("material") >= 0 ||
         low.indexOf("curtain") >= 0 ||
         low.indexOf("jello") >= 0 ||
         low.indexOf("fill") >= 0 ||
         low.indexOf("gainmap") >= 0;
}

// Shallow depth <= 3 scan matching original LiquidIsland 1.3.0 core (fast, <5ms, zero lag).
function walkContainer(v, bgAlpha, bgColor, hideShadow, depth) {
  if (!v || depth > 3) return;
  try {
    var tag = v.tag();
    if (tag === CAP || tag === SHIMA_BG) return;
    var low = className(v).toLowerCase();
    // Never touch content views so icons/labels/waveform/artwork stay crisp.
    if (/imageview|uilabel|label|glyph|capackage|button|artwork|waveform|haptic/.test(low)) return;

    if (low.indexOf("shadow") >= 0 || low.indexOf("keyline") >= 0 || low.indexOf("border") >= 0) {
      hideView(v, hideShadow);
      return;
    }

    if (isBackingClass(low)) {
      saveAndPaint(v, bgColor, bgAlpha === 0 ? 0.0 : (low.indexOf("gainmap") >= 0 ? bgAlpha : 1.0));
      return;
    }

    // If a shallow container view itself has a solid black backgroundColor, make it use our tint.
    if (depth === 0 || isBlack(v.backgroundColor())) {
      saveAndPaint(v, bgColor, 1.0);
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      walkContainer(subs[i], bgAlpha, bgColor, hideShadow, depth + 1);
    }
  } catch (_) {}
}

function updateCap() {
  if (!enabled) return;
  if (!pref("sensorCap")) { removeCaps(); return; }
  try {
    var containers = views("SBSystemApertureContainerView") || [];
    if (!lockedRect && containers.length) {
      for (var j = 0; j < containers.length; j++) {
        var b = containers[j];
        if (b.isHidden() || Number(b.alpha()) <= 0.01) continue;
        var f = b.frame();
        if (f[2] >= 100 && f[2] <= 135 && f[3] >= 32 && f[3] <= 42) {
          var y = f[1];
          try {
            var bw = b.window();
            if (bw) {
              var wf = b.convertRect_toView_(b.bounds(), bw);
              if (wf && wf.length === 4) y = wf[1];
            }
          } catch (_) {}
          lockedRect = { w: Math.round(f[2]), h: Math.round(f[3]), y: Math.round(y) };
          break;
        }
      }
    }
    var wVal = lockedRect ? lockedRect.w : 125;
    var hVal = lockedRect ? lockedRect.h : 37;
    var yVal = lockedRect ? lockedRect.y : 14;
    var active = false, seen = {}, wins = [];
    for (var m = 0; m < containers.length; m++) {
      var cb = containers[m];
      try {
        var cw = cb.window();
        if (cw && !seen[ptr(cw)]) { seen[ptr(cw)] = 1; wins.push(cw); }
        if (!cb.isHidden() && Number(cb.alpha()) > 0.01) {
          var cf = cb.frame();
          if (cf[2] > wVal + 10 || cf[3] > hVal + 6) active = true;
        }
      } catch (_) {}
    }
    for (var i = 0; i < wins.length; i++) {
      var win = wins[i], k = ptr(win), wb = win.bounds();
      var cap = caps[k];
      if (!cap) {
        cap = cls("UIView").alloc().initWithFrame_([(wb[2] - wVal) / 2, yVal, wVal, hVal]);
        cap.setTag_(CAP);
        cap.setUserInteractionEnabled_(false);
        cap.setBackgroundColor_(cls("UIColor").blackColor());
        cap.layer().setCornerRadius_(hVal / 2);
        cap.setClipsToBounds_(true);
        cap.layer().setZPosition_(10000);
        cap.setHidden_(true);
        whenGone(cap, "setHidden:", 1);
        win.addSubview_(cap);
        caps[k] = cap;
      }
      cap.setHidden_(wb[2] > wb[3] || active);
    }
  } catch (_) {}
}

function removeCaps() {
  for (var ck in caps) { try { caps[ck].removeFromSuperview(); } catch (_) {} }
  caps = {};
  lockedRect = null;
}

function restore() {
  var k;
  for (k in painted) {
    try {
      painted[k].v.setBackgroundColor_(painted[k].c);
      painted[k].v.setAlpha_(isNaN(painted[k].a) ? 1.0 : painted[k].a);
    } catch (_) {}
  }
  for (k in hidden) { try { hidden[k].setHidden_(false); } catch (_) {} }
  painted = {};
  hidden = {};
  removeCaps();
}

function apply() {
  if (!enabled) return;
  var bgAlpha = getOpacity();
  var bgColor = tintColor(bgAlpha);
  var hideShadow = !!pref("hideShadow");
  var targets = ["SBSystemApertureContainerView", "SBSystemApertureCurtainView"];
  for (var t = 0; t < targets.length; t++) {
    var list = views(targets[t]) || [];
    for (var i = 0; i < list.length; i++) {
      walkContainer(list[i], bgAlpha, bgColor, hideShadow, 0);
    }
  }
  updateCap();
}

after(1.0, apply);
every(3.0, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); else restore(); });
