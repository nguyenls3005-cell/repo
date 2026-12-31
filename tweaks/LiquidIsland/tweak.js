// LiquidIsland 1.1.0 - broader iOS 27 Dynamic Island matching + pill geometry fallback (0 hooks)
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
  var mode = String(pref("tintMode") || "Clear");
  if (mode === "Clear") return UIColor.clearColor();
  if (mode === "Glass White") return UIColor.colorWithWhite_alpha_(1.0, a);
  if (mode === "Cyan Glass") return UIColor.colorWithRed_green_blue_alpha_(0.0, 0.85, 1.0, a);
  if (mode === "Custom") return parseHex(pref("customColor"), a) || UIColor.colorWithWhite_alpha_(0.0, a);
  return UIColor.colorWithWhite_alpha_(0.0, a);
}

function walkIsland(v, bgAlpha, bgColor, hideShadow, depth) {
  if (!v || depth > 4) return;
  try {
    var cname = String(v.class() || "").toLowerCase();
    if (cname.indexOf("imageview") >= 0 || cname.indexOf("uilabel") >= 0) return;

    if (cname.indexOf("shadow") >= 0 || cname.indexOf("keyline") >= 0 || cname.indexOf("border") >= 0) {
      whenGone(v, "setHidden:", 0);
      v.setHidden_(enabled && hideShadow);
      return;
    }

    if (depth === 0 ||
        cname.indexOf("background") >= 0 || cname.indexOf("platter") >= 0 ||
        cname.indexOf("backdrop") >= 0 || cname.indexOf("material") >= 0 ||
        cname.indexOf("jello") >= 0 || cname.indexOf("curtain") >= 0 ||
        cname.indexOf("pill") >= 0 || cname.indexOf("aperture") >= 0) {
      v.setBackgroundColor_(enabled ? bgColor : cls("UIColor").blackColor());
      v.setAlpha_(enabled ? (bgAlpha === 0 ? 0.0 : 1.0) : 1.0);
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      walkIsland(subs[i], bgAlpha, bgColor, hideShadow, depth + 1);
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

  var clsNames = [
    "SBSystemApertureContainerView",
    "_SBSystemApertureContainerView",
    "SAUISystemApertureContainerView",
    "SBSystemApertureCurtainView",
    "SBSystemAperturePillView",
    "SBSystemApertureBackgroundView",
    "SAUILayoutSpecifyingView",
    "SBSAView"
  ];
  var hit = 0;
  for (var c = 0; c < clsNames.length; c++) {
    var list = views(clsNames[c]) || [];
    for (var i = 0; i < list.length; i++) {
      walkIsland(list[i], bgAlpha, bgColor, hideShadow, 0);
      hit++;
    }
  }

  // Geometry fallback: top-center pill UIView inside SpringBoard
  if (hit === 0) {
    var w = Number(device.width) || 393;
    var allViews = views("UIView") || [];
    for (var j = 0; j < allViews.length; j++) {
      var u = allViews[j];
      if (!u) continue;
      try {
        var f = u.frame();
        if (!f) continue;
        var vw = f[2], vh = f[3], vx = f[0], vy = f[1];
        var cx = vx + vw / 2.0;
        if (vw >= 90 && vw <= 260 && vh >= 26 && vh <= 48 && vy >= 0 && vy <= 30 && Math.abs(cx - w / 2.0) <= 12) {
          walkIsland(u, bgAlpha, bgColor, hideShadow, 0);
        }
      } catch (_) {}
    }
  }
}

after(1.5, apply);
every(3, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
