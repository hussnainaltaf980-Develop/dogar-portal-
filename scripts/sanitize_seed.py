#!/usr/bin/env python3
"""Remove credential-bearing auth seed rows from a generated D1 seed.

The business-data seed is retained in source control, but baseline credentials
must be injected by the explicit initialization command from runtime input.
This script is intentionally narrow and only removes rows for auth_users,
profiles, and user_roles from an existing generated seed file.
"""
from __future__ import annotations

import pathlib
import sys


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: sanitize_seed.py INPUT OUTPUT", file=sys.stderr)
        return 2
    src = pathlib.Path(sys.argv[1])
    dst = pathlib.Path(sys.argv[2])
    lines = src.read_text(encoding="utf-8").splitlines()
    blocked = (
        "INSERT INTO auth_users ",
        "INSERT INTO profiles ",
        "INSERT INTO user_roles ",
    )
    kept = [line for line in lines if not line.startswith(blocked)]
    dst.write_text("\n".join(kept) + "\n", encoding="utf-8")
    print(f"removed={len(lines) - len(kept)} retained={len(kept)} output={dst}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
