// NetHUD Style 1.1.0 - scans only STUIStatusBar subviews (never global UILabel scan)
var enabled = true;

function parseHex(hex) {
  try {
    if (typeof hex !== "string") return null;
    var h = hex.trim().replace(/^#/, "");
    if (h.length !== 6) return null;
    var r = parseInt(h.slice(0, 2), 16) / 255.0;
    var g = parseInt(h.slice(2, 4), 16) / 255.0;
    var b = parseInt(h.slice(4, 6), 16) / 255.0;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return cls("UIColor").colorWithRed_green_blue_alpha_(r, g, b, 1.0);
  } catch (_) { return null; }
}

function getColor() {
  var UIColor = cls("UIColor");
  var m = String(pref("colorMode") || "White");
  if (m === "Black") return UIColor.blackColor();
  if (m === "Cyan") return UIColor.colorWithRed_green_blue_alpha_(0.0, 0.90, 1.0, 1.0);
  if (m === "Green") return UIColor.colorWithRed_green_blue_alpha_(0.20, 0.85, 0.35, 1.0);
  if (m === "Amber") return UIColor.colorWithRed_green_blue_alpha_(1.0, 0.78, 0.20, 1.0);
  if (m === "Custom") return parseHex(pref("customColor")) || UIColor.whiteColor();
  return UIColor.whiteColor();
}

function isNetHUDText(txt) {
  if (!txt) return false;
  return (/(KB|MB|GB|B)\/s/i.test(txt)) || txt.indexOf("↓") >= 0 || txt.indexOf("↑") >= 0;
}

function scanBar(v, font, color, bg, pill, hide, depth) {
  if (!v || depth > 4) return;
  try {
    var cname = String(v.class() || "");
    if (cname.indexOf("Label") >= 0) {
      var txt = String(v.text() || "");
      if (isNetHUDText(txt)) {
        whenGone(v, "setHidden:", 0);
        v.setHidden_(hide);
        if (!hide) {
          v.setFont_(font);
          v.setTextColor_(color);
          v.setBackgroundColor_(bg);
          try {
            v.layer().setCornerRadius_(pill ? 4 : 0);
            v.setClipsToBounds_(pill);
          } catch (_) {}
        }
      }
      return;
    }
    var subs = v.subviews() || [];
    for (var i = 0; i < subs.length; i++) {
      scanBar(subs[i], font, color, bg, pill, hide, depth + 1);
    }
  } catch (_) {}
}

function apply() {
  var hide = !enabled || !!pref("hide");
  var fs = Number(pref("fontSize")); if (isNaN(fs) || fs < 6) fs = 9;
  var bold = !!pref("bold");
  var pill = !!pref("pillBg");
  var color = getColor();
  var font = cls("UIFont").systemFontOfSize_weight_(fs, bold ? 0.4 : 0.0);
  var bg = pill ? cls("UIColor").colorWithWhite_alpha_(0.0, 0.6) : cls("UIColor").clearColor();

  var bars = views("STUIStatusBar") || [];
  for (var i = 0; i < bars.length; i++) {
    scanBar(bars[i], font, color, bg, pill, hide, 0);
  }
}

after(2.5, apply);
every(6, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
