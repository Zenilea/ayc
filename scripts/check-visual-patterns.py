#!/usr/bin/env python3
"""Fail the build if a banned visual pattern reappears in the app source.

Implements the owner instruction of 2026-10-02 (decision #13). These patterns are
not to be added, so they are worth a mechanical gate rather than relying on
memory: a gradient or an icon import is easy to slip in during a later pass.

Usage: python3 check-visual-patterns.py [repo-root]
Exits non-zero when a violation is found.
"""
import re
import sys
import os

RULES = [
    # (rule id, regex, why)
    ("gradient", r"linear-gradient|radial-gradient|conic-gradient|bg-gradient|from-(purple|violet|fuchsia|indigo)-\d{2,3}\s+to-(blue|cyan|sky)-\d{2,3}",
     "purple-to-blue or any decorative gradient"),
    ("gradient-text", r"(bg-clip-text|text-transparent.*bg-gradient|background-clip:\s*text)",
     "gradient-filled text"),
    ("glass", r"backdrop-blur-(?!none)|backdrop-filter|glassmorphism",
     "glass-morphism surface"),
    ("grain", r"grain|noise-texture|feTurbulence|bg-noise",
     "grain or noise texture"),
    ("emoji-heading", r"<h[1-6][^>]*>[^<]*[\U0001F300-\U0001FAFF☀-➿]",
     "emoji in a heading"),
    ("scroll-reveal", r"whileInView|useInView|IntersectionObserver",
     "scroll-triggered fade-in"),
    ("cursor-effect", r"cursor-follow|mousemove|cursorTrail|useCursor",
     "cursor-following effect"),
    ("opacity-hover", r"hover:opacity-(0|50|75|80)",
     "button or control fading on hover"),
    ("uppercase", r"\buppercase\b",
     "uppercase eyebrow or label styling"),
    ("letter-spacing-wide", r"\btracking-(?:wide|wider|widest)\b",
     "letter spacing wider than normal"),
    ("raw-palette", r"\b(?:bg|text|border|ring|outline|divide|from|to|via|decoration|placeholder|accent|fill|stroke)-(?:slate|emerald|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:\d{2,3}|\[(?:#[0-9a-fA-F]{3,8}|rgb[^]]*)\])(?=$|[^\w-])|\b(?:bg|text|border|ring|outline|divide|from|to|via|decoration|placeholder|accent|fill|stroke)-(?:white|black)(?:/\d{1,3})?(?=$|[^\w-])|\b(?:bg|text|border|ring|outline|divide|from|to|via|decoration|placeholder|accent|fill|stroke)-\[(?:#[0-9a-fA-F]{3,8}|rgb[^]]*)\]",
     "raw palette color class instead of a design token"),
    ("dark-mode", r"darkMode|prefers-color-scheme|className=.*\bdark\b|^\s*dark:",
     "dark mode (unsupported and untested for contrast)"),
]

DASHES = "\u2013\u2014"


def scan_text(text, rel):
    """Return (rule, line, explanation, snippet) tuples for one source file."""
    violations = []
    for rule, pattern, why in RULES:
        for m in re.finditer(pattern, text, re.I | re.M):
            line = text[:m.start()].count("\n") + 1
            snippet = text.splitlines()[line - 1].strip()[:110]
            violations.append((rule, line, why, snippet))
    if rel.endswith(".tsx"):
        # Inspect quoted strings and JSX text separately so prose dashes are caught
        # without flagging TypeScript comments or class names.
        literals = re.compile(r"(['\"`])(?:\\.|(?!\1)[^\\])*?\1", re.S)
        jsx_text = re.compile(r">([^<>]+)<")
        for pattern in (literals, jsx_text):
            for match in pattern.finditer(text):
                if any(char in match.group(0) for char in DASHES):
                    line = text[:match.start()].count("\n") + 1
                    violations.append(("dash-copy", line,
                                       "en or em dash in TSX copy",
                                       match.group(0).strip()[:110]))
    return violations

# Files where the patterns are expected and must be allowed.
ALLOW_SUFFIX = ("/docs/design/", "/node_modules/", "/.next/", "/dist/")
ALLOW_FILES = {"docs/design/tokens.md", "docs/design/components.md",
               "docs/decisions.md", "scripts/check-visual-patterns.py"}


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
    roots = [
        os.path.join(root, "apps/web/src"),
        os.path.join(root, "packages/content/src"),
    ]
    violations = []
    scanned = 0
    for base in roots:
        if not os.path.isdir(base):
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [d for d in dirnames if d not in ("node_modules", ".next", "dist")]
            for name in filenames:
                if not name.endswith((".ts", ".tsx", ".css")):
                    continue
                path = os.path.join(dirpath, name)
                rel = os.path.relpath(path, root)
                if any(s in rel for s in ALLOW_SUFFIX) or rel in ALLOW_FILES:
                    continue
                try:
                    text = open(path, encoding="utf-8").read()
                except Exception:  # noqa: BLE001
                    continue
                scanned += 1
                for rule, line, why, snippet in scan_text(text, rel):
                    violations.append((rule, rel, line, why, snippet))

    print(f"files scanned: {scanned}")
    if not violations:
        print("RESULT: PASS (no banned visual patterns)")
        return 0
    print(f"RESULT: FAIL ({len(violations)} violation(s))")
    for rule, rel, line, why, snippet in violations:
        print(f"  {rel}:{line}  [{rule}] {why}")
        print(f"      {snippet}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
