# Reisekasse – Regeln

Allgemeine Regeln aus `ClaudeCode\CLAUDE-VORLAGE.md`, Stand 07.12.2026. Diesen Teil nicht von Hand ändern;
was für dieses Projekt anders ist, steht unten unter „Dieses Projekt“ und geht vor.
Prüfbarer Code-Stil steht zusätzlich in der `.editorconfig`.

## Technik
- C# mit .NET 10, Lösung als `.slnx`, Aufbau `src\<Projekt>` und `tests\<Projekt>.Tests`, MSTest.
- `Directory.Build.props` je Projekt: `TreatWarningsAsErrors`, `EnableNETAnalyzers`, `AnalysisLevel latest`,
  `EnforceCodeStyleInBuild`, `Nullable enable`, `ImplicitUsings enable`.
- Nur Pakete von Microsoft. Ein anderes Paket nur nach Rückfrage, nie ein Paket, dessen Namen du nicht sicher kennst.

## Code
- Bezeichner deutsch, Umlaute umschrieben (`Kuerzel`, `Laender`); Fachbegriffe und fremde Namen bleiben (`Etf`, `Espn`).
  Ein Begriff heißt überall gleich, nie mal deutsch, mal englisch, nie mal brutto, mal netto.
- Texte für Menschen (Meldungen, Kommentare, Oberfläche) deutsch mit echten Umlauten und „…“.
- Typen `sealed`, wenn nicht zum Erben gedacht; Datenträger als `record`; neue Typen bevorzugt mit `required` und `init`.
  Gespeicherte JSON-Daten bleiben bei `get; set;` mit `""` statt `null`.
- `null` nur, wo „fehlt“ etwas bedeutet (`string?`, `DateOnly?`).
- Maschinendaten (Dateien, Internet, Zahlen in Texten) immer mit `CultureInfo.InvariantCulture` lesen und schreiben.
  Deutsches Format nur für die Anzeige.
- Zeit nie direkt abfragen (`DateTime.Now`, `DateTime.Today`), sondern über `TimeProvider` oder eine übergebene Uhr.
- Netz- und Dateizugriffe `async` mit `CancellationToken` und Timeout.
- Daten von außen sind nicht vertrauenswürdig: Pflichtfelder prüfen, verständliche deutsche Meldung über eine eigene Ausnahme,
  Kaputtes überspringen und als Hinweis melden.
- `/// <summary>` an öffentlichen Typen und nicht offensichtlichen Eigenschaften: was es bedeutet und warum.
  Keine Kommentare über Änderungen (`// neu`, `// geändert`); das steht in Git.
- Zugangsdaten nie in Code, Tests, Protokollen, Chat oder Commits.

## Beheben statt verstecken
- Warnungen und Fehler beheben. Ohne Rückfrage nie: `#pragma warning disable`, `[SuppressMessage]`, `!` gegen Null-Warnungen,
  leeres oder pauschales `catch`, `[Ignore]`, auskommentierter Code, gelöschte oder abgeschwächte Tests.
- Im Produktcode keine Sonderfälle, die nur dafür sorgen, dass Tests bestehen.

## Umfang
- Nur ändern, was zur Aufgabe gehört. Kein Umbau und kein Umformatieren nebenbei; was auffällt, melden.
- Vor neuem Code nach Vorhandenem suchen und es nutzen statt doppeln.
- Nichts auf Vorrat: keine Schnittstellen, Parameter oder Schichten „für später“.
- Bei unsicheren APIs nachsehen statt raten.

## Tests
- Erst der Test, und er muss fehlschlagen, bevor die Umsetzung kommt. Bei einem Fehler zuerst ein Test, der ihn zeigt.
- Tests prüfen Verhalten von außen, nicht den inneren Aufbau. Aussagekraft vor Anzahl.
- Randfälle prüfen: leer, Grenzwerte, sehr groß, Sonderzeichen und Umlaute, falsches Format, Duplikate und unsortiert,
  Datum und Zeitzone, externe Fehler. Gleichartige Fälle als `DataRow`.
- Nur erfundene, reproduzierbare Daten. Internet, Mail und Zeit sind in Tests ersetzt.
- Nach jeder Änderung: alle Tests ohne Oberflächentests. „Grün“ heißt ohne Oberflächentests, außer am Stufenende.
- Am Ende eines Unterpunkts: nur die Oberflächentests, die direkt mit dem Geänderten zusammenhängen,
  und nur, wenn sich an der Oberfläche etwas geändert hat. Möglichst in einem Lauf.
- Am Ende der Stufe: einmal alle Tests samt allen Oberflächentests.
- Oberflächentests dürfen das Arbeiten am Rechner nicht stören: im Hintergrund, ohne den Fokus zu behalten.
  Wie das Projekt das umsetzt, steht im Plan unter „Arbeiten am Projekt“. Jeden Lauf vorher ankündigen: welche Tests, wie lange.

## Arbeitsweise
- Vor jeder Code-Änderung den Plan nennen und auf OK warten.
- Stufe für Stufe. Stufen nach fachlichem Zusammenhang schneiden, nie künstlich klein.
- Am Ende jeder Stufe: Build ohne Warnung, alle Tests grün, kurzer Stufenbericht (Umgesetztes, neue Tests, Randfälle,
  gefundene Fehler, offene Risiken).
- „Stand“ in PLAN.md nach jedem Punkt aktualisieren, damit eine neue Sitzung ohne Vorwissen weitermachen kann.
- „Fertig“ nur nach selbst ausgeführtem Build und Testlauf; ehrlich sagen, was nicht geprüft wurde.
- Nach drei erfolglosen Lösungsversuchen anhalten und nachfragen.
- Keine stillen Festlegungen: Lässt der Plan etwas offen oder zeigt ein Test eine Lücke, als „Zu entscheiden“ melden,
  nicht selbst festlegen und abweichen.
- Sparsam: erst suchen, dann nur Ausschnitte lesen, Befehle mit knapper Ausgabe.

## Commits
- Erste Zeile `Kategorie: Kurze Zusammenfassung` (Deutsch, höchstens 72 Zeichen, ohne Punkt); sagt, was sich ändert,
  nicht welche Datei.
- Kategorien: Feature, Bugfix (mit Ursache), Design, Umbau, Test, Sicherheit, Doku, Build.
  Passen zwei, zählt die wichtigere für den Nutzer (Feature vor Umbau, Bugfix vor Test).
- Darunter das Warum in ein bis zwei Sätzen, höchstens etwa sechs Stichpunkte, dann `Tests: <Gesamt> bestanden (<neu> neu)`
  und bei Bedarf `Offen: …`. Angepasste bestehende Tests nennen.
- Doku- und Build-Commits ohne Zeile `Tests:`, aber mit Warum.
- Ein Thema je Commit, nur bei grünem Build und grünen Tests (Ausnahme: reine Doku).
- Nie erzeugte Dateien (`bin`, `obj`, `publish`), nie echte Daten. Bestehende Commits nicht umschreiben.
- Vom Firmenrechner nie zu GitHub hochladen oder dort anmelden.

## Wegwerf-Skripte
- Einmalige Hilfsskripte, die nicht zum Programm gehören (Auswertungen, Umrechnungen), brauchen keine Tests und keinen
  Stufenbericht. Sie verändern nie Projektdaten ohne Rückfrage. Was dauerhaft genutzt wird, fällt unter die vollen Regeln.

## Plan und Anleitungen
- `PLAN.md` folgt `PLAN-VORLAGE.md`. Zusammen mit dieser Datei muss er zum Weiterarbeiten reichen.
- Allgemeine Regeln und Abweichungen davon stehen in dieser Datei; Stand, Projektregeln und Stufen im Plan.
- Weicht das Projekt von einer allgemeinen Regel ab (z. B. echte Daten im Repository, automatische Commits),
  steht das unten unter „Abweichungen von den allgemeinen Regeln“, mit Grund.
- Anleitungen für den Nutzer (Schritt für Schritt) sind eigene Dateien `ANLEITUNG-<Thema>.md`;
  der Plan nennt sie unter „Arbeiten am Projekt“.

## Dieses Projekt
- Vor der Arbeit `PLAN.md` lesen.

### Sicherheit
- Netzwerkzugriffe nur zu `api.github.com` (Abgleich) und `api.frankfurter.dev` (Wechselkurse).
  - An die Kurs-API gehen nur Währungscodes und Datum, nie Ausgabendaten.
- Keine Tracker, Analytics, externen Schriftarten oder CDNs. Alles, was die App lädt, liegt im Projekt.
- Die Content-Security-Policy erlaubt nur diese Ziele und wird nie gelockert, ohne zu fragen.
- Unverschlüsselte Daten verlassen das Gerät nie durch die App selbst.
  - Ausnahme: Teilen der Abrechnung, CSV-Export und die einfache Sicherung (4f), nur auf Knopfdruck des Nutzers und mit Hinweis.
- Kryptografie nur über die Web Crypto API mit Standardverfahren, nichts Eigenes.
- Die Passphrase wird nie gespeichert, protokolliert oder hochgeladen.
- Token und Passphrase nie in Code, Tests, Protokollen, Chat oder Commits.
- Nur erfundene Testdaten. Echte Reisen und echte Namen nie in Dateien, Tests oder Beispiele übernehmen.
- Hochladen zu GitHub und Deployment nur vom Privatrechner (siehe allgemeine Regel zu Commits).

### Abweichungen von den allgemeinen Regeln
- HTML, CSS und JavaScript ohne Pakete und ohne Build statt C# und .NET.
  Grund: installierbare Web-App für iPhone und Android; am Firmenrechner wird nichts installiert.
  - Kein `npm install`, keine Pakete, auch nicht für Tests. Die `package.json` enthält nur Einstellungen und Befehle.
  - Der Browser lädt die Dateien aus `app` direkt als JavaScript-Module.
- Tests mit dem eingebauten Testläufer von Node (`node --test`) statt MSTest. Grund: keine Pakete.
  - Gleichartige Fälle als Tabelle in einer Schleife statt `DataRow`.
- Oberflächentests steuern das vorhandene Edge unsichtbar (headless) mit Handy-Maßen über das DevTools-Protokoll.
  Grund: keine Pakete, kein Browser-Download; Tests auf echten Handys erst ab Stufe 4.
  - Edge-Profil und andere Testreste nur im Projektordner `.testlauf`, danach löschen.
- Die C#-Regeln gelten sinngemäß. Grund: kein C#.
  - Statt `.slnx`, `Directory.Build.props` und Analysatoren: `// @ts-check` und JSDoc-Typen in jeder Datei,
    streng geprüft über die `jsconfig.json` mit dem TypeScript, das in VS Code schon enthalten ist.
  - Statt `sealed`, `record`, `required`: Datenobjekte nicht verändern, sondern neu erzeugen; Pflichtfelder in JSDoc ohne `?`.
  - Statt `TimeProvider`: Uhr und Zufall (UUID, IV) werden übergeben, damit Tests sie ersetzen können.
  - Statt `CancellationToken`: Netzzugriffe mit `AbortSignal` und Timeout.
  - Statt `CultureInfo.InvariantCulture`: Maschinendaten nie mit dem deutschen Format lesen oder schreiben;
    `Intl` mit `de-DE` nur für die Anzeige.
  - Statt `/// <summary>`: JSDoc-Kommentare `/** … */`.
  - Ohne Rückfrage nie: `any`, `@ts-ignore`, `@ts-expect-error`, `.skip` oder `.todo` in Tests.
  - Texte von außen (Namen, Beschreibungen, Dateien) nie über `innerHTML` einsetzen, nur als Text.
- „Build ohne Warnung“ heißt: Typprüfung ohne Meldung und keine Fehler in der Browser-Konsole beim Oberflächentest.
  Grund: Es gibt keinen Build-Schritt.
