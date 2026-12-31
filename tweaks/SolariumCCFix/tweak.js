// SolariumCCFix - replaces broken solid-white CC fallback materials with dark translucent glass (0 hooks, 0 CGColor)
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
  return UIColor.colorWithWhite_alpha_(0.12, a);
}

function isMaterialLike(cname) {
  var low = String(cname || "").toLowerCase();
  return low.indexOf("mtmaterial") >= 0 ||
         low.indexOf("backdrop") >= 0 ||
         low.indexOf("platter") >= 0 ||
         low.indexOf("glass") >= 0 ||
         low.indexOf("solarium") >= 0 ||
         low.indexOf("background") >= 0 ||
         low.indexOf("visualeffect") >= 0 ||
         low.indexOf("fillview") >= 0 ||
         low.indexOf("glyphbackground") >= 0;
}

function fixNode(v, bg, alpha, roundFix, depth) {
  if (!v || depth > 3) return;
  try {
    var cname = String(v.class() || "");
    var low = cname.toLowerCase();

    // Never hide or darken glyph icons / labels / active colored circles
    if (low.indexOf("imageview") >= 0 || low.indexOf("uilabel") >= 0 || low.indexOf("glyph") >= 0) {
      return;
    }

    if (isMaterialLike(cname)) {
      v.setBackgroundColor_(bg);
      v.setAlpha_(alpha > 0 ? 1.0 : 0.0);
      if (low.indexOf("mtmaterial") >= 0 || low.indexOf("visualeffect") >= 0 || low.indexOf("glass") >= 0) {
        // Hide inner opaque white sublayers inside broken Solarium material view
        var msubs = v.subviews() || [];
        for (var m = 0; m < msubs.length; m++) {
          var ms = msubs[m];
          if (!ms) continue;
          var mc = String(ms.class() || "").toLowerCase();
          if (mc.indexOf("imageview") < 0 && mc.indexOf("uilabel") < 0) {
            try {
              ms.setBackgroundColor_(bg);
              if (alpha === 0) ms.setAlpha_(0.0);
            } catch (_) {}
          }
        }
      }
      if (roundFix) {
        try {
          var f = v.frame();
          if (f && f[2] >= 20 && f[3] >= 20) {
            v.setClipsToBounds_(true);
            var lyr = v.layer();
            if (lyr) lyr.setCornerRadius_(Math.min(f[2], f[3]) / 2.0);
          }
        } catch (_) {}
      }
      return;
    }

    // Container itself: clear solid white background if present
    if (depth === 0) {
      v.setBackgroundColor_(bg);
      if (roundFix) {
        try {
          var cf = v.frame();
          if (cf && cf[2] >= 20 && cf[3] >= 20) {
            v.setClipsToBounds_(true);
            var clyr = v.layer();
            if (clyr) clyr.setCornerRadius_(Math.min(cf[2], cf[3]) / 2.0);
          }
        } catch (_) {}
      }
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      fixNode(subs[i], bg, alpha, roundFix, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  if (!enabled) return;
  var op = Number(pref("bgOpacity"));
  if (isNaN(op) || op < 0) op = 42;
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
    "CCUISliderModuleBackgroundView"
  ];
  for (var c = 0; c < ccClasses.length; c++) {
    var list = views(ccClasses[c]) || [];
    for (var i = 0; i < list.length; i++) {
      fixNode(list[i], bg, alpha, roundFix, 0);
    }
  }
}

after(1.2, apply);
every(4.0, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); });
