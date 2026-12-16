"""Public checks on the REAL address after a deployment (no login, no SMS, nothing sent).

    python3 qa/live_check.py https://<domaine> [dossier-captures]

Checks, in Chrome at phone width (390 px) and desktop width:
  - /healthz answers 200 (the app and PostgreSQL are up) over HTTPS;
  - security headers; private pages and APIs refuse visitors;
  - login page: policy link, language picker FR/EN/ES, notice about agreement;
  - policy page: FR and EN, privacy officer named WITH confirmed contact and
    archive retention (fails while either still says "à confirmer");
  - no camera request on any public page; no horizontal scrolling on a phone.
The signed-in flow (consent, rights, recorder) is covered by browser_check.py
and the CI; replay it by hand once on the real address with a real account.
Signed: Taktak — 2026-12-11
"""
import json
import sys
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

BASE = sys.argv[1].rstrip("/")
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
ALLOW_HTTP = BASE.startswith("http://127.0.0.1") or BASE.startswith("http://localhost")
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok)))
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def get(path):
    opener = urllib.request.build_opener(NoRedirect)
    try:
        r = opener.open(BASE + path, timeout=20)
        return r.status, dict(r.headers), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", "replace")


check("address uses HTTPS", BASE.startswith("https://") or ALLOW_HTTP, BASE)
status, headers, body = get("/healthz")
check("/healthz 200 (app + PostgreSQL)", status == 200 and '"ok":true' in body.replace(" ", ""), f"HTTP {status}")
status, headers, body = get("/login")
low = {k.lower(): v for k, v in headers.items()}
check("login page 200", status == 200)
check("header: content-security-policy", "content-security-policy" in low)
check("header: x-content-type-options nosniff", low.get("x-content-type-options", "").lower() == "nosniff")
check("header: strict-transport-security", "strict-transport-security" in low or ALLOW_HTTP)
check("login page is kept out of search engines (noindex)", "noindex" in low.get("x-robots-tag", "").lower())
status, headers, _ = get("/")
check("wall redirects visitors to the login page", status == 302 and headers.get("Location", headers.get("location", "")).endswith("/login"), f"HTTP {status}")
for path in ["/api/me", "/api/consent", "/api/privacy/export", "/api/recordings", "/api/admin/privacy/requests"]:
    status, _, _ = get(path)
    check(f"{path} refuses visitors", status in (401, 403), f"HTTP {status}")
status, headers, _ = get("/privacy-requests")
check("/privacy-requests refuses visitors", status in (302, 401, 403), f"HTTP {status}")
status, _, _ = get("/s01/")
check("screens are not reachable by visitors", status in (302, 401, 403), f"HTTP {status}")
status, policy_headers, policy = get("/privacy")
check("policy 200", status == 200)
check("policy page is not hidden from search engines", "noindex" not in {k.lower(): v for k, v in policy_headers.items()}.get("x-robots-tag", "").lower())
check("policy: French and English", '<section lang="fr">' in policy and '<section lang="en">' in policy)
check("policy: privacy officer contact confirmed", "à confirmer" not in policy and "to be confirmed" not in policy)
check("policy: no template placeholder", "{{" not in policy)

SPY = "window.__gum=0;if(navigator.mediaDevices){const r=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(c)=>{window.__gum+=1;return r(c);};}"
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--no-sandbox"])
    phone = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-CA")
    phone.add_init_script(SPY)
    page = phone.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    for path, name in [("/login", "login"), ("/privacy", "policy")]:
        page.goto(BASE + path)
        page.wait_for_selector("#language-picker select")
        time.sleep(1)
        check(f"{name} (390 px): no horizontal scroll", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        check(f"{name}: camera not requested", page.evaluate("window.__gum") == 0)
        if SHOTS:
            page.screenshot(path=f"{SHOTS}/live-{name}-mobile.png", full_page=True)
    page.goto(BASE + "/login")
    page.wait_for_selector("#language-picker select")
    check("login: policy link", page.locator('a[href="/privacy"]').count() >= 1)
    options = page.eval_on_selector_all("#language-picker select option", "els => els.map(e => e.value)")
    check("login: FR / EN / ES picker", options == ["fr", "en", "es"], str(options))
    page.select_option("#language-picker select", "en")
    check("login: English applied", "Password" in page.inner_text("main"))
    page.goto(BASE + "/privacy")
    page.wait_for_selector("#language-picker select")
    check("policy: English shown after choosing English", page.is_visible('section[lang="en"]') and not page.is_visible('section[lang="fr"]'))
    check("policy: rights form asks visitors to sign in first", page.is_visible("#rights-login") and not page.is_visible("#privacy-request-form"))
    check("no JavaScript error on public pages", not errors, "; ".join(errors)[:200])
    desk = browser.new_context(viewport={"width": 1366, "height": 800}, locale="fr-CA").new_page()
    desk.goto(BASE + "/login")
    desk.wait_for_selector("#language-picker select")
    check("login (1366 px): no horizontal scroll", desk.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    if SHOTS:
        desk.screenshot(path=f"{SHOTS}/live-login-desktop.png")
    browser.close()

failed = [name for name, ok in results if not ok]
print(json.dumps({"passed": len(results) - len(failed), "failed": len(failed), "failures": failed}, ensure_ascii=False))
sys.exit(1 if failed else 0)
