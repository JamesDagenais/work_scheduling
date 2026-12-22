# Dienstplaner

Monthly staff scheduling for a small shop. It plans the month automatically, lets you adjust it by drag & drop,
and checks every plan against the shop's rules. German UI, one HTML file, works offline (only the optional
chat assistant needs internet).

**[⬇ Dienstplaner.html herunterladen](https://github.com/JamesDagenais/work_scheduling/releases/latest/download/Dienstplaner.html)**

## Kurzanleitung

1. `Dienstplaner.html` in **Edge** oder Chrome öffnen (Rechtsklick → „Öffnen mit“). Keine Installation nötig.
   Firefox kann nicht direkt in eine Datei speichern.
2. **Neuen Dienstplan anlegen …** und einen Speicherort wählen. Alle Daten liegen in dieser einen Datei,
   jede Änderung wird automatisch gespeichert.
3. Mit **+** im Plan die Personen anlegen.
4. Auf eine Person klicken: rechts stehen ihre Stunden und **Wünsche** (Frei, Urlaub, Krank, Mittelschicht …).
5. **Plan erstellen**, danach per Ziehen oder Klick auf ein Feld anpassen. Fehler sind rot, Hinweise gelb.
   Bei Fehlern sucht **Vorschlag** eine Lösung mit wenigen Änderungen, **Übernehmen** setzt sie um.
6. Am Monatsende **⋯ → Monat abschließen**: Plus- und Minusstunden gehen in den nächsten Monat über.

Öffnungszeiten, Feiertage, Schichten und Regeln stehen in den Einstellungen (Regler-Symbol oben rechts).
Zum Ausprobieren gibt es auf der Startseite **Beispiel ansehen** mit erfundenen Daten.

**Neue Version:** einfach die alte `Dienstplaner.html` ersetzen. Die Plan-Datei bleibt, wie sie ist.

**Desktop-Verknüpfung:** Die Startseite zeigt unter Windows den fertigen Text zum Kopieren. Er sieht so aus:
`"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app="file:///C:/Users/Benutzername/Desktop/Dienstplaner.html"`

### OneDrive

Desktop oder Plan-Datei auf OneDrive sind kein Problem: OneDrive sichert die Datei und hebt ältere Fassungen auf.

- **Den Plan nur an einem Computer gleichzeitig öffnen.** Sonst gehen Änderungen verloren oder es entsteht eine
  zweite Datei. Der Dienstplaner warnt davor nicht.
- Vor dem Wechsel an einen anderen Computer warten, bis OneDrive fertig synchronisiert hat.
- Die Datei enthält Namen, Urlaub und Krankheitstage und liegt dann in der Cloud. Bitte klären, ob das im Betrieb in Ordnung ist.

### Personen

- **Stammkraft** (Vollzeit, Teilzeit, Minijob): öffnet und schließt, wenn eingearbeitet. Höchstens 3 pro Tag (einstellbar).
- **In Einarbeitung**: arbeitet immer neben einer eingearbeiteten Kraft und zählt nicht zu den 3.
- **Werkstudent**: kurze zusätzliche Schichten, zählt nicht zu den 3.
- **Bevorzugte Schicht**: hauptsächlich Früh, Mitte oder Spät, soweit es geht.
- **Arbeitet nur zu festen Zeiten**: z. B. nur sonntags 13–20 Uhr oder nur mittwochs spät. Die Person wird nur dann
  eingeplant, aber nicht unbedingt jede Woche.

Stunden an Sonn- und Feiertagen zählen ×1,5 (einstellbar), das Gehalt bleibt gleich.

### Wünsche

- **Verbindlich** (Urlaub und Krank immer): geht es nicht, erscheint ein roter Fehler.
- **Wenn möglich**: wird erfüllt, solange kein größeres Problem entsteht, sonst erscheint ein gelber Hinweis.
- **Früh-, Mittel- oder Spätschicht**: An einem einzelnen Tag arbeitet die Person in dieser Schicht.
  Über mehrere Tage gilt: wenn sie arbeitet, dann nur in dieser Schicht.

### Auswertung

Kosten, Stundenkonten, Urlaub und Krankheit. Beim ersten Öffnen ein Passwort festlegen und die Bruttogehälter eintragen;
sie werden verschlüsselt in der Plan-Datei gespeichert. Ohne Passwort lassen sie sich nur löschen und neu eintragen.

- **Mindestbedarf**: die wenigsten Stunden, mit denen alle Besetzungsregeln eingehalten werden.
- **Resturlaub**: braucht den Eintrag „Urlaubstage pro Jahr“ bei der Person.
- **Was wäre wenn?**: zeigt, was andere Öffnungszeiten, Schichten oder Besetzung an Stunden und Euro ändern.
  Weil die Gehälter fest sind, spart das erst Geld, wenn auch Vertragsstunden sinken.

### Assistent (Testversion)

Rechts neben dem Plan Wünsche als Satz eintippen, z. B. „Anna möchte am 6. und 7. frei“. Er trägt sie sofort ein;
**Rückgängig** nimmt sie zurück. Er beantwortet auch Fragen zu Wünschen und Schichten.

- Braucht Internet und einen eigenen, kostenpflichtigen API-Schlüssel von console.anthropic.com.
  Der Schlüssel bleibt im Browser.
- Namen werden vor dem Senden durch Kürzel (P1, P2 …) ersetzt, Gehälter nie gesendet. „So gesendet“ zeigt den
  übertragenen Text. Spitznamen und Tippfehler erkennt die App nicht, sie werden also mitgesendet.

## Development

```bash
npm install
npm run dev        # dev server
npm test           # unit tests
npm run check      # type check
npm run build      # -> dist/Dienstplaner.html
npx playwright install chromium   # once, before the first end-to-end run
npm run test:e2e   # builds the file and tests it in Chromium
```

- `src/domain/` – all rules, no UI. `checker.ts` checks a plan, `scheduler.ts` creates one by optimising against
  the checker's own rules (greedy start, then simulated annealing). Also hours, costs and monitoring.
- `src/storage/` – versioned JSON file, saving via the File System Access API with a download/upload fallback,
  salary encryption (AES-GCM, PBKDF2).
- `src/assistant/` – chat assistant: calls the Claude API from the browser, replaces names with codes.
- `src/ui/` – Svelte 5 components.
- `spike/speichertest.html` – checks whether a laptop allows saving directly to a file.

`PLAN.md` has the rules in detail and the original project plan.
