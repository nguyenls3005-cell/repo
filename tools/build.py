#!/usr/bin/env python3
"""Đóng gói tweak vào public/. Dùng: python3 tools/build.py LiquidIsland Battery26
Chỉ build tweak được nêu tên, không đụng gói khác; giữ file phiên bản cũ để index bị cache không 404."""
import hashlib, json, pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
index_path = root / "public/repo.json"
index = json.loads(index_path.read_text(encoding="utf-8"))
for folder in sys.argv[1:]:
    src = root / "tweaks" / folder
    meta = json.loads((src / "package.json").read_text(encoding="utf-8"))
    meta["script"] = (src / "tweak.js").read_text(encoding="utf-8")
    name = f'packages/{meta["id"]}-{meta["version"]}.json'
    data = json.dumps(meta, indent=1, ensure_ascii=False).encode()
    target = root / "public" / name
    if target.exists() and target.read_bytes() != data:
        sys.exit(f"{name} đã tồn tại với nội dung khác: hãy tăng version")
    target.write_bytes(data)
    entry = {k: meta[k] for k in ("id", "name", "version", "author", "description", "section")}
    entry.update(file=name, sha256=hashlib.sha256(data).hexdigest())
    index["packages"] = [p for p in index["packages"] if p["id"] != meta["id"]] + [entry]
index["packages"].sort(key=lambda p: p["id"])
index_path.write_text(json.dumps(index, indent=1, ensure_ascii=False), encoding="utf-8")
