#!/usr/bin/env python3
"""Compatibility entrypoint for safe local D1 initialization.

Use this command for non-destructive validation or first-time initialization:

    python3 scripts/load_local_d1.py

For an intentionally destructive local rebuild, use:

    python3 scripts/load_local_d1.py --reset --yes

Production-like environments are rejected by the underlying initializer.
"""
from __future__ import annotations

from initialize_local_d1 import main


if __name__ == "__main__":
    raise SystemExit(main())
