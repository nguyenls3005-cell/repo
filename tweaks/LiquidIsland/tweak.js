// LiquidIsland - makes Dynamic Island platter translucent / Liquid Glass safely (0 hooks, 0 CGColor)
var enabled = true;

function parseHex(hex, alpha) {
  try {
    if (typeof hex !== "string") return null;
    var h = hex.trim().replace(/^#/, "");
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16) / 255.0;
    var g = parseInt(h.slice(2, 4), 16) / 255.0;
    var b = parseInt(h.slice(4, 6), 16) / 255.0;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, alpha);
  } catch (_) { return null; }
}

function tintColor(alpha) {
  var UIColor = cls("UIColor");
  var mode = String(pref("tintMode") || "Glass Black");
  if (mode === "Clear") return UIColor.clearColor();
  if (mode === "Glass White") return UIColor.colorWithWhite_alpha_(1.0, alpha);
  if (mode === "Cyan Glass") return UIColor.colorWithRed_green_blue_alpha_(0.0, 0.85, 1.0, alpha);
  if (mode === "Custom") return parseHex(pref("customColor"), alpha) || UIColor.colorWithWhite_alpha_(0.0, alpha);
  return UIColor.colorWithWhite_alpha_(0.0, alpha);
}

function walkIsland(v, bgAlpha, contentAlpha, hideShadow, bgColor, depth) {
  if (!v || depth > 3) return;
  try {
    var cname = String(v.class() || "");
    var low = cname.toLowerCase();

    // Platter / backdrop / background layers
    if (low.indexOf("background") >= 0 || low.indexOf("platter") >= 0 ||
        low.indexOf("backdrop") >= 0 || low.indexOf("mtmaterial") >= 0 ||
        low.indexOf("jellopill") >= 0 || low.indexOf("pill") >= 0) {
      if (enabled) {
        v.setAlpha_(bgAlpha);
        if (bgAlpha === 0) v.setBackgroundColor_(cls("UIColor").clearColor());
        else v.setBackgroundColor_(bgColor);
      } else {
        v.setAlpha_(1.0);
        v.setBackgroundColor_(cls("UIColor").blackColor());
      }
      return;
    }

    // Shadow / keyline layers
    if (low.indexOf("shadow") >= 0 || low.indexOf("keyline") >= 0 || low.indexOf("border") >= 0) {
      whenGone(v, "setHidden:", 0);
      v.setHidden_(enabled && hideShadow);
      return;
    }

    // Container itself: keep clear so only glass shows, preserve content clarity
    if (depth === 0) {
      v.setBackgroundColor_(enabled ? bgColor : cls("UIColor").blackColor());
      v.setAlpha_(enabled ? contentAlpha : 1.0);
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      walkIsland(subs[i], bgAlpha, contentAlpha, hideShadow, bgColor, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  var bgOp = Number(pref("bgOpacity"));
  if (isNaN(bgOp) || bgOp < 0) bgOp = 0;
  if (bgOp > 100) bgOp = 100;
  var bgAlpha = bgOp / 100.0;

  var cOp = Number(pref("contentOpacity"));
  if (isNaN(cOp) || cOp < 20) cOp = 100;
  if (cOp > 100) cOp = 100;
  var contentAlpha = cOp / 100.0;

  var hideShadow = !!pref("hideShadow");
  var bgColor = tintColor(bgAlpha);

  var clsNames = [
    "SBSystemApertureContainerView",
    "_SBSystemApertureContainerView",
    "SAUISystemApertureContainerView",
    "SBSystemApertureCurtainView",
    "SBSystemAperturePillView"
  ];
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]) || [];
    for (var i = 0; i < list.length; i++) {
      walkIsland(list[i], bgAlpha, contentAlpha, hideShadow, bgColor, 0);
    }
  }
}

after(1.5, apply);
every(3, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
