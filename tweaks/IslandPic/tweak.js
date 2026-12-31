// IslandPic - attaches a cute emoji or SF Symbol directly inside STUIStatusBar near the Dynamic Island (0 hooks, 0 UIWindow)
var enabled = true;
var hostBar = null;
var lbl = null;
var imgV = null;
var lastKey = "";

function ensureViews() {
  var bars = views("STUIStatusBar") || [];
  if (!bars.length) return false;
  var bar = bars[0];
  if (!bar) return false;
  if (lbl && imgV && hostBar === bar) return true;
  try {
    if (lbl) try { lbl.removeFromSuperview(); } catch (_) {}
    if (imgV) try { imgV.removeFromSuperview(); } catch (_) {}
    hostBar = bar;

    lbl = cls("UILabel").alloc().initWithFrame_([0, 0, 24, 24]);
    lbl.setTextAlignment_(1);
    lbl.setUserInteractionEnabled_(false);
    whenGone(lbl, "setHidden:", 1);
    bar.addSubview_(lbl);

    imgV = cls("UIImageView").alloc().initWithFrame_([0, 0, 24, 24]);
    imgV.setContentMode_(1);
    imgV.setTintColor_(cls("UIColor").whiteColor());
    imgV.setUserInteractionEnabled_(false);
    whenGone(imgV, "setHidden:", 1);
    bar.addSubview_(imgV);
    return true;
  } catch (e) {
    lbl = null; imgV = null; hostBar = null;
    return false;
  }
}

function update(force) {
  if (!enabled) {
    if (lbl) try { lbl.setHidden_(true); } catch (_) {}
    if (imgV) try { imgV.setHidden_(true); } catch (_) {}
    return;
  }
  if (!ensureViews()) return;
  try {
    var mode = String(pref("mode") || "Emoji");
    var emoji = String(pref("emoji") || "🐱");
    var sym = String(pref("symbol") || "sparkles");
    var pos = String(pref("position") || "Right of Island");
    var sz = Number(pref("size")); if (isNaN(sz) || sz < 10) sz = 18;
    var ox = Number(pref("offsetX")); if (isNaN(ox)) ox = 0;
    var oy = Number(pref("offsetY")); if (isNaN(oy)) oy = 0;

    var key = [mode, emoji, sym, pos, sz, ox, oy].join("|");
    if (!force && key === lastKey) return;
    lastKey = key;

    var bf = hostBar.bounds() || [0, 0, Number(device.width) || 393, 44];
    var midX = bf[2] / 2.0;
    var x = midX + 68 + ox;
    var y = Math.round((bf[3] - sz) / 2.0) + oy;
    if (pos === "Left of Island") x = midX - 68 - sz + ox;
    else if (pos === "Above Island") { x = midX - sz / 2.0 + ox; y = -2 + oy; }

    var frame = [x, y, sz, sz];
    if (mode === "SF Symbol") {
      lbl.setHidden_(true);
      var img = cls("UIImage").systemImageNamed_(sym);
      imgV.setImage_(img);
      imgV.setFrame_(frame);
      imgV.setHidden_(!img);
    } else {
      imgV.setHidden_(true);
      lbl.setText_(emoji);
      lbl.setFont_(cls("UIFont").systemFontOfSize_(sz));
      lbl.setFrame_([x - 4, y - 2, sz + 8, sz + 4]);
      lbl.setHidden_(false);
    }
  } catch (e) {
    log("[IslandPic] error: " + e);
  }
}

after(3.0, function () { update(true); });
every(10, function () { update(false); });
onPrefs(function () { update(true); });
onSwitch(function (s) { enabled = !!s; lastKey = ""; update(true); });
