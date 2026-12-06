#!/usr/bin/env python3
"""Standing regression check: SerpBear uses Unbrowse exclusively (no legacy scrapers or proxy/HTML fallbacks)."""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
errors = []

# 1. Only unbrowse files allowed in scrapers/services/
svc_dir = os.path.join(ROOT, "scrapers", "services")
svc_files = sorted(os.listdir(svc_dir)) if os.path.isdir(svc_dir) else []
unexpected = [f for f in svc_files if not f.startswith("unbrowse")]
if unexpected:
    errors.append(f"Legacy scraper service files still exist: {unexpected}")
if "unbrowse.ts" not in svc_files:
    errors.append("Missing scrapers/services/unbrowse.ts")

# 2. Legacy packages removed from package.json
pkg = json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8"))
deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
for bad_pkg in ("axios", "axios-retry", "cheerio", "https-proxy-agent"):
    if bad_pkg in deps:
        errors.append(f"Legacy scraping dependency still in package.json: {bad_pkg}")

# 3. Forbidden legacy scraper identifiers across runtime source
FORBIDDEN = re.compile(
    r"\b(scrapingant|scrapingrobot|serpapi|serply|spaceserp|searchapi|valueserp|serper|hasdata|crazyserp|HttpsProxyAgent|https-proxy-agent|scaping_api|extractScrapedResult)\b",
    re.IGNORECASE,
)
SCAN_ROOTS = ["scrapers", "utils", "pages", "components", "services", "cron.js", "types.d.ts", "__mocks__"]
for entry in SCAN_ROOTS:
    full = os.path.join(ROOT, entry)
    if os.path.isfile(full):
        files = [full]
    elif os.path.isdir(full):
        files = []
        for dp, _, fns in os.walk(full):
            for fn in fns:
                if fn.endswith((".ts", ".tsx", ".js", ".jsx", ".mjs")):
                    files.append(os.path.join(dp, fn))
    else:
        continue
    for fp in files:
        rel = os.path.relpath(fp, ROOT)
        txt = open(fp, encoding="utf-8", errors="replace").read()
        for m in FORBIDDEN.finditer(txt):
            line = txt.count("\n", 0, m.start()) + 1
            errors.append(f"Forbidden legacy scraper reference '{m.group(0)}' at {rel}:{line}")

# 4. Default scraper_type must be 'unbrowse' in settings API, cron, and Settings component
for rel in ("pages/api/settings.ts", "cron.js", "components/settings/Settings.tsx"):
    txt = open(os.path.join(ROOT, rel), encoding="utf-8").read()
    if "scraper_type: 'unbrowse'" not in txt:
        errors.append(f"{rel} does not default scraper_type to 'unbrowse'")
    if "scraper_type: 'none'" in txt:
        errors.append(f"{rel} still contains scraper_type: 'none'")

# 5. Governance files present
guard = os.path.join(ROOT, ".github", "workflows", "main-source-guard.yml")
if not os.path.isfile(guard):
    errors.append("Missing .github/workflows/main-source-guard.yml")
agents_md = os.path.join(ROOT, "AGENTS.md")
if not os.path.isfile(agents_md) or "Branching rules (mandatory)" not in open(agents_md, encoding="utf-8").read():
    errors.append("Missing mandatory branching rules in AGENTS.md")

# 6. Mutual auth proof check in unbrowse client
sign_path = os.path.join(ROOT, "scrapers", "services", "unbrowseSign.ts")
unb_path = os.path.join(ROOT, "scrapers", "services", "unbrowse.ts")
combined = (
    (open(sign_path, encoding="utf-8").read() if os.path.isfile(sign_path) else "")
    + open(unb_path, encoding="utf-8").read()
)
if "/v1/node/proof" not in combined and "from 'unbrowse'" not in combined:
    errors.append("Unbrowse client missing /v1/node/proof mutual auth or official SDK import")

if errors:
    print(f"FAIL: {len(errors)} Unbrowse-only invariant violation(s):")
    for e in errors[:40]:
        print(f"  - {e}")
    sys.exit(1)

print("PASS: serpbear is strictly Unbrowse-only (1 scraper service, 0 legacy packages, 0 legacy refs, default=unbrowse, mutual auth, governance present)")
