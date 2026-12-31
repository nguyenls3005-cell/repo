// SolariumCCFix 1.2.0 - material/color fix ONLY (0 hooks, 0 CGColor, 0 valueForKey_)
// Never paints background on outer unclipped containers (fixes black square corners on Flashlight, Sliders, Volume HUD).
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
  return UIColor.colorWithWhite_alpha_(0.08, a);
}

function isInVolumeHUD(v) {
  try {
    var cur = v;
    for (var i = 0; i < 6 && cur; i++) {
      var cn = String(cur.class() || "").toLowerCase();
      if (cn.indexOf("volume") >= 0 && cn.indexOf("hud") >= 0) return true;
      if (cn.indexOf("elasticvolume") >= 0 || cn.indexOf("sbvolume") >= 0) return true;
      cur = cur.superview ? cur.superview() : null;
    }
  } catch (_) {}
  return false;
}

function isProtectedContent(low) {
  return low.indexOf("imageview") >= 0 ||
         low.indexOf("uilabel") >= 0 ||
         low.indexOf("glyph") >= 0 ||
         low.indexOf("capackage") >= 0 ||
         low.indexOf("artwork") >= 0 ||
         low.indexOf("symbol") >= 0 ||
         low.indexOf("time") >= 0;
}

function isBrightColor(col) {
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
      return !isNaN(g) && !isNaN(a) && g > 0.78 && a > 0.60;
    }
    if (desc.indexOf("RGBColorSpace") >= 0 && parts.length >= 5) {
      var r = parseFloat(parts[1]);
      var gr = parseFloat(parts[2]);
      var b = parseFloat(parts[3]);
      var al = parseFloat(parts[4]);
      return !isNaN(r) && !isNaN(gr) && !isNaN(b) && !isNaN(al) && r > 0.78 && gr > 0.78 && b > 0.78 && al > 0.60;
    }
  } catch (_) {}
  return false;
}

function fixSubtree(v, bg, alpha, dimSliders, depth) {
  if (!v || depth > 7) return;
  try {
    var cname = String(v.class() || "");
    var low = cname.toLowerCase();

    // Never touch icons, labels, artwork, glyphs
    if (isProtectedContent(low)) return;

    // Never paint raw outer container rectangles (prevents black square corners)
    var isOuterWrapper = low === "ccuicontentmodulecontainerview" ||
                         low === "ccuicontentmodulecontentcontainerview" ||
                         low === "ccuibuttonmoduleview" ||
                         low === "ccuicontinuoussliderview" ||
                         low === "ccuibasesliderview";
    if (isOuterWrapper && depth === 0) {
      try { v.setBackgroundColor_(cls("UIColor").clearColor()); } catch (_) {}
    } else {
      var isMat = low.indexOf("mtmaterial") >= 0 ||
                  low.indexOf("visualeffect") >= 0 ||
                  low.indexOf("backdrop") >= 0 ||
                  low.indexOf("glass") >= 0 ||
                  low.indexOf("solarium") >= 0 ||
                  low.indexOf("captureonly") >= 0;

      var isBg = low.indexOf("backgroundview") >= 0 ||
                 low.indexOf("platterview") >= 0 ||
                 low.indexOf("fillview") >= 0 ||
                 low.indexOf("selectedstate") >= 0 ||
                 low.indexOf("slidermodulebackground") >= 0;

      var bright = false;
      try { bright = isBrightColor(v.backgroundColor()); } catch (_) {}

      if (isMat) {
        // Broken Solarium MTMaterial / backdrop draws blinding white luminance:
        // Replace with soft translucent dark glass and lower material alpha so white bleed is killed
        v.setBackgroundColor_(bg);
        v.setAlpha_(alpha === 0 ? 0.0 : 0.35);
      } else if (low.indexOf("selectedstate") >= 0) {
        if (dimSliders) {
          v.setBackgroundColor_(cls("UIColor").colorWithWhite_alpha_(1.0, 0.28));
        }
      } else if (isBg || bright) {
        if (bright && !isBg && !dimSliders) {
          // leave bright fills alone if user turned off dimSliders
        } else {
          v.setBackgroundColor_(bg);
        }
      }
    }

    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      fixSubtree(subs[i], bg, alpha, dimSliders, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  if (!enabled) return;
  var op = Number(pref("bgOpacity"));
  if (isNaN(op) || op < 0) op = 52;
  if (op > 95) op = 95;
  var alpha = op / 100.0;
  var bg = glassColor(alpha);
  var dimSliders = !!pref("dimWhiteSliders");

  var ccClasses = [
    "CCUIContentModuleContentContainerView",
    "CCUIContentModuleContainerView",
    "CCUIButtonModuleView",
    "CCUIRoundButton",
    "CCUIContinuousSliderView",
    "CCUIBaseSliderView",
    "CCUISelectedStateBackgroundView",
    "MRUPlatterView",
    "MRUNowPlayingControlsView",
    "MRUNowPlayingView"
  ];
  for (var c = 0; c < ccClasses.length; c++) {
    var list = views(ccClasses[c]) || [];
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!v) continue;
      if (isInVolumeHUD(v)) continue;
      fixSubtree(v, bg, alpha, dimSliders, 0);
    }
  }
}

after(0.8, apply);
every(2, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; if (enabled) apply(); });
