# Reisekasse – Inspiration und Bildschirmentwurf

Stand: 20.12.2026. Ideen und Abläufe übernehmen, keinen Code kopieren.

## Vergleichs-Apps

### Spliit (MIT, Web)
- Ohne Konto, die Gruppe wird per Link geteilt
- „Wer bin ich?“ beim Öffnen einer Gruppe
- Schnellauswahl „alle/keiner“ bei den Teilnehmern
- Aufteilung gleich, nach Anteilen, Prozent oder Betrag
- Schwäche: läuft nur über einen eigenen Server mit Datenbank
- Schwäche: Offline-Betrieb und Mehrwährung sind nicht dokumentiert

### SplitPro (MIT, Web)
- Beträge als Ganzzahlen, Restcents werden deterministisch verteilt
- Kurse von Frankfurter, im Zwischenspeicher gehalten
- Salden lassen sich in eine Zielwährung umrechnen
- Verlauf aller Änderungen und Löschungen
- Schwäche: Login per Mail, Google oder OIDC
- Schwäche: hoher Betriebsaufwand

### SplitSmart (Apache 2.0, Android, offline)
- Live-Vorschau jedes Anteils schon beim Erfassen
- Rundung nach dem Verfahren der größten Reste, Summe stimmt immer
- Ausgleich exakt gesucht, ab 15 Personen nur noch näherungsweise
- Salden umschaltbar zwischen „vereinfacht“ und „roh“
- Schwäche: Kurse nur von Hand
- Schwäche: Fehlt ein Kurs, rechnet die App still mit 1:1
- Schwäche: kein Abgleich zwischen Geräten, nur Backup-Datei

### Splitos (iPhone, nicht Open Source)
- Einladung per QR-Code oder Link
- „Ein Platz = ein Paar“ als Aufteilungsart
- Ausgleich mit möglichst wenigen Überweisungen
- Verlauf je Ausgabe
- Schwäche: Werbung und Tracking laut App-Store-Angaben
- Schwäche: Kurse nur online
- Schwäche: Export nur als PDF

## Übernehmen
- Live-Vorschau der Anteile im Erfassen-Bildschirm, in einer Zeile
- „alle“ und „keiner“ bei „Für wen“
- Kurszeile mit Quelle und Datum, darunter „Kurs ändern“
- Fehlender Kurs wird erfragt, nie still 1:1 gerechnet
- Ausgleich mit möglichst wenigen Überweisungen
- Restcents deterministisch, Summe stimmt immer
- Je Gerät und Reise optional „Ich bin …“ für den eigenen Saldo
- „Als bezahlt erfassen“ direkt beim Überweisungsvorschlag

## Bewusst weglassen
- Konten und Anmeldung
- Belegfotos
- Budgets
- Wiederkehrende Ausgaben
- Diagramme
- Kategorien
- KI-Funktionen
- Verlauf aller Änderungen
- Aufteilung nach Prozent, Anteilen oder Beträgen (als Idee unter „Offen“ im Plan)

## Bildschirme

### 1 Ausgaben (Startbildschirm)
- Kopf: Name der Reise zum Wechseln, „zuletzt synchronisiert“
- Kasten: Gesamtsumme und eigener Saldo
- Liste nach Tagen: Beschreibung, wer für wen, Betrag in Basiswährung, Original darunter
- Große Schaltfläche „+ Ausgabe“
- Leiste unten: Ausgaben, Saldo, Einstellungen

### 2 Ausgabe erfassen
- Betrag groß oben, daneben die Währung (zuletzt genutzte vorbelegt)
- Kurszeile mit umgerechnetem Betrag, Quelle, Datum und „Kurs ändern“
- Feld „Wofür?“
- „Bezahlt von“ als Knöpfe, zuletzt Zahlender vorbelegt
- „Für wen“ als Knöpfe, alle vorbelegt, mit „alle“ und „keiner“
- Live-Vorschau: „Je Person 21,07 € (Anna 21,08 €)“
- Datum, heute vorbelegt
- Große Schaltfläche „Speichern“

### 3 Saldo und Ausgleich
- Saldo je Person, Plus grün, Minus rot
- Überweisungsvorschläge „Carla → Anna 84,20 €“
- Je Vorschlag „Als bezahlt erfassen“
- „Abrechnung teilen“ für WhatsApp oder Mail

### 4 Einstellungen
- Reise: Name, Basiswährung, Personen, neue Reise
- Abgleich: jetzt synchronisieren, Einrichtung, Ablauf des Tokens
- Daten: CSV importieren, Backup und Export
- App-Sperre
