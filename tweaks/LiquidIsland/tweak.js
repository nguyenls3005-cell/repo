// LiquidIsland 1.4.0 - ZERO valueForKey_, ZERO views("UIView"), ZERO CGColor, ZERO hooks
var enabled = true;

function parseHex(hex, a) {
  try {
    if (typeof hex !== "string") return null;
    var h = hex.trim().replace(/^#/, "");
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16) / 255.0;
    var g = parseInt(h.slice(2, 4), 16) / 255.0;
    var b = parseInt(h.slice(4, 6), 16) / 255.0;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, a);
  } catch (_) { return null; }
}

function tintColor(a) {
  var UIColor = cls("UIColor");
  var mode = String(pref("tintMode") || "Glass Black");
  if (mode === "Clear") return UIColor.clearColor();
  if (mode === "Glass White") return UIColor.colorWithWhite_alpha_(1.0, a);
  if (mode === "Cyan Glass") return UIColor.colorWithRed_green_blue_alpha_(0.0, 0.85, 1.0, a);
  if (mode === "Custom") return parseHex(pref("customColor"), a) || UIColor.colorWithWhite_alpha_(0.0, a);
  return UIColor.colorWithWhite_alpha_(0.0, a);
}

function isDarkColor(col) {
  if (!col) return false;
  try {
    var desc = String(col || "");
    if (desc.indexOf("UIExtendedGrayColorSpace 0 ") >= 0 ||
        desc.indexOf("UIExtendedSRGBColorSpace 0 0 0 ") >= 0) {
      return true;
    }
    var parts = desc.split(" ");
    if (desc.indexOf("GrayColorSpace") >= 0 && parts.length >= 3) {
      var g = parseFloat(parts[1]);
      var a = parseFloat(parts[2]);
      return !isNaN(g) && !isNaN(a) && g < 0.12 && a > 0.70;
    }
    if (desc.indexOf("RGBColorSpace") >= 0 && parts.length >= 5) {
      var r = parseFloat(parts[1]);
      var gr = parseFloat(parts[2]);
      var b = parseFloat(parts[3]);
      var al = parseFloat(parts[4]);
      return !isNaN(r) && !isNaN(gr) && !isNaN(b) && !isNaN(al) && r < 0.12 && gr < 0.12 && b < 0.12 && al > 0.70;
    }
  } catch (_) {}
  return false;
}

function walkContainer(v, bgAlpha, bgColor, hideShadow, depth) {
  if (!v || depth > 6) return;
  try {
    var low = String(v.class() || "").toLowerCase();
    if (low.indexOf("imageview") >= 0 || low.indexOf("uilabel") >= 0 ||
        low.indexOf("uibutton") >= 0 || low.indexOf("glyph") >= 0) {
      return;
    }

    if (low.indexOf("shadow") >= 0 || low.indexOf("keyline") >= 0 || low.indexOf("border") >= 0) {
      whenGone(v, "setHidden:", 0);
      v.setHidden_(enabled && hideShadow);
      return;
    }

    if (low.indexOf("gainmap") >= 0) {
      whenGone(v, "setHidden:", 0);
      v.setHidden_(enabled && bgAlpha < 0.99);
      return;
    }

    var isBgClass = low.indexOf("background") >= 0 ||
                    low.indexOf("platter") >= 0 ||
                    low.indexOf("backdrop") >= 0 ||
                    low.indexOf("material") >= 0 ||
                    low.indexOf("curtain") >= 0 ||
                    low.indexOf("jello") >= 0 ||
                    low.indexOf("fill") >= 0 ||
                    low.indexOf("obsidian") >= 0 ||
                    low.indexOf("chrome") >= 0;

    var darkBg = false;
    try { darkBg = isDarkColor(v.backgroundColor()); } catch (_) {}

    if (isBgClass || darkBg) {
      v.setBackgroundColor_(enabled ? bgColor : cls("UIColor").blackColor());
      if (isBgClass && low.indexOf("backdrop") >= 0) {
        v.setAlpha_(enabled ? (bgAlpha === 0 ? 0.0 : 0.85) : 1.0);
      }
    }

    // Always recurse into subviews up to depth 6 so inner solid-black layers get updated
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      walkContainer(subs[i], bgAlpha, bgColor, hideShadow, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  var op = Number(pref("bgOpacity"));
  if (isNaN(op) || op < 0) op = 0;
  if (op > 100) op = 100;
  var bgAlpha = op / 100.0;
  var bgColor = tintColor(bgAlpha);
  var hideShadow = !!pref("hideShadow");

  // Hide _SBGainMapView directly if present
  var gm = views("_SBGainMapView") || [];
  for (var g = 0; g < gm.length; g++) {
    try {
      whenGone(gm[g], "setHidden:", 0);
      gm[g].setHidden_(enabled && bgAlpha < 0.99);
    } catch (_) {}
  }

  var targets = [
    "SBSystemApertureContainerView",
    "SBSystemApertureCurtainView",
    "SBSystemApertureView",
    "SAUIElementView",
    "_SBSystemApertureIndicatorContainerView"
  ];
  for (var t = 0; t < targets.length; t++) {
    var list = views(targets[t]) || [];
    for (var i = 0; i < list.length; i++) {
      walkContainer(list[i], bgAlpha, bgColor, hideShadow, 0);
    }
  }
}

after(1.5, apply);
every(2, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
