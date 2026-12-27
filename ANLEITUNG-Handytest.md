# Installieren und Testen auf den Handys

Voraussetzung: Die App ist online (`ANLEITUNG-Hochladen.md`), Adresse **https://realflaggschiff.github.io/reisekasse-app/**.

Nur erfundene Testdaten eintragen, z. B. Reise „Testreise“ mit Anna, Ben, Carla. Was auffällt, mit Gerät,
Schritt und am besten einem Bildschirmfoto notieren und auf den Firmenrechner mitnehmen.

## Installieren

**iPhone (Safari):**
1. Adresse in **Safari** öffnen (nicht in Chrome oder einer anderen App).
2. Teilen-Symbol → **Zum Home-Bildschirm** → **Hinzufügen**.
3. Ab jetzt nur noch über das Symbol öffnen. Die Daten im Symbol und in Safari sind getrennt.

**Android (Chrome):**
1. Adresse in **Chrome** öffnen.
2. Menü (⋮) → **App installieren** (oder **Zum Startbildschirm hinzufügen**) → **Installieren**.
3. Ab jetzt über das Symbol öffnen.

Achtung iPhone: Wer das Symbol löscht, löscht alle Daten der App.

## Nachtest vom 23.12.2026

Nur das prüfen, was sich nach dem ersten Test geändert hat. Die App nicht neu installieren, sonst sind die Daten weg:
nach dem Hochladen mit Internet öffnen, ganz schließen und noch einmal öffnen. Die neue Fassung ist da, wenn in der Reisenübersicht unter „Einstellungen“ ganz unten dieselbe Version steht, die das Hochladen genannt hat (mindestens 1.4.0).
„App-Einstellungen“ heißt hier: Reisenübersicht → „Einstellungen“.

Auf beiden Handys:

- [ ] Nichts lässt sich seitlich schieben, die Leiste mit „Ausgaben“, „Saldo“ usw. bleibt beim Scrollen stehen.
- [ ] Saldo → „Per Mail“: Die Mail hat einen Betreff, und jede Zeile steht für sich. Einmal „Kurz“, einmal „Mit allen Ausgaben“.
- [ ] Mehrere krumme Beträge für dieselben Personen: Die Anteile weichen höchstens 1 Cent voneinander ab.
- [ ] Ausgaben, Saldo, Auswertung und Einstellungen: Oben stehen „‹“ und der Name der Reise und bleiben beim Scrollen stehen,
      auch auf dem iPhone mit Kamera-Ausschnitt.
- [ ] Reisenübersicht: unten „Reisen“ und „Einstellungen“.
- [ ] Reise → Einstellungen: Name der Reise und „Ich bin“ lassen sich direkt ändern. Jede Zeile öffnet ihre Seite, der Pfeil führt zurück. „Reise abschließen“ und danach „Wieder öffnen“
      stehen oben an derselben Stelle.
- [ ] Einstellungen → „Was ist neu?“ zeigt alle Versionen, die neueste ist als „installiert“ markiert, der Pfeil führt zurück.
- [ ] „Was ist neu?“ mit Internet: Oben steht nach kurzer Zeit „Du hast die neueste Version“. Im Flugmodus nach „Erneut“: „Keine Verbindung“.
- [ ] Neue Ausgabe: „Windeln“ wählt Kinder, „SIM-Karte“ wählt Verträge. In der Auswahl sind alle Symbole farbig und die letzte Kategorie ist erreichbar.
- [ ] Erst wenn beide Handys 1.4.0 zeigen: Neue Ausgabe mit 0 €. In der Liste steht orange „Betrag fehlt“, oben und im Saldo der Hinweis.
      Ausgabe antippen, Betrag antippen und eintippen: Die 0,00 verschwindet von selbst, nach dem Speichern sind die Hinweise weg.
- [ ] Neue Ausgabe → „EUR ▾“: Suchfeld mit Tastatur klappt auf, „Thailand“ findet THB, Antippen übernimmt.
- [ ] Android: Neue Ausgabe → „EUR ▾“: „Guatemala“ und „Quetzal“ finden GTQ.
- [ ] App-Einstellungen → Darstellung: Hell, Dunkel und Automatisch wirken sofort und bleiben nach dem Neustart.
- [ ] Auswertung: aufgeklappte Ausgaben stehen mittig, „Je Tag“ passt ohne Scrollen.
- [ ] Android: Die Reise, deren Währung gefehlt hat, lässt sich jetzt importieren.
- [ ] App-Einstellungen → „Aus alter App importieren …“: Die XML-Datei lässt sich auswählen, Summe und Salden stimmen mit der alten App überein
  (höchstens wenige Cent Unterschied).
- [ ] Auswertung → „… prüfen ›“: ✓ und die Kategorien lassen sich gut treffen, nach „Rest stimmt so“ und „Fertig“ ist der Link weg.

## Abgleich (Stufe 8)

Nur mit erfundenen Daten, eingerichtet nach `ANLEITUNG-Abgleich.md`.

- [ ] Einrichten auf dem ersten Handy: Alle Felder lassen sich gut ausfüllen, das Token lässt sich einfügen.
- [ ] iPhone: Wie lange dauert es nach „Abgleich einschalten“? Ungefähre Sekunden notieren.
- [ ] Einrichten auf dem zweiten Handy: Eine falsche Passphrase wird gemeldet, mit der richtigen erscheinen die Reisen.
- [ ] Ausgabe auf Handy A erfassen, etwa 10 Sekunden warten, Handy B öffnen: Sie ist da.
- [ ] Beide Handys im Flugmodus, auf jedem eine Ausgabe erfassen, Flugmodus aus: Nach kurzer Zeit haben beide alles.
- [ ] Ausgabe auf A löschen: Auf B verschwindet sie.
- [ ] Eine Testreise auf A löschen (Reisenübersicht, Papierkorb oben): Auf B verschwindet sie nach dem Abgleichen auch.
- [ ] Dieselbe Reise auf beiden ändern: Beide im Flugmodus, auf A eine Person hinzufügen, auf B die Reise umbenennen, Flugmodus aus.
  Danach haben beide den neuen Namen und die neue Person.
- [ ] Neue Reise auf A anlegen: B zeigt weiter seine bisherige Reise, die neue steht unter „‹ Reisen“.
- [ ] Auf B eine Ausgabe halb eintippen, auf A eine andere speichern, etwa 10 Sekunden warten, B kurz sperren und entsperren:
  Die Eingabe auf B ist noch da, und nach dem Speichern stehen beide Ausgaben in der Liste.
- [ ] ↻ neben der Lupe ist als Symbol gut zu erkennen; Antippen zeigt „✓ Abgeglichen heute, …“, nach ein paar Sekunden ist der Text weg.
- [ ] iPhone: App ganz schließen und am nächsten Tag öffnen: Der Abgleich läuft ohne neue Eingabe der Passphrase.
- [ ] iPhone: Dasselbe nach mehr als einer Woche ohne Benutzung.

## Gemeinsames Konto (Stufe 9)

Nur mit erfundenen Daten. Vorher auf beiden Handys die neue Fassung laden, sonst zeigt das alte falsche Salden.

- [ ] Reise mit drei Personen, Einstellungen → „Gemeinsames Konto“: zwei Personen antippen, „Einschalten“.
- [ ] Neue Ausgabe über 90 € für alle drei, „Bezahlt von“ → „Gemeinsames Konto“: Die beiden Inhaber haben je +15 €, die dritte Person −30 €.
- [ ] Saldo → „Gemeinsames Konto“: Die Überweisung geht an das Konto oder kommt von ihm, „Als bezahlt erfassen“ gleicht aus.
- [ ] Neue Reise mit denselben Personen: Das Konto ist aus und steht nicht beim Erfassen, die Inhaber sind schon eingetragen.
- [ ] Nach dem Abgleich zeigt das andere Handy dieselben Salden.

## Sicherung und Export (Stufe 10)

Erst auf beiden Handys die neue Fassung öffnen: Eine ältere kann verschlüsselte Sicherungen nicht lesen.

- [ ] Ohne Abgleich: App-Einstellungen → Sicherung → „Speichern“ fragt nach einer Passphrase, danach lässt sich die Datei speichern.
  Steht dort „Die Sicherung ist verschlüsselt.“, einmal auf „Datei speichern“ tippen.
- [ ] Mit Abgleich: „Speichern“ geht ohne Passphrase.
- [ ] Auf dem anderen Handy „Einlesen …“: Mit falscher Passphrase kommt eine Meldung, mit der richtigen die Übersicht der Reisen.
  Gleichen beide Handys ab, öffnet sich die Datei ohne Passphrase.
- [ ] Eine alte, unverschlüsselte Sicherung lässt sich noch einlesen.
- [ ] Auswertung, ganz unten: „Tabelle speichern“ und die Datei am Rechner in Excel öffnen. Umlaute stimmen, jede Angabe steht in
  einer eigenen Spalte, und mit den Beträgen lässt sich rechnen.

## Prüfliste

Jeden Punkt auf beiden Handys abhaken.

- [ ] Die App startet über das Symbol ohne Adressleiste, mit grünem Symbol und dem Namen „Reisekasse“.
- [ ] Erste Reise anlegen: Name, Basiswährung EUR, drei Personen.
- [ ] Ausgabe in EUR: Betrag tippen geht ohne Umweg (Zahlentastatur mit Komma), Beschreibung, Speichern.
- [ ] Vorschau „Je Person …“ stimmt, Liste zeigt „Heute“ und die Uhrzeit, Gesamtsumme stimmt.
- [ ] Uhrzeit ändern über den Zeitwähler des Handys; die Ausgabe rückt am selben Tag an die richtige Stelle.
- [ ] Ausgabe in Fremdwährung (z. B. THB) über „EUR ▾“: Kurszeile „1 EUR = … THB · EZB, …“ erscheint, umgerechneter Betrag stimmt ungefähr.
- [ ] In der Liste steht der Betrag in THB groß, der in EUR klein darunter.
- [ ] Einstellungen → Währungen: THB steht dort; festen Kurs eintragen, danach zeigt das Erfassen „fester Kurs der Reise“.
- [ ] „Kurs ändern“: eigener Kurs wird übernommen.
- [ ] Datum einer Ausgabe ändern über den Datumswähler des Handys.
- [ ] Ausgabe bearbeiten und löschen (zweimal tippen); unten erscheint „… gelöscht · Rückgängig“, Antippen holt sie zurück.
- [ ] Testreisen löschen: in der Reisenübersicht oben auf den Papierkorb tippen, Reisen antippen, unten löschen und bestätigen. Das lässt sich nicht rückgängig machen.
- [ ] Lupe oben rechts: Suchfeld öffnet sich mit Tastatur, Treffer und Summe stimmen, „Fertig“ schließt die Suche.
- [ ] Saldo: Plus und Minus stimmen, Überweisungen werden vorgeschlagen, „Als bezahlt erfassen“ gleicht aus.
- [ ] Saldo: Person antippen zeigt „Saldo von …“ mit Bezahlt, Verbraucht und Zahlungen; die Rechnung ergibt den Saldo.
- [ ] „Abrechnung teilen“ kurz und „Mit allen Ausgaben“: Teilen-Dialog öffnet sich, Text in WhatsApp oder Mail ist gut lesbar.
- [ ] Einstellungen: Person umbenennen, „Ich bin“ setzen.
- [ ] Kategorie: Beim Tippen der Beschreibung (z. B. „Pizza“, „Taxi“) wechselt „· automatisch“ passend; antippen öffnet alle Kategorien.
  In der Liste steht das Symbol links neben jeder Ausgabe.
- [ ] Auswertung: Kennzahlen, Balken je Kategorie (antippen klappt die Ausgaben auf), je Person und je Tag sind gut lesbar.
- [ ] „‹ Reisen“: Übersicht mit Zeitraum, Personen, Summe und eigenem Saldo; zweite Reise anlegen und zwischen Reisen wechseln.
- [ ] Reise abschließen (Saldo, ganz unten): Übersicht zeigt „Abgeschlossen“, Ausgaben lassen sich nur ansehen; „Wieder öffnen“ macht sie wieder änderbar.
- [ ] App ganz schließen und neu öffnen: alle Daten sind noch da.
- [ ] App-Einstellungen → Sicherung → „Speichern“: Am iPhone öffnet sich der Teilen-Dialog, dort „In Dateien sichern“ oder Mail an dich selbst.
  Am Android landet die Datei meist direkt unter „Downloads“. Ohne Abgleich fragt die App vorher nach einer Passphrase.
- [ ] Auf dem jeweils anderen Handy beim ersten Start „Sicherung einlesen …“ (oder später unter App-Einstellungen → Sicherung → „Einlesen …“):
  Datei auswählen, Passphrase eingeben, die Übersicht zeigt die Reisen, „Übernehmen“ → Reisen und Ausgaben sind da, die Salden stimmen.
- [ ] Flugmodus an, App neu öffnen: startet trotzdem, Ausgaben in EUR lassen sich erfassen.
- [ ] Im Flugmodus Fremdwährung: letzter bekannter Kurs oder Bitte um Eingabe von Hand, keine Fehlermeldung ohne Ausweg.
- [ ] Dunkler Modus des Handys: alles lesbar.
- [ ] Nichts ist abgeschnitten oder wird von der Leiste unten (iPhone: Balken am unteren Rand) verdeckt.
