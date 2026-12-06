#!/usr/bin/env python3
"""Live E2E regression check: starts built SerpBear Next.js app, logs in via /api/login,
checks Unbrowse-only /api/settings, fetches live Google organic SERP via /api/refresh
against local unbrowse-node (127.0.0.1:7788), and verifies domain creation in SQLite."""
import http.cookiejar
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
NODE_URL = os.environ.get("UNBROWSE_NODE") or os.environ.get("UNBROWSE_URL") or "http://127.0.0.1:7788"


def get_token():
    tok = (os.environ.get("UNBROWSE_AGENT_TOKEN") or "").strip()
    if tok:
        return tok
    if shutil.which("unbrowse-node"):
        p = subprocess.run(["unbrowse-node", "agent", "token"], text=True, capture_output=True)
        if p.returncode == 0 and p.stdout.strip():
            return p.stdout.strip()
    return ""


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def make_opener():
    cj = http.cookiejar.CookieJar()
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))


def http_json(opener, url, method="GET", headers=None, body=None, timeout=180):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = dict(headers or {})
    if data is not None:
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with opener.open(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw.startswith(("{", "[")) else {"raw": raw})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw}


def main():
    next_bin = os.path.join(ROOT, "node_modules", ".bin", "next")
    next_dir = os.path.join(ROOT, ".next")
    if not os.path.isdir(next_dir) or not os.path.exists(next_bin):
        print("FAIL: .next build directory or next binary missing (run npm install && npm run build first)")
        sys.exit(1)

    token = get_token()
    if not token:
        print("FAIL: UNBROWSE_AGENT_TOKEN not set and unbrowse-node agent token unavailable")
        sys.exit(1)

    port = free_port()
    api_key = "e2e-test-apikey-123456"
    secret = "e2e-test-secret-key-123456789012"
    tmp_data = tempfile.mkdtemp(prefix="serpbear-e2e-")
    data_link = os.path.join(ROOT, "data")
    had_data = os.path.exists(data_link)
    backup_data = None
    proc = None
    opener = make_opener()
    try:
        if had_data:
            backup_data = data_link + f".bak.{os.getpid()}"
            os.rename(data_link, backup_data)
        os.makedirs(data_link, exist_ok=True)
        env = os.environ.copy()
        env.update({
            "PORT": str(port),
            "USER_NAME": "admin",
            "PASSWORD": "e2e-password",
            "SECRET": secret,
            "APIKEY": api_key,
            "SESSION_DURATION": "24",
            "NEXT_PUBLIC_APP_URL": f"http://127.0.0.1:{port}",
            "UNBROWSE_NODE": NODE_URL,
            "UNBROWSE_AGENT_TOKEN": token,
        })
        proc = subprocess.Popen(
            [next_bin, "start", "-H", "127.0.0.1", "-p", str(port)],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        base = f"http://127.0.0.1:{port}"

        # Wait for HTTP listener ready via /api/login
        ready = False
        last_err = ""
        for _ in range(60):
            if proc.poll() is not None:
                out = proc.stdout.read() if proc.stdout else ""
                print(f"FAIL: next start exited early ({proc.returncode}): {out[:500]}")
                sys.exit(1)
            try:
                code, body = http_json(opener, f"{base}/api/login", method="POST", body={"username": "admin", "password": "e2e-password"}, timeout=5)
                if code == 200 and body.get("success"):
                    ready = True
                    break
                last_err = f"HTTP {code}: {body}"
            except Exception as exc:
                last_err = str(exc)
            time.sleep(0.5)
        if not ready:
            proc.terminate()
            out = proc.stdout.read()[:500] if proc.stdout else ""
            print(f"FAIL: SerpBear server did not become ready in 30s (last_err={last_err}) log={out}")
            sys.exit(1)

        # 1. Verify default settings are Unbrowse-only
        code, s_body = http_json(opener, f"{base}/api/settings", timeout=10)
        if code != 200:
            print(f"FAIL: /api/settings status {code}: {s_body}")
            sys.exit(1)
        settings = s_body.get("settings") or {}
        avail = [s.get("value") for s in settings.get("available_scrapers", [])]
        print(f"SETTINGS: scraper_type={settings.get('scraper_type')} available_scrapers={avail}")
        if settings.get("scraper_type") != "unbrowse":
            print(f"FAIL: expected default scraper_type='unbrowse', got {settings.get('scraper_type')!r}")
            sys.exit(1)
        if avail != ["unbrowse"]:
            print(f"FAIL: expected available_scrapers=['unbrowse'], got {avail!r}")
            sys.exit(1)

        # 2. Verify live SERP lookup via real /api/refresh -> local unbrowse-node
        q = urllib.parse.urlencode({"keyword": "rust programming language", "country": "US", "device": "desktop"})
        t0 = time.time()
        code, r_body = http_json(opener, f"{base}/api/refresh?{q}", timeout=45)
        elapsed = time.time() - t0
        if code != 200:
            print(f"FAIL: /api/refresh returned HTTP {code} in {elapsed:.2f}s: {json.dumps(r_body)[:400]}")
            sys.exit(1)
        sr = r_body.get("searchResult") or {}
        results = sr.get("results") or []
        if len(results) < 3:
            print(f"FAIL: expected >=3 organic results from live unbrowse-node, got {len(results)}: {results}")
            sys.exit(1)
        hosts = [urllib.parse.urlparse(x.get("url", "")).netloc for x in results[:5]]
        has_rust = any("rust-lang.org" in (x.get("url") or "") for x in results)
        if not has_rust:
            print(f"FAIL: expected rust-lang.org in live SERP results, got hosts={hosts}")
            sys.exit(1)

        # 3. Verify domain creation via real SQLite DB
        code, d_body = http_json(opener, f"{base}/api/domains", method="POST", body={"domains": ["rust-lang.org"]}, timeout=15)
        if code not in (200, 201):
            print(f"FAIL: POST /api/domains failed {code}: {d_body}")
            sys.exit(1)
        print(
            f"PASS: SerpBear live E2E verified (/api/settings=unbrowse-only, "
            f"/api/refresh returned {len(results)} live organic results in {elapsed:.2f}s, "
            f"rust-lang.org found, top5_hosts={hosts}, first_title={results[0].get('title','')[:50]!r})"
        )
    except Exception as exc:
        if proc:
            proc.terminate()
            try:
                out = proc.communicate(timeout=3)[0]
            except Exception:
                proc.kill()
                out = ""
            print(f"NEXT_SERVER_LOG:\n{out[-1500:]}")
        raise exc
    finally:
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        if os.path.exists(data_link):
            shutil.rmtree(data_link, ignore_errors=True)
        if backup_data and os.path.exists(backup_data):
            os.rename(backup_data, data_link)
        shutil.rmtree(tmp_data, ignore_errors=True)


if __name__ == "__main__":
    main()
