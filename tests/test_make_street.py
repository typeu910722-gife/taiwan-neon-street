"""執行：python -m unittest discover -s tests -v
有 Chrome 或 Edge 時會連圖片一起測；也可用環境變數 STREET_BROWSER 指定位置。"""
import contextlib
import io
import json
import os
import pathlib
import re
import struct
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_street as ms  # noqa: E402

BROWSER = ms.find_browser(os.environ.get("STREET_BROWSER"))


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = ms.main(list(args))
    return code, out.getvalue(), err.getvalue()


class Input(unittest.TestCase):
    def test_names(self):
        self.assertEqual(ms.parse_names("阿明, 小美、阿明\n大頭；A  B"), ["阿明", "小美", "大頭", "A B"])

    def test_bad_input(self):
        for bad in ("", " , ", "一二三四五六七八九十一二三"):
            with self.assertRaises(ValueError):
                ms.parse_names(bad)
        for bad in ("1280", "100x100", "9999x9999"):
            with self.assertRaises(ValueError):
                ms.parse_size(bad)

    def test_bad_options_return_2(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(run("--names", "a", "--out", d, "--styles", "nope")[0], 2)
            self.assertEqual(run("--names", "a", "--out", d, "--export", "mp3")[0], 2)
            self.assertEqual(run("--file", d + "/none.txt", "--out", d)[0], 2)


class Page(unittest.TestCase):
    def test_html_is_safe_and_offline(self):
        with tempfile.TemporaryDirectory() as d:
            code, _, _ = run("--names", "</script><b>,__ENGINE__", "--title", "<x>", "--out", d, "--export", "none")
            self.assertEqual(code, 0)
            page = (pathlib.Path(d) / "index.html").read_text(encoding="utf-8")
        cfg = json.loads(re.search(r'<script id="cfg"[^>]*>(.*?)</script>', page, re.S)[1])
        self.assertEqual(cfg["names"], ["</script><b>", "__ENGINE__"])
        self.assertIn("<title>&lt;x&gt;</title>", page)
        self.assertNotRegex(page, r"https?://")

    def test_file_with_bom(self):
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d) / "n.txt"
            f.write_text("甲店\r\n乙店\r\n", encoding="utf-8-sig")
            self.assertEqual(run("--file", str(f), "--out", d, "--export", "none")[0], 0)
            self.assertIn('["甲店", "乙店"]', (pathlib.Path(d) / "index.html").read_text(encoding="utf-8"))


@unittest.skipUnless(BROWSER, "這台電腦找不到 Chrome 或 Edge")
class Render(unittest.TestCase):
    def test_real_output(self):
        with tempfile.TemporaryDirectory() as d:
            code, _, err = run("--names", "阿明麵店,Café,😺", "--out", d, "--size", "640x360", "--gif-width", "240",
                               "--gif-frames", "8", "--export", "png,gif,signs", "--browser", BROWSER)
            self.assertEqual(code, 0, err)
            out = pathlib.Path(d)
            png = (out / "street.png").read_bytes()
            self.assertEqual(struct.unpack(">II", png[16:24]), (640, 360))
            self.assertGreater(len(png), 60_000)  # 空白圖會小很多
            gif = (out / "street.gif").read_bytes()
            self.assertEqual(gif[:6], b"GIF89a")
            self.assertEqual(struct.unpack("<HH", gif[6:10]), (240, 135))
            self.assertEqual(gif[-1], 0x3B)
            self.assertEqual(gif.count(b"\x21\xf9\x04\x00\x32\x00\x00\x00\x2c"), 8)
            signs = sorted((out / "signs").glob("*.png"))
            self.assertEqual(len(signs), 3)
            self.assertTrue(all(p.read_bytes()[25] == 6 for p in signs))  # 6 = 有透明通道


if __name__ == "__main__":
    unittest.main()
