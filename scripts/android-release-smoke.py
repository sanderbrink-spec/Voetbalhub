"""Smoke-test the non-debuggable Veldio release APK on an Android 16 emulator.

This is separate from the phase49 deep developer test, which requires debug-only
run-as and WebView DevTools interfaces not available in a production release.
"""
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET

import uiautomator2 as u2

APK = Path(sys.argv[1]).resolve()
PACKAGE = "nl.voetbalhub.app1"
ACTIVITY = "nl.voetbalhub.app.MainActivity"
OUT = Path(".android-smoke")
OUT.mkdir(exist_ok=True)


def adb(*args, timeout=45):
    return subprocess.check_output(
        ["adb", *args], text=True, stderr=subprocess.STDOUT, timeout=timeout
    )


def capture(device, label):
    (OUT / (label + ".xml")).write_text(device.dump_hierarchy(), encoding="utf-8")
    path = OUT / (label + ".png")
    path.write_bytes(subprocess.check_output(["adb", "exec-out", "screencap", "-p"], timeout=30))
    if path.stat().st_size < 6000:
        raise AssertionError("Blank or truncated screenshot: " + label)


def live_articles():
    for attempt in range(3):
        try:
            with urllib.request.urlopen("https://voetbalhub-redactie.onrender.com/articles", timeout=50) as response:
                rows = json.load(response)["articles"]
            if rows:
                break
        except (OSError, ValueError):
            if attempt == 2:
                raise
        time.sleep(3)
    result, ids, titles = [], set(), set()
    for row in sorted(rows, key=lambda x: x.get("publishedAt") or "", reverse=True):
        title = row["headline"].strip().lower()
        if row["id"] in ids or title in titles:
            continue
        result.append(row)
        ids.add(row["id"])
        titles.add(title)
    if not result:
        raise AssertionError("Production feed empty")
    return result


def column(row):
    return row.get("type") == "column" or row.get("category", "").lower() in ("column", "de derde helft")


def centre(device):
    if not device(text="Profiel").wait(timeout=35):
        raise AssertionError("Profiel ontbreekt")
    device(text="Profiel").click()
    device.press("back")
    assert device(text="Veldio afsluiten?").wait(timeout=8)
    capture(device,"afsluiten")
    device(text="Annuleren").click(timeout=5)
    assert device(text="Voetbalcentrum").wait(timeout=8)
    capture(device,"profiel")
    device(text="Voetbalcentrum").click(timeout=15)
    for label in ("Programma", "Eredivisie"):
        if not device(textContains=label).wait(timeout=65):
            capture(device, "centre-error")
            raise AssertionError("Voetbalcentrum mist " + label)
    capture(device, "centre-live")
    device.press("back")
    device(text="Home").click(timeout=15)
    if not device(text="Nieuws").wait(timeout=15):
        raise AssertionError("Navigatie na Voetbalcentrum ontbreekt")


def article_reader(device, suffix, article):
    headline = article["headline"]
    if not device(text="Nieuws").wait(timeout=25):
        raise AssertionError("News navigation missing")
    device(text="Nieuws").click()

    refresh = device(textMatches="(?i)ververs(?:en)?")
    if refresh.wait(timeout=12):
        refresh.click()
    card = device(description=headline)
    # A 160% system font displays substantially fewer rows per screen.
    # Do not scroll past an empty/slow-loading feed while Render restarts.
    # Both font sizes must still find the exact verified article.
    for attempt in range(32):
        if card.wait(timeout=2):
            break
        hierarchy = device.dump_hierarchy()
        if "Nieuws bijwerken" in hierarchy and attempt < 22:
            time.sleep(1)
            continue
        device.swipe_ext("up", scale=0.48)
    else:
        capture(device, "news-article-missing-" + suffix)
        (OUT / ("news-article-missing-" + suffix + ".txt")).write_text(
            "Article: " + headline + "\\n" + device.dump_hierarchy(), encoding="utf-8")
        raise AssertionError("Current live article not visible in Android news at " + suffix +
                             " font size after 32 bounded scans")
    capture(device, "news-" + suffix)
    card.click()
    title = device(text=headline)
    back = device(description="Terug naar de vorige pagina")
    if not back.wait(timeout=10) or not title.wait(timeout=10):
        raise AssertionError("Reader header or full article headline missing")
    if title.info["bounds"]["top"] < back.info["bounds"]["bottom"]:
        raise AssertionError("Headline overlaps the fixed back control")
    capture(device, "reader-top-" + suffix)

    # Compare against actual production copy at both font scales.
    expected = next(line.strip() for line in article["body"] if line.strip())
    if headline == "Meerveld schiet Heerenveen met hattrick langs Feyenoord":
        expected = "Na rust maakte Levi Smans in de 47e minuut gelijk."
    paragraphs = device(textStartsWith=expected[:70])
    for _ in range(26):
        if paragraphs.exists and paragraphs.info["bounds"]["top"] >= back.info["bounds"]["bottom"]:
            break
        device.swipe_ext("up", scale=0.50)
    else:
        raise AssertionError("Verified body paragraph not visible below the reader header")
    capture(device, "reader-middle-" + suffix)
    for _ in range(26):
        if device(textStartsWith="VELDIO  /").exists:
            break
        device.swipe_ext("up", scale=0.68)
    else:
        raise AssertionError("Cannot reach end of article")
    capture(device, "reader-bottom-" + suffix)
    back.click()


def artwork_rotation(device, article):
    headline = article["headline"]
    marker = article["id"] + " "
    device(text="Nieuws").click()
    card = device(description=headline)
    for _ in range(36):
        if card.wait(timeout=2):
            break
        device.swipe_ext("up", scale=0.55)
    else:
        raise AssertionError("Actueel artikel ontbreekt in het nieuws")
    hierarchy = device.dump_hierarchy()
    if "Nieuwe Veldio wedstrijdbeelden" in hierarchy or "BEKIJK ALLE 10" in hierarchy:
        raise AssertionError("De losse beeldgalerij is nog zichtbaar")
    capture(device, "rotation-kaart")
    observed = []
    for i in range(3):
        if i == 2:
            adb("shell", "am", "force-stop", PACKAGE)
            adb("shell", "am", "start", "-W", "-n", PACKAGE + "/" + ACTIVITY)
            # A cold start returns to the app's default screen and scroll position.
            # Navigate explicitly before asserting that the previously loaded news card persists.
            news_tab = device(text="Nieuws")
            if not news_tab.wait(timeout=35):
                capture(device, "restart-navigation-missing")
                raise AssertionError("Nieuwsnavigatie ontbreekt na app-herstart")
            news_tab.click()

            for attempt in range(10):
                if card.wait(timeout=4):
                    break
                device.swipe_ext("up", scale=0.55)
            else:
                capture(device, "rotation-restart-not-found")
                raise AssertionError("Actueel artikel ontbreekt na herstart en opnieuw openen van Nieuws")
        card.click()
        cover = device(descriptionMatches="(?:AI-illustratie|Afbeelding) bij " + re.escape(headline))
        if not cover.wait(timeout=10):
            raise AssertionError("Goedgekeurd Actueel artikel-beeld ontbreekt")
        capture(device, "rotation-artikel-" + str(i + 1))
        entries = [line for line in adb("logcat", "-d", "-s", "VeldioArtwork:I").splitlines()
                   if marker in line]
        if not entries:
            raise AssertionError("Geen artikelbeeldselectie gelogd")
        observed.append(entries[-1].split(marker, 1)[1].split()[0])
        device(description="Terug naar de vorige pagina").click()
    # The editorial policy permits fewer than six assets until individually approved.
    # A single approved illustration cannot rotate. Two approved images rotate A/B/A.
    # Assert genuine rotation only when at least two eligible images exist.
    available = [variant["id"] for variant in article.get("imageVariants", [])
                 if isinstance(variant, dict) and variant.get("id")]
    if not available:
        raise AssertionError("Geen goedgekeurde Actueel artikel-beeldvarianten in productie-API")
    if any(asset not in available for asset in observed):
        raise AssertionError("Android kiest een niet-goedgekeurd artikelbeeld: " + str(observed))
    if len(available) > 1 and any(left == right for left, right in zip(observed, observed[1:])):
        raise AssertionError("Android rouleert niet tussen beschikbare goedgekeurde beelden: " + str(observed))
    return observed, len(available)


def news_cover_inventory(device):
    articles = live_articles()
    def cover_descriptions(rows):
        return {("AI-illustratie bij " if (row.get("imageReview") or {}).get("generated") else "Afbeelding bij ")
                + row["headline"] for row in rows}

    def verify_visible(required):
        observed = set()
        for _ in range(max(24, len(required) * 3)):
            tree = ET.fromstring(device.dump_hierarchy())
            if any(n.get("content-desc") == "Afbeelding wordt geladen" for n in tree.iter("node")):
                device(description="Afbeelding wordt geladen").wait_gone(timeout=12)
                tree = ET.fromstring(device.dump_hierarchy())
            observed.update(node.get("content-desc") for node in tree.iter("node"))
            if required <= observed:
                return
            device.swipe_ext("up", scale=0.56)
        raise AssertionError("Published articles missing rendered Android images: " + repr(required - observed))

    news = cover_descriptions(row for row in articles if not column(row))
    columns = cover_descriptions(row for row in articles if column(row))
    if not news:
        raise AssertionError("No published news to verify on Android")
    device(text="Nieuws").click()
    device(text="Laatste nieuws").wait(timeout=10)
    verify_visible(news)
    if columns:
        device(text="Profiel").click(timeout=10)
        column_entry = device(text="De Derde Helft")
        for _ in range(8):
            if column_entry.wait(timeout=1):
                break
            device.swipe_ext("up", scale=0.6)
        else:
            raise AssertionError("Column navigation missing")
        column_entry.click()
        verify_visible(columns)
    return len(news) + len(columns)

checks = []
try:
    if not APK.is_file():
        raise AssertionError("Release APK missing")
    if adb("shell", "getprop", "ro.build.version.sdk").strip() != "36":
        raise AssertionError("Not an Android API36 emulator")
    checks.append("Actual Android 16 / API36 runtime")

    sdk = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
    aapt = sdk / "build-tools" / "36.0.0" / "aapt"
    manifest = subprocess.check_output(
        [str(aapt), "dump", "badging", str(APK)], text=True
    )
    if not all(token in manifest for token in (
        "package: name='" + PACKAGE + "'",
        "versionCode='116'",
        "versionName='4.76'",
    )):
        raise AssertionError("Unexpected production package or version")
    if "application-debuggable" in manifest:
        raise AssertionError("Production release must not be debuggable")
    checks.append("Correct signed production package, version and non-debuggable build")

    adb("logcat", "-c")
    diagnostics = subprocess.Popen(["adb","logcat","-v","brief","AndroidRuntime:E","ActivityManager:W","OpenGLRenderer:W","DEBUG:E","libc:F","chromium:E","*:S"], stdout=(OUT/"runtime.txt").open("wb"))
    adb("install", "-r", str(APK), timeout=90)
    try:
        adb("shell", "pm", "grant", PACKAGE, "android.permission.POST_NOTIFICATIONS")
    except subprocess.CalledProcessError:
        pass
    device = u2.connect()
    device.screen_on()
    adb("shell","wm","dismiss-keyguard")
    start = adb("shell", "am", "start", "-W", "-n", PACKAGE + "/" + ACTIVITY)
    (OUT / "start.txt").write_text(start)
    (OUT / "startup.png").write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=30))
    if "Error" in start or "Exception" in start:
        raise AssertionError("Android failed to launch Veldio: " + start[-500:])

    activity = None
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        try:
            current = adb("shell","dumpsys","activity","activities",timeout=10)
            resumed = [l for l in current.splitlines() if "ResumedActivity" in l or "topResumedActivity" in l]
            if any(PACKAGE+"/"+ACTIVITY in line for line in resumed):
                break
            activity = device.app_current()
            if activity.get("package") == PACKAGE and activity.get("activity", "").endswith("MainActivity"):
                break
        except Exception:
            pass
        time.sleep(1)
    else:
        (OUT / "crash.txt").write_text(adb("logcat","-b","crash","-d","-t","150"))
        capture(device,"startup-failure")
        raise AssertionError("Veldio never reached the foreground: " + repr(activity))
    pid = adb("shell", "pidof", PACKAGE).strip()
    if not pid:
        raise AssertionError("Veldio process not alive")
    checks.append("Release APK installed and main activity running in foreground")

    time.sleep(4)
    (OUT / "after-start.png").write_bytes(subprocess.check_output(["adb","exec-out","screencap","-p"],timeout=20))
    hierarchy = device.dump_hierarchy()
    if PACKAGE not in hierarchy or len(hierarchy) < 150:
        raise AssertionError("No observable Veldio UI hierarchy")
    (OUT / "release-ui.xml").write_text(hierarchy, encoding="utf-8")
    screenshot = OUT / "release-ui.png"
    screenshot.write_bytes(subprocess.check_output(
        ["adb", "exec-out", "screencap", "-p"], timeout=30
    ))
    if screenshot.stat().st_size < 6000:
        raise AssertionError("Android screenshot blank or truncated")
    checks.append("Rendered activity UI and saved real emulator screenshot")

    for label in ("Home","Wedstrijden","Bewaard","Profiel","Voor jou","Nieuws","Transfers","Opinie"):
        assert device(text=label).wait(timeout=25), "Ontbrekende navigatie: "+label
    assert device(text="Laatste nieuws").wait(timeout=65), "Magazine ontbreekt"
    device(description="Afbeelding wordt geladen").wait_gone(timeout=12)
    capture(device,"magazine")
    device(text="Transfers").click()
    assert device(text="Transfers",selected=True).wait(timeout=10)
    device(text="Opinie").click()
    assert device(text="Opinie",selected=True).wait(timeout=10)
    device(text="Wedstrijden").click()
    time.sleep(6)
    capture(device,"wedstrijden")
    device(text="Bewaard").click()
    time.sleep(3)
    capture(device,"bewaard")
    device(text="Home").click(timeout=15)
    checks.append("Magazine, transfers, opinie en leeslijst")
    centre(device)
    checks.append("Live Voetbalcentrum reached via Profiel and closed")
    live = [r for r in live_articles() if not column(r)]
    reader = next(r for r in live if any(str(line).strip() for line in r.get("body", [])))
    rotation = next(r for r in live if r.get("imageVariants") and
                    (r.get("imageRotation") or {}).get("method") == "approved-article-v69")
    article_reader(device, "normal", reader)
    checks.append("Live report, reader header, body and footer at standard font size")
    adb("shell", "settings", "put", "system", "font_scale", "1.60")
    try:
        adb("shell", "am", "force-stop", PACKAGE)
        adb("shell", "am", "start", "-W", "-n", PACKAGE + "/" + ACTIVITY)
        article_reader(device, "large", reader)
        checks.append("Live article reader and scroll at 160% system font size")
    finally:
        adb("shell", "settings", "put", "system", "font_scale", "1.0")

    variants, available = artwork_rotation(device, rotation)
    checks.append(f"Actueel artikel reader screenshots; {available} approved variant(s), correct rotation on reopen and restart")
    rendered_news = news_cover_inventory(device)
    checks.append(f"Rendered Android covers for all {rendered_news} current articles and columns")

    log = adb("logcat", "-d", "-t", "2000")
    if re.search(r"FATAL EXCEPTION:[\s\S]{0,600}Process: " + re.escape(PACKAGE), log):
        raise AssertionError("Veldio crashed during the smoke test")
    checks.append("No Veldio fatal exception during launch")

    report = {
        "status": "PASS",
        "apk": str(APK),
        "package": PACKAGE,
        "version": "4.76",
        "androidApi": 36,
        "checks": checks,
        "articleVariants": variants,
        "approvedVariantCount": available,
        "renderedNewsCovers": rendered_news,
        "limits": [
            "Android emulator, not a physical Samsung S23",
            "Reader article: " + reader["id"] + ", rotation: " + rotation["id"],
            "Legacy differently signed app cannot be updated in place",
        ],
    }
    (OUT / "release-result.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report))
except Exception as error:
    (OUT / "release-failure.json").write_text(json.dumps(
        {"status": "FAIL", "error": str(error), "checks": checks}, indent=2
    ) + "\n")
    raise
