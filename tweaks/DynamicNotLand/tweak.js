// DynamicNotLand 1.2.0 - Ẩn Dynamic Island khi nghỉ, hiện lại ngay khi mở rộng. Ghi log đầy đủ.
var enabled = true;
var stateMap = {}; // ptr -> {v, hidden, oldHidden, oldAlpha}
var errCount = 0;

function dlog(msg) { log("[DynamicNotLand] " + msg); }
function ptr(o) { var m = String(o).match(/0x[0-9a-fA-F]+/); return m ? m[0] : String(o); }
function hideMode() { return String(pref("hideMode") || "Ẩn hoàn toàn"); }

function syncContainer(container) {
  if (!enabled || !container) return;
  try {
    var f = container.frame();
    if (!f || f.length < 4) return;
    var w = f[2], h = f[3];
    if (w < 40 || h < 16) return;

    var idle = (w <= 135 && h <= 42);
    var k = ptr(container);
    var rec = stateMap[k];
    if (!rec) {
      rec = stateMap[k] = {
        v: container,
        hidden: false,
        oldHidden: !!container.isHidden(),
        oldAlpha: Number(container.alpha()) || 1.0
      };
      whenGone(container, "setHidden:", 0);
      dlog("Phát hiện container đảo " + k + " frame=" + Math.round(w) + "x" + Math.round(h) + " idle=" + idle);
    }

    if (idle && !rec.hidden) {
      rec.hidden = true;
      var mode = hideMode();
      var useAlpha = (mode === "Làm trong suốt (alpha 0)");
      if (useAlpha) container.setAlpha_(0.0);
      else container.setHidden_(true);
      dlog("Đã ẩn đảo (" + mode + ") " + Math.round(w) + "x" + Math.round(h));
    } else if (!idle && rec.hidden) {
      rec.hidden = false;
      container.setHidden_(false);
      container.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
      dlog("Đã hiện lại đảo " + Math.round(w) + "x" + Math.round(h));
    }
  } catch (e) {
    if (errCount++ < 20) dlog("Lỗi syncContainer: " + e);
  }
}

function restore() {
  var n = Object.keys(stateMap).length;
  for (var k in stateMap) {
    var rec = stateMap[k];
    try {
      rec.v.setHidden_(rec.oldHidden);
      rec.v.setAlpha_(rec.oldAlpha > 0.01 ? rec.oldAlpha : 1.0);
    } catch (_) {}
  }
  stateMap = {};
  if (n > 0) dlog("Đã khôi phục " + n + " container đảo");
}

function refresh() {
  if (!enabled) return;
  try {
    var list = views("SBSystemApertureContainerView") || [];
    for (var i = 0; i < list.length; i++) syncContainer(list[i]);
  } catch (e) {
    if (errCount++ < 20) dlog("Lỗi refresh: " + e);
  }
}

var hk = hook("SBSystemApertureContainerView", "layoutSubviews", function (self, orig) {
  orig();
  syncContainer(self);
});
dlog("1.2.0 sẵn sàng | chế độ=" + hideMode() + " hook=" + !!hk);

after(0.8, refresh);
onPrefs(function () {
  dlog("Đổi cài đặt: chế độ=" + hideMode());
  restore();
  refresh();
});
onSwitch(function (s) {
  enabled = !!s;
  dlog("Công tắc: " + (enabled ? "BẬT" : "TẮT"));
  if (enabled) refresh(); else restore();
});
