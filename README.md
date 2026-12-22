# Dienstplaner

Monthly staff scheduling for a small shop: automatic planning, drag & drop editing, and an
independent rule checker that verifies every plan (generated or hand-edited) and highlights
each problem. German UI, runs fully offline from a single HTML file.

## For the manager (Kurzanleitung)

1. `Dienstplaner.html` in **Edge** oder Chrome öffnen (Rechtsklick → „Öffnen mit“ → Microsoft Edge) – keine Installation, kein Internet.
   **Nicht in Firefox:** Firefox kann nicht direkt in eine Datei speichern; die Startseite weist darauf hin.
   Am bequemsten ist eine Desktop-Verknüpfung, die den Dienstplaner in Edge wie ein eigenes Programm öffnet:
   Rechtsklick auf den Desktop → Neu → Verknüpfung, als Speicherort
   `"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app="file:///C:/Users/Benutzername/Desktop/Dienstplaner.html"`
   („Benutzername“ und den Ordner anpassen, falls die Datei woanders liegt;
   unter Windows zeigt die Startseite unter „Desktop-Verknüpfung anlegen“ den fertigen Text mit dem richtigen Pfad zum Kopieren).
2. **Neuen Dienstplan anlegen …** und einen Speicherort wählen (am besten OneDrive / Netzlaufwerk).
   Alle Daten liegen in dieser einen Datei; jede Änderung wird automatisch gespeichert.
3. Mit **+** im Plan die Personen anlegen (Name, Art, Monatsstunden).
4. Auf eine Person im Plan klicken: rechts erscheinen ihre Stunden und **Wünsche** (Frei, Urlaub, Krank, „nicht nach 17 Uhr“ …).
5. **Plan erstellen.** Danach per Ziehen oder Klick auf ein Feld anpassen; Fehler werden rot, Hinweise gelb markiert.
   Bei Fehlern zeigt **Vorschlag** rechts eine Lösung mit wenigen Änderungen, **Übernehmen** setzt sie um.
6. Am Monatsende über **⋯ → Monat abschließen** – die Plus-/Minusstunden werden in den nächsten Monat übertragen.

Einstellungen (Öffnungszeiten, Feiertage, Schichten, Regeln) liegen hinter dem Regler-Symbol oben rechts.

Ohne eigene Daten ausprobieren: auf der Startseite **Beispiel ansehen** (erfundene Filiale, erfundene Namen). Es wird nichts gespeichert.

**Desktop oder Plan-Datei auf OneDrive?**

Das ist kein Problem und meist sogar ein Vorteil: OneDrive sichert die Datei und hebt ältere Fassungen auf
(Rechtsklick auf die Datei → „Versionsverlauf“). Bitte beachten:

- **Immer nur an einem Computer gleichzeitig öffnen.** Sonst überschreibt der eine die Änderungen des anderen,
  oder OneDrive legt eine zweite Datei an (z. B. „Dienstplan-Laptop.json“). Der Dienstplaner warnt davor nicht.
- Vor dem Wechsel an einen anderen Computer warten, bis OneDrive fertig synchronisiert hat (grüner Haken an der Datei).
- Bei der Verknüpfung oben steht dann OneDrive im Pfad, z. B. `C:/Users/Benutzername/OneDrive/Desktop/Dienstplaner.html`
  (bei Firmenkonten „OneDrive - Firmenname“). Die Startseite zeigt den richtigen Pfad an.
- Die Datei liegt damit auch in der Cloud. Sie enthält Namen, Urlaub und Krankheitstage, also am besten kurz klären,
  ob das im Betrieb in Ordnung ist. Gehälter sind mit dem Passwort verschlüsselt.

**Mitarbeiter-Arten**

- **Stammkraft** (Vollzeit, Teilzeit, Minijob): öffnet/schließt, wenn eingearbeitet. Höchstens 3 pro Tag.
  Haken **In Einarbeitung**: arbeitet immer mit einer eingearbeiteten Kraft zusammen, zählt nicht zu den 3.
- **Werkstudent**: kurze Aushilfe-Schichten, zusätzlich.
- **Bevorzugte Schicht**: hauptsächlich Früh, Mitte oder Spät; wird beachtet, soweit es geht.
- **Arbeitet nur zu festen Zeiten**: z. B. nur sonntags 13–20 Uhr oder nur mittwochs spät. Die Person wird nur dann
  eingeplant, aber nicht unbedingt jede Woche. Schichten außerhalb dieser Zeiten erscheinen als roter Fehler.

**Stunden:** Arbeit an Sonn- und Feiertagen zählt ×1,5 (6 Std. zählen als 9 Std.), das Gehalt bleibt gleich.
Der Faktor steht in den Einstellungen unter „Stunden“.

**Auswertung** (Reiter oben neben „Plan“)

- Beim ersten Öffnen ein Passwort festlegen, dann rechts die Bruttogehälter eintragen. Die Gehälter werden
  verschlüsselt in der Plan-Datei gespeichert – wer die Datei ohne Passwort öffnet, sieht sie nicht.
  Passwort vergessen: Gehälter löschen und neu eintragen, der Plan bleibt erhalten.
- Oben: Personalkosten im Monat (inkl. Arbeitgeberanteil, Minijobs automatisch bis zur Minijob-Grenze)
  und der **Mindestbedarf** – so wenige Stunden wie möglich, bei denen alle Besetzungsregeln eingehalten werden.
- **Im Blick behalten**: Stundenkonten über der erlaubten Abweichung, ab Oktober offener Urlaub, fehlender Urlaubsanspruch.
- **Stundenkonten**: Soll, Ist, Plus/Minus im Monat und Kontostand je Person, mit Euro-Wert (Stunden × Kosten pro Vertragsstunde).
- **Verlauf Teamkonto**: Summe aller Stundenkonten am Ende der letzten 12 geplanten Monate; als Tabelle mit Zuschlag und Abwesenheiten.
- **Urlaub und Krankheit**: Tage im Monat und im Jahr und Resturlaub. Den Anspruch bei der Person unter
  „Urlaubstage pro Jahr“ eintragen; gezählt wird an den Tagen, an denen Urlaub Stunden gutschreibt (meist Mo–Sa).
- **Was wäre wenn?**: Öffnungszeiten, Schichtbeginn/-ende, Mittelschichten und Besetzung
  ausprobieren und sehen, wie viele Stunden und Euro sich im Monat und im Jahr ändern. **Übernehmen** speichert sie als Einstellung.
- Weil alle feste Gehälter haben, wird eine Einsparung erst wirksam, wenn weniger Vertragsstunden nötig sind
  (z. B. bei der nächsten Einstellung oder Vertragsänderung).

**Assistent** (Testversion, Knopf oben im Plan)

- Wünsche, Urlaub und Krankmeldungen als Satz eintippen, z. B. „Anna möchte am 6. und 7. frei“ oder
  „Ben kann vom 17. bis 19. nicht früh“. Der Assistent trägt die Änderungen direkt ein und zeigt sie
  als Karte; **Rückgängig** auf der Karte nimmt sie wieder zurück. Fragen wie „Welche Wünsche gibt es diesen Monat?“ gehen auch.
- Braucht Internet und einen eigenen API-Schlüssel von console.anthropic.com (wenige Cent pro Nachricht).
  Der Schlüssel bleibt im Browser und steht nicht in der Plan-Datei.
- Datenschutz: Namen werden vor dem Senden durch Kürzel (P1, P2 …) ersetzt und in der Antwort wieder eingesetzt;
  unter jeder Nachricht zeigt „So gesendet“, was tatsächlich übertragen wurde. Gehälter werden nie gesendet,
  das Gespräch wird nicht gespeichert. Unbekannte Spitznamen oder Tippfehler kann die App nicht ersetzen.

**Wünsche**

- **Früh-, Mittel- oder Spätschicht**: an einem einzelnen Tag arbeitet die Person dann in dieser Schicht;
  über mehrere Tage gilt „wenn sie arbeitet, dann nur in dieser Schicht“.
- **Verbindlich** (und Urlaub/Krank): wird eingehalten; geht es nicht, erscheint ein roter Fehler.
- **Wenn möglich**: wird eingehalten, außer es würde ein größeres Problem entstehen
  (z. B. niemand zum Öffnen/Schließen, Lücke, Ruhezeit, Stunden zu weit daneben).
  Nicht erfüllte Wünsche erscheinen als gelber Hinweis.

## Development

```bash
npm install
npm run dev        # dev server
npm test           # unit tests (rules, scheduler, hours, file format)
npm run test:e2e   # builds dist/Dienstplaner.html and drives it via file:// in Chromium
npm run check      # type check
npm run build      # -> dist/Dienstplaner.html (single self-contained file)
```

Layout:

- `src/domain/` – pure TypeScript, no UI: data model, calendar and Berlin holidays, hours accounting,
  **rule checker** (`checker.ts`), **scheduler** (`scheduler.ts`, greedy start + simulated annealing that
  optimises the checker's own rules), edit actions used by drag & drop, and **costs** (`costs.ts`: salary
  costs, minimum need per day via exhaustive search over the shift templates, what-if levers) and **monitoring**
  (`monitor.ts`: hour accounts, trend, vacation/sick days and warnings for the Auswertung tab).
- `src/storage/` – JSON file format (versioned), the browser File System Access API with a
  download/upload fallback, and `vault.ts` (salaries encrypted with AES-GCM, key from the password via PBKDF2).
- `src/ui/` – Svelte 5 components.
- `src/assistant/` – chat assistant (Claude API, called from the browser with the user's own key):
  `people.ts` replaces names with codes, `tools.ts` reads the plan and collects changes, `session.ts` runs the conversation.
- `spike/speichertest.html` – standalone check whether a locked-down laptop allows saving to a file.

See `PLAN.md` for the rules and the sprint plan.
