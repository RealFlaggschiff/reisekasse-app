# Hochladen zu GitHub Pages – Anleitung zum Selbermachen

Vom Firmenrechner wird nie hochgeladen. Der Stand wandert als Datei (Bundle) zum privaten Rechner, und eine
Batch-Datei erledigt dort den Rest. Danach liegt die App unter
**https://realflaggschiff.github.io/reisekasse-app/** und lässt sich auf den Handys installieren (`ANLEITUNG-Handytest.md`).

Was öffentlich wird: nur der Code (das Repository `reisekasse-app` ist öffentlich, sonst kostet GitHub Pages Geld).
Reisen, Personen und Ausgaben bleiben auf den Handys; sie kommen nie in dieses Repository.

## 1. Firmenrechner: Bundle erstellen

Alles committen, dann im Projektordner:

```powershell
npm run bundle
```

Danach liegen neben dem Projektordner (eine Ebene höher) zwei Dateien:
`reisekasse.bundle` und `reisekasse-hochladen.bat`. Beide mitnehmen, z. B. auf einem USB-Stick.
Der Befehl nennt auch die Version, z. B. `Version 1.0.0`.

## 2. Privater Rechner: einmalig vorbereiten

1. **Git** installieren (git-scm.com), Standardeinstellungen genügen.
2. Einen Ordner anlegen, z. B. `C:\Projekte`, und beide Dateien hineinkopieren.
3. Bei github.com anmelden → **+** → **New repository**:
   - Name: `reisekasse-app`
   - **Public**
   - **kein** README, .gitignore oder License
   - **Create repository**

## 3. Privater Rechner: hochladen

Doppelklick auf `reisekasse-hochladen.bat`, **nur auf dem privaten Rechner**. Auf dem Firmenrechner bricht sie sofort ab.

- Beim ersten Mal legt sie den Projektordner `C:\Projekte\reisekasse-app` aus dem Bundle an und lädt ihn hoch.
  Dabei öffnet sich einmal das Anmeldefenster von GitHub im Browser.
- Die Commits tragen immer den Namen `RealFlaggschiff` und die anonyme GitHub-Adresse, nie Name oder Mail des Rechners.
- Am Ende steht `FERTIG.` und daneben liegt `reisekasse-zurueck.bundle` (siehe Schritt 6).

## 4. Einmalig: GitHub Pages einschalten

Im Repository bei GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

Dann **Actions → Pages → Run workflow** (der erste Lauf beim Hochladen scheitert, weil Pages da noch aus war).
Der Lauf prüft erst die Tests und liefert dann den Ordner `app` aus; nach ein bis zwei Minuten ist er grün.
Die Adresse steht danach im Lauf beim Schritt *ausliefern* und unter Settings → Pages.

Probe im Browser des Rechners: **https://realflaggschiff.github.io/reisekasse-app/** zeigt „Erste Reise anlegen“.

| Was passiert | Bedeutung |
|---|---|
| Job **testen** rot | Ein Test schlägt unter Linux fehl, nichts wird ausgeliefert. Protokoll mit auf den Firmenrechner nehmen. |
| Job **ausliefern** rot mit „Pages … not enabled“ | Schritt 4 fehlt noch, danach den Lauf neu starten. |
| Seite zeigt 404 | Ein bis zwei Minuten warten; sonst prüfen, ob der Lauf grün ist. |

## 5. Spätere Änderungen

1. **Firmenrechner:** committen, `npm run bundle`, die Datei `reisekasse.bundle` mitnehmen
   (die Batch-Datei nur, wenn sie sich geändert hat).
2. **Privater Rechner:** `reisekasse.bundle` in `C:\Projekte` ersetzen, Doppelklick auf `reisekasse-hochladen.bat`.
   Sie holt den Stand von GitHub, setzt den Firmenstand dahinter, lädt hoch und erstellt `reisekasse-zurueck.bundle`.
   Nach ein bis zwei Minuten ist die neue Fassung online.
   Am Ende nennt die Batch-Datei die Version, die hochgeladen wurde.
3. Auf den Handys die App mit Internet öffnen. Nach ein paar Sekunden steht oben „Neue Version … geladen“, dort auf
   **Neu starten** tippen. In der Reisenübersicht unter **Einstellungen** steht ganz unten die Version; ist es dieselbe Nummer wie in der Batch-Datei,
   ist das Handy aktuell.
   Nur beim ersten Wechsel von einer Fassung ohne Versionsnummer fehlt der Hinweis noch: App ganz schließen und zweimal neu öffnen.

Meldungen der Batch-Datei:

| Meldung | Was tun |
|---|---|
| `ABGEBROCHEN: Das ist der Firmenrechner` | Die Batch-Datei wurde auf dem Firmenrechner gestartet. Dort nie starten; Bundle und Batch-Datei mitnehmen und zu Hause starten. Sie bricht ab, wenn der Projektordner `Reisekasse` daneben liegt oder der Rechner an einer Firmen-Domäne angemeldet ist. |
| `Git ist nicht installiert` | Schritt 2.1 |
| `… reisekasse.bundle nicht gefunden` | Bundle neben die Batch-Datei legen |
| `Hochladen abgelehnt` (erstes Mal) | Repository fehlt oder ist nicht leer; anlegen wie in Schritt 2.3, dann neu starten |
| `gehoert zu einer anderen Adresse` | Im Projektordner ist ein anderes Ziel eingetragen als erwartet. Nichts wurde hochgeladen; die gezeigten Adressen an Claude weitergeben |
| `REISEKASSE_ZIEL ist kein vorhandener Ordner` | Die Variable ist nur für Tests. Löschen und neu starten |
| `ungesicherte Aenderungen` | Zu Hause wurde im Projektordner etwas geändert; committen oder verwerfen |
| `Konflikt` beim Rebase | Befehle aus der Meldung ausführen und Claude auf dem Firmenrechner Bescheid geben |

## 6. Firmenrechner: Stand von zu Hause zurückholen

Nur nötig, wenn zu Hause etwas committet wurde. `reisekasse-zurueck.bundle` neben den Projektordner
legen (eine Ebene höher), alles committen, dann im Projektordner:

```powershell
npm run zurueck
```
