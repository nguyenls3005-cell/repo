// NetHUD Style - full customizer for native NetHUD readout label (0 hooks)
var baseCenters = {};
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

function apply() {
  var hide = !enabled || !!pref("hide");
  var fs = Number(pref("fontSize")); if (isNaN(fs) || fs < 6) fs = 9;
  var bold = !!pref("bold");
  var pill = !!pref("pillBg");
  var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
  var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;
  var color = getColor();
  var font = cls("UIFont").systemFontOfSize_weight_(fs, bold ? 0.4 : 0.0);
  var bg = pill ? cls("UIColor").colorWithWhite_alpha_(0.0, 0.6) : cls("UIColor").clearColor();

  var labels = views("UILabel") || [];
  for (var i = 0; i < labels.length; i++) {
    var l = labels[i];
    if (!l) continue;
    try {
      var txt = String(l.text() || "");
      if (!isNetHUDText(txt)) continue;
      whenGone(l, "setHidden:", 0);
      l.setHidden_(hide);
      if (hide) continue;
      l.setFont_(font);
      l.setTextColor_(color);
      l.setBackgroundColor_(bg);
      try {
        l.layer().setCornerRadius_(pill ? 4 : 0);
        l.setClipsToBounds_(pill);
      } catch (_) {}
      var k = String(l);
      if (!baseCenters[k]) {
        var c = l.center();
        if (c && c.length >= 2) baseCenters[k] = [c[0], c[1]];
      }
      if (baseCenters[k] && (ox !== 0 || oy !== 0)) {
        l.setCenter_([baseCenters[k][0] + ox, baseCenters[k][1] + oy]);
      } else if (baseCenters[k]) {
        l.setCenter_(baseCenters[k]);
      }
    } catch (_) {}
  }
}

after(1.5, apply);
every(3, apply);
onPrefs(apply);
onSwitch(function (s) { enabled = !!s; apply(); });
