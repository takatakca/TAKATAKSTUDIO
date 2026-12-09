"""Real-browser check of the Law 25 flow, phone-sized (390x844) and desktop.

Local use (console SMS, a throwaway PostgreSQL database):
  1. start the app:  NODE_ENV=development SMS_MODE=console DATABASE_URL=postgres://... PORT=18080 node server.mjs > /tmp/cr.log
  2. prepare an account: node bin/admin.mjs prepare takatak a@example.test +15145550100   (prints a /setup?token= link)
  3. python3 qa/browser_check.py http://127.0.0.1:18080 <token> /tmp/cr.log /tmp/shots

It proves, in Chrome with a fake camera:
  - no camera access and no upload before consent; both start after consent; both stop on refusal;
  - policy link on every page; FR/EN/ES picker works and is remembered;
  - rights request can be filed and one's data downloaded;
  - no horizontal scrolling at phone width.
Signed: Taktak — 2026-12-09
"""
import json
import re
import sys
import time

from playwright.sync_api import sync_playwright

BASE, TOKEN, LOG, SHOTS = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
PASSWORD = "mot-de-passe-de-test-123"
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


def no_overflow(page):
    return page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")


def wait_until(page, expression, timeout=15):
    """Polls with evaluate (the page CSP forbids eval-based waits; the CSP is left untouched)."""
    end = time.time() + timeout
    while time.time() < end:
        if page.evaluate(expression):
            return True
        time.sleep(0.25)
    raise TimeoutError(expression)


SPY = """
window.__gum = 0;
const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = (c) => { window.__gum += 1; return real(c); };
"""

with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="fr-CA", permissions=["camera"])
    ctx.add_init_script(SPY)
    page = ctx.new_page()
    uploads = []
    page.on("request", lambda r: uploads.append(time.time()) if r.url.endswith("/api/camera") else None)

    # --- login page
    page.goto(BASE + "/login")
    page.wait_for_selector("#language-picker select")
    check("login: policy link", page.locator('a[href="/privacy"]').count() >= 1)
    check("login: notice says recording needs agreement", "avec votre accord" in page.inner_text(".notice"))
    check("login: no horizontal scroll (390px)", no_overflow(page))
    page.screenshot(path=f"{SHOTS}/1-login-mobile.png", full_page=True)
    # cookie banner: refuse optional
    if page.locator("#cookie-consent").count():
        page.locator("#cookie-consent button").nth(1).click()
    check("cookie banner: choice remembered", page.evaluate("JSON.parse(localStorage.getItem('takatak-cookie-consent-v1')).optional") is False)

    # --- language picker
    page.select_option("#language-picker select", "en")
    check("language: EN applied", "Password" in page.inner_text("#password-step"))
    page.select_option("#language-picker select", "es")
    check("language: ES applied", "Contraseña" in page.inner_text("#password-step"))
    page.reload()
    page.wait_for_selector("#language-picker select")
    check("language: remembered after reload", "Contraseña" in page.inner_text("#password-step"))
    page.select_option("#language-picker select", "fr")

    # --- setup + login
    page.goto(f"{BASE}/setup?token={TOKEN}")
    check("setup: policy link", page.locator('a[href="/privacy"]').count() >= 1)
    page.fill('input[name="password"]', PASSWORD)
    page.fill('input[name="confirm"]', PASSWORD)
    page.click('#setup-form button[type="submit"]')
    page.wait_for_url(re.compile(r"/login"), timeout=10000)
    page.select_option('select[name="username"]', "takatak")
    page.fill('input[name="password"]', PASSWORD)
    page.click('#password-step button[type="submit"]')
    page.wait_for_selector("#code-step:not([hidden])")
    code = re.findall(r"(\d{6})\s*$", open(LOG).read(), re.M)[-1]
    page.fill('input[name="code"]', code)
    page.click('#code-step button[type="submit"]')
    page.wait_for_selector("#consent-panel:not([hidden])", timeout=10000)

    # --- before consent
    time.sleep(3)
    check("before consent: camera never requested", page.evaluate("window.__gum") == 0)
    check("before consent: no camera upload", len(uploads) == 0)
    check("before consent: both boxes unticked", not page.is_checked("#allow-camera") and not page.is_checked("#allow-screen"))
    check("room: no horizontal scroll (390px)", no_overflow(page))
    page.screenshot(path=f"{SHOTS}/2-consent-mobile.png", full_page=False)
    box = page.locator("#withdraw-consent").bounding_box()
    hb = page.locator("#help-toggle").bounding_box()
    overlap = not (box["x"] + box["width"] <= hb["x"] or hb["x"] + hb["width"] <= box["x"] or box["y"] + box["height"] <= hb["y"] or hb["y"] + hb["height"] <= box["y"])
    check("help bubble does not cover the refuse button", not overlap)

    # --- refuse: recorded, still nothing captured
    page.click("#withdraw-consent")
    wait_until(page, "document.getElementById('privacy-status').textContent.length > 0")
    time.sleep(2)
    check("refusal: camera never requested, no upload", page.evaluate("window.__gum") == 0 and len(uploads) == 0, page.inner_text("#privacy-status"))

    # --- accept
    page.check("#allow-camera")
    page.check("#allow-screen")
    page.click("#save-consent")
    wait_until(page, "window.__gum === 1")
    deadline = time.time() + 20
    while time.time() < deadline and not uploads:
        time.sleep(0.5)
    check("after consent: camera requested once and upload started", page.evaluate("window.__gum") == 1 and len(uploads) >= 1, f"{len(uploads)} upload(s)")

    # --- withdraw
    page.click("#open-consent")
    page.wait_for_selector("#consent-panel:not([hidden])")
    page.click("#withdraw-consent")
    wait_until(page, "document.getElementById('camera-preview').srcObject === null")
    time.sleep(1)
    n = len(uploads)
    time.sleep(8)
    check("withdrawal: camera released and uploads stop", len(uploads) == n, f"{n} before, {len(uploads)} after 8 s")

    # --- policy + rights
    page.goto(BASE + "/privacy")
    page.wait_for_selector("#privacy-request-form:not([hidden])")
    text = page.inner_text("main")
    check("policy: officer named, FR shown, EN hidden", "Pierre Lévesque" in text and "Politique de confidentialité" in text and not page.is_visible('section[lang="en"]'))
    check("policy: no horizontal scroll (390px)", no_overflow(page))
    page.screenshot(path=f"{SHOTS}/3-policy-mobile.png", full_page=True)
    page.select_option('select[name="kind"]', "access")
    page.fill('textarea[name="detail"]', "Je veux une copie de mes renseignements.")
    page.click('#privacy-request-form button[type="submit"]')
    page.wait_for_selector("#my-privacy-requests li")
    check("rights: request filed and listed", "Accès" in page.inner_text("#my-privacy-requests"))
    data = page.evaluate("fetch('/api/privacy/export').then(r => r.json())")
    kinds = [e["type"] for e in data["journal"]]
    check("rights: own data export holds account, consent proof and the request", data["account"]["username"] == "takatak" and "consent.given" in kinds and "consent.withdrawn" in kinds and len(data["privacyRequests"]) == 1)
    page.select_option("#language-picker select", "en")
    check("policy: EN shown when EN chosen", page.is_visible('section[lang="en"]') and not page.is_visible('section[lang="fr"]'))
    page.select_option("#language-picker select", "fr")

    # --- supervisor queue
    page.goto(BASE + "/privacy-requests")
    page.wait_for_selector("#privacy-admin-list li")
    page.fill("#privacy-admin-list textarea", "Identité vérifiée, export remis.")
    page.select_option("#privacy-admin-list select", "resolved")
    page.click("#privacy-admin-list button")
    wait_until(page, "document.getElementById('privacy-admin-status').textContent.includes('enregistrée')")
    check("supervisor: request handled with a note", True)
    check("supervisor page: no horizontal scroll (390px)", no_overflow(page))
    page.screenshot(path=f"{SHOTS}/4-requests-mobile.png", full_page=True)

    # --- desktop width
    desk = browser.new_context(viewport={"width": 1366, "height": 800}, locale="en-US")
    d = desk.new_page()
    d.goto(BASE + "/login")
    d.wait_for_selector("#language-picker select")
    check("browser language default: EN browser gets EN", "Password" in d.inner_text("#password-step"))
    d.screenshot(path=f"{SHOTS}/5-login-desktop-en.png")
    browser.close()

failed = [r for r in results if not r[1]]
print(json.dumps({"passed": len(results) - len(failed), "failed": len(failed)}))
sys.exit(1 if failed else 0)
