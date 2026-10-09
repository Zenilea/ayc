#!/usr/bin/env python3
"""Check a Syncthing .stignore file against the paths it is meant to exclude.

Syncthing does not read .gitignore, so an ignore file that looks right can still
fail to match and quietly sync gigabytes. This verifies the AYC patterns against
the real repository layout, using Syncthing's matching rules as closely as
practical: patterns are matched against the vault-relative path, `**` spans any
number of path segments, `*` spans none, and a leading `/` anchors to the root.

Usage: python3 check-stignore.py <stignore> <vault-root> <repo-rel-path>
"""
import fnmatch
import sys


def pattern_to_regex(pat):
    """Translate one Syncthing pattern into a compiled regex over full paths.

    Syncthing matches each pattern against the full vault-relative path AND
    against the bare filename, so a pattern like `*.gguf` matches at any depth.
    That basename behaviour is what makes the pre-existing model-file ignores
    work; a path-only matcher reports them as broken when they are fine.
    """
    anchored = pat.startswith("/")
    ci = pat.startswith("(?i)")
    if ci:
        pat = pat[4:]
        anchored = pat.startswith("/")
    p = pat.lstrip("/")
    if p.endswith("/"):
        p = p[:-1]
    out, i = "", 0
    while i < len(p):
        if p.startswith("**/", i):
            out += "(?:.*/)?"
            i += 3
        elif p.startswith("**", i):
            out += ".*"
            i += 2
        elif p[i] == "*":
            out += "[^/]*"
            i += 1
        elif p[i] == "?":
            out += "[^/]"
            i += 1
        else:
            out += re_escape(p[i])
            i += 1
    body = ("^" if anchored else "(?:.*/)?") + out + "(?:/.*)?$"
    name = out + "$"
    return re_prefix(body, ci) if False else _compile_pair(body, name, ci)


def _compile_pair(body, name, ci):
    import re as _re
    flags = _re.IGNORECASE if ci else 0
    return _re.compile(body, flags), _re.compile(name, flags)


def re_escape(ch):
    return "\\" + ch if ch in ".+^$()[]{}|" else ch


def main():
    if len(sys.argv) != 4:
        print(__doc__)
        return 2
    ignore_path, vault, repo_rel = sys.argv[1], sys.argv[2], sys.argv[3]
    patterns = []
    for line in open(ignore_path, encoding="utf-8"):
        line = line.split("#", 1)[0].strip()
        if line:
            patterns.append(line)

    compiled = [(p, pattern_to_regex(p)) for p in patterns]

    print(f"patterns loaded: {len(patterns)}")
    cases = [
        (f"{repo_rel}/node_modules/react/index.js", True, "root node_modules file"),
        (f"{repo_rel}/apps/web/node_modules/next/package.json", True, "app node_modules"),
        (f"{repo_rel}/packages/content/node_modules/zod/index.js", True, "package node_modules"),
        (f"{repo_rel}/apps/web/.next/BUILD_ID", True, "next build cache"),
        (f"{repo_rel}/packages/db/dist/index.js", True, "built dist"),
        (f"{repo_rel}/apps/web/tsconfig.tsbuildinfo", True, "tsbuildinfo"),
        (f"{repo_rel}/packages/content/questions/biology/1.1.json", False, "committed content"),
        (f"{repo_rel}/package.json", False, "repo manifest"),
        (f"{repo_rel}/docs/operations.md", False, "committed docs"),
        (f"{repo_rel}/.git/config", False, "git metadata (small, but tracked)"),
    ]
    fails = 0
    for path, should_ignore, label in cases:
        ignored = any(rx.match(path) or name.match(path.rsplit("/", 1)[-1])
                      for _, (rx, name) in compiled)
        ok = ignored == should_ignore
        print(f"  {'ok  ' if ok else 'FAIL'} {'ignore' if should_ignore else 'sync '}  {label}: {path}")
        if not ok:
            fails += 1
    print("RESULT:", "PASS" if not fails else f"FAIL ({fails})")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())