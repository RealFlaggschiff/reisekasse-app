@echo off
setlocal
rem Reisekasse auf dem privaten Rechner zu GitHub hochladen (Anleitung: ANLEITUNG-Hochladen.md im Projekt).
rem Diese Datei liegt neben reisekasse.bundle vom Firmenrechner. Doppelklick genuegt.
rem Beim ersten Mal legt sie den Projektordner reisekasse-app aus dem Bundle an.
rem Danach: Firmenstand einspielen, hochladen, reisekasse-zurueck.bundle fuer den Firmenrechner erstellen.

set "GITHUB_NAME=RealFlaggschiff"
set "REPO=reisekasse-app"
set "AUTOR_MAIL=359242534+RealFlaggschiff@users.noreply.github.com"

set "HIER=%~dp0"
set "BUNDLE=%HIER%reisekasse.bundle"
set "ZURUECK=%HIER%reisekasse-zurueck.bundle"
set "PROJEKT=%HIER%%REPO%"
set "ADRESSE=https://github.com/%GITHUB_NAME%/%REPO%.git"
rem Nur zum Ausprobieren ohne GitHub: REISEKASSE_ZIEL zeigt auf ein lokales Repository.
if defined REISEKASSE_ZIEL set "ADRESSE=%REISEKASSE_ZIEL%"

rem Sperre: Vom Firmenrechner wird nie zu GitHub hochgeladen. Zwei Merkmale, ohne Namen des Rechners oder der Firma:
rem - Der Projektordner Reisekasse liegt gleich daneben, so wie npm run bundle die Datei dort ablegt.
rem - Der Rechner ist an einer Firmen-Domaene angemeldet (USERDNSDOMAIN). Gilt nicht fuer den Test mit REISEKASSE_ZIEL,
rem   der nur ein lokales Repository anspricht.
if exist "%HIER%Reisekasse\package.json" goto firmenrechner
if not defined REISEKASSE_ZIEL if defined USERDNSDOMAIN goto firmenrechner


where git >nul 2>nul
if errorlevel 1 (
    echo FEHLER: Git ist nicht installiert. Erst von git-scm.com installieren.
    goto fehler
)
if not exist "%BUNDLE%" (
    echo FEHLER: %BUNDLE% nicht gefunden. Erst das Bundle vom Firmenrechner hierher kopieren.
    goto fehler
)

if exist "%PROJEKT%\.git" goto weiter

echo Erstes Mal: Projekt wird angelegt in %PROJEKT%
echo.
echo [1/4] Projekt aus dem Bundle anlegen ...
git clone --quiet --config core.autocrlf=false --branch main "%BUNDLE%" "%PROJEKT%" || goto fehler
cd /d "%PROJEKT%" || goto fehler
call :einrichten || goto fehler
echo [2/4] Adresse bei GitHub eintragen: %ADRESSE%
git remote set-url origin "%ADRESSE%" || goto fehler
echo [3/4] Zu GitHub hochladen (beim ersten Mal oeffnet sich die Anmeldung im Browser) ...
git push -u origin main
if errorlevel 1 (
    echo.
    echo FEHLER: Hochladen abgelehnt. Gibt es das Repository %REPO% bei GitHub schon, und ist es leer
    echo ^(ohne README^)? Nach dem Anlegen diese Datei einfach noch einmal starten.
    goto fehler
)
echo [4/4] reisekasse-zurueck.bundle erstellen ...
goto zurueck

:weiter
cd /d "%PROJEKT%" || goto fehler
echo Projekt: %PROJEKT%
echo.
echo [1/8] Stand pruefen ...
call :einrichten || goto fehler
for /f "delims=" %%B in ('git branch --show-current') do set "ZWEIG=%%B"
if /i not "%ZWEIG%"=="main" (
    echo FEHLER: Du bist auf Zweig "%ZWEIG%", erwartet ist main. Erst "git switch main".
    goto fehler
)
set "OFFEN="
for /f "delims=" %%Z in ('git status --porcelain') do set "OFFEN=1"
if defined OFFEN (
    echo FEHLER: Es gibt ungesicherte Aenderungen im Projekt:
    git status --short
    echo Erst committen oder verwerfen, dann erneut starten.
    goto fehler
)
git show-ref --verify --quiet refs/heads/firma
if not errorlevel 1 (
    echo FEHLER: Den Zweig "firma" gibt es noch von einem frueheren Abgleich.
    echo Erst pruefen und dann loeschen mit: git branch -D firma
    goto fehler
)

echo [2/8] Bundle pruefen ...
git bundle verify "%BUNDLE%" >nul || goto fehler

echo [3/8] Neuesten Stand von GitHub holen ...
git pull --ff-only || goto fehler

echo [4/8] Bundle einlesen ...
git fetch --quiet "%BUNDLE%" main:firma || goto fehler

echo [5/8] Firmenstand hinter den GitHub-Stand setzen ...
git rebase main firma
if errorlevel 1 (
    echo.
    echo FEHLER: Beim Rebase gibt es einen Konflikt. Abbrechen mit:
    echo     git rebase --abort
    echo     git switch main
    echo     git branch -D firma
    echo Dann Claude auf dem Firmenrechner Bescheid geben.
    goto fehler
)

echo [6/8] main nachziehen ...
git switch --quiet main || goto fehler
git merge --ff-only --quiet firma || goto fehler
git branch -d firma >nul || goto fehler

echo [7/8] Zu GitHub hochladen ...
git push || goto fehler

echo [8/8] reisekasse-zurueck.bundle erstellen ...

:zurueck
git bundle create "%ZURUECK%" main || goto fehler
git bundle verify "%ZURUECK%" >nul || goto fehler

echo.
echo FERTIG. Hochgeladen. GitHub baut die Seite jetzt in ein bis zwei Minuten neu:
echo     https://github.com/%GITHUB_NAME%/%REPO%/actions
echo %ZURUECK% liegt bereit fuer den Firmenrechner.
echo.
pause
exit /b 0

rem Commits aus diesem Projekt tragen immer den GitHub-Namen und die anonyme Adresse, nie die des Rechners.
:einrichten
git config user.name "%GITHUB_NAME%" || exit /b 1
git config user.email "%AUTOR_MAIL%" || exit /b 1
git config core.autocrlf false || exit /b 1
exit /b 0

:firmenrechner
echo ABGEBROCHEN: Das ist der Firmenrechner. Von hier wird nie zu GitHub hochgeladen.
echo Bitte reisekasse.bundle und diese Datei auf den privaten Rechner mitnehmen und dort starten.
echo Es wurde nichts angelegt, nichts geaendert und nichts hochgeladen.
echo.
pause
exit /b 1

:fehler
echo.
echo Abgebrochen - es wurde nichts weiter veraendert als oben angezeigt.
echo.
pause
exit /b 1
