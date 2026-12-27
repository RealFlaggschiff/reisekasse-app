# Reisekasse – Plan

## Ziel
Eine installierbare Web-App für iPhone und Android, mit der eine Reisegruppe Ausgaben in mehreren Währungen erfasst,
gleichmäßig aufteilt und mit möglichst wenigen Überweisungen ausgleicht. Die Daten liegen auf den Geräten und werden
optional über ein privates GitHub-Repository Ende-zu-Ende-verschlüsselt abgeglichen. Nur privater Gebrauch, kostenlos im Betrieb.

## Stand
- Aktuell: Version 1.4.0, das Bundle vom 27.12.2026 enthält sie vollständig, noch nicht hochgeladen; hochgeladen ist 1.3.0. Von Stufe 10 sind 10a (Backup und Export), 10b (Versionsnummer), 10c (durchgängiges Design), 10d (Reisen löschen), 10e (neue Kategorien), 10f (Versionshistorie), 10g (Suche nach einer neuen Version), 10h (Ausgaben ohne Betrag) und 10i (Einstellungen der Reise neu geordnet) fertig.
  Stufe 8 ist gebaut; offen ist dort nur die Prüfung mit echtem GitHub und auf den Handys
- Beim Nutzer (4k): lädt nach `ANLEITUNG-Hochladen.md` hoch und prüft den Abschnitt „Nachtest“ in `ANLEITUNG-Handytest.md`
- Danach beim Nutzer: Abgleich nach `ANLEITUNG-Abgleich.md` einrichten und den Abschnitt „Abgleich“ in `ANLEITUNG-Handytest.md` prüfen
- Nächster Schritt: 10j, sobald Rückmeldungen aus dem Nachtest da sind; Stufe 11 ist fertig
- Letzter grüner Stand: 27.12.2026, 775 Tests ohne Oberfläche und alle 126 Oberflächentests

## Technik
- HTML, CSS und JavaScript-Module ohne Pakete und ohne Build, als PWA offline nutzbar und installierbar
- Eigener Service Worker und eigenes Manifest; der Service Worker löscht nur eigene Zwischenspeicher (`reisekasse-…`), weil unter derselben Adresse auch die NFL-App liegt
- Daten direkt in IndexedDB
- Typprüfung über JSDoc mit dem TypeScript aus VS Code
- Tests mit `node --test`, Oberflächentests mit dem vorhandenen Edge (headless, Handy-Maße)
- Wechselkurse von `api.frankfurter.dev` (Version 2, ohne Schlüssel)
- Code-Repository `reisekasse-app`, öffentlich, nur Code, ausgeliefert über GitHub Pages
- Daten-Repository `reisekasse-daten`, privat, nur verschlüsselte Dateien
- Entwicklung am Firmenrechner, Hochladen und Deployment nur vom Privatrechner

## Arbeiten am Projekt
- Ordner: `app` wird ausgeliefert, `tests/einheit` und `tests/oberflaeche` sind die Tests, `werkzeuge` sind Hilfsskripte
- Tests ohne Oberfläche: `npm test`
- Oberflächentests: `npm run test:oberflaeche` (unsichtbares Edge in Handy-Größe, je Datei ein frisches Profil in `.testlauf`)
- Typprüfung: `npm run typen` (TypeScript aus VS Code, streng nach `jsconfig.json`)
- App im Browser ansehen: `npm start`, dann http://127.0.0.1:8080
  - Der Service Worker hält alte Dateien fest; in den Entwicklertools unter „Anwendung“ „Beim Neuladen aktualisieren“ einschalten
- Neue Dateien in `app` in die Liste im Service Worker eintragen
- Version und Bundle nur nach Rückfrage (R15): `VERSION` in `app/js/version.js` (mit Datum) und in `app/sw.js` erhöhen, Eintrag in `app/js/versionen.js`, dann das Bundle
- Symbole neu erzeugen: `node werkzeuge/symbole.js` (aus `app/bilder/symbol.svg`)
- Bildschirmfotos aller Ansichten mit Beispieldaten: `node werkzeuge/bildschirmfotos.js [hell|dunkel]`, Bilder in `.testlauf/bilder`
- Tests und Bildschirmfotos gehen nie ins Internet: Anfragen an die Kurs-API beantwortet `seite.kurseErsetzen` im Edge
- Umgebungsvariablen: `REISEKASSE_EDGE` (Pfad zu Edge) und `REISEKASSE_TYPESCRIPT` (Pfad zu typescript.js), nur nötig, wenn sie nicht gefunden werden
- Marktanalyse und Bildschirmentwurf: `INSPIRATION.md`
- Bundle für den Privatrechner: `npm run bundle` (legt `reisekasse.bundle` und `reisekasse-hochladen.bat` neben den Projektordner)
- Stand von zu Hause zurückholen: `reisekasse-zurueck.bundle` neben den Projektordner legen, dann `npm run zurueck`
- Anleitungen: `ANLEITUNG-Hochladen.md` (Bundle, Batch-Datei, GitHub Pages), `ANLEITUNG-Handytest.md` (Installieren, Prüfliste),
  `ANLEITUNG-Abgleich.md` (Daten-Repository, Token, Passphrase)
- Die App liegt nach dem Hochladen unter https://realflaggschiff.github.io/reisekasse-app/

## Projektregeln
- **R1** Geldbeträge sind ganze Zahlen in der kleinsten Einheit ihrer Währung (20.12.2026, aus 1a)
  - Nie Fließkomma für Geld
  - Nachkommastellen je Währung nach ISO 4217, zum Beispiel JPY 0, EUR 2, KWD 3
- **R2** Umrechnung ohne Fließkomma (20.12.2026, aus 1a)
  - Kurs als exakte Dezimalzahl speichern
  - Mit ganzen Zahlen rechnen und einmal kaufmännisch auf die kleinste Einheit der Basiswährung runden
- **R3** Der Kurs gehört zur Ausgabe (20.12.2026, aus 1a)
  - Beim Erfassen speichern, damit spätere Kursänderungen alte Salden nicht verschieben
  - Kurs zum Datum der Ausgabe abrufen, EZB bevorzugt, andere Zentralbanken als Ersatz
  - Jeder Kurs ist von Hand überschreibbar
  - Fehlt ein Kurs, danach fragen, nie still 1:1 rechnen
- **R4** Jede Ausgabe wird gleichmäßig auf die ausgewählten Personen verteilt (20.12.2026, aus 1a)
  - Den Restcent bekommt, wer bisher am wenigsten zu viel getragen hat; bei Gleichstand gilt die Personen-Reihenfolge der Reise
    (seit 23.12.2026 aus 4i, vorher immer die Personen-Reihenfolge)
  - Die Summe der Anteile stimmt immer exakt
- **R5** Saldo je Person = bezahlt − eigener Anteil, in der Basiswährung der Reise (20.12.2026, aus 1a)
- **R6** Ausgleich mit möglichst wenigen Überweisungen (20.12.2026, aus 1a)
  - Exakt für übliche Gruppengrößen
  - Bei großen Gruppen eine Näherung, die immer vollständig ausgleicht
- **R7** Rückzahlungen sind Zahlungen, keine Ausgaben (20.12.2026, aus 1b)
  - Sie zählen in den Saldo
  - Sie zählen nicht in die Summe der Reiseausgaben
- **R8** Löschen entfernt den Inhalt, es bleibt nur eine leere Löschmarkierung (20.12.2026, aus 1a; geändert 25.12.2026, aus 10d)
  - Ohne Markierung brächte der nächste Abgleich das Gelöschte zurück
  - Bei Reisen gewinnt die Löschung immer, auch gegen eine spätere Änderung auf einem anderen Gerät
  - Ausgaben einer gelöschten Reise und Personen, die in keiner Reise mehr vorkommen, verschwinden ganz
  - Jeder Eintrag hat `id` (UUID), `createdAt`, `updatedAt`, `deviceId` und `deleted`
- **R9** Einfach vor vollständig (20.12.2026, aus 1b)
  - Eine Ausgabe ist in unter 10 Sekunden erfasst: Betrag, Beschreibung, Speichern
  - Vorbelegung: zuletzt genutzte Währung, zuletzt Zahlender, alle Personen, heute
  - Sechs Bildschirme: Reisen, Ausgaben, Ausgabe erfassen, Saldo, Auswertung, Einstellungen
    (Reisen seit 21.12.2026 aus 4b, Auswertung seit 21.12.2026 aus Stufe 5)
  - Große Schaltflächen, keine versteckten Gesten, verständliche Begriffe statt Fachsprache
  - Selten Gebrauchtes gehört in die Einstellungen
  - Oberfläche auf Deutsch, mobil zuerst
- **R10** Keine Funktion außerhalb dieses Plans (20.12.2026, aus 1b)
  - Neue Ideen erst nach Rückfrage, bis dahin unter „Offen“
  - Bewusst weggelassen: Konten, Belegfotos, Budgets, wiederkehrende Ausgaben
  - Kategorien und einfache Balken für die Auswertung gehören seit 21.12.2026 dazu (Stufe 5)
- **R11** Beliebig viele Reisen, Personen und Geräte (20.12.2026, aus 1c)
  - Reisen sind unbegrenzt und parallel möglich
  - Personen werden über Reisen hinweg wiederverwendet
  - Mitreisende ohne App sind nur Namen
- **R12** Echte Handys erst, wenn die Grundfunktionen drin sind (20.12.2026, aus 1c)
  - Bis Stufe 4 nur automatisch prüfen: Oberflächentests mit Handy-Maßen in Edge
- **R13** Keine Pakete (20.12.2026, aus 2a)
  - Am Firmenrechner wird nichts installiert
  - Alles, was die App braucht, ist selbst geschrieben oder steckt im Browser
- **R14** Das gemeinsame Konto ist ein Zahler, kein Teilnehmer (24.12.2026, aus 9a)
  - Es gehört mindestens zwei Personen der Reise; was es bezahlt, zählt für sie zu gleichen Teilen
  - Eine Buchung merkt sich ihre Inhaber; spätere Änderungen am Konto verschieben keine alten Salden
  - Gleichen die Inhaber sich untereinander vom Konto aus, ist ein Teil davon schon Geld des Empfängers; bei zwei Inhabern braucht es das Doppelte
- **R15** Versionsnummer X.Y.Z (25.12.2026, vom Nutzer, aus 10b)
  - X: grundlegende Änderung, oder alte und neue Version vertragen sich nicht mehr; Y und Z beginnen wieder bei 0
  - Y: sichtbar neu; Z beginnt wieder bei 0
  - Z: Fehler behoben oder intern geändert
  - Am Ende einer Änderung an der App fragt Claude, ob eine neue Version und das Bundle erstellt werden sollen (26.12.2026, vom Nutzer)
  - Jede Version bekommt einen Eintrag in „Was ist neu?“, ein Test prüft das (26.12.2026)
  - Hochgeladen wird nur mit neuer Nummer, sonst bemerken installierte Apps die Änderung nicht

## Stufen

### Stufe 1 – Analyse und Entwurf ✅ 20.12.2026
**Ziel:** Vor dem Bauen klären, was die App kann, wofür sie genutzt wird und wie sie aussieht.

- ✅ 1a Vergleichs-Apps ansehen → R1, R2, R3, R4, R5, R6, R8
  - Spliit, SplitPro, SplitSmart und Splitos auf Bedienung und Funktionen ansehen
  - Übernehmen und bewusst Weglassen festhalten
  - Kurs-API und GitHub-API auf Erreichbarkeit aus dem Browser prüfen
  - *Entschieden (20.12.2026):* Kursquelle Frankfurter, EZB bevorzugt, andere Zentralbanken über dieselbe Adresse als Ersatz.
    Grund: rund 200 Währungen ohne zweite Adresse in der CSP.
- ✅ 1b Bildschirme entwerfen → R7, R9, R10
  - Vier Bildschirme entwerfen
  - Erfassen-Bildschirm mit Live-Vorschau der Anteile
  - *Entschieden (20.12.2026):* Im Saldo-Bildschirm legt „Als bezahlt erfassen“ eine Zahlung an.
    Grund: sonst geht der Saldo nach dem Ausgleich nie auf null.
  - *Entschieden (20.12.2026):* Keine Kategorien. Grund: Es gibt keine Auswertung, die sie braucht.
  - *Entschieden (20.12.2026):* Vorerst nur gleichmäßige Aufteilung. Grund: einfach vor vollständig.
- ✅ 1c Nutzung klären → R11, R12
  - Fall 1: mehrere Geräte erfassen in derselben Reise, Abgleich auch ohne das andere Gerät
  - Fall 2: ein Gerät führt die Liste und schickt die Abrechnung per Mail oder WhatsApp an Mitreisende ohne App
  - *Entschieden (20.12.2026):* Entwickeln am Firmenrechner, Hochladen und Deployment vom Privatrechner per Git-Bundle.
    Grund: Vom Firmenrechner wird nie zu GitHub hochgeladen.
  - *Entschieden (20.12.2026):* Code-Repository öffentlich. Grund: Pages ist nur so kostenlos, der App-Code ist im Browser
    ohnehin lesbar, und Daten liegen nie im Code-Repository.
  - *Entschieden (20.12.2026):* Commits unter dem Namen RealFlaggschiff mit der anonymen GitHub-Adresse.
    Grund: Das Code-Repository ist öffentlich.

### Stufe 2 – Grundfunktionen in der Basiswährung ✅ 20.12.2026
**Ziel:** Eine Reise vollständig führen, abrechnen und die Abrechnung teilen, noch ohne Fremdwährung und Abgleich.

- ✅ 2a Projekt anlegen → R13
  - PWA-Hülle mit Manifest, Symbol und Service Worker anlegen
  - Typprüfung mit dem TypeScript aus VS Code einrichten
  - Testumgebung mit `node --test` und unsichtbarem Edge in Handy-Maßen einrichten
  - CSP als Meta-Tag setzen, vorerst nur eigene Herkunft
  - Befehle unter „Arbeiten am Projekt“ eintragen
  - Git-Repository anlegen
  - *Entschieden (20.12.2026):* Ohne Pakete statt Vite, React, Dexie, Vitest und Playwright.
    Grund: Ob am Firmenrechner Pakete installiert werden dürfen, ist unklar; für vier Bildschirme reicht der Browser.
- ✅ 2b Berechnung → R4, R5, R6, R7
  - Aufteilung mit Restcents berechnen
  - Saldo je Person berechnen
  - Ausgleich mit möglichst wenigen Überweisungen berechnen
  - Rundung, eine Person, alle Personen, gelöschte Ausgaben, Zahlungen und große Gruppen testen
- ✅ 2c Datenhaltung → R8
  - Personen, Reisen, Ausgaben und Zahlungen in IndexedDB ablegen
  - Gerätekennung beim ersten Start erzeugen
  - Dauerhaften Speicher beim Browser anfordern
- ✅ 2d Reisen und Personen
  - Reise anlegen, umbenennen und wechseln
  - Basiswährung je Reise wählen
  - Personen anlegen oder aus früheren Reisen übernehmen
  - Je Gerät und Reise optional festlegen, wer man selbst ist
- ✅ 2e Ausgaben
  - Erfassen-Bildschirm mit Vorbelegung und Live-Vorschau
  - Ausgaben bearbeiten und löschen
  - Ausgabenliste nach Tagen mit Gesamtsumme und eigenem Saldo
  - *Entschieden (20.12.2026):* Die Beschreibung ist freiwillig; ohne steht „Ohne Beschreibung“ in der Liste.
    Grund: Erfassen in unter 10 Sekunden.
  - *Entschieden (20.12.2026):* Zahler-Vorbelegung: zuletzt Zahlender, sonst „ich bin“, sonst die erste Person.
  - *Entschieden (20.12.2026):* Löschen ohne Dialog, aber mit zweitem Tippen auf „Wirklich löschen?“.
- ✅ 2f Saldo und Ausgleich
  - Saldo je Person anzeigen
  - Überweisungsvorschläge anzeigen
  - „Als bezahlt erfassen“ legt eine Zahlung an
  - *Entschieden (20.12.2026):* „Als bezahlt erfassen“ fragt mit einem zweiten Tippen nach; die Zahlung trägt das heutige Datum.
- ✅ 2g Abrechnung teilen
  - Abrechnung als Text erzeugen
  - Über den Teilen-Dialog des Handys an WhatsApp oder Mail geben
  - Hinweis zeigen, dass der Text unverschlüsselt das Gerät verlässt
  - Ohne Teilen-Dialog (z. B. am Rechner) kommt der Text in die Zwischenablage
  - *Entschieden (20.12.2026):* Beide Fassungen zur Wahl: „Kurz“ (Salden und Überweisungen, vorgewählt)
    und „Mit allen Ausgaben“ (zusätzlich jede Ausgabe und Zahlung).

### Stufe 3 – Mehrere Währungen ✅ 20.12.2026
**Ziel:** Ausgaben in jeder Währung erfassen, umgerechnet mit dem Kurs zum Ausgabedatum.

- ✅ 3a Währungen und Umrechnung → R1, R2
  - Nachkommastellen je Währung berücksichtigen
  - Umrechnung ohne Fließkomma umsetzen
  - Fremdwährung, Währung ohne Nachkommastellen und sehr große Beträge testen
  - *Festgelegt (20.12.2026):* Der Kurs sagt, was 1 Einheit der Basiswährung kostet („1 EUR = 36,608 THB“), wie bei der EZB.
  - *Festgelegt (20.12.2026):* Beim Eintippen eines Kurses ist ein einzelner Punkt ein Dezimalpunkt („36.608“), wie Banken ihn schreiben.
- ✅ 3b Kursabruf → R3
  - Kurs zum Ausgabedatum abrufen, EZB bevorzugt
  - Kurse lokal zwischenspeichern
  - Offline den letzten bekannten Kurs vorschlagen
  - Ohne bekannten Kurs nach dem Kurs fragen
  - Netzfehler, Zeitüberschreitung und kaputte Antworten verständlich melden
  - CSP um die Kurs-API erweitern
  - *Festgelegt (20.12.2026):* Kennt die EZB die Währung nicht, kommt der Mittelwert anderer Zentralbanken (Quelle „Frankfurter“).
  - *Festgelegt (20.12.2026):* Für ein Datum in der Zukunft gilt der Kurs von heute; ein Kurs von heute ohne Tageskurs der Quelle wird später neu geholt.
  - *Festgelegt (20.12.2026):* Kurse liegen im Zwischenspeicher der Geräte-Einstellungen; kaputte Einträge werden still verworfen und neu geholt.
- ✅ 3c Kurs in der Erfassung
  - Kurszeile mit Quelle und Datum anzeigen
  - Kurs von Hand überschreiben
  - Zuletzt genutzte Währung vorbelegen
  - Saldo und Abrechnung in der Basiswährung, Original bei der Ausgabe anzeigen
  - *Festgelegt (20.12.2026):* Quelle und Datum des Kurses werden nicht mit der Ausgabe gespeichert; beim Bearbeiten steht „mit der Ausgabe gespeichert“.
  - *Festgelegt (20.12.2026):* Zahlungen dürfen auch in Fremdwährung sein; die zuletzt genutzte Währung merken sich nur Ausgaben.

### Stufe 4 – Auf das Handy 🔄
**Ziel:** Die Grundfunktionen zum ersten Mal auf echten Handys prüfen.

- ✅ 4a Deployment auf GitHub Pages
  - Anleitung für den Privatrechner schreiben: Bundle übertragen, hochladen, Pages einrichten
  - Pfade und Service Worker auf die Pages-Adresse einstellen
  - Hochladen und Pages einschalten durch den Nutzer nach `ANLEITUNG-Hochladen.md`
  - *Entschieden (20.12.2026):* Ein Workflow mit den offiziellen Aktionen von GitHub liefert nur den Ordner `app` aus,
    nach grünen Tests ohne Oberfläche. Grund: `app` behält seinen Namen, nichts anderes wird ausgeliefert.
  - *Entschieden (20.12.2026):* Auf dem Privatrechner erledigt eine Batch-Datei das Hochladen, auch beim ersten Mal.
- ✅ 4b Reisenübersicht
  - Eigene Seite mit allen Reisen, die neueste oben
  - Je Reise Name, Zeitraum, Anzahl Personen, Gesamtausgaben und, wenn „Ich bin“ gesetzt ist, der eigene Saldo
  - Erreichbar über „‹ Reisen“ in der Ausgabenliste, Antippen öffnet die Reise, „+ Neue Reise“ auch dort
  - Die App startet weiter in der zuletzt genutzten Reise; die Reisenliste in den Einstellungen fällt weg
  - *Rückmeldung (21.12.2026):* aus dem ersten Klicktest im Browser
  - *Festgelegt (21.12.2026):* Die Auswahlliste zum Wechseln der Reise im Kopf der Ausgaben fällt weg; gewechselt wird nur über die Übersicht.
- ✅ 4c Uhrzeit bei Ausgaben
  - Feld „Uhrzeit“ neben dem Datum, vorbelegt mit jetzt, änderbar
  - Innerhalb eines Tages nach Uhrzeit sortieren, die neueste oben, Uhrzeit klein in der Liste
  - Alte Ausgaben ohne Uhrzeit bleiben in ihrer bisherigen Reihenfolge
  - *Rückmeldung (21.12.2026):* aus dem ersten Klicktest im Browser
  - *Festgelegt (21.12.2026):* Die Uhrzeit ist freiwillig; Einträge ohne Uhrzeit stehen am selben Tag unter denen mit Uhrzeit.
    „Als bezahlt erfassen“ trägt die aktuelle Uhrzeit ein.
- ✅ 4d Währungen je Reise
  - In den Einstellungen der Reise weitere Währungen neben der Basiswährung festlegen
  - Je Währung optional ein fester Kurs für die ganze Reise, sonst gilt der Tageskurs
  - Beim Erfassen sichtbare Auswahl „EUR ▾“ mit den Währungen der Reise und „Andere Währung …“, die zur Reise dazukommt
  - In der Liste die Fremdwährung groß, die Basiswährung klein darunter
  - Abgerechnet wird immer in der Basiswährung
  - *Rückmeldung (21.12.2026):* aus dem ersten Klicktest; Vorbild sind die Reisewährungen der alten App
  - *Festgelegt (21.12.2026):* Die Auswahl beim Erfassen zeigt oben „Währungen der Reise“, darunter „Weitere Währungen“;
    eine Buchung in einer weiteren Währung nimmt sie in die Reise auf.
  - *Festgelegt (21.12.2026):* Eine Währung lässt sich nur entfernen, solange keine Buchung sie nutzt (wie bei Personen).
  - *Festgelegt (21.12.2026):* Ein gespeicherter Kurs einer Ausgabe geht beim Bearbeiten dem festen Kurs vor (R3);
    ändert sich der feste Kurs, bleiben alte Ausgaben unverändert.
- ✅ 4e Saldo je Person nachvollziehen
  - Im Saldo jede Person antippbar, eigene Seite „Saldo von …“
  - Bezahlt, Verbraucht und Zahlungen je Eintrag mit Summen, unten die Rechnung bis zum Saldo
  - „Mit allen Ausgaben“ im geteilten Text mit derselben Gliederung je Person
  - *Rückmeldung (21.12.2026):* aus dem ersten Klicktest; Vorbild ist die Abrechnung der alten App
  - *Entschieden (21.12.2026):* Überweisungen nur in der Basiswährung, nicht zusätzlich in jeder Fremdwährung.
    Grund: Abgerechnet wird in der Basiswährung.
  - *Festgelegt (21.12.2026):* „Mit allen Ausgaben“ ersetzt die Listen „Ausgaben“ und „Zahlungen“ durch die Rechnung je Person;
    jede Ausgabe steht dort beim Zahler und bei allen, die sie verbraucht haben. Personen ohne Posten fallen weg.
  - *Festgelegt (21.12.2026):* Antippen eines Postens auf „Saldo von …“ öffnet die Buchung zum Bearbeiten.
- ✅ 4f Einfache Sicherung
  - In den Einstellungen „Sicherung speichern“: alle Reisen, Personen und Buchungen in einer Datei
  - Am Handy über den Teilen-Dialog, z. B. in „Dateien“ oder per Mail an sich selbst, am Rechner als Download
  - Vorher Hinweis, dass die Datei unverschlüsselt ist
  - „Sicherung einlesen“: Datei wählen, prüfen, Zusammenfassung zeigen, dann übernehmen
  - Beim Einlesen nach `id` zusammenführen, das neuere `updatedAt` gewinnt, nichts wird gelöscht
  - Geräte-Einstellungen wie „Ich bin“ und Kurse bleiben draußen
  - Kaputte oder fremde Dateien verständlich ablehnen
  - Leeres Gerät, gleiche Datei zweimal, ältere und neuere Stände sowie kaputte Dateien testen
  - *Entschieden (21.12.2026):* Vorerst unverschlüsselt, nur auf Knopfdruck und mit Hinweis; als Ausnahme in der
    Sicherheitsregel. Grund: Echte Daten sollen ab dem ersten Handytest gesichert sein, Verschlüsselung kommt erst in Stufe 8.
  - *Festgelegt (21.12.2026):* Einlesen auch beim ersten Start, damit ein neues Handy keine Reise anlegen muss.
  - *Festgelegt (21.12.2026):* Die Sicherung enthält auch gelöschte Einträge; eine neuere Löschung aus der Sicherung gilt wie beim Abgleich.
    Bei gleicher Zeit entscheidet die Gerätekennung.
  - *Festgelegt (21.12.2026):* Ist ein Eintrag ungültig, wird die ganze Datei abgelehnt; übernommen wird in einem Schritt, ganz oder gar nicht.
  - *Festgelegt (21.12.2026):* Vor dem Übernehmen wird der zusammengeführte Stand geprüft: Braucht eine Ausgabe eine Person, die der
    neueren Fassung der Reise fehlt, kommt sie dazu. Lässt sich eine Ausgabe nicht abrechnen oder haben beide Seiten Ausgaben
    in verschiedenen Basiswährungen, wird die Sicherung abgelehnt (aus dem Code-Review).
  - *Festgelegt (21.12.2026):* Geteilt wird nur, wo der Browser Dateien teilen kann (iPhone); sonst kommt die Datei als Download
    (Android und Rechner kennen JSON-Dateien im Teilen-Dialog nicht).
- ✅ 4g Installation und Test auf den Handys
  - iPhone über Safari „Zum Home-Bildschirm“ installieren
  - Android über Chrome „App installieren“
  - Offline-Start, Erfassen, Fremdwährung, Teilen und Sicherung prüfen
  - Rückmeldungen als neue Punkte aufnehmen
  - *Rückmeldung (23.12.2026):* Alles Wesentliche läuft auf beiden Handys; neun Anmerkungen stehen in 4h, 4i und 4j
- ✅ 4h Darstellungsfehler aus dem Handytest
  - Untere Leiste passt auch auf schmale Handys, nichts lässt sich seitlich scrollen, die Leiste bleibt sichtbar
  - Aufgeklappte Ausgaben in der Auswertung stehen mittig in ihrer Zeile
  - „Per Mail“ im Saldo öffnet eine neue Mail mit Betreff und Text samt Zeilenumbrüchen
  - *Rückmeldung (23.12.2026):* Android; seit „Auswertung“ war die Leiste rund 375 Pixel breit, viele Android-Handys haben 360
  - *Festgelegt (23.12.2026):* „Per Mail“ ist eine `mailto`-Adresse und nimmt die gewählte Fassung („Kurz“ oder „Mit allen Ausgaben“).
    Grund: Über den Teilen-Dialog verlor das Mailprogramm am Android die Umbrüche.
- ✅ 4i Restcents gerecht verteilen → R4
  - Restcent bekommt, wer bisher am wenigsten zu viel getragen hat, statt immer die ersten Personen
  - Salden, Rechnung je Person, Auswertung und Vorschau rechnen gleich
  - *Rückmeldung (23.12.2026):* Centbeträge wichen bei gleich beteiligten Personen um 2 Cent ab
  - *Festgelegt (23.12.2026):* Es zählt die Reihenfolge des Anlegens. Grund: So ändert eine neue Ausgabe die Anteile der bisherigen nicht,
    und alle Geräte rechnen gleich. Ändern oder Löschen kann die Restcents späterer Ausgaben verschieben.
  - *Festgelegt (23.12.2026):* Gemessen wird die Abweichung vom genauen Anteil, nicht die Zahl der Restcents.
    Grund: Wer später dazukommt, muss nichts nachholen.
- ✅ 4j Bedienung verbessern
  - „‹ Reisen“ auf allen Seiten einer Reise
  - Umschalter „Automatisch“, „Hell“, „Dunkel“ in den Einstellungen
  - Währungen suchen, nur noch heute gültige zur Auswahl
  - „Je Tag“ in der Auswertung ohne Scrollen, auch bei langen Reisen
  - *Entschieden (23.12.2026):* „‹ Reisen“ in einer Zeile mit dem Namen der Reise (Variante B); auf „Saldo von …“ steht dort „‹ Saldo“
  - *Entschieden (23.12.2026):* Die Währungssuche klappt unter dem Betrag auf (Variante B), genauso in „Neue Reise“ und den Einstellungen
  - *Entschieden (23.12.2026):* „Je Tag“ zeigt immer alle Tage, die Säulen werden schmaler (Variante A)
  - *Festgelegt (23.12.2026):* Zur Auswahl stehen 153 heute gültige Währungen aus einer festen Liste in `waehrungsliste.js`. Alte wie der Lew
    bleiben in vorhandenen Reisen gültig, lassen sich aber nicht neu wählen.
  - *Festgelegt (23.12.2026):* Gesucht wird in Land, Name und Kürzel; ohne Suchwort stehen die Währungen der Reise und vier häufige da.
  - *Festgelegt (24.12.2026):* Namen und Länder der Währungen stehen in der App und kommen nicht vom Browser.
    Grund: Chrome für Android kennt nur etwa die Hälfte, der Quetzal fehlte dort. Jedes Land findet seine heutige Währung.
  - *Festgelegt (23.12.2026):* Hell oder dunkel gilt je Gerät und liegt im `localStorage`, nicht in der Sicherung.
    Grund: Nur so steht die Farbe schon beim Start fest und nichts blitzt auf.
- ⬜ 4k Nachtest auf den Handys
  - Neu hochladen und nur 4h bis 4j prüfen

### Stufe 5 – Kategorien und Auswertung ✅ 21.12.2026
**Ziel:** Sehen, wofür wie viel ausgegeben wurde, ohne dass das Erfassen länger dauert.

- ✅ 5a Kategorien festlegen
  - Feste Liste mit kurzen Namen:
    - 🏨 Unterkunft
    - ✈️ Anreise
    - 🚕 Transport
    - ⛽ Auto
    - 🍽️ Restaurant
    - 🛒 Lebensmittel
    - 🍻 Getränke
    - 🎟️ Aktivitäten
    - 🥾 Ausrüstung
    - 🛍️ Shopping
    - 🏠 Haushalt
    - 🎁 Geschenke
    - 💊 Gesundheit
    - 💶 Gebühren
    - 📦 Sonstiges
  - Jede Ausgabe bekommt ein Feld für die Kategorie, gespeichert als feste Kennung, nicht als Anzeigename
  - Ältere Ausgaben ohne Kategorie zählen als „Sonstiges“
  - Zahlungen haben keine Kategorie
  - Jede Ausgabe merkt sich, ob die Kategorie automatisch oder selbst gewählt wurde (für 7c)
  - *Entschieden (21.12.2026):* Feste Liste, eigene Kategorien stehen als Idee unter „Offen“. Grund: einfach vor vollständig.
  - *Entschieden (21.12.2026):* Anreise (Flug, Bahn, Fernbus, Fähre) und Transport vor Ort getrennt.
    Grund: Die Anreise ist auf Reisen oft der größte Einzelposten.
  - *Festgelegt (21.12.2026):* Eine unbekannte Kennung (aus einer späteren Fassung der App) bleibt gültig und zählt als „Sonstiges“.
  - *Festgelegt (21.12.2026):* Eine ältere Ausgabe ohne Kategorie bekommt beim Bearbeiten eine automatische.
- ✅ 5b Kategorie automatisch wählen
  - Beim Tippen der Beschreibung wählt die App die Kategorie selbst
  - Wortliste je Kategorie, deutsch und mit gängigen englischen Wörtern, z. B. „Hütte“ → Unterkunft, „Skipass“ → Aktivitäten
  - Frühere Ausgaben gehen vor: Wurde eine Beschreibung schon einmal einer Kategorie zugeordnet, gilt diese
  - Unter „Wofür?“ steht die gewählte Kategorie mit dem Hinweis „automatisch“, ein Tippen öffnet alle Kategorien
  - Nach eigener Wahl überschreibt die App nichts mehr
  - Ohne Treffer bleibt „Sonstiges“
  - Alles auf dem Gerät, ohne Internet und ohne KI-Dienst; die CSP bleibt unverändert
  - Groß- und Kleinschreibung, Umlaute, Tippfehler am Wortende und mehrere Treffer testen
  - *Festgelegt (21.12.2026):* Bei mehreren Treffern zählt das erste Wort mit Treffer, in einem Wort das längste Suchwort
    (seit 10e zuerst das am Wortende; „Taxi zum Flughafen“ → Transport, „Seilbahn“ → Aktivitäten statt Anreise).
  - *Festgelegt (21.12.2026):* Suchwörter bis drei Buchstaben zählen nur als ganzes Wort; ab fünf Buchstaben darf der letzte
    Buchstabe fehlen oder falsch sein. Umlaute gelten in jeder Schreibweise („Hütte“, „Huette“, „Hutte“).
  - *Festgelegt (21.12.2026):* Frühere Ausgaben zählen nur, wenn die Kategorie selbst gewählt wurde, bei gleicher Beschreibung
    (Schreibweise egal), über alle Reisen; die zuletzt geänderte gewinnt.
- ✅ 5c Auswertung
  - Neuer Bereich „Auswertung“ in der unteren Leiste
  - Je Kategorie Summe, Anteil in Prozent und Balken, die teuerste oben
  - Antippen einer Kategorie zeigt ihre Ausgaben
  - Je Person der Verbrauch, aufgeteilt nach Kategorien
  - Je Tag die Ausgaben als Balken
  - Durchschnitt pro Tag und pro Person
  - Nur Ausgaben, keine Zahlungen, alles in der Basiswährung
  - Balken als einfache Flächen, ohne Bibliothek
  - *Entschieden (21.12.2026):* Eigener Bereich in der Leiste statt Tippen auf „Gesamt“. Grund: so findet man sie.
  - *Festgelegt (21.12.2026):* Die Prozente ergeben zusammen genau 100; nach dem Abrunden bekommen die größten Reste je einen Punkt.
  - *Festgelegt (21.12.2026):* Der Durchschnitt pro Tag zählt alle Tage von der ersten bis zur letzten Ausgabe, auch Tage ohne Ausgaben;
    der pro Person zählt alle Personen der Reise. Bei mehr als 400 Tagen (meist ein Tippfehler im Jahr) zeigen die Balken nur Tage mit Ausgaben.
  - *Entschieden (21.12.2026):* Aussehen wie im Bild: Kennzahlen oben, Kategorien mit Balken zum Aufklappen, je Person die drei größten
    Kategorien als Symbole, je Tag Säulen. Grund: 15 Kategorien lassen sich in Farben nicht auseinanderhalten.
  - *Festgelegt (21.12.2026):* „Je Tag“ erscheint erst ab zwei Tagen; ein Tippen auf eine aufgeklappte Ausgabe öffnet sie zum Bearbeiten.
- ✅ 5d Kategorien in Liste und geteiltem Text
  - Symbol der Kategorie vor der Beschreibung in der Ausgabenliste
  - „Mit allen Ausgaben“ bekommt einen Abschnitt „Nach Kategorien“ mit den Summen
  - *Rückmeldung (21.12.2026):* Kategorien und Auswertung kamen als Idee des Nutzers nach dem Klicktest
  - *Festgelegt (21.12.2026):* „Nach Kategorien“ steht nach dem Ausgleich und nennt auch den Anteil in Prozent, z. B. „🏨 Unterkunft: 186,00 € (96 %)“.
  - *Entschieden (21.12.2026):* Das Symbol steht als eigene Spalte links neben Beschreibung und Unterzeile (Variante B), Zahlungen bekommen „⇄“.
    Grund: Beide Zeilen stehen sauber untereinander.

### Stufe 6 – Reise abschließen, Rückgängig und Suche ✅ 21.12.2026
**Ziel:** Fertige Reisen erkennen, Versehen beim Löschen zurücknehmen und Ausgaben schnell finden.

- ✅ 6a Reise abschließen
  - In der Übersicht je Reise ein Status-Schild: „Läuft“, „Ausgeglichen“ (alle Salden auf 0) oder „Abgeschlossen“
  - „Reise abschließen“ im Saldo und in den Einstellungen der Reise, bei offenen Salden mit Rückfrage
  - Abgeschlossene Reisen lassen sich ansehen und teilen, aber nicht mehr ändern
  - „Wieder öffnen“ hebt den Abschluss auf
  - Der Abschluss gehört zur Reise und wird später mit abgeglichen
  - *Entschieden (21.12.2026):* Status-Schild statt Stempel (Variante B). Grund: zeigt auch „Ausgeglichen“.
  - *Festgelegt (21.12.2026):* „Ausgeglichen“ erst ab einer Ausgabe; eine leere Reise „läuft“.
  - *Festgelegt (21.12.2026):* Gespeichert wird der Zeitpunkt des Abschlusses (`abgeschlossen`); zweimal abschließen behält den ersten.
  - *Festgelegt (21.12.2026):* „Ich bin“ bleibt in abgeschlossenen Reisen änderbar (Einstellung des Geräts), Personen umbenennen
    über eine laufende Reise auch (eine Person gilt in allen Reisen).
  - *Festgelegt (21.12.2026):* In einer abgeschlossenen Reise oben eine Karte „Abgeschlossen am …“ mit „Wieder öffnen“
    (Ausgaben, Saldo, Einstellungen, Ausgabe ansehen); ohne „+ Ausgabe“, „Als bezahlt erfassen“, Speichern und Löschen.
  - *Festgelegt (21.12.2026):* Rückfrage bei offenen Salden wie bei „Als bezahlt erfassen“: zweites Tippen auf „Trotzdem abschließen?“.
- ✅ 6b Rückgängig nach dem Löschen
  - Nach dem Löschen einer Buchung einige Sekunden „Gelöscht · Rückgängig“ zeigen
  - Rückgängig hebt die Löschmarkierung auf (R8), die Buchung ist unverändert zurück
  - *Entschieden (21.12.2026):* Leiste unten über „+ Ausgabe“ (Variante A). Grund: dort ist der Daumen, die Liste springt nicht.
  - *Festgelegt (21.12.2026):* Die Leiste steht 6 Sekunden und verschwindet beim Wechsel der Ansicht.
  - *Festgelegt (21.12.2026):* Ist eine Person der Buchung inzwischen nicht mehr in der Reise oder die Reise abgeschlossen,
    kommt eine Meldung statt der Buchung.
- ✅ 6c Suche in der Ausgabenliste
  - Suchfeld in der Ausgabenliste der Reise
  - Sucht in Beschreibung, Betrag, Personen und Kategorie
  - Schreibweise und Umlaute egal, wie bei den Kategorien
  - Treffer nach Tagen wie in der Liste, mit Summe der Treffer
  - *Entschieden (21.12.2026):* Lupe im Kopf, Suchfeld erst nach Antippen (Variante B). Grund: gesucht wird selten.
  - *Festgelegt (21.12.2026):* Mehrere Wörter müssen alle passen; gesucht wird auch in Währung und umgerechnetem Betrag.
  - *Festgelegt (23.12.2026):* Ein Betrag mit Komma oder Punkt zählt als Ganzes, von vorne gelesen: „12,5“ findet 12,50, nicht 112,50.
    Nur Satzzeichen oder Emoji werden wörtlich gesucht (aus dem Code-Review).
  - *Festgelegt (21.12.2026):* Die Summe der Treffer zählt nur Ausgaben, keine Zahlungen (wie „Gesamt“).
  - *Festgelegt (21.12.2026):* Während der Suche weicht die Gesamt-Karte der Trefferzeile; die Suche bleibt beim Ansehen
    einer Ausgabe erhalten, bis „Fertig“ oder eine andere Reise.
  - *Festgelegt (21.12.2026):* Markiert wird, was wörtlich vorkommt; Treffer nur über Umlaute („kase“) sind nicht markiert.

### Stufe 7 – Import aus der alten App ✅
**Ziel:** Alte Reisen aus der XML-Datei der alten App übernehmen, nur lokal verarbeitet.

- ✅ 7a Format der alten App klären
  - Aufbau der XML-Datei an einer erfundenen Beispielreise des Nutzers festhalten
  - *Festgelegt (23.12.2026):* Aufbau, soweit im Beispiel zu sehen:
    - `Crewmember` mit `Name`: eine Person
    - `Currencies` mit `BasicCurrency`: die Basiswährung; darin je `Currency` ein freier `Name` und `EuroValue`,
      also Einheiten je Basiswährung wie unser Kurs (3a)
    - `Transaction`: `Crewmember` (bezahlt von), `Reason`, `Ammount` (so geschrieben, Dezimalpunkt), `Currency`, `Date`, `Type`
    - `Receiver` in einer `Transaction`: für wen; fehlt er, gilt sie für alle
    - `Date` steht englisch mit AM/PM da, z. B. „Jan 5, 2026 9:07:00 AM“; auf anderen Handys kann es anders aussehen
    - `Type` ist bei Ausgaben 0
    - Name der Reise, Kategorien und eindeutige Kennungen fehlen
  - *Festgelegt (23.12.2026):* Rückzahlungen kennt die alte App nicht, nur einen Überweisungsvorschlag am Ende (Auskunft des Nutzers).
    Eine Buchung mit anderem `Type` wird deshalb übersprungen und gemeldet.
- ✅ 7b Import-Assistent
  - Knopf „Aus alter App importieren …“ in den Einstellungen unter „Sicherung“
  - XML-Datei wählen und prüfen
  - Name der Reise aus dem Dateinamen vorschlagen
  - Währungen der alten App einmal zuordnen, z. B. „Dollar“ zu USD
  - Namen aus der Datei Personen zuordnen oder neu anlegen
  - Kategorie automatisch wie beim Erfassen
  - Immer als neue Reise importieren
  - Warnen, wenn dieselben Ausgaben schon in einer Reise stehen
  - Kaputte Buchungen überspringen und melden
  - Zusammenfassung mit Summe und Salden zeigen, dann importieren
  - Am Ende auf Wunsch die Reise gleich abschließen (6a)
  - Nur mit erfundenen Testdaten testen
  - *Entschieden (23.12.2026):* Nur die XML-Datei der alten App statt einer CSV-Datei mit freier Spaltenzuordnung.
    Grund: Sie enthält alles Nötige, und Spalten oder Zahlenformate muss niemand einstellen.
  - *Entschieden (23.12.2026):* Der Kurs aus der Datei wird fester Kurs der Reise. Grund: So bleiben die alten Abrechnungen gültig.
  - *Festgelegt (23.12.2026):* Die Summe kann um einzelne Cents von der alten App abweichen: Sie rundet erst die Summe,
    wir jede Ausgabe (R2).
  - *Festgelegt (23.12.2026):* Fehlen Personen, Basiswährung oder Ausgaben, wird die Datei abgelehnt; einzelne kaputte Buchungen werden
    übersprungen und mit Grund gemeldet. Zu lange Beschreibungen werden auf 100 Zeichen gekürzt.
  - *Festgelegt (23.12.2026):* Übliche Namen wie „Dollar“ oder „฿“ schlägt die App als Währung vor; passt mehreres („Krone“)
    oder nur ein Wortteil („Bar“ in Barbados), fragt sie.
  - *Festgelegt (23.12.2026):* Ist die Basiswährung nicht der Euro, werden die Kurse der Datei auf sie umgerechnet (12 gültige Stellen).
    Fehlt ihr Kurs in der Datei, werden Ausgaben in anderen Währungen übersprungen und gemeldet (aus dem Code-Review, R3).
  - *Entschieden (23.12.2026):* Alles auf einer Seite (Variante A) statt in drei Schritten; der Einstieg steht nur in den Einstellungen.
    Grund: Der Import wird später kaum noch gebraucht.
  - *Festgelegt (23.12.2026):* Nicht in eine bestehende Reise importieren. Grund: Eine Datei enthält immer eine ganze Reise.
  - *Festgelegt (23.12.2026):* „Danach gleich abschließen“ ist vorgewählt. Die gerade gewählte Reise bleibt gewählt, und die importierte
    steht in der Übersicht nach ihrem ersten Tag, nicht ganz oben.
  - *Festgelegt (23.12.2026):* Gleiche Ausgaben erkennt die App an Datum, Uhrzeit, Beschreibung und Betrag. Sie warnt, verhindert den Import aber nicht.
  - *Festgelegt (24.12.2026):* Seit dem Jahr 2000 abgeschaffte Währungen (D-Mark, Kuna, Litas …) stehen nur beim Import zur Wahl,
    hinter den heutigen. Passt ein Name zu einer heutigen und einer alten („Escudo“), fragt die App.
  - *Festgelegt (23.12.2026):* Sind zwei Namen dieselbe Währung mit verschiedenen Kursen,
    behält jede Ausgabe ihren Kurs, und für die Reise gilt der Tageskurs.
- ✅ 7c Reisen nachkategorisieren
  - Gleich beim Import: am Ende des Assistenten „Jetzt Kategorien prüfen“ oder „Später“
  - Später jederzeit: „Kategorien prüfen“ in der Auswertung jeder Reise, auch für Reisen von vor Stufe 5
  - Gezeigt werden Ausgaben ohne Kategorie und solche, deren Kategorie automatisch gewählt wurde
  - Je Ausgabe der Vorschlag aus 5b, ein Tippen bestätigt oder ändert ihn
  - Gleiche Beschreibungen gemeinsam ändern, z. B. alle „Tuk-Tuk“ auf Transport
  - Selbst gewählte Kategorien werden nie überschrieben
  - Fortschritt bleibt erhalten, wenn man zwischendurch aufhört
  - *Wunsch des Nutzers (21.12.2026):* alte Reisen gleich beim Import oder später nachkategorisieren
  - *Entschieden (23.12.2026):* Alles in einer Liste (Variante A) statt eine Ausgabe nach der anderen: nicht erkannte oben,
    ✓ bestätigt, Antippen ändert, „Rest stimmt so“ bestätigt alles Übrige. Grund: Meist stimmt die automatische Wahl schon.
  - *Entschieden (23.12.2026):* Kategorien lassen sich auch in abgeschlossenen Reisen prüfen (Ausnahme zu 6a).
    Grund: Der Import schließt Reisen meist gleich ab, und an Beträgen und Salden ändert sich nichts.
  - *Festgelegt (23.12.2026):* Geprüfte Zeilen bleiben bis zum Verlassen der Seite stehen, damit man sich korrigieren kann.
  - *Festgelegt (23.12.2026):* Ausgaben ohne Beschreibung stehen einzeln da, mit Datum.
  - *Festgelegt (23.12.2026):* Bestätigte Kategorien gelten als selbst gewählt und werden für dieselbe Beschreibung künftig vorgeschlagen (5b).

### Stufe 8 – Verschlüsselung und Abgleich 🔄
**Ziel:** Mehrere Geräte erfassen in derselben Reise, ohne gleichzeitig online sein zu müssen.

- 🔄 8a Verschlüsselung
  - Schlüssel mit PBKDF2-SHA-256 und mindestens 600.000 Runden ableiten, Salt aus der Metadatei
  - Mit AES-256-GCM und neuer zufälliger IV je Vorgang verschlüsseln
  - Schlüssel nicht exportierbar in IndexedDB ablegen, Passphrase nur einmal je Gerät eingeben
  - Dateiformat mit Versionsfeld festlegen
  - Auf dem iPhone prüfen, ob der Schlüssel erhalten bleibt und wie lange die Ableitung dauert
  - Hin und zurück, falsche Passphrase und beschädigte Datei testen
  - Offen: Die Prüfung auf dem iPhone, beim Nutzer
  - *Festgelegt (23.12.2026):* Die Metadatei enthält einen verschlüsselten Prüfwert. Grund: So fällt eine falsche Passphrase sofort auf,
    bevor ein Gerät Daten hochlädt, die sonst niemand lesen kann.
  - *Festgelegt (23.12.2026):* Metadateien mit weniger als 600.000 oder mehr als 10 Millionen Runden werden abgelehnt.
    Grund: Wer Zugriff auf das Daten-Repository hat, könnte sonst den Schutz schwächen oder das Handy blockieren.
  - *Festgelegt (23.12.2026):* Eine neue Passphrase braucht mindestens 12 Zeichen; Leerzeichen am Rand zählen nicht.
  - *Festgelegt (23.12.2026):* Jede Datei ist an ihren Zweck gebunden und lässt sich nicht gegen eine andere Art austauschen.
  - *Festgelegt (23.12.2026):* Der Schlüssel liegt in einer eigenen Datenbank, geordnet nach dem Salt.
    Grund: Die Reisen hängen nicht davon ab, und mehrere Schlüssel gehen auch, falls je Reise abgeglichen wird.
- 🔄 8b Abgleich über GitHub
  - Jedes Gerät schreibt nur seine eigene Datei
  - Metadatei mit Salt und Formatversion vom ersten Gerät anlegen
  - Alle Dateien laden, entschlüsseln und nach `id` zusammenführen
  - Neuestes `updatedAt` gewinnt, bei Gleichstand die `deviceId`
  - Löschmarkierungen beachten
  - Eigenen Stand über die Contents-API mit `sha` hochladen
  - Beim Start, kurz nach Änderungen und per Knopf abgleichen, offline warten
  - „Zuletzt synchronisiert“ und verständliche Fehlermeldungen anzeigen
  - Offen: Prüfung mit echtem GitHub, beim Nutzer
  - CSP um die GitHub-API erweitern
  - Zwei Geräte offline geändert, drei Geräte, Löschen gegen Bearbeiten und veraltetes `sha` testen
  - *Entschieden (23.12.2026):* Alle Reisen gemeinsam, mit einer Passphrase. Jedes verbundene Gerät sieht alle Reisen.
    Grund: einmal einrichten; getrennte Gruppen kommen vielleicht später (siehe „Ideen“).
  - *Entschieden (23.12.2026):* Automatisch über GitHub statt von Hand per Datei; die CSP erlaubt dafür zusätzlich `api.github.com`.
  - *Festgelegt (23.12.2026):* Jede Gerätedatei enthält alles, was das Gerät kennt. Grund: So kommt auch an, was ein Gerät
    nur von einem dritten weiß.
  - *Festgelegt (23.12.2026):* Ein öffentliches Repository wird beim Einrichten abgelehnt.
  - *Festgelegt (23.12.2026):* Hochgeladen wird 5 Sekunden nach der letzten Änderung und nur, wenn sich etwas geändert hat.
    Ohne Netz oder bei Störungen folgen neue Versuche nach 1, 2, 4 bis höchstens 30 Minuten.
  - *Festgelegt (23.12.2026):* Nach einem ungültigen Token versucht es die App in dieser Sitzung nicht von selbst weiter. Grund: GitHub sperrt sonst.
  - *Festgelegt (23.12.2026):* Eine Änderung ist immer neuer als die Fassung, die sie ersetzt, auch wenn die Uhr des Geräts nachgeht.
  - *Festgelegt (23.12.2026):* Neue Daten erscheinen von selbst, außer dabei ginge etwas verloren: Eingaben, Aufgeklapptes,
    offene Rückfragen und „Kategorien prüfen“ bleiben stehen (aus dem Code-Review).
  - *Festgelegt (23.12.2026):* Ändern zwei Geräte dieselbe Reise, bleiben Personen und Währungen beider Fassungen erhalten. Die Reise merkt
    sich dafür, was entfernt wurde (`entfernt`). Name, Basiswährung und Abschluss kommen aus der neueren Fassung (aus dem Code-Review).
  - *Festgelegt (23.12.2026):* Lässt sich eine Reise nicht übernehmen, bleibt nur sie außen vor, mit Hinweis; alle anderen gleichen weiter ab.
    Beim Einlesen einer Sicherung gilt weiter: ganz oder gar nicht (aus dem Code-Review).
  - *Festgelegt (23.12.2026):* Eine neue Reise von einem anderen Gerät wechselt die angezeigte Reise nicht (aus dem Code-Review).
  - *Festgelegt (23.12.2026):* Ändert sich die Basiswährung, während jemand eine Ausgabe eingibt, wird das Speichern abgelehnt (aus dem Code-Review).
- ✅ 8c Einrichtung in den Einstellungen
  - Token und Passphrase eingeben
  - Vor Ablauf des Tokens rechtzeitig warnen; laut Dokumentation kann die App das Ablaufdatum nicht abfragen, es muss mit eingegeben werden
  - Deutlich hinweisen: Passphrase vergessen heißt Daten auf GitHub verloren
  - Anleitung für Token und Daten-Repository schreiben
  - *Entschieden (23.12.2026):* Einrichtung in zwei Schritten (Variante B): erst der Zugang, dann die Passphrase.
    Grund: Nach dem Zugang weiß die App, ob eine Passphrase auszudenken oder einzugeben ist.
  - *Entschieden (23.12.2026):* Symbol neben der Lupe (Variante C). Der Text „Abgeglichen heute, 14:32“ kommt nur nach dem Antippen
    und verschwindet nach einigen Sekunden.
  - *Entschieden (23.12.2026):* Ein rotes „!“ erscheint nur, wenn der Nutzer etwas tun muss, auch zwei Wochen vor Ablauf des Tokens.
    Antippen zeigt den Grund und, wenn möglich, „Beheben“.
  - *Entschieden (23.12.2026):* Die Passphrase ist beim Eintippen sichtbar und lässt sich verbergen, statt sie zweimal einzugeben.
  - *Festgelegt (23.12.2026):* „Abgleich einrichten“ steht auch unter „Erste Reise anlegen“. Grund: Ein zweites Handy hat noch keine
    Reise und kommt sonst nicht in die Einstellungen.
  - *Festgelegt (23.12.2026):* Ist der Abgleich eingerichtet, aber noch keine Reise da, steht der Abschnitt „Abgleich“ aus den
    Einstellungen unter „Erste Reise anlegen“ (aus dem Code-Review).
  - *Festgelegt (23.12.2026):* „Token gültig bis“ darf leer bleiben. Grund: GitHub erlaubt Token ohne Ablauf.
  - *Festgelegt (23.12.2026):* Für ein neues Token ist die Passphrase nicht noch einmal nötig.

### Stufe 9 – Gemeinsames Konto ✅ 24.12.2026
**Ziel:** Ausgaben und Ausgleich auch vom gemeinsamen Konto einiger Mitreisender bezahlen, ohne dass die Rechnung falsch wird.

- ✅ 9a Rechnung und Daten → R14
  - Eine Buchung kann vom gemeinsamen Konto kommen und zählt dann für alle Inhaber zu gleichen Teilen
  - Zahlungen vom und an das Konto
  - Ausgleich über das Konto berechnen, dazu was unter den Inhabern offen bleibt
  - *Entschieden (24.12.2026):* Das Konto ist nur ein Zahler, nie ein Teilnehmer (Variante A). Grund: Als Teilnehmer bekäme es einen Anteil
    und verfälschte die Rechnung. Mehrere Zahler von Hand antippen wäre fehleranfällig.
  - *Entschieden (24.12.2026):* Es gibt das Konto nur, wenn alle Inhaber in der Reise angelegt sind.
- ✅ 9b Einrichten und Erfassen
  - In den Einstellungen der Reise die Inhaber wählen, danach „Ein“ und „Aus“
  - Beim Erfassen „Gemeinsames Konto“ unter „Bezahlt von“
  - *Entschieden (24.12.2026):* Auf jeder neuen Reise ist es aus. Die App merkt sich nur, wem es gehört.
    Grund: Sonst taucht es auch auf Reisen mit anderen auf, wo es niemand braucht.
- ✅ 9c Ausgleich
  - Im Saldo umschalten zwischen „Einzeln“ und „Gemeinsames Konto“, auch im geteilten Text
  - Was zwischen den Inhabern offen bleibt, steht als eigene Überweisung darunter
  - *Festgelegt (24.12.2026):* Voreingestellt ist „Einzeln“. Die Wahl gilt je Reise bis zum nächsten Start der App.
  - *Festgelegt (24.12.2026):* Bei genau zwei Inhabern lässt sich auch dieser Rest vom Konto bezahlen, mit dem doppelten Betrag (R14).
  - *Festgelegt (24.12.2026):* Haben zwei Geräte dieselbe Reise geändert, gilt beim Abgleich das zuletzt geänderte Konto, auch wenn die
    Reise danach woanders geändert wurde. Grund: Sonst machte ein Umbenennen den Wechsel der Inhaber rückgängig (aus dem Code-Review).
  - *Festgelegt (24.12.2026):* Gehört das zuletzt geänderte Konto auch jemandem, der inzwischen aus der Reise entfernt ist, bleibt das
    bisherige, außer Ausgaben bringen die Person zurück. Grund: Sonst verschwand das Konto auf beiden Geräten (aus dem Code-Review).
  - *Festgelegt (24.12.2026):* Ändert der Abgleich das Konto, während jemand eingibt oder eine Rückfrage offen ist, kommt beim Speichern
    eine Meldung. Grund: Sonst würde für andere gebucht als angezeigt (aus dem Code-Review).
  - Bekannte Grenze: Ein Handy mit einer App-Fassung vor dem 24.12.2026 rechnet den ganzen Betrag dem ersten Inhaber an, bis es
    aktualisiert ist

### Stufe 10 – Backup und Export 🔄
**Ziel:** Daten sichern und mitnehmen.

- ✅ 10a Backup und Export
  - Verschlüsseltes Backup im Format des Abgleichs speichern
  - Die einfache Sicherung aus 4f wird damit verschlüsselt
  - Backup wieder einlesen
  - CSV-Export unverschlüsselt mit Warnhinweis
  - *Entschieden (24.12.2026):* Sicherungen sind immer verschlüsselt, mit Abgleich ohne Eingabe mit dessen Passphrase, sonst mit einer
    eigenen. Alte unverschlüsselte lassen sich weiter einlesen.
  - *Entschieden (24.12.2026):* Der Export steht unten in der Auswertung (Variante B). Grund: Er betrifft nur die offene Reise.
  - *Festgelegt (24.12.2026):* Die Metadatei liegt in der Sicherung und beim Abgleich auch auf dem Gerät. Grund: So genügt auf einem
    neuen Handy die Passphrase, und das Speichern geht ohne Netz.
  - *Festgelegt (24.12.2026):* Wurde der Abgleich woanders mit einer neuen Passphrase eingerichtet, fragt das Speichern nach einer eigenen.
    Das gilt auch nach einem Neustart ohne Netz. Grund: Sonst gälte still die alte.
  - *Festgelegt (24.12.2026):* Lässt sich der gespeicherte Schlüssel nicht lesen, fragen Speichern und Einlesen nach einer Passphrase.
    Grund: Gerade dann müssen sich die Reisen noch sichern lassen (aus dem Code-Review).
  - *Festgelegt (24.12.2026):* Erlaubt der Browser das Teilen nach dem Verschlüsseln nicht mehr, kommt ein Knopf „Datei speichern“.
  - *Festgelegt (24.12.2026):* Die Tabelle ist für ein deutsches Excel (Semikolon, Komma, TT.MM.JJJJ) und enthält nur Ausgaben.
    Grund: Mit Zahlungen ergäbe die Summe der Spalte nicht die Ausgaben der Reise.
  - *Festgelegt (24.12.2026):* Texte, die wie eine Formel beginnen, bekommen einen Apostroph. Grund: Excel würde sie sonst ausführen.
- ✅ 10b Versionsnummer → R15
  - Ganz unten in den Einstellungen der App steht die Version mit Datum, dieselbe Nummer nennen das Bundle und die Batch-Datei
  - Hinweis oben in der App, sobald im Hintergrund eine neue Version geladen ist
  - *Festgelegt (25.12.2026):* Der Hinweis hat einen Knopf „Neu starten“. Grund: Eine App vom Home-Bildschirm lädt sonst erst neu, wenn
    man sie ganz schließt.
  - *Festgelegt (25.12.2026):* Die App sucht auch beim Zurückkehren nach einer neuen Version, nicht nur beim Start.
  - *Festgelegt (25.12.2026):* Die Nummer steht an zwei Stellen, ein Test vergleicht sie. Grund: Der Browser bemerkt eine neue Version
    nur sicher, wenn sich `sw.js` selbst ändert.
  - Bekannte Grenze: Beim Wechsel von einer Fassung vor 1.0.0 kommt noch kein Hinweis
- ✅ 10c Durchgängiges Design (Wunsch des Nutzers)
  - Fester Kopf auf jeder Seite; in einer Reise mit deren Namen, darunter die Überschrift der Seite
  - Leiste „Reisen“ und „Einstellungen“ in der Reisenübersicht
  - Einstellungen getrennt: was für alle Reisen gilt (Abgleich, Darstellung, Sicherung, Import, Version) und was zur Reise gehört
  - *Entschieden (25.12.2026):* Im Kopf steht nur der Pfeil „‹“ und daneben der Name (Variante B). Grund: mehr Platz für lange Namen.
    Ersetzt die Zeile „‹ Reisen“ aus 4j.
  - *Entschieden (25.12.2026):* Das Symbol zum Abgleichen steht im Kopf aller Seiten außer Formularen, die Lupe neben „Ausgaben“.
  - *Entschieden (25.12.2026):* In Formularen ersetzt der Pfeil „Abbrechen“.
  - *Festgelegt (25.12.2026):* Einstellungen der App, Abgleich und Import gehen auch ohne Reise. Die Seite „Erste Reise anlegen“
    behält ihre Knöpfe für Sicherung und Abgleich.
- ✅ 10d Reisen löschen (Wunsch des Nutzers) → R8
  - Papierkorb in der Reisenübersicht, eine oder mehrere Reisen antippen, Rückfrage mit den Folgen
  - Name, Ausgaben, Beträge und nicht mehr gebrauchte Personen werden wirklich entfernt, mit Abgleich auch auf den anderen Handys
  - Auch bei einzelnen Ausgaben ist der Inhalt sofort weg; „Rückgängig“ holt ihn aus dem Arbeitsspeicher
  - Beim Start räumt die App auf, was frühere Versionen nur ausgeblendet haben
  - *Entschieden (25.12.2026):* Papierkorb im Kopf der Reisenübersicht (Variante B). Grund: mehrere Testreisen in einem Durchgang.
  - *Festgelegt (25.12.2026):* Eine ältere Sicherung holt eine gelöschte Reise nicht zurück; das steht vor dem Übernehmen da.
  - *Festgelegt (25.12.2026):* Verschwindet die offene Reise durch den Abgleich, zeigt die App die Reisenübersicht mit einer Meldung.
  - *Festgelegt (26.12.2026):* Entfernt der Abgleich eine Person, die gerade für eine neue Reise gewählt ist, entsteht sie dort neu.
  - *Festgelegt (25.12.2026):* Sind Einträge im Speicher beschädigt, bleiben alle Personen. Grund: Sie könnten dazugehören.
  - Bekannte Grenzen: Alte Fassungen bei GitHub (verschlüsselt) und gespeicherte Sicherungen kann die App nicht löschen. Ein Handy
    mit einer Version vor 1.2.0 blendet die Reise nur aus, bis es aktualisiert ist.
- ✅ 10e Neue Kategorien und mehr Wörter (Wunsch des Nutzers, ergänzt 5a und 5b)
  - 🛡️ Verträge: Versicherungen, SIM-Karte, Handy, Strom, Internet und Abos
  - 🧸 Kinder: Windeln, Kindersitz, Babysitter, Spielzeug
  - Rund 300 neue Wörter für Reisen mit Rucksack, Mietauto und Kind, für Alltag, Feste und Wandern
  - Zwei Wörter nebeneinander zählen auch zusammen, z. B. „Strom laden“ → Auto
  - Kurze Wörter lassen sich auf das ganze Wort beschränken: „Reis“ trifft nicht „Reisekosten“
  - In einem zusammengesetzten Wort geht vor, was hinten steht: „Kinderhotel“ → Unterkunft
  - Allgemeine Wörter zählen nur, wenn sonst nichts passt: „Trinkgeld Taxi“ → Transport, „Trinkgeld“ → Restaurant
  - Das gilt auch in einem Wort: „Pizzaparty“ → Restaurant, „Skipassgebühr“ → Aktivitäten
  - „Kinder“ und „Baby“ sind allgemein: „Kinderteller Restaurant“ → Restaurant. Ausgaben nur für Kinder stehen einzeln in der Liste:
    „Kinderbett Hotel“ → Kinder
  - Bankgebühren und Abgaben bleiben Gebühren: „Kreditkartengebühr Hotel“ → Gebühren, aber „Stornogebühr Hotel“ → Unterkunft
  - „über“ fällt vor dem Vergleichen weg, sonst wäre es der Fahrdienst Uber
  - *Entschieden (26.12.2026):* Unterhaltung und Feste gehören zu „Aktivitäten“. Grund: Eine eigene Kategorie wäre doppelt.
  - *Entschieden (26.12.2026):* „Kinder“ ist eine eigene Kategorie. Zoo bleibt bei „Aktivitäten“, der Kinderarzt bei „Gesundheit“.
  - *Entschieden (26.12.2026):* „Essen gehen“ heißt „Restaurant“. Grund: ein Wort wie die anderen; Café, Imbiss und Hütte gehören weiter dazu.
  - *Festgelegt (26.12.2026):* Schon erfasste Ausgaben behalten ihre Kategorie.
  - Bekannte Grenze: Eine ältere Version der App zeigt die beiden neuen Kategorien als „Sonstiges“
- ✅ 10f Versionshistorie (Wunsch des Nutzers) → R15
  - Letzte Zeile in den Einstellungen der App: „Was ist neu?“ mit der Version, dahinter eine Seite mit allen Versionen
  - Je Version Nummer, Tag und Änderungen in einfachen Worten; die installierte ist markiert
  - *Entschieden (26.12.2026):* Eigene Seite statt Aufklappen (Variante A). Grund: Die Einstellungen bleiben kurz.
  - *Festgelegt (26.12.2026):* Die Liste beginnt bei 1.0.0. Grund: Davor gab es keine Nummern.
- ✅ 10g Suche nach einer neuen Version (Wunsch des Nutzers) → R15
  - „Was ist neu?“ sucht beim Öffnen selbst und sagt oben, ob es eine neuere Version gibt; „Erneut“ sucht noch einmal
  - Solange die Seite offen ist, sucht sie auch beim Zurückkehren in die App und wenn eine neue Version im Hintergrund geladen wurde
  - Neu starten geht über den Hinweis aus 10b
  - *Entschieden (26.12.2026):* Suche von selbst statt Knopf (Variante B). Grund: Die Antwort steht ohne Antippen da.
  - *Festgelegt (26.12.2026):* „Ist da“ steht erst da, wenn die neue Version ganz geladen ist. Bricht das Laden ab oder dauert die
    Suche länger als 30 Sekunden, steht dort „Keine Verbindung“.
  - Bekannte Grenze: Ändert sich die App, ohne dass die Nummer steigt, findet die Suche nichts
- ✅ 10h Ausgaben ohne Betrag (Wunsch des Nutzers)
  - Eine Ausgabe mit 0 € ist ein Platzhalter, bis der Betrag bekannt ist; der Import aus der alten App übernimmt sie auch
  - Orange „Betrag fehlt“ an der Ausgabe und oben „Bei 2 Ausgaben fehlt noch der Betrag.“, auch im Saldo und in der geteilten Abrechnung
  - *Entschieden (27.12.2026):* Hinweis oben und Schild an der Ausgabe (Variante C). Grund: Weiter unten in der Liste übersieht man ein Schild allein.
  - *Festgelegt (27.12.2026):* Ein leeres Feld bleibt ein Fehler, eine Zahlung über 0 € auch. Beträge, die erst beim Runden 0 werden,
    sind keine Platzhalter und werden wie bisher abgelehnt.
  - *Festgelegt (27.12.2026):* Fehlt ein Betrag, ist die Reise nie „Ausgeglichen“, und „Reise abschließen“ fragt nach.
  - Bekannte Grenze: Handys bis Version 1.3.0 halten eine Reise mit so einer Ausgabe für beschädigt und gleichen sie nicht ab,
    bis sie aktualisiert sind. Daten gehen dabei nicht verloren.
- ✅ 10i Einstellungen der Reise neu geordnet (Wunsch des Nutzers)
  - Oben eine Karte mit dem Status; „Reise abschließen“ und „Wieder öffnen“ stehen darin an derselben Stelle
  - Darunter „Name der Reise“ und „Ich bin“ direkt zum Ändern, die Überschrift steht über dem Feld
  - Danach drei Zeilen mit den aktuellen Werten: Personen, Gemeinsames Konto, Währungen. Jede öffnet eine eigene Seite
  - Auf der Seite „Währungen“ steht die Basiswährung vor den weiteren Währungen
  - *Entschieden (27.12.2026):* Kurze Seite statt einer langen. Grund: Alles steht auf einen Blick da, fast ohne Scrollen.
  - *Entschieden (27.12.2026):* Eine eigene Seite gibt es nur, wo mehr als ein Feld dahinter steckt.
  - *Entschieden (27.12.2026):* Keine selbst angelegten Währungen. Grund: Die Liste und der frei wählbare Kurs reichen.
  - *Festgelegt (27.12.2026):* In einer abgeschlossenen Reise lassen sich die Seiten weiter ansehen; änderbar bleibt nur „Ich bin“,
    weil es zum Handy gehört. Im Saldo bleibt „Reise abschließen“ nach den Überweisungen.
- ⬜ 10j Feinschliff
  - Offene Rückmeldungen aus den Handytests umsetzen

### Stufe 11 – Sicherheitsprüfung ✅
**Ziel:** Nachweisen, dass die App nur das tut, was sie soll.

- ✅ 11a Netzwerk und CSP prüfen (26.12.2026)
  - Alle Netzwerkzugriffe auflisten und mit den Sicherheitsregeln vergleichen
  - CSP gegen die tatsächlichen Zugriffe prüfen
  - Ergebnis: In allen 116 Oberflächentests ging jede Anfrage der Seite an die eigene Adresse, `api.github.com` oder `api.frankfurter.dev`
  - Ergebnis: An die Kurs-API gehen nur zwei Währungscodes und das Datum; an GitHub gehen Reisedaten nur verschlüsselt
  - Ergebnis: Edge sperrt fremde Ziele bei allen geprüften Arten: Abrufe, Bilder, Skripte, Stile, Rahmen, Formulare, eingefügte Skripte und `eval`
  - Grenze: Eine CSP verhindert nicht, dass die Seite selbst zu einer fremden Adresse wechselt (Verweis, `location.href`). Die App enthält
    keinen solchen Verweis außer „Per Mail“; ein neuer wäre eigens zu prüfen
  - Grenze: Der Service Worker hat keine eigene CSP, weil GitHub Pages keine Kopfzeilen zulässt; er lädt laut Code nur eigene Dateien
  - Grenze: „Per Mail“ und „Teilen“ geben die Abrechnung an eine andere App weiter, nur auf Knopfdruck
- ✅ 11b Abhängigkeiten prüfen → R13 (24.12.2026, auf Wunsch des Nutzers vor 11a)
  - Prüfen, dass keine Pakete und keine fremden Dateien dazugekommen sind
  - Ergebnis: Keine Pakete, auch nie im Git-Verlauf; alle Importe der App zeigen auf eigene Dateien, und jede davon wird gebraucht
  - Ergebnis: Keine fremden Skripte, Schriften, Stile oder Bilder; die Symbole lassen sich aus `symbol.svg` bytegleich neu erzeugen
  - Fremder Code läuft nur außerhalb der App: das TypeScript aus VS Code bei der Typprüfung und die offiziellen Aktionen von GitHub
    beim Veröffentlichen

## Offen
### Fragen
- Keine
### Ideen und Weiterentwicklungen
- App-Sperre: freiwillige PIN als Sichtschutz, die Daten auf dem Handy verschlüsselt sie nicht (24.12.2026, vom Nutzer aus Stufe 10 zurückgestellt)
  - PIN mit 4 Ziffern; gefragt wird beim Öffnen und nach mehr als 1 Minute im Hintergrund, angefangene Eingaben bleiben erhalten
  - Empfohlen: eigener Ziffernblock, der nach der vierten Ziffer von selbst öffnet, statt Textfeld mit der Tastatur des Handys
  - Nach 5 falschen Versuchen 30 Sekunden warten
  - PIN vergessen: mit Abgleich hilft dessen Passphrase, ohne Abgleich nur App-Daten löschen und Sicherung einlesen; Hinweis beim Einschalten
- Abgleich auf einem Gerät wieder ausschalten und das Token dort löschen; bisher geht das nur über GitHub (23.12.2026, von Claude)
- Mehrere getrennte Gruppen von Reisen abgleichen, jede mit eigener Passphrase; Mitreisende sehen nur ihre Gruppe (23.12.2026, vom Nutzer)
- Aufteilung nach Anteilen, zum Beispiel ein Paar zählt doppelt (20.12.2026, von Claude)
- Eigene Kategorien neben der festen Liste, z. B. „Tauchen“ (21.12.2026, vom Nutzer angeregt)
- Fremde Listen als CSV importieren, mit Zuordnung der Spalten (23.12.2026, aus Stufe 7 zurückgestellt, bis es eine solche Liste gibt)
- Budget je Kategorie (21.12.2026, von Claude)
- Beträge je Person statt gleich aufteilen, z. B. jeder zahlt sein eigenes Essen (21.12.2026, von Claude, später)
- Gemeinsame Kasse: alle zahlen in einen Topf, Ausgaben werden daraus bezahlt (21.12.2026, von Claude)
- Neues Gerät per QR-Code einrichten, ohne die Passphrase zu übertragen (20.12.2026, von Claude)
### Risiken und Grenzen
- Haben zwei Geräte für dieselbe Reise verschiedene Basiswährungen und schon Ausgaben, übernehmen sie nichts voneinander, bis die Währung wieder gleich ist; ein Hinweis nennt die Reise
- Ist die Passphrase einer Sicherung vergessen, lässt sie sich nie mehr öffnen
- Wer auf dem iPhone das Symbol der App löscht, löscht alle lokalen Daten; schützen kann nur Abgleich oder Backup
- Dass Home-Bildschirm-Apps von der 7-Tage-Löschregel von Safari ausgenommen sind, dokumentiert Apple nicht eindeutig
- Gehen die Uhren zweier Geräte auseinander, gewinnt bei gleichzeitiger Bearbeitung derselben Ausgabe die spätere Uhr
- Das Token mit Schreibrecht liegt auf allen Geräten; wer es hat, kann Dateien im Daten-Repository löschen
- GitHub Pages setzt keine eigenen HTTP-Header; die CSP steht als Meta-Tag und kann `frame-ancestors` nicht
- Die Kurs-API ist ein freier Dienst ohne Zusage; fällt sie aus, bleibt der Kurs von Hand
- Getestet wird vor Stufe 4 nur mit Edge; Eigenheiten von Safari zeigen sich erst auf dem iPhone
- Die Typprüfung hängt am TypeScript aus VS Code; fehlt VS Code, fällt sie aus
