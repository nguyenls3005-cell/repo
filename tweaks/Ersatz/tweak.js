// Ersatz 1.0.0 - SpringBoard port of Skittyblock/Ersatz for jinsb
// Faithful core: hooks UILabel setText: and setAttributedText: to replace text dynamically.
// Performance-safe: O(1) short-circuit when no rules exist; guards against NSProxy/non-string values.
var enabled = true;
var rules = [];
var exactMatch = false;
var caseSensitive = true;
var origTexts = {}; // ptr -> { v, text }
var origCount = 0;
var MAX_TRACKED = 600;
var inHook = false;

function ptr(o) {
  try {
    var m = String(o).match(/0x[0-9a-fA-F]+/);
    return m ? m[0] : "";
  } catch (_) { return ""; }
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function loadRules() {
  var out = [];
  var pairs = [
    [pref("find1"), pref("replace1")],
    [pref("find2"), pref("replace2")],
    [pref("find3"), pref("replace3")]
  ];
  for (var i = 0; i < pairs.length; i++) {
    var f = pairs[i][0];
    var r = pairs[i][1];
    if (typeof f === "string" && f.length > 0) {
      out.push({ find: f, replace: (typeof r === "string" ? r : "") });
    }
  }
  var extra = pref("extraRules");
  if (typeof extra === "string" && extra.length > 0) {
    var parts = extra.split(";");
    for (var j = 0; j < parts.length; j++) {
      var seg = parts[j].trim();
      var idx = seg.indexOf("=>");
      if (idx > 0) {
        var kf = seg.slice(0, idx).trim();
        var kr = seg.slice(idx + 2).trim();
        if (kf.length > 0) out.push({ find: kf, replace: kr });
      }
    }
  }
  // Precompile regexes for non-exact mode
  exactMatch = !!pref("exactMatch");
  caseSensitive = pref("caseSensitive") !== false;
  for (var k = 0; k < out.length; k++) {
    if (!exactMatch) {
      var flags = caseSensitive ? "g" : "gi";
      try {
        out[k].re = new RegExp(escapeRegExp(out[k].find), flags);
      } catch (_) {
        out[k].re = null;
      }
    } else {
      out[k].lowerFind = out[k].find.toLowerCase();
    }
  }
  rules = out;
}

function transform(text) {
  if (typeof text !== "string" || text.length === 0 || rules.length === 0) return text;
  var cur = text;
  for (var i = 0; i < rules.length; i++) {
    var rule = rules[i];
    if (exactMatch) {
      if (caseSensitive) {
        if (cur === rule.find) cur = rule.replace;
      } else {
        if (cur.toLowerCase() === rule.lowerFind) cur = rule.replace;
      }
    } else if (rule.re) {
      cur = cur.replace(rule.re, rule.replace);
    }
  }
  return cur;
}

function remember(label, text) {
  if (origCount >= MAX_TRACKED) return;
  var k = ptr(label);
  if (!k || origTexts[k]) return;
  origTexts[k] = { v: label, text: text };
  origCount++;
}

function restoreAll() {
  inHook = true;
  for (var k in origTexts) {
    var rec = origTexts[k];
    try {
      if (rec && rec.v) rec.v.setText_(rec.text);
    } catch (_) {}
  }
  origTexts = {};
  origCount = 0;
  inHook = false;
}

function applyToClass(clsName) {
  if (!enabled || rules.length === 0) return;
  var list = null;
  try { list = views(clsName) || []; } catch (_) { return; }
  inHook = true;
  for (var i = 0; i < list.length; i++) {
    var v = list[i];
    if (!v) continue;
    try {
      var cur = v.text();
      if (typeof cur !== "string" || cur.length === 0) continue;
      var next = transform(cur);
      if (next !== cur) {
        remember(v, cur);
        v.setText_(next);
      }
    } catch (_) {}
  }
  inHook = false;
}

function applyExistingIfNeeded() {
  if (!enabled || rules.length === 0 || !pref("applyExisting")) return;
  applyToClass("UILabel");
  applyToClass("_UIStatusBarStringView");
  applyToClass("STUIStatusBarStringView");
}

// Hook UILabel setText: (matches Skittyblock/Ersatz core)
hook("UILabel", "setText:", function (self, orig, text) {
  if (!enabled || inHook || rules.length === 0) return orig(text);
  try {
    if (typeof text === "string" && text.length > 0) {
      var next = transform(text);
      if (next !== text) {
        remember(self, text);
        return orig(next);
      }
    }
  } catch (_) {}
  return orig(text);
});

// Hook UILabel setAttributedText: (matches Skittyblock/Ersatz core)
hook("UILabel", "setAttributedText:", function (self, orig, attr) {
  if (!enabled || inHook || rules.length === 0 || !attr) return orig(attr);
  try {
    var raw = attr.string ? attr.string() : null;
    if (typeof raw === "string" && raw.length > 0) {
      var next = transform(raw);
      if (next !== raw) {
        var MAttr = cls("NSMutableAttributedString");
        if (MAttr) {
          var m = MAttr.alloc().initWithAttributedString_(attr);
          if (m && m.mutableString) {
            var ms = m.mutableString();
            if (ms && ms.setString_) {
              ms.setString_(next);
              return orig(m);
            }
          }
        }
      }
    }
  } catch (_) {}
  return orig(attr);
});

loadRules();
applyExistingIfNeeded();

onPrefs(function () {
  restoreAll();
  loadRules();
  applyExistingIfNeeded();
});

onSwitch(function (s) {
  enabled = !!s;
  if (!enabled) {
    restoreAll();
  } else {
    loadRules();
    applyExistingIfNeeded();
  }
});
