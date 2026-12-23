"""Fetch a pinned snapshot from Hugging Face. Verify Git blobs and LFS weights."""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import quote

root = Path(__file__).resolve().parents[1]
def download(manifest):
    info = json.loads(manifest.read_text())
    dest = root / ".local/qwen" / manifest.stem

    def fetch(entry):
        name = entry["rfilename"]
        out = dest / name
        if not out.resolve().is_relative_to(dest.resolve()):
            raise ValueError(name)
        out.parent.mkdir(parents=True, exist_ok=True)
        partial = out.with_suffix(out.suffix + ".partial")

        def valid(file):
            if not file.exists() or file.stat().st_size != entry["size"]:
                return False
            large = entry.get("lfs")
            h = hashlib.sha256() if large else hashlib.sha1(f'blob {entry["size"]}\0'.encode())
            with file.open("rb") as f:
                for chunk in iter(lambda: f.read(2**20), b''):
                    h.update(chunk)
            return h.hexdigest() == (large["sha256"] if large else entry["blobId"])

        if not valid(out):
            url = f'https://huggingface.co/{info["id"]}/resolve/{info["sha"]}/{quote(name)}?download=true'
            if entry.get("lfs") and os.environ.get("SESTIDX_MIRROR") == "modelscope":
                url = f'https://www.modelscope.cn/models/{info["id"]}/resolve/master/{quote(name)}'
            if partial.exists() and partial.stat().st_size >= entry["size"] and not valid(partial):
                partial.unlink()
            if not valid(partial):
                subprocess.run(["curl","--proto","=https","-fsSL","--connect-timeout","20","--speed-limit","1024","--speed-time","40","--retry","3","-C","-","-o",str(partial),url],check=True)
            if not valid(partial):
                raise RuntimeError("Digest mismatch: " + name)
            partial.replace(out)
        print("verified",name,flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(fetch, sorted(info["siblings"],key=lambda f: -f["size"])))

if __name__ == "__main__":
    for arg in sys.argv[1:]:
        download(Path(arg))
