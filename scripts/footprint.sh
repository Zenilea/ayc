#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd -P "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# shellcheck source=scripts/lib.sh
. "$SCRIPT_DIR/lib.sh"
if [ "${AYC_MAIN_DIR+x}" = x ]; then
  [ -d "$AYC_MAIN_DIR" ] || die "AYC_MAIN_DIR is not a directory: $AYC_MAIN_DIR"
  ROOT="$(cd -P "$AYC_MAIN_DIR" >/dev/null 2>&1 && pwd -P)" || die "could not resolve AYC_MAIN_DIR: $AYC_MAIN_DIR"
else
  ROOT="$(repo_root)"
fi

usage() {
  cat <<'USAGE'
Usage: bash scripts/footprint.sh [--json] [--target <path>]... [-h|--help]

Reports disk use for AYC's checkout, worktrees, production checkout, run logs,
and pnpm store. Shown size is allocated space counted by Finder; real size is
the APFS private size, the space deleting a file alone would free. GB uses
decimal units (1 GB = 1,000,000,000 bytes), as in Finder. Set AYC_MAIN_DIR to
choose the main checkout used for the main target and the disk free-space check.
USAGE
}

JSON=0
CUSTOM_TARGETS=0
TARGETS=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --json) JSON=1; shift ;;
    --target)
      [ "$#" -ge 2 ] || { usage >&2; die '--target requires a path'; }
      CUSTOM_TARGETS=1
      TARGETS[${#TARGETS[@]}]="$2"
      shift 2
      ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown option: $1" ;;
  esac
done

if [ "$CUSTOM_TARGETS" -eq 0 ]; then
  TARGETS=("$ROOT" "${AYC_WT_DIR:-$HOME/Projects/ayc-wt}" "${AYC_DEPLOY_DIR:-$HOME/Projects/ayc-deploy}" "${AYC_DATA_DIR:-$HOME/.local/share/ayc}/logs" "${AYC_PNPM_STORE:-$HOME/Library/pnpm/store}")
fi

MODE=text
[ "$JSON" -eq 1 ] && MODE=json
if [ "$CUSTOM_TARGETS" -eq 1 ]; then
  PY_ARGS=("$MODE" "$ROOT" custom "${TARGETS[@]}")
else
  PY_ARGS=("$MODE" "$ROOT" defaults)
fi

if /usr/bin/python3 -I - "${PY_ARGS[@]}" <<'PY'
import ctypes
import datetime
import errno
import json
import os
import stat
import struct
import sys


class AttrList(ctypes.Structure):
    _fields_ = [
        ("bitmapcount", ctypes.c_ushort),
        ("reserved", ctypes.c_ushort),
        ("commonattr", ctypes.c_uint32),
        ("volattr", ctypes.c_uint32),
        ("dirattr", ctypes.c_uint32),
        ("fileattr", ctypes.c_uint32),
        ("forkattr", ctypes.c_uint32),
    ]


MODE, ROOT, TARGET_KIND = sys.argv[1:4]
if TARGET_KIND == "defaults":
    home = os.path.expanduser("~")
    targets = [
        ("main checkout", ROOT),
        ("worker worktrees", os.environ.get("AYC_WT_DIR", os.path.join(home, "Projects", "ayc-wt"))),
        ("production checkout", os.environ.get("AYC_DEPLOY_DIR", os.path.join(home, "Projects", "ayc-deploy"))),
        ("run logs", os.path.join(os.environ.get("AYC_DATA_DIR", os.path.join(home, ".local", "share", "ayc")), "logs")),
        ("pnpm store", os.environ.get("AYC_PNPM_STORE", os.path.join(home, "Library", "pnpm", "store"))),
    ]
else:
    paths = sys.argv[4:]
    targets = [(path, path) for path in paths]

FSOPT_NOFOLLOW = 0x00000001
FSOPT_ATTR_CMN_EXTENDED = 0x00000020
ATTR_CMNEXT_PRIVATESIZE = 0x00000008
UNREADABLE = (errno.ENOENT, errno.EACCES, errno.EPERM)
UNSUPPORTED = {errno.EINVAL, getattr(errno, "ENOTSUP", 45), getattr(errno, "EOPNOTSUPP", 45)}
libc = ctypes.CDLL(None, use_errno=True)
getattrlist = libc.getattrlist
getattrlist.argtypes = [ctypes.c_char_p, ctypes.POINTER(AttrList), ctypes.c_void_p, ctypes.c_size_t, ctypes.c_ulong]
getattrlist.restype = ctypes.c_int


def private_size(path):
    attrs = AttrList(5, 0, 0, 0, 0, 0, ATTR_CMNEXT_PRIVATESIZE)
    buf = ctypes.create_string_buffer(16)
    result = getattrlist(os.fsencode(path), ctypes.byref(attrs), buf, len(buf), FSOPT_ATTR_CMN_EXTENDED | FSOPT_NOFOLLOW)
    if result != 0:
        error = ctypes.get_errno()
        if error in UNSUPPORTED:
            raise RuntimeError("real size needs APFS (getattrlist private-size attribute is unsupported)")
        raise OSError(error, os.strerror(error), path)
    length = struct.unpack_from("=I", buf.raw, 0)[0]
    if length < 12:
        raise RuntimeError("real size needs APFS (invalid private-size attribute result)")
    return struct.unpack_from("=q", buf.raw, 4)[0]


def measure(label, path):
    result = {"label": label, "path": path, "exists": False, "shown_bytes": 0, "real_bytes": 0, "files": 0, "skipped": 0}
    try:
        root_stat = os.lstat(path)
    except OSError as error:
        if error.errno == errno.ENOENT:
            return result
        if error.errno in UNREADABLE:
            result["skipped"] = 1
            return result
        raise
    result["exists"] = True
    seen = set()

    def onerror(error):
        result["skipped"] += 1

    if stat.S_ISDIR(root_stat.st_mode) and not stat.S_ISLNK(root_stat.st_mode):
        walker = os.walk(path, followlinks=False, onerror=onerror)
        entries = None
    else:
        walker = None
        entries = [(os.path.dirname(path) or ".", [], [os.path.basename(path)])]

    def count_entry(entry_path):
        try:
            info = os.lstat(entry_path)
        except OSError as error:
            if error.errno in UNREADABLE:
                result["skipped"] += 1
                return
            raise
        inode = (info.st_dev, info.st_ino)
        if info.st_nlink > 1 and inode in seen:
            return
        if info.st_nlink > 1:
            seen.add(inode)
        result["shown_bytes"] += info.st_blocks * 512
        if not stat.S_ISDIR(info.st_mode):
            result["files"] += 1
        if stat.S_ISREG(info.st_mode):
            try:
                result["real_bytes"] += private_size(entry_path)
            except OSError as error:
                if error.errno in UNREADABLE:
                    result["skipped"] += 1
                else:
                    raise

    if walker is not None:
        count_entry(path)
        for directory, dirs, files in walker:
            for name in list(dirs):
                entry_path = os.path.join(directory, name)
                try:
                    info = os.lstat(entry_path)
                except OSError as error:
                    if error.errno in UNREADABLE:
                        result["skipped"] += 1
                        dirs.remove(name)
                        continue
                    raise
                count_entry(entry_path)
                if stat.S_ISLNK(info.st_mode):
                    dirs.remove(name)
            for name in files:
                count_entry(os.path.join(directory, name))
    else:
        count_entry(path)
    return result


try:
    measured = [measure(label, path) for label, path in targets]
    disk = os.statvfs(ROOT)
except (OSError, RuntimeError) as error:
    print(str(error), file=sys.stderr)
    sys.exit(2)

disk_data = {
    "path": ROOT,
    "size_bytes": disk.f_blocks * disk.f_frsize,
    "free_bytes": disk.f_bavail * disk.f_frsize,
}
total_shown = sum(item["shown_bytes"] for item in measured)
total_real = sum(item["real_bytes"] for item in measured)
if MODE == "json":
    print(json.dumps({
        "generated_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "targets": measured,
        "total_shown_bytes": total_shown,
        "total_real_bytes": total_real,
        "disk": disk_data,
    }))
else:
    print("AYC disk footprint — " + datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %Z"))
    print(f"{'Target':24} {'Path':48} {'Shown GB':>10} {'Real GB':>10} {'Files':>10}  Status")
    for item in measured:
        status = "missing" if not item["exists"] else (f"{item['skipped']} skipped" if item["skipped"] else "")
        print(f"{item['label']:24} {item['path']:48} {item['shown_bytes'] / 1_000_000_000:10.2f} {item['real_bytes'] / 1_000_000_000:10.2f} {item['files']:10d}  {status}")
    print(f"{'total':24} {'':48} {total_shown / 1_000_000_000:10.2f} {total_real / 1_000_000_000:10.2f}")
    print(f"Disk: {disk_data['path']} — {disk_data['size_bytes'] / 1_000_000_000:.2f} GB volume, {disk_data['free_bytes'] / 1_000_000_000:.2f} GB free")
PY
then
  :
else
  status=$?
  exit "$status"
fi
