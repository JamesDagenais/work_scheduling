<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./store.svelte";
  import NumberInput from "./NumberInput.svelte";
  import TimeInput from "./TimeInput.svelte";
  import Icon from "./Icon.svelte";
  import AppBar from "./AppBar.svelte";
  import type { AppData, OpeningHours, Settings, ShiftTemplate, Weekday } from "../domain/types";
  import { berlinHolidays } from "../domain/holidays";
  import { defaultSettings, defaultTemplates, newId } from "../domain/defaults";
  import { longDateLabel, WEEKDAY_LONG, WEEKDAY_SHORT } from "../domain/time";

  const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
  const s = $derived(store.plain.settings);
  let year = $state(Number(store.month.slice(0, 4)));
  const holidays = $derived(berlinHolidays(year));

  function set(change: (settings: Settings, data: AppData) => void) {
    store.update((d) => change(d.settings, d));
  }

  const hrs = (min: number) => Math.round((min / 60) * 100) / 100;
  const mins = (h: number) => Math.round(h * 60);

  // ---- opening hours ----
  function setOpen(day: Weekday, open: boolean) {
    set((x) => (x.openingHours[day] = open ? { open: 7 * 60, close: 20 * 60 } : null));
  }

  // ---- holidays ----
  type HolidayMode = "sunday" | "custom" | "closed";
  function holidayMode(id: string): HolidayMode {
    if (!(id in s.holidayHours)) return "sunday";
    return s.holidayHours[id] === null ? "closed" : "custom";
  }
  function setHolidayMode(id: string, mode: HolidayMode) {
    set((x) => {
      if (mode === "sunday") delete x.holidayHours[id];
      else if (mode === "closed") x.holidayHours[id] = null;
      else x.holidayHours[id] = { ...(x.openingHours[0] ?? { open: 10 * 60, close: 18 * 60 }) };
    });
  }

  // ---- special days ----
  let newSpecialDate = $state("");
  let newSpecialName = $state("");
  function addSpecial() {
    if (!newSpecialDate) return;
    const name = newSpecialName.trim() || "Sondertag";
    store.update((d) => {
      d.specialDays = d.specialDays.filter((x) => x.date !== newSpecialDate);
      d.specialDays.push({ date: newSpecialDate, name, hours: { open: 8 * 60, close: 14 * 60 } });
      d.specialDays.sort((a, b) => a.date.localeCompare(b.date));
    });
    newSpecialDate = "";
    newSpecialName = "";
  }

  // ---- templates ----
  function setTemplate(id: string, change: (t: ShiftTemplate) => void) {
    store.update((d) => {
      const t = d.templates.find((x) => x.id === id);
      if (t) change(t);
    });
  }
  function addTemplate() {
    store.update((d) => d.templates.push({ id: newId("t"), name: "Neue Schicht", start: 10 * 60, end: 16 * 60, startAtOpening: false, endAtClosing: false, forStudents: false }));
  }
  function removeTemplate(id: string) {
    store.update((d) => {
      d.templates = d.templates.filter((t) => t.id !== id);
      for (const e of d.employees) e.allowedTemplateIds = e.allowedTemplateIds.filter((t) => t !== id);
    });
  }

  function resetRules() {
    const defaults = defaultSettings();
    set((x) => {
      const { openingHours, holidayHours } = x;
      Object.assign(x, defaults, { openingHours, holidayHours });
    });
  }
  function resetTemplates() {
    store.update((d) => (d.templates = defaultTemplates()));
  }

  const hoursOf = (h: OpeningHours | null | undefined) => h ?? { open: 8 * 60, close: 20 * 60 };

  // Opened from a link like "Regeln bearbeiten": jump to that section and highlight it briefly.
  onMount(() => {
    const id = store.settingsSection;
    store.settingsSection = null;
    const section = id ? document.getElementById(id) : null;
    if (!section) return;
    section.scrollIntoView({ block: "start" });
    section.classList.add("flash");
  });
</script>

<AppBar>
  <span class="divider"></span>
  <h1 class="bar-title">Einstellungen</h1>
  <span class="spacer"></span>
  <button class="primary" onclick={() => (store.tab = store.settingsReturn)}><Icon name="left" size={16} /> {store.settingsReturn === "costs" ? "Zurück zur Auswertung" : "Zurück zum Plan"}</button>
</AppBar>

<div class="page settings">

  <section class="card">
    <h2>Filiale</h2>
    <label class="field name"><span>Name (erscheint auf dem Ausdruck)</span>
      <input value={store.plain.shopName} placeholder="z. B. Filiale Berlin Mitte" onchange={(e) => store.update((d) => (d.shopName = (e.target as HTMLInputElement).value.trim()))} />
    </label>
  </section>

  <section class="card">
    <h2>Öffnungszeiten</h2>
    <table class="list compact">
      <thead><tr><th>Tag</th><th>Geöffnet</th><th>Öffnung</th><th>Schließung</th></tr></thead>
      <tbody>
        {#each WEEK as d (d)}
          {@const h = s.openingHours[d]}
          <tr>
            <td>{WEEKDAY_LONG[d]}</td>
            <td><input type="checkbox" aria-label="{WEEKDAY_LONG[d]} geöffnet" checked={h !== null} onchange={(e) => setOpen(d, (e.target as HTMLInputElement).checked)} /></td>
            <td>{#if h}<TimeInput label="Öffnung {WEEKDAY_LONG[d]}" value={h.open} onchange={(v) => set((x) => (x.openingHours[d]!.open = v))} />{/if}</td>
            <td>{#if h}<TimeInput label="Schließung {WEEKDAY_LONG[d]}" value={h.close} onchange={(v) => set((x) => (x.openingHours[d]!.close = v))} />{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="card">
    <div class="section-head">
      <h2>Feiertage in Berlin</h2>
      <select bind:value={year} aria-label="Jahr">
        {#each [year - 1, year, year + 1, year + 2].filter((y, i, a) => a.indexOf(y) === i) as y (y)}<option value={y}>{y}</option>{/each}
      </select>
    </div>
    <p class="small muted">Die Einstellung gilt für den Feiertag in jedem Jahr.</p>
    <table class="list compact">
      <thead><tr><th>Datum</th><th>Feiertag</th><th>Öffnungszeit</th><th></th></tr></thead>
      <tbody>
        {#each holidays as h (h.id)}
          {@const mode = holidayMode(h.id)}
          <tr>
            <td>{longDateLabel(h.date)}</td>
            <td>{h.name}</td>
            <td>
              <select value={mode} aria-label="Öffnungszeit {h.name}" onchange={(e) => setHolidayMode(h.id, (e.target as HTMLSelectElement).value as HolidayMode)}>
                <option value="sunday">wie Sonntag</option>
                <option value="custom">eigene Zeiten</option>
                <option value="closed">geschlossen</option>
              </select>
            </td>
            <td>
              {#if mode === "custom"}
                {@const hh = hoursOf(s.holidayHours[h.id])}
                <TimeInput label="Öffnung {h.name}" value={hh.open} onchange={(v) => set((x) => (x.holidayHours[h.id] = { ...hoursOf(x.holidayHours[h.id]), open: v }))} />
                –
                <TimeInput label="Schließung {h.name}" value={hh.close} onchange={(v) => set((x) => (x.holidayHours[h.id] = { ...hoursOf(x.holidayHours[h.id]), close: v }))} />
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="card">
    <h2>Sondertage</h2>
    <p class="small muted">Einzelne Tage mit besonderen Öffnungszeiten, z. B. Heiligabend, Silvester, Inventur.</p>
    {#if store.plain.specialDays.length}
      <table class="list compact">
        <thead><tr><th>Datum</th><th>Name</th><th>Geöffnet</th><th>Zeiten</th><th></th></tr></thead>
        <tbody>
          {#each store.plain.specialDays as sd, i (sd.date)}
            <tr>
              <td>{longDateLabel(sd.date)}</td>
              <td>{sd.name}</td>
              <td><input type="checkbox" aria-label="{sd.name} geöffnet" checked={sd.hours !== null} onchange={(e) => store.update((d) => (d.specialDays[i].hours = (e.target as HTMLInputElement).checked ? { open: 8 * 60, close: 14 * 60 } : null))} /></td>
              <td>
                {#if sd.hours}
                  <TimeInput label="Öffnung {sd.name}" value={sd.hours.open} onchange={(v) => store.update((d) => (d.specialDays[i].hours!.open = v))} />
                  –
                  <TimeInput label="Schließung {sd.name}" value={sd.hours.close} onchange={(v) => store.update((d) => (d.specialDays[i].hours!.close = v))} />
                {/if}
              </td>
              <td><button class="small danger" onclick={() => store.update((d) => d.specialDays.splice(i, 1))}>Entfernen</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
    <div class="row add">
      <input type="date" aria-label="Datum" bind:value={newSpecialDate} />
      <input placeholder="Name, z. B. Heiligabend" aria-label="Name" bind:value={newSpecialName} />
      <button onclick={addSpecial} disabled={!newSpecialDate}>Hinzufügen</button>
    </div>
  </section>

  <section class="card">
    <div class="section-head">
      <h2>Schichtvorlagen</h2>
      <div class="row"><button class="small" onclick={resetTemplates}>Standard wiederherstellen</button><button class="small" onclick={addTemplate}>+ Vorlage</button></div>
    </div>
    <p class="small muted">„Bei Öffnung“ beginnt {s.openerLeadMinutes} Min. vor Öffnung (Vorbereitung), „bei Schließung“ endet {s.closerTrailMinutes} Min. nach Schließung (Abschluss) – passt sich so an Sonntage und Feiertage an.</p>
    <table class="list compact">
      <thead><tr><th>Name</th><th>Beginn</th><th>Ende</th><th>Aushilfe (Werkstudenten)</th><th></th></tr></thead>
      <tbody>
        {#each store.plain.templates as t (t.id)}
          <tr>
            <td><input value={t.name} aria-label="Name" onchange={(e) => setTemplate(t.id, (x) => (x.name = (e.target as HTMLInputElement).value.trim() || x.name))} /></td>
            <td class="nowrap">
              <label class="check"><input type="checkbox" checked={t.startAtOpening} onchange={(e) => setTemplate(t.id, (x) => (x.startAtOpening = (e.target as HTMLInputElement).checked))} /> bei Öffnung</label>
              {#if !t.startAtOpening}<TimeInput label="Beginn {t.name}" value={t.start} onchange={(v) => setTemplate(t.id, (x) => (x.start = v))} />{/if}
            </td>
            <td class="nowrap">
              <label class="check"><input type="checkbox" checked={t.endAtClosing} onchange={(e) => setTemplate(t.id, (x) => (x.endAtClosing = (e.target as HTMLInputElement).checked))} /> bei Schließung</label>
              {#if !t.endAtClosing}<TimeInput label="Ende {t.name}" value={t.end} onchange={(v) => setTemplate(t.id, (x) => (x.end = v))} />{/if}
            </td>
            <td><input type="checkbox" aria-label="Aushilfe" checked={t.forStudents} onchange={(e) => setTemplate(t.id, (x) => (x.forStudents = (e.target as HTMLInputElement).checked))} /></td>
            <td><button class="small danger" onclick={() => removeTemplate(t.id)}>Entfernen</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="card" id="regeln">
    <div class="section-head">
      <h2>Regeln</h2>
      <button class="small" onclick={resetRules}>Standardwerte wiederherstellen</button>
    </div>

    <h3>Öffnen, Schließen, Übergabe</h3>
    <div class="rules">
      <span class="caption">Vorbereitung vor Öffnung</span><span><NumberInput label="Vorbereitung" value={s.openerLeadMinutes} step={15} onchange={(v) => set((x) => (x.openerLeadMinutes = v))} /> Min.</span>
      <span class="caption">Abschluss nach Schließung</span><span><NumberInput label="Abschluss" value={s.closerTrailMinutes} step={15} onchange={(v) => set((x) => (x.closerTrailMinutes = v))} /> Min.</span>
      <span class="caption">Mindest-Überschneidung bei Übergabe</span><span><NumberInput label="Überschneidung" value={s.minHandoverMinutes} step={15} onchange={(v) => set((x) => (x.minHandoverMinutes = v))} /> Min.</span>
    </div>

    <h3>Besetzung</h3>
    <div class="rules">
      <span class="caption">Max. Stammkräfte pro Tag <span class="muted small">(Personen in Einarbeitung und Werkstudenten zählen nicht)</span></span>
      <span><NumberInput label="Max. Stammkräfte" value={s.maxRegularStaffPerDay} min={1} onchange={(v) => set((x) => (x.maxRegularStaffPerDay = v))} /></span>
      <span class="caption">Ziel: höchstens allein <span class="muted small">(Hinweis)</span></span>
      <span><NumberInput label="Max. allein" value={hrs(s.maxAloneMinutes)} step={0.5} onchange={(v) => set((x) => (x.maxAloneMinutes = mins(v)))} /> Std.</span>
      <span class="caption">Ziel-Besetzung pro Tag <span class="muted small">(Personen ohne Werkstudenten, Hinweis)</span></span>
      <span class="week">
        {#each WEEK as d (d)}
          <span class="wd"><span class="small muted">{WEEKDAY_SHORT[d]}</span><NumberInput label="Ziel {WEEKDAY_LONG[d]}" width={52} value={s.targetStaffPerWeekday[d]} onchange={(v) => set((x) => (x.targetStaffPerWeekday[d] = v))} /></span>
        {/each}
      </span>
    </div>

    <h3>Stunden</h3>
    <div class="rules">
      <span class="caption">Erlaubte Abweichung der Monatsstunden</span>
      <span>± <NumberInput label="Toleranz" value={s.hoursToleranceHours} step={0.5} onchange={(v) => set((x) => (x.hoursToleranceHours = v))} /> Std.</span>
      <span class="caption">Ø Tagesstunden = Monatsstunden ÷</span>
      <span><NumberInput label="Teiler" value={s.absenceDivisor} min={1} onchange={(v) => set((x) => (x.absenceDivisor = v))} /> <span class="muted small">(für Urlaub/Krank)</span></span>
      <span class="caption">Sonn- und Feiertagsstunden zählen</span>
      <span>× <NumberInput label="Faktor Sonn- und Feiertag" value={s.sundayHolidayFactor} step={0.25} min={1} onchange={(v) => set((x) => (x.sundayHolidayFactor = v))} /> <span class="muted small">(1,5 = 6 Std. zählen als 9 Std.)</span></span>
      <span class="caption">Urlaub/Krank angerechnet an</span>
      <span class="row">
        {#each WEEK as d (d)}
          <label class="check"><input type="checkbox" checked={s.absenceCreditWeekdays.includes(d)} onchange={(e) => set((x) => (x.absenceCreditWeekdays = (e.target as HTMLInputElement).checked ? [...x.absenceCreditWeekdays, d] : x.absenceCreditWeekdays.filter((y) => y !== d)))} /> {WEEKDAY_SHORT[d]}</label>
        {/each}
      </span>
    </div>

    <h3>Arbeitszeitgesetz & Pausen</h3>
    <div class="rules">
      <span class="caption">Max. Arbeitszeit pro Tag</span>
      <span><NumberInput label="Max. Arbeitszeit" value={hrs(s.maxDailyWorkMinutes)} step={0.5} onchange={(v) => set((x) => (x.maxDailyWorkMinutes = mins(v)))} /> Std.</span>
      <span class="caption">Mindestruhezeit zwischen Schichten</span>
      <span><NumberInput label="Ruhezeit" value={hrs(s.minRestMinutes)} step={0.5} onchange={(v) => set((x) => (x.minRestMinutes = mins(v)))} /> Std.</span>
      <span class="caption">Max. Arbeitstage am Stück</span>
      <span><NumberInput label="Tage am Stück" value={s.maxConsecutiveDays} min={1} onchange={(v) => set((x) => (x.maxConsecutiveDays = v))} /></span>
      <span class="caption">Unbezahlte Pause</span>
      <span class="breaks">
        {#each s.breakRules as r, i (i)}
          <span class="row">
            Schicht länger als <NumberInput label="Ab Stunden" width={64} value={hrs(r.overMinutes)} step={0.5} onchange={(v) => set((x) => (x.breakRules[i].overMinutes = mins(v)))} /> Std.
            → <NumberInput label="Pause Minuten" width={64} value={r.breakMinutes} step={5} onchange={(v) => set((x) => (x.breakRules[i].breakMinutes = v))} /> Min.
            <button class="small ghost" aria-label="Pausenregel entfernen" onclick={() => set((x) => x.breakRules.splice(i, 1))}>✕</button>
          </span>
        {/each}
        <button class="small" onclick={() => set((x) => x.breakRules.push({ overMinutes: 6 * 60, breakMinutes: 30 }))}>+ Pausenregel</button>
      </span>
    </div>
  </section>
</div>

<style>
  .settings { max-width: 980px; }
  .divider { width: 1px; height: 24px; background: var(--line); }
  .bar-title { font-size: 15px; }
  .spacer { flex: 1; }
  section { margin-bottom: 16px; scroll-margin-top: calc(var(--bar-h) + 16px); }
  section:global(.flash) { animation: flash 1.8s ease-out; }
  @keyframes flash {
    from { box-shadow: 0 0 0 3px var(--accent); }
    to { box-shadow: 0 0 0 3px transparent; }
  }
  section h2 { margin-bottom: 8px; }
  h3 { margin: 16px 0 8px; font-size: 14px; color: var(--accent); }
  .section-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
  .section-head h2 { margin: 0; }
  .name input { max-width: 420px; }
  .compact th, .compact td { padding: 5px 8px; }
  .compact { border: 1px solid var(--line); }
  .nowrap { white-space: nowrap; }
  .check { display: inline-flex; align-items: center; gap: 4px; margin-right: 6px; }
  .add { margin-top: 10px; }
  .rules { display: grid; grid-template-columns: 330px 1fr; gap: 8px 16px; align-items: center; }
  .week { display: flex; gap: 6px; }
  .wd { display: flex; flex-direction: column; align-items: center; }
  .breaks { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
</style>
