// LiquidIsland 1.2.0 - Lightweight & crash-free (NEVER calls views("UIView"))
// Only targets SBSystemApertureContainerView & SBSystemApertureCurtainView directly.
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

function styleBG(v, bgAlpha, bgColor) {
  if (!v) return;
  try {
    v.setBackgroundColor_(enabled ? bgColor : cls("UIColor").blackColor());
    v.setAlpha_(enabled ? (bgAlpha === 0 ? 0.0 : 1.0) : 1.0);
  } catch (_) {}
}

function walkContainer(v, bgAlpha, bgColor, hideShadow, depth) {
  if (!v || depth > 2) return;
  try {
    var low = String(v.class() || "").toLowerCase();
    if (low.indexOf("imageview") >= 0 || low.indexOf("uilabel") >= 0) return;

    if (low.indexOf("shadow") >= 0 || low.indexOf("keyline") >= 0 || low.indexOf("border") >= 0) {
      whenGone(v, "setHidden:", 0);
      v.setHidden_(enabled && hideShadow);
      return;
    }

    if (low.indexOf("background") >= 0 || low.indexOf("platter") >= 0 ||
        low.indexOf("backdrop") >= 0 || low.indexOf("material") >= 0 ||
        low.indexOf("curtain") >= 0 || low.indexOf("jello") >= 0 ||
        low.indexOf("fill") >= 0) {
      styleBG(v, bgAlpha, bgColor);
      return;
    }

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

  var targets = ["SBSystemApertureContainerView", "SBSystemApertureCurtainView"];
  for (var t = 0; t < targets.length; t++) {
    var list = views(targets[t]) || [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c) continue;
      // Direct backgroundView property if exposed on SBSystemApertureContainerView
      try {
        var bgv = c.valueForKey_("_backgroundView");
        if (bgv) styleBG(bgv, bgAlpha, bgColor);
      } catch (_) {}
      walkContainer(c, bgAlpha, bgColor, hideShadow, 0);
    }
  }
}

after(2.0, apply);
every(4, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
