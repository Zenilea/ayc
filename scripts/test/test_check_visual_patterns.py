import importlib.util
import pathlib
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location(
    "check_visual_patterns", ROOT / "scripts/check-visual-patterns.py"
)
CHECK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)


class VisualPatternGateTests(unittest.TestCase):
    def rules(self, text, path="apps/web/src/page.tsx"):
        return {item[0] for item in CHECK.scan_text(text, path)}

    def test_uppercase_and_wide_tracking_are_rejected(self):
        rules = self.rules('<p className="uppercase tracking-wide">Unit</p>')
        self.assertIn("uppercase", rules)
        self.assertIn("letter-spacing-wide", rules)

    def test_raw_palette_classes_are_rejected(self):
        rules = self.rules('<p className="text-emerald-700 bg-slate-100">Ready</p>')
        self.assertIn("raw-palette", rules)
        self.assertIn("raw-palette", self.rules('<p className="text-white">Ready</p>'))
        self.assertIn("raw-palette", self.rules('<p className="bg-[#ff0000]">Ready</p>'))

    def test_en_and_em_dashes_in_tsx_copy_are_rejected(self):
        self.assertIn("dash-copy", self.rules("const title = 'Ace — Your Classes';"))
        self.assertIn("dash-copy", self.rules("<p>Good — better</p>"))

    def test_dashes_in_comments_are_not_copy_violations(self):
        self.assertNotIn("dash-copy", self.rules("// an explanatory — comment"))

    def test_plain_hyphens_are_allowed(self):
        self.assertNotIn("dash-copy", self.rules("<p>8-11% exam weight</p>"))


if __name__ == "__main__":
    unittest.main()
