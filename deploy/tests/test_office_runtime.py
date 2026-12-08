"""Run only against the real final Docker runtime, including its copied tools."""
import importlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from PIL import Image


class OfficeRuntimeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="container-loader-office-")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)

    def inspect(self, name):
        return subprocess.run(["container-loader-image-info", str(self.root / name)], capture_output=True, text=True)

    def test_expected_nonroot_environment_and_office_dependencies(self):
        self.assertEqual(os.getuid(), 1000)
        self.assertEqual(Path(sys.prefix), Path("/opt/office"))
        self.assertFalse(os.access(sys.prefix, os.W_OK))
        for module in ["PIL", "docx", "openpyxl", "xlrd", "pptx", "pypdf", "pdfplumber", "reportlab", "pandas", "requests"]:
            with self.subTest(module=module):
                importlib.import_module(module)
        for command in ["python", "python3", "container-loader-image-info", "pdftotext", "pdftoppm", "pdfinfo", "libreoffice", "pandoc", "tesseract", "bwrap", "curl", "jq", "rg", "file", "zip", "unzip"]:
            self.assertIsNotNone(shutil.which(command), command)
        node_version = subprocess.check_output(["node", "-v"], text=True)
        self.assertGreaterEqual(int(node_version.removeprefix("v").split(".")[0]), 24)
        self.assertIn("codex", subprocess.check_output(["codex", "--version"], text=True))
        fonts = subprocess.check_output(["fc-list", ":lang=zh", "family"], text=True)
        self.assertIn("Noto Sans CJK", fonts)
        languages = subprocess.check_output(["tesseract", "--list-langs"], text=True).splitlines()
        self.assertTrue({"eng", "chi_sim"}.issubset(languages))

    def test_login_shell_uses_office_python(self):
        result = subprocess.run(
            ["/bin/bash", "-lc", 'command -v python python3 codex && python -c "import PIL" && container-loader-image-info --help'],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines()[:3], [
            "/opt/office/bin/python", "/opt/office/bin/python3", "/opt/codex-tools/node_modules/.bin/codex",
        ])

    def test_real_alpha_and_palette_transparency_without_modifying_originals(self):
        Image.new("RGBA", (2, 2), (255, 255, 255, 255)).save(self.root / "opaque.png")
        transparent = Image.new("RGBA", (2, 2), (0, 0, 0, 0))
        transparent.putpixel((1, 1), (255, 0, 0, 128))
        transparent.save(self.root / "alpha.png")
        palette = Image.new("P", (2, 2), 0)
        palette.save(self.root / "palette.png", transparency=0)
        for name, expected in [("opaque.png", False), ("alpha.png", True), ("palette.png", True)]:
            with self.subTest(name=name):
                before = (self.root / name).read_bytes()
                result = self.inspect(name)
                self.assertEqual(result.returncode, 0, result.stderr)
                info = json.loads(result.stdout)
                self.assertEqual(info["has_transparent_pixels"], expected)
                self.assertEqual(info["width"], 2)
                self.assertEqual((self.root / name).read_bytes(), before)
        alpha = json.loads(self.inspect("alpha.png").stdout)
        self.assertEqual(alpha["transparent_pixels"], 3)
        self.assertEqual(alpha["partial_alpha_pixels"], 1)

    def test_json_named_png_fails_with_nonzero_exit(self):
        (self.root / "error.png").write_text('{"error":"403 Forbidden"}')
        result = self.inspect("error.png")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertIn("error", json.loads(result.stderr))

    def test_office_files_and_headless_pdf_conversion(self):
        import pdfplumber
        import xlrd
        from docx import Document
        from openpyxl import Workbook, load_workbook
        from pptx import Presentation
        from pypdf import PdfReader
        document = Document()
        document.add_paragraph("Container Loader office runtime")
        source = self.root / "sample.docx"
        document.save(source)
        before = source.read_bytes()
        workbook = Workbook()
        workbook.active["A1"] = "Container Loader"
        spreadsheet = self.root / "sample.xlsx"
        workbook.save(spreadsheet)
        self.assertEqual(load_workbook(spreadsheet).active["A1"].value, "Container Loader")
        self.assertEqual(Document(source).paragraphs[0].text, "Container Loader office runtime")
        slides = Presentation()
        slides.slides.add_slide(slides.slide_layouts[0])
        slides.save(self.root / "sample.pptx")
        self.assertEqual(len(Presentation(self.root / "sample.pptx").slides), 1)
        for target, input_file in [("pdf", source), ("xls:MS Excel 97", spreadsheet)]:
            result = subprocess.run([
                "libreoffice", f"-env:UserInstallation={(self.root / 'profile').as_uri()}", "--headless",
                "--convert-to", target, "--outdir", str(self.root), str(input_file),
            ], capture_output=True, text=True, timeout=45)
            self.assertEqual(result.returncode, 0, result.stderr)
        pdf = self.root / "sample.pdf"
        self.assertIn("Container Loader office runtime", PdfReader(pdf).pages[0].extract_text())
        with pdfplumber.open(pdf) as parsed:
            self.assertIn("Container Loader office runtime", parsed.pages[0].extract_text())
        self.assertIn("Container Loader office runtime", subprocess.check_output(["pdftotext", str(pdf), "-"], text=True))
        with xlrd.open_workbook(self.root / "sample.xls") as legacy:
            self.assertEqual(legacy.sheet_by_index(0).cell_value(0, 0), "Container Loader")
        self.assertEqual(source.read_bytes(), before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
