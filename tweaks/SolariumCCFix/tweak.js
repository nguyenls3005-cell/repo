// SolariumCCFix 1.1.0 - replaces broken solid-white CC fallback materials (Connectivity, Media, Sliders, Active buttons) with dark translucent glass (0 hooks, 0 CGColor, 0 valueForKey_)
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

function glassColor(a) {
  var UIColor = cls("UIColor");
  var mode = String(pref("tintMode") || "Dark Glass");
  if (mode === "Pure Black") return UIColor.colorWithWhite_alpha_(0.0, a);
  if (mode === "Clear Glass") return UIColor.clearColor();
  if (mode === "Slate Blue") return UIColor.colorWithRed_green_blue_alpha_(0.10, 0.14, 0.22, a);
  if (mode === "Custom") return parseHex(pref("customColor"), a) || UIColor.colorWithWhite_alpha_(0.08, a);
  return UIColor.colorWithWhite_alpha_(0.10, a);
}

function isProtectedContent(low) {
  return low.indexOf("imageview") >= 0 ||
         low.indexOf("uilabel") >= 0 ||
         low.indexOf("glyph") >= 0 ||
         low.indexOf("capackage") >= 0 ||
         low.indexOf("artwork") >= 0 ||
         low.indexOf("symbol") >= 0;
}

function isMaterialLike(low) {
  return low.indexOf("mtmaterial") >= 0 ||
         low.indexOf("backdrop") >= 0 ||
         low.indexOf("platter") >= 0 ||
         low.indexOf("glass") >= 0 ||
         low.indexOf("solarium") >= 0 ||
         low.indexOf("background") >= 0 ||
         low.indexOf("visualeffect") >= 0 ||
         low.indexOf("fillview") >= 0 ||
         low.indexOf("selectedstate") >= 0 ||
         low.indexOf("captureonly") >= 0 ||
         low.indexOf("tintview") >= 0 ||
         low.indexOf("chrome") >= 0 ||
         low.indexOf("trackview") >= 0;
}

function applySafeCorner(v, roundFix) {
  if (!roundFix) return;
  try {
    var f = v.frame();
    if (!f || f[2] < 20 || f[3] < 20) return;
    var w = f[2], h = f[3];
    var mn = Math.min(w, h);
    // Keep 2x2 Connectivity & Media modules as squircles (never giant circles)
    var r = (w > 110 && h > 110) ? 24.0 : (mn / 2.0);
    v.setClipsToBounds_(true);
    var lyr = v.layer();
    if (lyr) lyr.setCornerRadius_(r);
  } catch (_) {}
}

function isWhiteLike(col) {
  if (!col) return false;
  try {
    var desc = String(col || "");
    if (desc.indexOf("UIExtendedGrayColorSpace 1 ") >= 0 ||
        desc.indexOf("UIExtendedSRGBColorSpace 1 1 1 ") >= 0 ||
        desc.indexOf("white") >= 0) {
      return true;
    }
    var parts = desc.split(" ");
    if (desc.indexOf("GrayColorSpace") >= 0 && parts.length >= 3) {
      var g = parseFloat(parts[1]);
      var a = parseFloat(parts[2]);
      return !isNaN(g) && !isNaN(a) && g > 0.80 && a > 0.65;
    }
    if (desc.indexOf("RGBColorSpace") >= 0 && parts.length >= 5) {
      var r = parseFloat(parts[1]);
      var gr = parseFloat(parts[2]);
      var b = parseFloat(parts[3]);
      var al = parseFloat(parts[4]);
      return !isNaN(r) && !isNaN(gr) && !isNaN(b) && !isNaN(al) && r > 0.80 && gr > 0.80 && b > 0.80 && al > 0.65;
    }
  } catch (_) {}
  return false;
}

function fixNode(v, bg, alpha, roundFix, depth) {
  if (!v || depth > 7) return;
  try {
    var cname = String(v.class() || "");
    var low = cname.toLowerCase();

    if (isProtectedContent(low)) {
      if (!!pref("iconFix") && low.indexOf("glyph") >= 0) {
        try { v.setTintColor_(cls("UIColor").whiteColor()); } catch (_) {}
      }
      return;
    }

    var mat = isMaterialLike(low);
    var whiteBg = false;
    try { whiteBg = isWhiteLike(v.backgroundColor()); } catch (_) {}

    if (mat || whiteBg || depth === 0) {
      if (mat || whiteBg) {
        v.setBackgroundColor_(bg);
        if (alpha === 0 && (low.indexOf("mtmaterial") >= 0 || low.indexOf("visualeffect") >= 0 || low.indexOf("glass") >= 0)) {
          v.setAlpha_(0.0);
        } else if (mat) {
          v.setAlpha_(alpha > 0 ? 0.96 : 0.0);
        }
      } else if (depth === 0) {
        v.setBackgroundColor_(bg);
      }
      if (depth === 0 || low.indexOf("modulecontainer") >= 0 || low.indexOf("contentcontainer") >= 0) {
        applySafeCorner(v, roundFix);
      }
    }

    // Recurse into ALL children (do NOT early-return on material/background containers)
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      fixNode(subs[i], bg, alpha, roundFix, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  if (!enabled) return;
  var op = Number(pref("bgOpacity"));
  if (isNaN(op) || op < 0) op = 48;
  if (op > 95) op = 95;
  var alpha = op / 100.0;
  var bg = glassColor(alpha);
  var roundFix = !!pref("roundFix");

  var ccClasses = [
    "CCUIContentModuleContentContainerView",
    "CCUIContentModuleContainerView",
    "CCUIButtonModuleView",
    "CCUIRoundButton",
    "CCUIContinuousSliderView",
    "CCUIBaseSliderView",
    "CCUISliderModuleBackgroundView",
    "CCUISelectedStateBackgroundView",
    "MRUPlatterView",
    "MRUNowPlayingControlsView",
    "MRUNowPlayingView"
  ];
  for (var c = 0; c < ccClasses.length; c++) {
    var list = views(ccClasses[c]) || [];
    for (var i = 0; i < list.length; i++) {
      fixNode(list[i], bg, alpha, roundFix, 0);
    }
  }
}

after(0.8, apply);
every(2, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); });
