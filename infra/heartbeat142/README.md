# Fase 142C2: externe kwartiertrigger

Cloudflare Workers Free is een mogelijke reserve voor de GitHub-cronplanning. Dit is geen zelfstandig publicatieplatform en geen garantie op kwartierproductie: GitHub blijft de workflow uitvoeren, Render blijft de API. Geen Render-keepalive, geen AI-aanroep door de Worker.

## Veilige ingebruikname (nog niet uitgevoerd)

- Gebruik een Cloudflare-account op Workers Free, zonder betaalde upgrade; controleer limieten en verbruik. Geen DNS-domein nodig.
- Vanuit deze directory deployen met Wrangler na CI en accountautorisatie. Bijvoorbeeld `npx wrangler deploy`. Stel de secret in met `npx wrangler secret put GITHUB_HEARTBEAT_TOKEN`. Gebruik een beperkte fine-grained GitHub-token voor uitsluitend sanderbrink-spec/Voetbalhub met Actions read/write en vervaldatum; geen token in code, logs, chat of gewone variabelen.
- Standaard ENABLE_DISPATCH=false: alleen lezen, nooit een workflow starten. Controleer in de Workers logs eerst de quarter-hour observaties en API-rechten. Pas na gecontroleerd resultaat ENABLE_DISPATCH=true en opnieuw deployen. Terugzetten naar false of cron verwijderen stopt de trigger.

De Worker vraagt slechts de bestaande editorial-watchdog.yml aan als productie volgens dezelfde huidige gate achterloopt, en er geen actieve of zeer recente watchdog is. De watchdog controleert opnieuw en deelt zijn concurrency-groep met alle andere watchdog-triggers. GitHub-publicatieconcurrency en alle 85/90-, bewijs-, rechten- en quotapoorten blijven ongewijzigd. Een externe aanvraag draagt het geplande UTC-kwartier mee. De watchdog accepteert dit alleen op main en binnen twee minuten; een vorige kwartierstart die minder dan één minuut te laat was, onderdrukt het volgende kwartier niet. Een actieve/wachtende run of een start in hetzelfde kwartier blijft blokkeren. Zonder kwartierbewijs geldt de bestaande cooldown ongewijzigd. Een kleine race tussen de API-lijst en dispatch blijft mogelijk; geen claim van exactly-once. Een aangevraagde workflow bewijst geen start of publicatie.

Test 7 dagen: meet UTC-interval van echte productiestarts, bronopsporing, daadwerkelijke openbare artikel-ID's, kwaliteit, fouten, dubbele opdrachten en kosten. Sluit #517/#480 niet uitsluitend op basis van Worker-heartbeats. Een onafhankelijke worker voor de volledige productie is een afzonderlijk vraagstuk.

Documentatie: https://developers.cloudflare.com/workers/platform/limits/ en https://docs.github.com/en/rest/actions/workflows
