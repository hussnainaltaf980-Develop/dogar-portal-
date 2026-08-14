#!/usr/bin/env python3
"""
Migrate the legacy Dogar OEP SQLite .dump (MySQL-era data) into the new
D1 schema, emitting d1/seed.sql with REAL data.

Legacy -> new mapping:
  parties               -> clients
  visa_categories       -> visa_categories
  cities                -> cities
  embassies             -> embassies
  medical_centers       -> medical_centers
  visa_receipts         -> demand_files
  visa_receipts_items   -> demand_trades
  passport_recevings    -> candidates (+ trade_assignments linking to trades)
  settings              -> settings
  users                 -> auth_users + profiles + user_roles

Deterministic UUID-like ids are derived from (table, legacy_id) so foreign
keys resolve across the seed without a second pass.
"""
import re, sys, uuid, os, json

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/backup.sql"
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "d1", "seed.sql")
AUTH_OUT = os.path.join(os.path.dirname(OUT), "baseline_users.json")

NS = uuid.UUID("00000000-0000-0000-0000-00000000d09a")  # stable namespace


def uid(table, legacy_id):
    return str(uuid.uuid5(NS, f"{table}:{legacy_id}"))


# ---------------------------------------------------------------- parse CREATE
def parse_schema(text):
    """Return {table: [col, col, ...]} preserving order."""
    schema = {}
    # Match: CREATE TABLE `name` ( ... ) ENGINE ... ;   (balanced parens)
    i = 0
    pat = re.compile(r"CREATE TABLE `([a-z_0-9]+)`\s*\(", re.I)
    for m in pat.finditer(text):
        table = m.group(1)
        start = m.end()
        depth = 1
        j = start
        while j < len(text) and depth > 0:
            ch = text[j]
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth -= 1
            j += 1
        body = text[start:j-1]
        cols = []
        for line in body.splitlines():
            line = line.strip()
            cm = re.match(r"`([a-z_0-9]+)`", line)
            if cm and not line.upper().startswith(("PRIMARY", "KEY", "UNIQUE", "CONSTRAINT", "INDEX")):
                cols.append(cm.group(1))
        schema[table] = cols
    return schema


# ---------------------------------------------------------------- parse VALUES
def split_values(s):
    """Split one VALUES(...) tuple into python values; handles quotes."""
    out = []
    i, n = 0, len(s)
    while i < n:
        while i < n and s[i] in " \t":
            i += 1
        if i >= n:
            break
        ch = s[i]
        if ch == '"' or ch == "'":
            q = ch
            i += 1
            buf = []
            while i < n:
                c = s[i]
                if c == "\\" and i + 1 < n:
                    buf.append(s[i+1]); i += 2; continue
                if c == q:
                    # doubled quote escape
                    if i + 1 < n and s[i+1] == q:
                        buf.append(q); i += 2; continue
                    i += 1; break
                buf.append(c); i += 1
            out.append("".join(buf))
        else:
            j = i
            while j < n and s[j] != ",":
                j += 1
            tok = s[i:j].strip()
            out.append(None if tok.upper() == "NULL" else tok)
            i = j
        # skip comma
        while i < n and s[i] in " \t":
            i += 1
        if i < n and s[i] == ",":
            i += 1
    return out


def iter_rows(text, table):
    prefix = f"INSERT INTO {table} VALUES("
    for line in text.splitlines():
        if line.startswith(prefix):
            inner = line[len(prefix):]
            # strip trailing );
            inner = inner.rstrip()
            if inner.endswith(");"):
                inner = inner[:-2]
            elif inner.endswith(")"):
                inner = inner[:-1]
            yield split_values(inner)


# ---------------------------------------------------------------- SQL helpers
def q(v):
    if v is None or v == "":
        return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def num(v):
    if v is None or str(v).strip() == "":
        return "NULL"
    try:
        f = float(v)
        return str(int(f)) if f == int(f) else str(f)
    except Exception:
        return "NULL"


def row(table, cols, vals):
    collist = ",".join(cols)
    vlist = ",".join(vals)
    return f"INSERT INTO {table} ({collist}) VALUES ({vlist});"


def main():
    text = open(SRC, encoding="utf-8", errors="replace").read()
    schema = parse_schema(text)

    def rec(table):
        cols = schema.get(table, [])
        for vals in iter_rows(text, table):
            if len(vals) < len(cols):
                vals = vals + [None] * (len(cols) - len(vals))
            yield dict(zip(cols, vals))

    lines = ["-- Auto-generated seed from legacy backup. Do not edit by hand.",
             "PRAGMA defer_foreign_keys = TRUE;",
             "PRAGMA foreign_keys = OFF;",
             "BEGIN TRANSACTION;"]
    stats = {}

    # Precompute valid legacy id sets so we never emit dangling FKs.
    valid_party_ids = {r.get("id") for r in rec("parties")}
    valid_vr_ids = {r.get("id") for r in rec("visa_receipts")}
    valid_cat_ids = {r.get("id") for r in rec("visa_categories")}

    # Placeholder client for orphan demand files / candidates — inserted FIRST.
    lines.append(row("clients", ["id","name","status","legacy_id"],
                     [q(uid("parties","0")), q("(Unknown sponsor)"), q("inactive"), "0"]))

    # ---- lookups ----
    for r in rec("cities"):
        lid = r.get("id")
        lines.append(row("cities", ["id","name","name_arabic","legacy_id"],
                         [q(uid("cities",lid)), q(r.get("name")), q(r.get("name_arabic")), num(lid)]))
    stats["cities"] = sum(1 for _ in rec("cities"))

    for r in rec("visa_categories"):
        lid = r.get("id")
        lines.append(row("visa_categories", ["id","name","name_arabic","legacy_id"],
                         [q(uid("visa_categories",lid)), q(r.get("name")), q(r.get("name_arabic")), num(lid)]))
    stats["visa_categories"] = sum(1 for _ in rec("visa_categories"))

    for r in rec("embassies"):
        lid = r.get("id")
        lines.append(row("embassies", ["id","name","city","legacy_id"],
                         [q(uid("embassies",lid)), q(r.get("name")), q(r.get("city_code")), num(lid)]))
    stats["embassies"] = sum(1 for _ in rec("embassies"))

    for r in rec("medical_centers"):
        lid = r.get("id")
        lines.append(row("medical_centers", ["id","name","code","legacy_id"],
                         [q(uid("medical_centers",lid)), q(r.get("name")), q(r.get("code")), num(lid)]))
    stats["medical_centers"] = sum(1 for _ in rec("medical_centers"))

    # ---- clients (parties) ----
    for r in rec("parties"):
        lid = r.get("id")
        lines.append(row("clients",
            ["id","name","phone","mobile","address","city","country","status","legacy_id"],
            [q(uid("parties",lid)), q(r.get("name")), q(r.get("phone")), q(r.get("mobile")),
             q(r.get("address")), q(r.get("city")), q(r.get("country") or "Saudi Arabia"),
             q((r.get("status") or "active").lower() or "active"), num(lid)]))
    stats["clients"] = sum(1 for _ in rec("parties"))

    # ---- demand_files (visa_receipts) ----
    # file_number must be unique; dedupe.
    seen_fn = {}
    for r in rec("visa_receipts"):
        lid = r.get("id")
        fn = (r.get("file_number") or "").strip() or f"VR-{lid}"
        if fn in seen_fn:
            seen_fn[fn] += 1
            fn = f"{fn}-{seen_fn[fn]}"
        else:
            seen_fn[fn] = 0
        pid = r.get("party_id")
        client_id = uid("parties", pid) if (pid and pid in valid_party_ids) else uid("parties","0")
        lines.append(row("demand_files",
            ["id","file_number","client_id","receiving_date","sponsor_name","sponsor_name_arabic",
             "sponsor_address","sponsor_phone","visa_number","permission_no","permission_date",
             "total_visas","total_amount","status","legacy_id"],
            [q(uid("visa_receipts",lid)), q(fn),
             q(client_id),
             q(r.get("date")), q(r.get("sponsor_name")), q(r.get("sponsor_name_arabic")),
             q(r.get("sponsor_address")), q(r.get("sponsor_phone_1")), q(r.get("visa_number")),
             q(r.get("permission_number")), q(r.get("permission_date")),
             num(r.get("total_visas")), num(r.get("total_amount")),
             q((r.get("status") or "active").lower() or "active"), num(lid)]))
    stats["demand_files"] = sum(1 for _ in rec("visa_receipts"))

    # ---- demand_trades (visa_receipts_items) ----
    cat_name = {r.get("id"): (r.get("name") or "General") for r in rec("visa_categories")}
    n_trades = 0
    first_trade_for_file = {}
    for r in rec("visa_receipts_items"):
        lid = r.get("id")
        vr = r.get("visa_receipt_id")
        if vr not in valid_vr_ids:
            continue  # skip orphan trade whose demand file no longer exists
        df = uid("visa_receipts", vr)
        cid = r.get("category_id")
        lines.append(row("demand_trades",
            ["id","demand_file_id","visa_category_id","visa_category_name","quantity","salary","legacy_id"],
            [q(uid("vri",lid)), q(df),
             q(uid("visa_categories",cid)) if (cid and cid in valid_cat_ids) else "NULL",
             q(cat_name.get(cid, "General")), num(r.get("total") or 1), num(r.get("salary")), num(lid)]))
        n_trades += 1
        if vr not in first_trade_for_file:
            first_trade_for_file[vr] = uid("vri", lid)
    stats["demand_trades"] = n_trades

    # ---- candidates (passport_recevings) ----
    ta = 0
    for r in rec("passport_recevings"):
        lid = r.get("id")
        vid = r.get("vid")  # -> visa_receipt id -> demand_file
        df = uid("visa_receipts", vid) if (vid and vid in valid_vr_ids) else None
        vcat = r.get("visa_category_id")
        lines.append(row("candidates",
            ["id","name","name_arabic","father_name","father_name_arabic","mother_name","gender",
             "marital_status","religion","date_of_birth","place_of_birth","place_of_birth_arabic",
             "nationality","address","phone","tehsil","district","province","qualification",
             "passport_no","passport_issue_date","passport_expiry_date","passport_issue_place",
             "cnic","next_of_kin_name","next_of_kin_relation","next_of_kin_nic",
             "demand_file_id","visa_category_id","status","legacy_id"],
            [q(uid("pr",lid)), q(r.get("name")), q(r.get("name_arabic")),
             q(r.get("fname")), q(r.get("fname_arabic")), q(r.get("mname")), q(r.get("gender")),
             q(r.get("marstatus")), q(r.get("religion")), q(r.get("dob")), q(r.get("pob")),
             q(r.get("pob_arabic")), q(r.get("nationality") or "PAKISTANI"), q(r.get("address")),
             q(r.get("phone")), q(r.get("tehsil")), q(r.get("district")), q(r.get("province")),
             q(r.get("qualification")), q(r.get("pnum")), q(r.get("pid")), q(r.get("ped")),
             q(r.get("issueauth")), q(r.get("cnic")), q(r.get("nokinname")), q(r.get("nokinrel")),
             q(r.get("nokinnic")),
             q(df) if df else "NULL",
             q(uid("visa_categories",vcat)) if (vcat and vcat in valid_cat_ids) else "NULL",
             q((r.get("status") or "pending").lower() or "pending"), num(lid)]))
        # link candidate to first trade of its demand file
        if vid and vid in first_trade_for_file:
            ta += 1
            lines.append(row("trade_assignments", ["id","trade_id","candidate_id","status"],
                             [q(uid("ta",lid)), q(first_trade_for_file[vid]), q(uid("pr",lid)),
                              q("assigned")]))
    stats["candidates"] = sum(1 for _ in rec("passport_recevings"))
    stats["trade_assignments"] = ta

    # ---- settings ----
    for r in rec("settings"):
        lid = r.get("id")
        lines.append(row("settings", ["id","setting","value"],
                         [q(uid("settings",lid)), q(r.get("setting")), q(r.get("value"))]))
    stats["settings"] = sum(1 for _ in rec("settings"))

    # ---- users -> password-free baseline manifest -------------------------
    # Legacy password hashes are intentionally not copied into the seed. The
    # explicit D1 initializer provisions these identities from a runtime-only
    # DOGAR_SEED_PASSWORD and uses the worker's PBKDF2 format.
    baseline_users = []
    for idx, r in enumerate(rec("users")):
        lid = r.get("id")
        u = uid("users", lid)
        email = (r.get("username") or f"user{lid}")
        if "@" not in email:
            email = f"{email}@dogar.local"
        role = "admin" if (r.get("type") or "").lower() in ("admin", "1", "superadmin") or idx == 0 else "staff"
        baseline_users.append({
            "id": u,
            "email": email.lower(),
            "full_name": r.get("name") or email,
            "role": role,
        })
    stats["users"] = len(baseline_users)

    lines.append("COMMIT;")
    lines.append("PRAGMA foreign_keys = ON;")

    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    with open(AUTH_OUT, "w", encoding="utf-8") as f:
        json.dump(baseline_users, f, indent=2, ensure_ascii=False)
        f.write("\n")

    print("Wrote", OUT)
    print("Wrote password-free baseline account manifest", AUTH_OUT)
    for k, v in stats.items():
        print(f"  {k}: {v}")
    print("Baseline account passwords are supplied only through DOGAR_SEED_PASSWORD during initialization.")


if __name__ == "__main__":
    main()
