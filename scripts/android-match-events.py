"""Check the packaged match timeline in an Android 16 WebView."""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from contextlib import closing

import uiautomator2
import websocket


def adb(*args):
    return subprocess.check_output(["adb", *args], text=True, stderr=subprocess.STDOUT, timeout=90)


def evaluate(socket, expression):
    socket.send(json.dumps({
        "id": 1,
        "method": "Runtime.evaluate",
        "params": {"expression": expression, "returnByValue": True},
    }))
    while True:
        response = json.loads(socket.recv())
        if response.get("id") != 1:
            continue
        result = response["result"]
        assert "exceptionDetails" not in result, result
        return result["result"].get("value")


def destinations_socket(package):
    pid = adb("shell", "pidof", package).strip().split()[0]
    adb("forward", "tcp:9222", "localabstract:webview_devtools_remote_" + pid)
    for _ in range(40):
        with urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=3) as response:
            targets = json.load(response)
        for target in targets:
            if "destinations39.html" in target.get("url", ""):
                return websocket.create_connection(target["webSocketDebuggerUrl"], timeout=10, suppress_origin=True)
        time.sleep(0.25)
    raise AssertionError("Wedstrijden WebView ontbreekt")


assert adb("shell", "getprop", "ro.build.version.sdk").strip() == "36"
package = "nl.voetbalhub.app1"
adb("install", "-r", sys.argv[1])
adb("shell", "am", "start", "-W", "-n", package + "/nl.voetbalhub.app.MainActivity")
device = uiautomator2.connect()
matches = device(text="Wedstrijden")
assert matches.wait(timeout=25), "Wedstrijdnavigatie ontbreekt"
matches.click()
with closing(destinations_socket(package)) as socket:
    for _ in range(40):
        if evaluate(socket, "document.readyState === 'complete' && typeof window.setData === 'function'"):
            break
        time.sleep(0.25)
    else:
        raise AssertionError("Wedstrijden WebView is niet klaar")
    result = evaluate(socket, """
    (() => {
      const now = Date.now();
      const fixture = {
        id:'android-timeline', home:{name:'FC Groningen'}, away:{name:'Ajax'},
        date:new Date(now-60000).toISOString(), round:'5.Spieltag', status:'FT',
        goals:{home:1,away:0}, eventCoverage:'sportmonks',
        matchEvents:[
          {kind:'own_goal',minute:45,extra:2,side:'away',player:'Speler Een',score:'1 – 0'},
          {kind:'yellow_card',minute:51,side:'away',player:'Speler Twee'},
          {kind:'second_yellow',minute:67,side:'away',player:'Speler Twee'},
          {kind:'red_card',minute:88,side:'home',player:'Speler Drie'},
          {kind:'substitution',minute:90,extra:3,side:'home',player:'Speler Vier',relatedPlayer:'Speler Vijf'}
        ]
      };
      const sample = {mode:'fixtures',competition:'eredivisie',stats:{
        schemaVersion:1,rightsPolicyVersion:26,rightsExpiresAt:now+86400000,
        updatedAt:new Date(now).toISOString(),league:{id:88,name:'Eredivisie',season:2026},
        fixtures:[fixture],standings:[]
      }};
      setData(JSON.stringify(sample));
      const details = document.querySelector('.fixture-expand88');
      const summary = details.querySelector('summary');
      summary.click();
      const round = document.querySelector('#round50');
      const rendered = {
        open:details.open,
        label:round.selectedOptions[0].textContent,
        value:round.value,
        rows:details.querySelectorAll('.event-line88').length,
        icons:details.querySelectorAll('h3 svg').length,
        minute:details.querySelector('[data-event-kind=substitution] .event-minute88').textContent,
        outgoing:details.querySelector('.event-out88').nextElementSibling.textContent,
        noOverflow:document.documentElement.scrollWidth<=innerWidth,
        target:summary.getBoundingClientRect().height>=44
      };
      setData(JSON.stringify(sample));
      const restored = document.querySelector('.fixture-expand88');
      rendered.restored = restored.open;
      restored.querySelector('summary').click();
      rendered.closed = !restored.open;
      return rendered;
    })()
    """)
    assert result == {
        "open": True, "label": "Speelronde 5", "value": "5.Spieltag", "rows": 5,
        "icons": 3, "minute": "90+3′", "outgoing": "Speler Vijf", "noOverflow": True,
        "target": True, "restored": True, "closed": True,
    }, result

out = Path(".android-smoke")
out.mkdir(exist_ok=True)
(out / "match-events-api36.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print("PASS: packaged Android 16 WebView timeline, round label and expand/collapse")

# Isolated debug emulator. No fixture is sent to the server or packaged in the app.
from xml.sax.saxutils import escape
adb("shell","am","force-stop",package)
adb("shell","pm","clear",package)
# Stop a fast live refresh overwriting the synthetic cache on emulator ethernet.
adb("shell","settings","put","global","http_proxy","127.0.0.1:1")
adb("shell","cmd","connectivity","airplane-mode","enable")
adb("shell","svc","wifi","disable")
adb("shell","svc","data","disable")
try:
    time.sleep(3)
    now_ms=int(adb("shell","date","+%s").strip())*1000
    def fixture(status):
        return dict(id="fixture-"+status, status="published", transferStatus=status,
            headline="Proefbericht "+status, category="Transfers", body=["Proeftekst."]*3,
            publishedAt="2026-12-26T14:00:00Z", standfirst="Dit is een test.",
            imageRotation={"method":"approved-article-v69"},
            imageUrl="https://voetbalhub-redactie.onrender.com/stadium116/neutral-football.webp",
            imageVariants=[{"id":"test"}],sources=[{"url":"https://example.org/test"}])
    data=dict(imagePolicyVersion=69,rightsPolicyVersion=26,rightsExpiresAt=now_ms+3600000,
              articles=[fixture(status) for status in ("rumour","denied","confirmed")])
    xml='<map><string name="approved_article_snapshot">'+escape(json.dumps(data))+'</string><long name="approved_article_snapshot_at" value="'+str(now_ms)+'" /></map>'
    adb("shell","run-as",package,"mkdir","-p","shared_prefs")
    subprocess.run(["adb","shell","run-as",package,"tee","shared_prefs/voetbalhub_editorial.xml"],
                   input=xml,text=True,stdout=subprocess.DEVNULL,check=True,timeout=15)
    assert "Proefbericht rumour" in adb("shell","run-as",package,"cat","shared_prefs/voetbalhub_editorial.xml")
    adb("shell","am","start","-W","-n",package+"/nl.voetbalhub.app.MainActivity")
    assert device(descriptionContains="Proefbericht rumour").wait(timeout=20),device.dump_hierarchy()
    tab=device(textMatches="(?i)geruchten")
    if not tab.exists or tab.info["bounds"]["right"]>1040:
        bar=device(className="android.widget.HorizontalScrollView",instance=0)
        device.swipe(950,bar.center()[1],100,bar.center()[1],0.35)
    assert tab.wait(timeout=5),device.dump_hierarchy()
    tab.click()
    assert tab.exists
    time.sleep(1)
    assert not device(descriptionContains="Proefbericht denied").exists
    assert not device(descriptionContains="Proefbericht confirmed").exists
    device(descriptionContains="Proefbericht rumour").click()
    assert device(textContains="De transfer is nog niet bevestigd").wait(timeout=8),device.dump_hierarchy()
    for _ in range(4):
        if device(textContains="example.org").exists: break
        device.swipe_ext("up",scale=0.55)
    assert device(textContains="example.org").exists,device.dump_hierarchy()
    print("PASS: rumour filter, unconfirmed status and source in Android reader")
finally:
    adb("shell","am","force-stop",package)
    adb("shell","pm","clear",package)
    adb("shell","settings","put","global","http_proxy",":0")
    adb("shell","cmd","connectivity","airplane-mode","disable")
    adb("shell","svc","data","enable")
    adb("shell","svc","wifi","enable")
