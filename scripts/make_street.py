#!/usr/bin/env python3
"""把一串店名或人名變成一條會動的台灣夜街。只用 Python 內建功能。

用法：
  python scripts/make_street.py --names "阿嬤麵線,小美檳榔,不想上班" --out my-street
"""
import argparse
import base64
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
STYLES = ["box", "neon", "bulbs", "wide", "led", "round"]
THEMES = ["rainy", "cyber", "retro"]
OUTPUTS = ["png", "gif", "signs"]
MAX_NAME = 12
BROWSERS = [
    "google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "chrome", "msedge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
]


def parse_names(text):
    """逗號、頓號、換行都可以分隔；重複的只留一個。"""
    names = [re.sub(r"\s+", " ", n).strip() for n in re.split(r"[,，、;；\r\n]+", text)]
    names = list(dict.fromkeys(n for n in names if n))
    if not names:
        raise ValueError("至少要給一個招牌文字")
    long = [n for n in names if len(n) > MAX_NAME]
    if long:
        raise ValueError(f"每塊招牌最多 {MAX_NAME} 個字，這幾個太長：" + "、".join(long))
    if len(names) > 60:
        raise ValueError("最多 60 塊招牌文字")
    return names


def parse_size(text):
    m = re.fullmatch(r"(\d{3,4})x(\d{3,4})", text)
    if not m or not all(320 <= int(v) <= 2160 for v in m.groups()):
        raise ValueError("--size 要寫成 1280x720 這樣，每邊 320 到 2160")
    return int(m[1]), int(m[2])


def parse_choice(text, allowed, label):
    items = [s.strip() for s in text.split(",") if s.strip()]
    bad = [s for s in items if s not in allowed]
    if bad or not items:
        raise ValueError(f"{label} 只能用：" + ",".join(allowed))
    return items


def build_html(config, title):
    page = (HERE / "template.html").read_text(encoding="utf-8")
    engine = (HERE / "engine.js").read_text(encoding="utf-8")
    data = json.dumps(config, ensure_ascii=False).replace("<", "\\u003c")
    parts = {"__TITLE__": html.escape(title), "__CONFIG__": data, "__ENGINE__": engine}
    return re.sub("__(?:TITLE|CONFIG|ENGINE)__", lambda m: parts[m[0]], page)


def find_browser(given=None):
    for item in [given] if given else BROWSERS:
        found = shutil.which(item) or (item if pathlib.Path(item).is_file() else None)
        if found:
            return found
    return None


def render(browser, page):
    """用電腦裡的 Chrome 或 Edge 在背景跑一次網頁，把圖拿回來。"""
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        src = pathlib.Path(tmp) / "render.html"
        src.write_text(page, encoding="utf-8")
        cmd = [browser, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
               f"--user-data-dir={tmp}/profile", "--dump-dom", src.as_uri()]
        run = subprocess.run(cmd, capture_output=True, timeout=600)
    text = run.stdout.decode("utf-8", "replace")
    m = re.search(r"@@BEGIN@@(\{.*\})@@END@@", text, re.S)
    if not m:
        raise RuntimeError("瀏覽器沒有輸出圖片：" + run.stderr.decode("utf-8", "replace")[-600:])
    return json.loads(m[1])


def safe_name(text):
    return re.sub(r"[^\w-]+", "_", text).strip("_") or "sign"


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="把店名或人名變成會動的台灣夜街")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--names", help="招牌文字，用逗號分隔")
    src.add_argument("--file", help="文字檔，一行一個（UTF-8）")
    ap.add_argument("--out", default="neon-street", help="輸出資料夾")
    ap.add_argument("--title", default="我的霓虹街", help="網頁標題")
    ap.add_argument("--theme", default="rainy", choices=THEMES, help="rainy 雨夜／cyber 電馭／retro 懷舊")
    ap.add_argument("--styles", default=",".join(STYLES), help="招牌種類：" + ",".join(STYLES))
    ap.add_argument("--size", default="1280x720", help="畫面大小，直式可用 1080x1920")
    ap.add_argument("--no-rain", action="store_true", help="不要下雨")
    ap.add_argument("--seed", type=int, default=7, help="換一個數字就換一種排法")
    ap.add_argument("--gif-width", type=int, default=600)
    ap.add_argument("--gif-frames", type=int, default=40)
    ap.add_argument("--export", default="png,gif", help="png,gif,signs 或 none（只要網頁）")
    ap.add_argument("--browser", help="Chrome 或 Edge 的位置（找不到時才需要）")
    a = ap.parse_args(argv)
    try:
        names = parse_names(a.names if a.names is not None else pathlib.Path(a.file).read_text(encoding="utf-8-sig"))
        width, height = parse_size(a.size)
        styles = parse_choice(a.styles, STYLES, "--styles")
        exports = [] if a.export == "none" else parse_choice(a.export, OUTPUTS, "--export")
        if not 200 <= a.gif_width <= 1000 or not 8 <= a.gif_frames <= 100:
            raise ValueError("--gif-width 要在 200 到 1000，--gif-frames 要在 8 到 100")
    except (ValueError, OSError) as e:
        print(f"錯誤：{e}", file=sys.stderr)
        return 2
    config = {"names": names, "theme": a.theme, "styles": styles, "width": width, "height": height,
              "rain": not a.no_rain, "seed": a.seed, "gifWidth": a.gif_width, "gifFrames": a.gif_frames, "export": None}
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(build_html(config, a.title), encoding="utf-8")
    print(f"網頁：{out / 'index.html'}（直接點兩下打開）")
    if not exports:
        return 0
    browser = find_browser(a.browser)
    if not browser:
        print("找不到 Chrome 或 Edge，所以沒有輸出圖片。打開網頁按「存圖片」「存 GIF」也可以，或用 --browser 指定位置。", file=sys.stderr)
        return 3
    try:
        got = render(browser, build_html({**config, "export": exports}, a.title))
    except (RuntimeError, OSError, subprocess.TimeoutExpired) as e:
        print(f"錯誤：{e}", file=sys.stderr)
        return 4
    for kind in ("png", "gif"):
        if kind in got:
            path = out / f"street.{kind}"
            path.write_bytes(base64.b64decode(got[kind]))
            print(f"{'圖片' if kind == 'png' else '動圖'}：{path}（{path.stat().st_size / 1e6:.1f} MB）")
    if "signs" in got:
        folder = out / "signs"
        folder.mkdir(exist_ok=True)
        for i, s in enumerate(got["signs"], 1):
            (folder / f"{i:02d}_{safe_name(s['name'])}_{s['style']}.png").write_bytes(base64.b64decode(s["png"]))
        print(f"單張招牌：{folder}（{len(got['signs'])} 張透明底 PNG）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
