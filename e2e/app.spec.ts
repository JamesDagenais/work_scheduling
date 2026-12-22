import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { pathToFileURL } from "node:url";

const APP = pathToFileURL(path.resolve("dist/Dienstplaner.html")).href;

/** In-memory stand-in for the browser's file dialogs, so saving can be tested without real dialogs. */
function fakeFileSystem() {
  const files: Record<string, string> = {};
  (window as unknown as { __files: typeof files }).__files = files;
  const handle = (name: string) => ({
    kind: "file",
    name,
    async getFile() { return new File([files[name] ?? ""], name); },
    async createWritable() {
      let buffer = "";
      return { async write(text: string) { buffer += text; }, async close() { files[name] = buffer; } };
    },
    async queryPermission() { return "granted"; },
    async requestPermission() { return "granted"; },
  });
  Object.assign(window, {
    showSaveFilePicker: async (o: { suggestedName: string }) => handle(o.suggestedName),
    showOpenFilePicker: async () => [handle(Object.keys(files)[0])],
  });
}

async function openApp(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-14T10:00:00+01:00")); // plans January 2027
  await page.addInitScript(fakeFileSystem);
  await page.goto(APP);
}

async function openDemo(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: /Beispiel ansehen/ }).click();
  await expect(page.getByRole("heading", { name: "Januar 2027" })).toBeVisible();
}

const cell = (page: Page, employeeId: string, date: string) => page.locator(`td[data-cell="${employeeId}|${date}"]`);

/** Click a cell and pick a shift template in the popup. */
async function place(page: Page, target: ReturnType<typeof cell>, template: RegExp) {
  await target.click();
  await page.getByRole("dialog", { name: "Zelle bearbeiten" }).getByRole("button", { name: template }).click();
}

test("demo plan is generated automatically without errors", async ({ page }) => {
  await openDemo(page);
  await expect(page.getByTestId("check-status")).toHaveText("Noch nicht geplant");
  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page.getByRole("status")).toContainText("keine Fehler", { timeout: 30_000 });
  await expect(page.getByTestId("check-status")).not.toContainText("Fehler");
  // Hard wish: Ben has a doctor's appointment on the 13th, shown as a day-off wish
  await expect(cell(page, "e2", "2027-01-13")).toHaveText("Frei");
  // Anna's vacation
  await expect(cell(page, "e1", "2027-01-09")).toHaveText("Urlaub");
  // Felix is not trained for opening; Anna prefers early, Clara late
  await expect(page.locator('td[data-cell^="e6|"].early')).toHaveCount(0);
  await expect(page.locator('td[data-cell^="e1|"].late')).toHaveCount(0);
  await expect(page.locator('td[data-cell^="e3|"].early')).toHaveCount(0);
});

test("click to place, drag to move and swap, undo, delete key", async ({ page }) => {
  await openDemo(page);
  const a = cell(page, "e1", "2027-01-05");
  const b = cell(page, "e3", "2027-01-05");

  await place(page, a, /^Früh 6–15/);
  await expect(a).toContainText("6–15");

  await place(page, b, /Spät lang/);
  await expect(b).toContainText("12–20:30");

  // dropping onto an occupied cell swaps the two shifts
  await a.locator(".shift").dragTo(b);
  await expect(a).toContainText("12–20:30");
  await expect(b).toContainText("6–15");

  // moving to an empty cell
  await b.locator(".shift").dragTo(cell(page, "e2", "2027-01-05"));
  await expect(b).toHaveText("F");
  await expect(cell(page, "e2", "2027-01-05")).toContainText("6–15");

  await page.getByRole("button", { name: /Rückgängig/ }).click();
  await expect(b).toContainText("6–15");
  await page.keyboard.press("Control+y");
  await expect(b).toHaveText("F");

  // the Delete key clears a cell
  await a.focus();
  await page.keyboard.press("Delete");
  await expect(a).toHaveText("F");
});

test("conflicts are highlighted and explained", async ({ page }) => {
  await openDemo(page);
  // late shift followed by an early shift: only 9,5 h rest
  await place(page, cell(page, "e2", "2027-01-05"), /^Spät 14/);
  await place(page, cell(page, "e2", "2027-01-06"), /^Früh 6–15/);
  await expect(cell(page, "e2", "2027-01-06")).toHaveClass(/error/);
  // the whole day row is tinted red
  await expect(page.locator("#row-2027-01-06")).toHaveClass(/row-error/);
  await expect(page.locator("aside")).toContainText("Ruhezeit");
  await expect(page.locator("aside")).toContainText("9,5 Std. Ruhezeit");
});

test("a suggested fix is shown first and applied on the second click", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page.getByRole("status")).toContainText("Plan erstellt", { timeout: 30_000 });
  await expect(page.getByRole("status")).toBeHidden({ timeout: 10_000 });
  // late shift followed by an early shift: only 9,5 h rest
  await place(page, cell(page, "e2", "2027-01-05"), /^Spät 14/);
  await place(page, cell(page, "e2", "2027-01-06"), /^Früh 6–15/);
  await expect(page.getByTestId("check-status")).toContainText("Fehler");

  const aside = page.locator("aside");
  await aside.getByRole("button", { name: "Vorschlag" }).click();
  const box = aside.getByLabel("Vorschlag");
  await expect(box).toContainText(/Änderung/, { timeout: 15_000 });
  await expect(box).toContainText("danach keine Fehler");
  await expect(page.locator("td.suggested").first()).toBeVisible();

  await aside.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("status")).toContainText("keine Fehler mehr");
  await expect(page.getByTestId("check-status")).not.toContainText("Fehler");
  await expect(page.locator("td.suggested")).toHaveCount(0);
});

test("cell editor: template, custom times, vacation and lock", async ({ page }) => {
  await openDemo(page);
  const c = cell(page, "e4", "2027-01-05");
  await c.click();
  await page.getByRole("dialog", { name: "Zelle bearbeiten" }).getByRole("button", { name: /Mittel 10–18/ }).click();
  await expect(c).toContainText("10–18");

  await c.click();
  const editor = page.getByRole("dialog", { name: "Zelle bearbeiten" });
  await editor.getByLabel("Beginn").fill("9");
  await editor.getByLabel("Ende").fill("17.3");
  await editor.getByRole("button", { name: "Übernehmen" }).click();
  await expect(c).toContainText("9–17:30");

  await c.click();
  await page.getByRole("dialog", { name: "Zelle bearbeiten" }).getByRole("button", { name: /Sperren/ }).click();
  await page.keyboard.press("Escape");
  await expect(c.locator(".lock")).toBeVisible();

  await c.click();
  await page.getByRole("dialog", { name: "Zelle bearbeiten" }).getByRole("button", { name: "Urlaub" }).click();
  await expect(c).toHaveText("Urlaub");
});

test("people and wishes are managed from the plan", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("button", { name: "Person hinzufügen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Vollzeit, Teilzeit oder Minijob");
  await dialog.getByPlaceholder("Vorname Nachname").fill("Jana Test");
  await dialog.getByLabel("Stunden pro Monat").fill("60");
  await dialog.getByLabel("Öffnung (Frühschicht mit Vorbereitung)").uncheck();
  await dialog.getByLabel("Bevorzugte Schicht").selectOption({ label: "Hauptsächlich Spät" });
  await dialog.getByRole("button", { name: "Speichern" }).click();

  // the new person gets a column and is shown in the side panel
  await expect(page.locator("thead")).toContainText("JT");
  const panel = page.getByLabel("Person Jana Test");
  await expect(panel).toContainText("Stammkraft");
  await expect(panel.locator(".chip.no")).toHaveText("Öffnen");
  await expect(panel).toContainText("Bevorzugt Spät");

  // "in training" is a tick under Stammkraft (there is no separate Azubi type any more)
  await panel.getByRole("button", { name: "Person bearbeiten" }).click();
  const edit = page.getByRole("dialog");
  await expect(edit.getByLabel("Art").locator("option")).toHaveText(["Stammkraft", "Werkstudent"]);
  await edit.getByLabel("In Einarbeitung").check();
  await expect(edit).toContainText("Buddy");
  await edit.getByRole("button", { name: "Speichern" }).click();
  await expect(panel).toContainText("Stammkraft · in Einarbeitung");

  await panel.getByRole("button", { name: "Wunsch" }).click();
  const wish = page.getByRole("dialog");
  await expect(wish.getByLabel("Person")).toHaveValue(/.+/);
  await wish.getByLabel("Art").selectOption({ label: "Nicht nach … Uhr" });
  await wish.getByLabel("Von").fill("2027-01-11");
  await wish.getByLabel("Bis").fill("2027-01-17");
  await wish.getByLabel("Notiz").fill("Keine Abende");
  await wish.getByRole("button", { name: "Speichern" }).click();
  await expect(panel).toContainText("Nicht nach 17:00 Uhr");
  await expect(panel).toContainText("Keine Abende");

  // editing the wish from the panel, then deleting it
  await panel.getByRole("button", { name: /Nicht nach 17:00 Uhr/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Löschen" }).click();
  await expect(panel).toContainText("Keine Wünsche.");

  // closing the panel shows the check results again
  await panel.getByRole("button", { name: "Schließen" }).click();
  await expect(page.locator("aside")).toContainText("Prüfung");
});

test("middle shift wishes and fixed times are entered and planned", async ({ page }) => {
  await openDemo(page);
  const panel = (name: string) => page.getByLabel(`Person ${name}`);

  // Ben wants a middle shift on the 6th and prefers them in general
  await page.locator("thead").getByRole("button", { name: /Ben/ }).click();
  await panel("Ben Schulz").getByRole("button", { name: "Person bearbeiten" }).click();
  await page.getByRole("dialog").getByLabel("Bevorzugte Schicht").selectOption({ label: "Hauptsächlich Mitte" });
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await expect(panel("Ben Schulz")).toContainText("Bevorzugt Mitte");
  await panel("Ben Schulz").getByRole("button", { name: "Wunsch", exact: true }).click();
  const wish = page.getByRole("dialog");
  await wish.getByLabel("Art").selectOption({ label: "Mittelschicht" });
  await wish.getByLabel("Von").fill("2027-01-06");
  await wish.getByLabel("Bis").fill("2027-01-06");
  await expect(wish).toContainText("arbeitet an diesem Tag");
  await wish.getByRole("button", { name: "Speichern" }).click();
  await expect(panel("Ben Schulz")).toContainText("Mittelschicht");

  // Ida only works Sundays 13–20
  await page.locator("thead").getByRole("button", { name: /Ida/ }).click();
  await panel("Ida Neumann").getByRole("button", { name: "Person bearbeiten" }).click();
  const edit = page.getByRole("dialog");
  await edit.getByLabel("Arbeitet nur zu festen Zeiten").check();
  await edit.getByRole("button", { name: "Speichern" }).click();
  await expect(edit).toContainText("mindestens einen Wochentag");
  await edit.getByLabel("Sonntag", { exact: true }).check();
  await edit.getByLabel("Zeit am Sonntag").selectOption({ label: "Uhrzeit …" });
  await edit.getByLabel("Sonntag von").fill("13");
  await edit.getByLabel("Sonntag bis").fill("20");
  await edit.getByRole("button", { name: "Speichern" }).click();
  await expect(panel("Ida Neumann")).toContainText("Nur So 13–20");

  await page.getByRole("button", { name: "Plan erstellen" }).click();
  await expect(page.getByRole("status")).toContainText("Plan erstellt", { timeout: 30_000 });
  await expect(cell(page, "e2", "2027-01-06")).toHaveClass(/\bmid\b/);
  const ida = page.locator('td[data-cell^="e9|"] .shift');
  expect(await ida.count()).toBeGreaterThan(0);
  for (const text of await ida.allTextContents()) expect(text.trim()).toBe("13–20");

  // placing her on another day is reported
  await place(page, cell(page, "e9", "2027-01-05"), /Aushilfe Mittag/);
  await expect(cell(page, "e9", "2027-01-05")).toHaveClass(/error/);
  await page.getByTestId("check-status").click();
  await expect(page.locator("aside")).toContainText("Ida Neumann arbeitet nur So 13–20");
});

// CSS pixels left in the browser window of a 1920×1080 laptop at 125, 150 and 175 % Windows scaling
for (const [scaling, width, height] of [[125, 1536, 730], [150, 1280, 600], [175, 1097, 500]] as const) {
  test(`at ${scaling} % scaling the side panel shows a person without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openDemo(page);
    const top = page.locator(".drawer-top");
    const overflow = () => top.evaluate((el) => el.scrollHeight - el.clientHeight);
    for (const name of ["Anna", "Eva", "Greta", "Ida"]) { // wishes, vacation, in training, student
      await page.locator("thead").getByRole("button", { name: new RegExp(name) }).click();
      await expect(top.getByRole("button", { name: "Person bearbeiten" })).toBeInViewport({ ratio: 1 });
      expect(await overflow(), name).toBeLessThanOrEqual(0);
    }
    // next to the plan, not below it, and nothing is cut off at the right
    expect((await page.locator("aside").boundingBox())!.x).toBeGreaterThan(700);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    // the assistant stays reachable
    await expect(page.locator(".drawer-chat")).toBeInViewport();

    // back to a long list of errors: the list scrolls, but the assistant can still be used
    await page.getByTestId("check-status").click();
    await expect(top).toContainText("Prüfung");
    await expect(page.getByLabel("Anthropic API-Schlüssel")).toBeInViewport({ ratio: 1 });

  });
}

test("settings open behind the icon and lead back to the plan", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible();
  await page.getByRole("button", { name: "Zurück zum Plan" }).click();
  await expect(page.getByRole("heading", { name: "Januar 2027" })).toBeVisible();
});

test("a new plan is saved to a file and every change is autosaved", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Neuen Dienstplan anlegen …" }).click();
  await expect(page.getByRole("heading", { name: "Noch kein Team" })).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveText("Gespeichert");
  await expect(page.getByTestId("save-status")).toHaveAttribute("title", /Dienstplan\.json/);

  await page.getByRole("button", { name: "Person hinzufügen" }).first().click();
  await page.getByRole("dialog").getByPlaceholder("Vorname Nachname").fill("Paula Probe");
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();

  await expect.poll(() => page.evaluate(() => (window as unknown as { __files: Record<string, string> }).__files["Dienstplan.json"]))
    .toContain("Paula Probe");
  const saved = JSON.parse(await page.evaluate(() => (window as unknown as { __files: Record<string, string> }).__files["Dienstplan.json"]));
  expect(saved.format).toBe("dienstplaner");
  expect(saved.employees).toHaveLength(1);
});

test("closing a month freezes it and carries the balance over", async ({ page }) => {
  await openDemo(page);
  await place(page, cell(page, "e1", "2027-01-05"), /^Früh 6–15/);
  await page.getByRole("button", { name: "Mehr" }).click();
  await page.getByRole("menuitem", { name: "Monat abschließen …" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Monat abschließen" }).click();
  await expect(page.getByText("Abgeschlossen", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan erstellen" })).toBeDisabled();

  await page.getByRole("button", { name: "Nächster Monat" }).click();
  await expect(page.getByRole("heading", { name: "Februar 2027" })).toBeVisible();
  // Anna: +0,5 h from the example history + 8,5 h worked + 5 vacation days (8.–13.1., Sunday not credited) × 174/26 h − 174 h = −131,54 h
  await page.locator("thead").getByRole("button", { name: /Anna/ }).click();
  await expect(page.getByTestId("carry")).toHaveText("−131,54");
});

test.describe("in Firefox", () => {
  test.use({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:161.0) Gecko/20100101 Firefox/161.0" });

  test("the start screen asks to open the planner in Edge and shows the shortcut", async ({ page }) => {
    // Firefox has no File System Access API
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
      delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    });
    await page.goto(APP);
    await expect(page.getByTestId("firefox-hint")).toContainText("Bitte in Microsoft Edge öffnen");
    // not opened on Windows here, so the usual Windows desktop is shown as an example to adjust
    await expect(page.locator(".shortcut code")).toHaveText(/^"C:\\Program Files \(x86\)\\Microsoft\\Edge\\Application\\msedge\.exe" --app="file:\/\/\/C:\/Users\/Benutzername\/Desktop\/Dienstplaner\.html"$/);
    // the browser fallback still works
    await page.getByRole("button", { name: "Neuen Dienstplan anlegen" }).click();
    await expect(page.getByText("Nur in diesem Browser gespeichert.")).toBeVisible();
  });
});

test("the cost tab shows costs and what a later early shift saves", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("navigation", { name: "Ansicht" }).getByRole("button", { name: "Auswertung" }).click();
  // the example shop comes with example salaries, no password needed
  await expect(page.getByTestId("cost-total")).toHaveText(/16\.056\s€/);
  await expect(page.getByTestId("need")).toHaveText("596 Std.");
  await expect(page.getByRole("complementary").getByLabel("Anna Becker")).toHaveValue("2.900");

  // monitoring: the example history gives Ben overtime beyond the allowed 10 h in December
  await page.getByRole("button", { name: "Vorheriger Monat" }).click();
  const alerts = page.getByRole("region", { name: "Im Blick behalten" });
  await expect(alerts).toContainText("Ben hat 34 Plusstunden");
  await expect(alerts).toContainText("Urlaubstage offen bis Jahresende");
  await expect(page.getByTestId("balance-e2")).toHaveText("+33,7");
  await expect(page.getByRole("region", { name: "Verlauf" }).getByRole("button", { name: /^Dezember 2026: Teamkonto/ })).toBeVisible();
  await expect(page.getByTestId("vacation-left-e1")).toHaveText("19");
  await page.getByRole("button", { name: "Nächster Monat" }).click();

  // the info tip explains the minimum need and leads to the rules
  await page.getByRole("button", { name: "Was heißt Mindestbedarf?" }).click();
  const tip = page.getByRole("dialog", { name: "Was heißt Mindestbedarf?" });
  await expect(tip).toContainText("Höchstens 6 Std. allein");
  await tip.getByRole("button", { name: "Regeln bearbeiten" }).click();
  await expect(page.getByRole("heading", { name: "Regeln" })).toBeInViewport();
  await page.getByRole("button", { name: "Zurück zur Auswertung" }).click();

  const lead = page.getByLabel("Vorbereitung vor Öffnung");
  await lead.fill("30");
  await lead.press("Enter");
  const result = page.getByTestId("whatif-result");
  await expect(result).toContainText("596 → 579 Std.");
  await expect(result).toContainText("−17 Std.");
  await expect(result).toContainText(/≈ −332\s€/);

  // "Übernehmen" changes the real settings
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("status")).toContainText("Übernommen");
  await expect(page.getByTestId("need")).toHaveText("579 Std.");
  await page.getByRole("button", { name: "Einstellungen" }).click();
  await expect(page.getByLabel("Vorbereitung", { exact: true })).toHaveValue("30");
  await page.getByRole("button", { name: "Zurück zur Auswertung" }).click();
  await expect(page.getByTestId("whatif-result")).toBeVisible();
});

test("salaries are protected by a password and stored encrypted", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "Neuen Dienstplan anlegen …" }).click();
  await page.getByRole("button", { name: "Person hinzufügen" }).first().click();
  await page.getByRole("dialog").getByPlaceholder("Vorname Nachname").fill("Paula Probe");
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("navigation", { name: "Ansicht" }).getByRole("button", { name: "Auswertung" }).click();

  await page.getByLabel("Passwort", { exact: true }).fill("geheim");
  await page.getByLabel("Passwort wiederholen").fill("anders");
  await page.getByRole("button", { name: "Schützen und weiter" }).click();
  await expect(page.getByRole("alert")).toHaveText("Die beiden Passwörter stimmen nicht überein.");
  await page.getByLabel("Passwort wiederholen").fill("geheim");
  await page.getByRole("button", { name: "Schützen und weiter" }).click();

  await page.getByLabel("Paula Probe").fill("2.400");
  await page.getByLabel("Paula Probe").press("Enter");
  await expect(page.getByTestId("cost-total")).toHaveText(/2\.904\s€/);
  const file = () => page.evaluate(() => (window as unknown as { __files: Record<string, string> }).__files["Dienstplan.json"]);
  await expect.poll(async () => JSON.parse(await file()).costVault?.data ?? null).not.toBeNull();
  expect(await file()).not.toContain("2400");

  await page.getByRole("button", { name: "Sperren" }).click();
  await expect(page.getByTestId("cost-total")).toHaveCount(0);
  await page.getByLabel("Passwort", { exact: true }).fill("falsch");
  await page.getByRole("button", { name: "Entsperren" }).click();
  await expect(page.getByRole("alert")).toHaveText("Falsches Passwort.");
  await page.getByLabel("Passwort", { exact: true }).fill("geheim");
  await page.getByRole("button", { name: "Entsperren" }).click();
  await expect(page.getByLabel("Paula Probe")).toHaveValue("2.400");
});

test("the assistant turns a sentence into a wish, sending no names", async ({ page }) => {
  const message = (content: object[], stop_reason: string) => ({
    id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5", content, stop_reason, stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  });
  const replies = [
    message([{ type: "tool_use", id: "tu_1", name: "add_wish", input: {
      person: "P1", kind: "off", from: "2027-01-06", to: "2027-01-07", time: null, binding: true, weekdays: [], note: "",
    } }], "tool_use"),
    message([{ type: "text", text: "Ich habe für P1 frei am 6. und 7. Januar vorbereitet." }], "end_turn"),
  ];
  const bodies: string[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    bodies.push(route.request().postData() ?? "");
    await route.fulfill({
      status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(replies[Math.min(bodies.length - 1, replies.length - 1)]),
    });
  });

  await openDemo(page);
  await page.getByLabel("Anthropic API-Schlüssel").fill("sk-ant-test");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page.getByRole("button", { name: "Anna möchte am 6. und 7. frei" }).click();
  await page.getByRole("button", { name: "Senden" }).click();

  const card = page.getByLabel("Änderung 1");
  await expect(card).toContainText("Anna Becker");
  await expect(card).toContainText("Frei · Mi, 06.01. – Do, 07.01.2027 · verbindlich");
  await expect(page.locator(".bubble").last()).toHaveText("Ich habe einen Eintrag gemacht.");
  await expect(page.getByText("P1 möchte am 6. und 7. frei")).toBeAttached();

  // nothing that left the browser contains a name or a salary
  expect(bodies).toHaveLength(1); // one model call: no extra round trip just to confirm
  for (const body of bodies) {
    expect(body).not.toMatch(/\b(Anna|Becker|Ben|Schulz|Clara|Wagner|AB|BS)\b/);
    expect(body).not.toMatch(/Gehalt|salary/i);
  }

  // the change is in the plan right away
  await expect(card).toContainText("Eingetragen");
  await expect(cell(page, "e1", "2027-01-06")).toHaveAttribute("title", /Wunsch: Frei/);
  await expect(cell(page, "e1", "2027-01-07")).toHaveAttribute("title", /Wunsch: Frei/);

  // "Rückgängig" on the card takes it back
  await card.getByRole("button", { name: "Rückgängig" }).click();
  await expect(card).toContainText("Rückgängig gemacht");
  await expect(cell(page, "e1", "2027-01-06")).not.toHaveAttribute("title", /Wunsch: Frei/);

  // the check results and the chat are shown together; the conversation stays
  await page.getByTestId("check-status").click();
  await expect(page.locator("aside")).toContainText("Prüfung");
  await expect(page.getByLabel("Änderung 1")).toContainText("Rückgängig gemacht");
});

test("print view shows only the plan", async ({ page }) => {
  await openDemo(page);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "Personaleinsatzplan Januar 2027" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan erstellen" })).toBeHidden();
  // the whole month fits on one A4 page
  const pdf = (await page.pdf({ format: "A4", preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
  await expect(page.locator("aside")).toBeHidden();
});
