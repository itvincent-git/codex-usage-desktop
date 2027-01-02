<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop-Symbol">
</p>

<h1 align="center">Codex Usage Desktop — Kontingent und Nutzung von OpenAI Codex im Blick</h1>

<h3 align="center">Sehen Sie, wie viel Codex-Kontingent übrig ist und wann es zurückgesetzt wird</h3>

<p align="center">
  Prüfen Sie das 5-Stunden- und Wochenkontingent in der macOS-Menüleiste, im Windows-Infobereich oder am <strong>Bildschirmrand (Screen Edge)</strong>.
</p>

<p align="center">
  <strong>Sehen Sie, wie viel Codex-Abokontingent jedes Modell, jedes Projekt und jede Sitzung verbraucht.</strong> Sie können auch den Tokenverbrauch und die geschätzten Kosten verfolgen, die verbleibenden Kontingente mehrerer Codex-Konten direkt vergleichen und mit einem Klick zwischen Konten wechseln.
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Für Windows x64 herunterladen"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Für Mac mit Apple Silicon herunterladen"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Für Mac mit Intel herunterladen"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="Neueste Veröffentlichung"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="GitHub-Release-Downloads insgesamt"></a>
</p>

<p align="center"><strong>Kein API-Schlüssel erforderlich.</strong> Ihre Sitzungsprotokolle bleiben auf Ihrem Gerät.</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">Geben Sie dem Projekt einen Stern auf GitHub</a></strong>, um die Weiterentwicklung zu unterstützen.
</p>

<p align="center">
  <a href="#installation-und-schnellstart">Installationsanleitung</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">Funktionsideen und Feedback diskutieren</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Verbleibendes Codex-Kontingent und Zeiten bis zum Reset prüfen

Das Kontextfenster der Menüleiste oder des Infobereichs und das Fenster am Bildschirmrand verwenden dieselben Anzeigeeinstellungen. Beide zeigen den **verbleibenden Anteil des 5-Stunden-, Wochen- oder Monatskontingents und den Zeitpunkt der Zurücksetzung** sowie den heutigen Tokenverbrauch und die geschätzten Kosten. Sie können dort auch das Hauptfenster öffnen oder die App beenden. Für die Abfrage des aktuellen Kontingents nutzt die App Ihre lokale Codex-Anmeldung.

Die Anzeige am **Bildschirmrand (Screen Edge)** ist für macOS und Windows verfügbar. Aktivieren Sie sie unter **Einstellungen → Bildschirmrand**. Bewegen Sie den Mauszeiger zur Markierung am Bildschirmrand, um das Fenster zu öffnen. Sobald Sie den Zeiger wegbewegen, klappt es wieder zu.

In der **macOS-Menüleiste und im Windows-Infobereich** öffnen Sie das Fenster per Rechtsklick auf das Symbol. Auf dem Mac können Sie die Kontingentübersicht direkt in der Menüleiste anzeigen und Inhalt sowie Zeiteinheit des Countdowns anpassen. Unter Windows erscheint die Übersicht, wenn Sie den Mauszeiger über das Symbol halten.

![Codex-Restkontingent und Reset-Zeiten am Bildschirmrand oder per Rechtsklick in der macOS-Menüleiste prüfen](docs/screen-edge-menu-bar.webp)

*Die Animation zeigt die macOS-Oberfläche mit einem Beispielkonto und Beispieldaten.*

### Zurücksetzungen des Kontingents nachvollziehen

Das Dashboard zeigt außerdem die folgenden Informationen.

- Neueste offizielle Ankündigung zur Zurücksetzung des Tokenkontingents
- Kürzlich erfolgte Zurücksetzungen
- Ankündigungen aus den letzten 30 Tagen
- Tägliche Änderungen des Restkontingents, die in den Sitzungsprotokollen erfasst wurden
- Verfügbare Reset-Guthaben, Ablaufzeiten und Prognose für die nächste Zurücksetzung

![Codex Usage Desktop zeigt das verbleibende 5-Stunden- und Wochenkontingent, die letzte Zurücksetzung, verfügbare Reset-Guthaben und die Prognose](docs/dashboard.jpg)

## Verbrauch des Codex-Abokontingents nach Modell, Projekt und Sitzung verfolgen

Sinkt Ihr Wochenkontingent schneller als erwartet? Prüfen Sie, wie viel des **5-Stunden- und Wochenkontingents** jedes Modell, jedes Projekt und jede Sitzung verbraucht hat. Die App zeigt den Verbrauch als Prozentsatz des jeweiligen Kontingents.

![Englische Demo mit vergrößerten Verbrauchswerten für das 5-Stunden- und Wochenkontingent eines Modells, eines Projekts an einem Tag und einer einzelnen Sitzung](docs/quota-usage-demo.webp)

- Unter **Modell (Model)** vergleichen Sie den gesamten Kontingentverbrauch der Modelle im ausgewählten Zeitraum sowie den Verbrauch pro Million Tokens.
- Unter **Projekt (Project)** öffnen Sie ein Projekt und klappen einen Tag auf, um zu sehen, wie viel Kontingent das Projekt an diesem Tag verbraucht hat. Von dort aus können Sie auch die Sitzungen des Tages öffnen.
- Unter **Sitzungen (Sessions)** öffnen Sie eine Sitzung. Oben in der Detailansicht sehen Sie, wie viel Kontingent die Aufgabe verbraucht hat und wie sich das beobachtete Restkontingent verändert hat.

Der Kontingentverbrauch wird anhand von Momentaufnahmen aus lokalen Sitzungsprotokollen geschätzt. Für die Zuordnung zu einzelnen Modellen werden Sitzungen mit nur einem Modell herangezogen. Parallel laufende Sitzungen können die Zuordnung beeinflussen. Die Demo verwendet Beispieldaten.

## Codex-Tokenverbrauch und geschätzte Kosten

Das Dashboard zeigt die Gesamtzahl der Tokens, Eingabe-, Ausgabe- und Cache-Tokens, die Cache-Trefferrate, geschätzte Kosten und den durchschnittlichen Tagesverbrauch. Wählen Sie einen eigenen Zeitraum, um Tages- und Monatsverläufe zu vergleichen.

Der Verbrauch lässt sich nach folgenden Kriterien aufschlüsseln.

- Projekt
- Modell
- Tag
- Monat
- Sitzung

Die Kostenschätzung in US-Dollar basiert auf den Modellpreisen und der Anzahl der Tokens.

### Verbrauch verschiedener Projekte vergleichen

- Täglichen Tokenverbrauch und geschätzte Kosten je Projekt nebeneinander vergleichen
- Nicht zwischengespeicherte und zwischengespeicherte Eingabe-Tokens, Ausgabe-Tokens und Cache-Trefferraten einsehen und Token-Gesamtsummen sowie geschätzte Kosten in Balkendiagrammen vergleichen
- Nach Projektname, letzter Aktivität, Tokenverbrauch (gesamt, Eingabe, zwischengespeichert oder Ausgabe) oder geschätzten Kosten auf- oder absteigend sortieren
- Codex-Projekte anhand von Namen und Kennzeichen erkennen und den jeweiligen Verzeichnispfad sehen
- Ein Projekt öffnen, um den Verbrauch des 5-Stunden- und Wochenkontingents pro Tag zu prüfen, nach Tagen gruppierte Sitzungen zu durchsuchen und deren Aktivitäten im Detail anzusehen

![Übersicht über den Projektverbrauch mit Tagesverläufen, Token-Aufschlüsselung und geschätzten Kosten](docs/project-usage-detail.webp)

### Einzelne Codex-Sitzungen nachvollziehen

Wechseln Sie von den zusammengefassten Diagrammen zu den einzelnen Sitzungen, um die Aktivitäten hinter den Zahlen zu sehen.

Suchen Sie Sitzungen nach Titel, Projekt oder Modell und öffnen Sie eine Sitzung für weitere Details.

![Sitzungsliste mit Tokenverbrauch, geschätzten Kosten und Kontingentverbrauch](docs/session-detail-list.jpg)

Je nachdem, was in den lokalen Protokollen steht, zeigt die Sitzungsansicht folgende Informationen.

- Tokenverbrauch und geschätzte Kosten
- Geschätzter Verbrauch des 5-Stunden- und Wochenkontingents
- Änderungen des Restkontingents

So sehen Sie, **was Codex getan hat** und **wie viel Kontingent die Aufgabe verbraucht hat**.

![Zeitleiste einer Sitzung mit Befehlen, Werkzeugaktivitäten und Links zu den JSONL-Rohdaten](docs/session-detail.jpg)

Um den Verbrauch bezahlter Credits zu sehen, aktivieren Sie in den Einstellungen **Abgebuchtes Sitzungsguthaben anzeigen** (standardmäßig deaktiviert). Die Sitzungsansicht (Sessions), die Sitzungsliste eines Projekts und die Sitzungsdetails zeigen dann **Guthabenabbuchungen · Sitzungssumme** neben den geschätzten Kosten an.

Diese Werte geben die Guthabenabbuchungen für die gesamte Sitzung an, unabhängig vom ausgewählten Datumsbereich. Sie sind von den anhand der Token geschätzten Kosten in US-Dollar getrennt und können Aktionsguthaben sowie Guthabenkorrekturen enthalten. Negative Beträge können Erstattungen oder Korrekturen darstellen. Daten können verzögert oder unvollständig sein. Nicht verfügbare Daten erscheinen als `—`; das bedeutet nicht null Verbrauch. Werte aus dem Cache sind gekennzeichnet. Mit **Sitzungsguthaben aktualisieren** können Sie eine Aktualisierung anfordern.

## Mehrere Codex-Konten vergleichen und wechseln

![Englische Demo zum Vergleichen von Restkontingenten und Reset-Zeiten mehrerer Codex-Konten und zum Wechseln zwischen Konten mit einem Klick](docs/account-switching-demo.gif)

Nutzen Sie mehrere Codex-Konten? Sehen Sie auf einer Seite, wie viel Kontingent pro Konto übrig ist und wann es zurückgesetzt wird, und wählen Sie das Konto für Ihre nächste Aufgabe.

- Mehrere Konten speichern und Restkontingente, Reset-Zeiten und Abostatus nebeneinander vergleichen
- Kontingente im Hintergrund aktualisieren, ohne sich bei jedem Konto einzeln anzumelden
- Mit einem Klick zu einem gespeicherten Konto wechseln, ohne sich erneut anzumelden

Starten Sie nach dem Wechsel die betreffenden Codex-Clients neu, damit sie das neue Konto laden. Unterstützte Versionen und Voraussetzungen finden Sie in der [Anleitung zum Kontowechsel](docs/codex-accounts.md).

*Kontoinformationen, Abodaten und Verbrauchswerte in der Demo sind Beispieldaten.*

## Installation und Schnellstart

<a name="installation"></a>

### Windows 10/11 x64

[Laden Sie das aktuelle Windows-Installationsprogramm herunter](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe), öffnen Sie es und folgen Sie den Anweisungen. Das NSIS-Installationsprogramm installiert für den aktuellen Benutzer; eine systemweite Installation ist nicht erforderlich.

> [!WARNING]
> Das Windows-Installationsprogramm ist noch nicht mit Authenticode signiert. Microsoft Defender SmartScreen kann daher eine Warnung zu einer unbekannten App anzeigen. Prüfen Sie vor dem Fortfahren, dass die Datei aus einem GitHub-Release dieses Repositorys stammt.

Die App verwendet zunächst Sitzungen unter `%USERPROFILE%\.codex`. Falls dort keine JSONL-Sitzungen vorhanden sind, prüft sie automatisch die Standard-WSL-Distribution und verwendet deren `$HOME/.codex`-Daten und Codex CLI. Native und WSL-Sitzungen werden nicht zusammengeführt, um doppelte Verbrauchssummen zu vermeiden.

### macOS

Wählen Sie die passende Version für Ihren Mac:

| Mac | Download |
| --- | --- |
| Apple Silicon (M1, M2, M3, M4 und neuer) | [Aktuelles ARM64-DMG herunterladen](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel | [Aktuelles x64-DMG herunterladen](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg) |

Öffnen Sie das DMG und verschieben Sie **Codex Usage Desktop** nach „Programme“. Sie können auch das [neueste Release und die Versionshinweise](https://github.com/itvincent-git/codex-usage-desktop/releases/latest) ansehen.

> [!NOTE]
> Die App umgeht macOS Gatekeeper nicht. Falls macOS den ersten Start blockiert, öffnen Sie **Systemeinstellungen → Datenschutz & Sicherheit** und erlauben Sie die App.

### Homebrew

Fügen Sie dieses Repository als Tap hinzu und installieren Sie das Cask:

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Zum Aktualisieren:

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Jedes Release aktualisiert die Cask-Version, die versionsspezifische Download-URL und die Prüfsummen für Apple Silicon und Intel. Ein normales `brew upgrade` berücksichtigt dieses Cask ebenfalls. Bestehende Homebrew-Installationen mit der Versionsangabe `latest` wechseln beim Upgrade zur nummerierten Version; eine Neuinstallation ist nicht erforderlich.

### Installation über das Terminal

Das Installationsskript erkennt Apple Silicon oder Intel, lädt das passende DMG herunter und kopiert die App nach `/Applications`:

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

Das Skript deaktiviert oder umgeht Gatekeeper nicht.

### Schnellstart

1. Verwenden Sie Codex CLI wie gewohnt, damit Sitzungsprotokolle unter `~/.codex` vorhanden sind (unter Windows in `%USERPROFILE%\.codex`).
2. Öffnen Sie Codex Usage Desktop. Die App scannt die lokalen Protokolle und erstellt einen lokalen SQLite-Index.
3. Aktivieren Sie die Anzeige unter **Einstellungen → Bildschirmrand** oder öffnen Sie die Modell-, Projekt-, Tages-, Monats- oder Sitzungsansicht, um Ihren Verbrauch zu prüfen.

Öffnen Sie die App, um Ihre lokalen Verbrauchsdaten einzusehen. Sie brauchen dafür weder einen Analyseserver noch eine Datenbank einzurichten. Für aktuelle Kontolimits müssen Sie lokal bei Codex CLI angemeldet sein. Führen Sie bei Bedarf `codex login` aus und aktualisieren Sie anschließend die Übersicht.

## Weitere Funktionen

### Für den Desktop-Alltag

- Native App für macOS und Windows
- Automatischer Start bei der Systemanmeldung
- Automatische Prüfung auf Updates
- Verfügbar auf 简体中文, 繁體中文, English, 日本語, 한국어, Deutsch, Français und Español
- Erkennt Codex-Sitzungen in Windows WSL
- Helles und dunkles Design

### Verbrauchsdaten exportieren

Exportieren Sie den im Dashboard ausgewählten Zeitraum als **Excel-Datei (`.xlsx`)** oder **Markdown-Datei (`.md`)**, um die Daten zu teilen oder weiter auszuwerten.

## Datenschutz als Standard

Codex-Sitzungen können sensible Prompts, Code, Befehle und Projektinformationen enthalten. Codex Usage Desktop belässt diese Daten auf Ihrem Computer.

- Sitzungsprotokolle werden **nur lokal gelesen** und **von der App nicht hochgeladen**
- Kein OpenAI- oder LiteLLM-API-Schlüssel erforderlich
- Kein Codex-Usage-Desktop-Konto erforderlich
- Zusammengefasste Statistiken werden in einer lokalen SQLite-Datenbank gespeichert
- Das Projekt ist **kostenlos und Open Source**

Einzelheiten zum Abruf aktueller Limits und zu anderen Netzwerkanfragen finden Sie unter [Datenschutz und Netzwerkzugriff](#datenschutz-und-netzwerkzugriff).

## Datenschutz und Netzwerkzugriff

Der Inhalt Ihrer Codex-Sitzungen ist sensibel. Die App ist darauf ausgelegt, ihn auf Ihrem Gerät zu belassen:

- Sitzungsprotokolle unter `~/.codex` werden nur lokal gelesen. Die App lädt sie weder hoch noch teilt oder verändert sie.
- Die Kontoverwaltung speichert private Zugangsdaten lokal im Klartext. Ein manueller Kontowechsel oder eine Aktualisierung der Zugangsdaten kann die Authentifizierungsdatei der ausgewählten Codex-Umgebung ändern. Sitzungsprotokolle und `config.toml` bleiben unverändert.
- In der App muss kein OpenAI- oder LiteLLM-API-Schlüssel eingegeben oder gespeichert werden.
- Zusammengefasste Verbrauchsdaten werden in einem SQLite-Cache im App-Datenverzeichnis des Betriebssystems gespeichert.
- Aktuelle Limits werden direkt von ChatGPT über Ihre bestehende lokale Codex-Authentifizierung abgerufen; dabei werden keine Sitzungsprotokolle übertragen.
- Optionale Abfragen des Sitzungsguthabens erfordern eine ChatGPT-Anmeldung und senden Sitzungs-IDs mit Ihrer bestehenden lokalen Codex-Authentifizierung direkt an ChatGPT. Ergebnisse werden pro Konto lokal zwischengespeichert; Sitzungsinhalte werden nicht übertragen.
- Wenn eine Erinnerung ansteht oder Sie die Einstellungen öffnen, prüft die App über die lokale GitHub CLI (gh), ob Sie diesem Repository bereits einen Stern gegeben haben. Nur ein Klick auf „Stern auf GitHub geben“ vergibt einen Stern mit dem aktiven gh-Konto. Es werden keine Sitzungsdaten an GitHub gesendet.
- Netzwerkzugriff wird außerdem für öffentliche Schriftdateien, Modellpreise, Kontingentprognosen und Update-Prüfungen verwendet. Preise werden lokal zwischengespeichert. Diese Anfragen enthalten weder Ihre Sitzungsprotokolle noch Verbrauchsanalysen.

## Kompatibilität und aktuelle Einschränkungen

- Release-Pakete unterstützen macOS auf Apple Silicon und Intel sowie Windows 10/11 x64. Linux-Pakete werden derzeit nicht angeboten.
- Unter Windows wird nur die Standard-WSL-Distribution berücksichtigt, wenn keine nativen Sitzungen vorhanden sind; mehrere Distributionen werden nicht zusammengeführt.
- Verbrauchs- und Kostenwerte werden aus lokalen Codex-Protokollen berechnet; Kosten sind Schätzungen anhand der verfügbaren Modellpreise.
- Für unbekannte Modelle werden standardmäßig geschätzte Kosten von null angesetzt.
- Sitzungsdetails hängen von den Informationen im jeweiligen lokalen Codex-Protokoll ab.

## Erweiterte Optionen

- `CODEX_HOME`: Codex-Basisverzeichnis. Ein nicht leerer Wert hat Vorrang und deaktiviert die automatische Windows-/WSL-Erkennung.
- `CODEX_CLI_PATH`: Expliziter Pfad zur ausführbaren Codex CLI oder einem Wrapper (`codex`, `codex.exe` oder `codex.cmd`, je nach System).
- `CODEX_USAGE_TIMEZONE`: Zeitzone für die Tagesgruppierung; standardmäßig die Systemzeitzone, ersatzweise UTC.

## Entwicklung

Codex Usage Desktop verwendet React 19, Vite, Tauri v2 und eine native Verarbeitung der Nutzungsdaten in Rust.

Installieren Sie Node.js `^24.15.0 || >=26.0.0`, `pnpm`, Rust, [sccache](https://github.com/mozilla/sccache#installation) (unter macOS mit `brew install sccache` oder mit `cargo install sccache --locked`) sowie die Tauri-v2-Systemabhängigkeiten und starten Sie anschließend die native Desktop-App:

```bash
pnpm install
pnpm tauri dev
```

Prüfungen ausführen:

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

Installationspakete werden mit `pnpm tauri build` erstellt.

Rust-Builds verwenden sccache über `.cargo/config.toml`; inkrementelle Kompilierung ist deaktiviert. Mit `sccache --show-stats` können Sie Cache-Treffer prüfen. CI verwendet das GitHub-Actions-Cache-Backend, lokale Builds den lokalen Festplatten-Cache.

## Sternverlauf

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Diagramm des Sternverlaufs" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
