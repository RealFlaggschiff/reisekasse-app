# Abgleich zwischen mehreren Handys einrichten

Danach erfassen mehrere Handys dieselben Reisen, auch ohne gleichzeitig online zu sein. Die Daten liegen verschlüsselt in
einem privaten Repository bei GitHub. GitHub sieht, wann abgeglichen wird, aber keine Reisen, Namen oder Beträge.

**Vorher wissen:**
- Jedes Handy mit Token und Passphrase sieht **alle** Reisen, nicht nur die gemeinsame.
- Ohne die Passphrase kommt niemand mehr an die Daten auf GitHub. Die Reisen auf den Handys bleiben.
- Schritte 1 und 2 nur am **privaten** Rechner oder Handy, nie am Firmenrechner.
- Die Oberfläche von GitHub ist englisch und ändert sich gelegentlich; Beschriftungen können leicht abweichen.

## 1. Einmalig: Daten-Repository anlegen

1. Bei github.com anmelden → **+** oben rechts → **New repository**.
2. **Repository name**: `reisekasse-daten`
3. Sichtbarkeit: **Private**. Ein öffentliches lehnt die App ab.
4. **Create repository**. Mehr braucht es nicht, das Repository darf leer sein.

Nicht mit `reisekasse-app` verwechseln: Dort liegt nur der Code der App, und der ist öffentlich.

## 2. Einmalig: Token anlegen

Das Token ist ein Schlüssel, mit dem die App nur in dieses eine Repository darf.

1. Profilbild oben rechts → **Settings** → links unten **Developer settings**.
2. **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
3. Ausfüllen:

| Feld | Eintrag |
|---|---|
| **Token name** | `Reisekasse` |
| **Expiration** | ein Datum nach der Reise, höchstens etwa ein Jahr; das Datum notieren |
| **Resource owner** | dein eigener Benutzername |
| **Repository access** | **Only select repositories** → `reisekasse-daten` |
| **Permissions** | bei den Rechten für Repositorys **Contents** auf **Read and write**; sonst nichts |

4. **Generate token**, im zweiten Fenster noch einmal bestätigen. Das Token gleich kopieren, am besten in einen Passwortmanager:
   GitHub zeigt es nur einmal.

**Direkt am Handy** geht es auch, dann muss das Token nicht erst vom Rechner herüber. Nicht in der GitHub-App, sondern im Browser:

1. In Safari oder Chrome `github.com/settings/personal-access-tokens/new` eingeben und anmelden.
2. Ausfüllen wie in der Tabelle und das Token kopieren. Ist die Seite schlecht zu bedienen, im Browser „Desktop-Website“ einschalten.
3. In der Reisekasse bei Schritt 3 einfügen.

## 3. Erstes Handy

1. Reisekasse → Reisenübersicht → **Einstellungen** → **Abgleich einrichten**.
2. Benutzername bei GitHub, `reisekasse-daten`, Token und „Token gültig bis“ eintragen → **Weiter**.
3. Passphrase ausdenken: mindestens 12 Zeichen, am besten vier oder mehr zufällige Wörter. **Aufschreiben oder in den Passwortmanager.**
4. **Abgleich einschalten**. In den Einstellungen steht danach „✓ Zuletzt synchronisiert heute, …“.

## 4. Jedes weitere Handy

1. App installieren (`ANLEITUNG-Handytest.md`) und öffnen.
2. Unter „Erste Reise anlegen“ auf **Abgleich einrichten**, oder später über die Einstellungen.
3. Dieselben Angaben und dasselbe Token wie beim ersten Handy, dann dieselbe Passphrase eingeben.
4. Die Reisen erscheinen von selbst. Danach in der Reise unter Einstellungen → „Ich bin“ den eigenen Namen wählen.

Token und Passphrase für Mitreisende nicht zusammen in einer Nachricht schicken. Am besten auf ihrem Handy selbst eintippen.

## 5. Im Alltag

- Der Abgleich läuft von selbst: beim Öffnen, kurz nach jeder Änderung und sobald wieder Netz da ist.
- **↻** neben der Lupe gleicht sofort ab.
- Ein rotes **!** daran heißt: Du musst etwas tun. Antippen zeigt den Grund und meist „Beheben“.
- Ändern zwei Handys dieselbe Ausgabe, gilt die spätere Änderung.

## 6. Wenn etwas ist

| Was passiert | Was tun |
|---|---|
| Token läuft ab oder ist abgelaufen | Neues Token wie in Schritt 2, auf jedem Handy **Beheben** → Token und Datum eintragen. Die Passphrase bleibt. |
| Token ein Jahr lang nicht benutzt | GitHub löscht es von selbst. Neues anlegen wie oben. |
| Handy verloren | Bei GitHub unter **Fine-grained tokens** das Token mit **Delete** löschen, ein neues anlegen und auf den übrigen Handys eintragen. Das verlorene Handy kommt nicht mehr an neue Daten; was schon darauf ist, bleibt dort. |
| Passphrase vergessen | Bei GitHub alle Dateien in `reisekasse-daten` löschen, oder das Repository löschen und neu anlegen. Dann ein Handy neu einrichten, dabei eine neue Passphrase ausdenken, danach die anderen. Die Reisen kommen von den Handys. |
| „Diese Reise wird nicht abgeglichen“ | Zwei Handys haben für dieselbe Reise verschiedene Basiswährungen. Auf dem Handy ohne Ausgaben in den Einstellungen der Reise wieder angleichen. Haben beide schon Ausgaben, auf einem Handy die Ausgaben dieser Reise löschen, die Basiswährung angleichen und sie neu eingeben. Alle anderen Reisen laufen weiter. |
| „Keine Verbindung zu GitHub“ | Nichts. Die App holt es nach. |
