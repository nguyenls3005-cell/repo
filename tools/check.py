#!/usr/bin/env python3
"""Tìm lỗi 404 / sai sha256.
  python3 tools/check.py                          # kiểm tra thư mục public/
  python3 tools/check.py https://ten.github.io/repo/   # kiểm tra đúng địa chỉ đã dán vào jinsb"""
import hashlib, json, pathlib, sys, time, urllib.parse, urllib.request
base = sys.argv[1] if len(sys.argv) > 1 else None
if base and not base.endswith(".json"):
    base = base.rstrip("/") + "/repo.json"
def get(name):
    if not base:
        return (pathlib.Path(__file__).resolve().parent.parent / "public" / name).read_bytes()
    url = urllib.parse.urljoin(base, name) + f"?t={int(time.time())}"
    return urllib.request.urlopen(url, timeout=20).read()
bad = 0
try:
    index = json.loads(get("repo.json"))
except Exception as e:
    sys.exit(f"LỖI repo.json: {e}")
for p in index["packages"]:
    try:
        ok = hashlib.sha256(get(p["file"])).hexdigest() == p["sha256"]
        msg = "OK" if ok else "SAI SHA256"
    except Exception as e:
        ok, msg = False, f"LỖI {e}"
    bad += not ok
    print(f'{msg:12} {p["file"]}')
sys.exit(1 if bad else 0)
