<script lang="ts">
  import { store } from "./store.svelte";
  import Modal from "./Modal.svelte";
  import type { Employee, FixedTime, Weekday } from "../domain/types";
  import { initials } from "../domain/defaults";
  import { deleteEmployee, upsertEmployee } from "../domain/actions";
  import { formatTime, parseTime, WEEKDAY_LONG } from "../domain/time";
  import { KINDS, PREFERENCES, TRAINING_HINT, kindHint } from "./labels";

  let { employee, isNew, onclose }: { employee: Employee; isNew: boolean; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  let draft = $state<Employee>(structuredClone(employee));
  let formError = $state("");

  // ---- fixed working times: one row per weekday, times as typed ----
  const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];
  const SHIFTS: { id: FixedTime["shift"]; label: string }[] = [
    { id: "any", label: "Ganzer Tag" }, { id: "early", label: "Nur Früh" }, { id: "mid", label: "Nur Mitte" },
    { id: "late", label: "Nur Spät" }, { id: "hours", label: "Uhrzeit …" },
  ];
  // svelte-ignore state_referenced_locally
  let limited = $state(employee.fixedTimes.length > 0);
  // svelte-ignore state_referenced_locally
  let rows = $state(WEEK.map((weekday) => {
    const f = employee.fixedTimes.find((x) => x.weekday === weekday);
    const hours = f?.shift === "hours";
    return { weekday, on: !!f, shift: f?.shift ?? "any", from: hours ? formatTime(f.start) : "", to: hours ? formatTime(f.end) : "" };
  }));

  /** The entered fixed times, or an error message. */
  function readFixedTimes(): FixedTime[] | string {
    if (!limited) return [];
    const result: FixedTime[] = [];
    for (const r of rows) {
      if (!r.on) continue;
      const start = r.shift === "hours" ? parseTime(r.from) : 0;
      const end = r.shift === "hours" ? parseTime(r.to) : 0;
      if (start === null || end === null) return `Bitte für ${WEEKDAY_LONG[r.weekday]} gültige Uhrzeiten angeben.`;
      if (r.shift === "hours" && end <= start) return `${WEEKDAY_LONG[r.weekday]}: Das Ende muss nach dem Beginn liegen.`;
      result.push({ weekday: r.weekday, shift: r.shift, start, end });
    }
    return result.length ? result : "Bitte mindestens einen Wochentag für die festen Zeiten wählen.";
  }
  let confirmDelete = $state(false);

  function save() {
    const d = $state.snapshot(draft) as Employee;
    d.name = d.name.trim();
    if (!d.name) {
      formError = "Bitte einen Namen eingeben.";
      return;
    }
    d.short = (d.short.trim() || initials(d.name)).slice(0, 4);
    if (!(d.monthlyHours >= 0)) {
      formError = "Bitte gültige Monatsstunden eingeben.";
      return;
    }
    if (!(d.vacationDays >= 0)) d.vacationDays = 0;
    const fixedTimes = readFixedTimes();
    if (typeof fixedTimes === "string") {
      formError = fixedTimes;
      return;
    }
    d.fixedTimes = fixedTimes;
    if (d.kind === "student") {
      d.canOpen = false;
      d.canClose = false;
      d.inTraining = false;
      d.preference = "none";
    }
    store.update((x) => upsertEmployee(x, d));
    if (isNew) store.selected = d.id;
    onclose();
  }

  function onKindChange() {
    const regular = draft.kind === "regular";
    draft.canOpen = regular;
    draft.canClose = regular;
    if (draft.kind === "student") draft.preference = "none";
  }

  function toggleTemplate(id: string, on: boolean) {
    draft.allowedTemplateIds = on ? [...draft.allowedTemplateIds, id] : draft.allowedTemplateIds.filter((t) => t !== id);
  }

  function remove(mode: "delete" | "deactivate") {
    const id = employee.id;
    if (mode === "delete") store.update((x) => deleteEmployee(x, id));
    else store.update((x) => { const emp = x.employees.find((y) => y.id === id); if (emp) emp.active = false; });
    if (store.selected === id) store.selected = null;
    onclose();
  }
</script>

{#if confirmDelete}
  <Modal title="{employee.name} löschen?" onclose={() => (confirmDelete = false)}>
    <p>Beim Löschen werden die Wünsche und alle Schichten in nicht abgeschlossenen Monaten entfernt.</p>
    <p class="muted">Tipp: Wer das Unternehmen verlässt, kann stattdessen deaktiviert werden – dann bleibt die Historie erhalten.</p>
    {#snippet actions()}
      <button onclick={() => (confirmDelete = false)}>Abbrechen</button>
      {#if employee.active}<button onclick={() => remove("deactivate")}>Deaktivieren</button>{/if}
      <button class="danger" onclick={() => remove("delete")}>Endgültig löschen</button>
    {/snippet}
  </Modal>
{:else}
  <Modal title={isNew ? "Person hinzufügen" : "Person bearbeiten"} {onclose} width={560}>
    <div class="form">
      <label class="field wide"><span>Name</span><input bind:value={draft.name} placeholder="Vorname Nachname" /></label>
      <label class="field"><span>Kürzel</span><input bind:value={draft.short} maxlength="4" placeholder={initials(draft.name || "?")} /></label>
      <div class="field">
        <label for="employee-kind">Art</label>
        <select id="employee-kind" bind:value={draft.kind} onchange={onKindChange} aria-describedby="employee-kind-hint">
          {#each KINDS as k (k.id)}<option value={k.id}>{k.label}</option>{/each}
        </select>
        <p id="employee-kind-hint" class="hint small muted">{kindHint(draft.kind)}</p>
        {#if draft.kind === "regular"}
          <label class="check training"><input type="checkbox" bind:checked={draft.inTraining} /> In Einarbeitung</label>
          {#if draft.inTraining}<p class="hint small muted">{TRAINING_HINT}</p>{/if}
        {/if}
      </div>
      <label class="field"><span>Stunden pro Monat</span><input type="number" min="0" step="0.5" bind:value={draft.monthlyHours} /></label>
      <label class="field"><span>Startsaldo (Std.)</span><input type="number" step="0.25" bind:value={draft.openingBalance} title="Über-/Minusstunden vor dem ersten Monat in diesem Programm" /></label>
      <label class="field"><span>Urlaubstage pro Jahr</span><input type="number" min="0" step="1" bind:value={draft.vacationDays} placeholder="–" title="Gezählt wie Urlaub im Plan, also an den Tagen, an denen Urlaub Stunden gutschreibt" /></label>
      {#if draft.kind !== "student"}
        <div class="wide">
          <div class="field"><span>Eingearbeitet für</span></div>
          <div class="row">
            <label class="check"><input type="checkbox" bind:checked={draft.canOpen} /> Öffnung (Frühschicht mit Vorbereitung)</label>
            <label class="check"><input type="checkbox" bind:checked={draft.canClose} /> Schließung (Spätschicht mit Abschluss)</label>
          </div>
        </div>
        <label class="field wide"><span>Bevorzugte Schicht</span>
          <select bind:value={draft.preference}>
            {#each PREFERENCES as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
          </select>
        </label>
      {/if}
      <div class="wide">
        <label class="check"><input type="checkbox" bind:checked={limited} /> Arbeitet nur zu festen Zeiten</label>
        {#if limited}
          <p class="hint small muted">Wird nur an diesen Tagen und Zeiten eingeplant, aber nicht unbedingt jede Woche.</p>
          <div class="fixed">
            {#each rows as r (r.weekday)}
              <div class="fixed-row">
                <label class="check"><input type="checkbox" bind:checked={r.on} /> {WEEKDAY_LONG[r.weekday]}</label>
                {#if r.on}
                  <select bind:value={r.shift} aria-label="Zeit am {WEEKDAY_LONG[r.weekday]}">
                    {#each SHIFTS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
                  </select>
                  {#if r.shift === "hours"}
                    <input type="text" inputmode="numeric" placeholder="13:00" aria-label="{WEEKDAY_LONG[r.weekday]} von" bind:value={r.from} />
                    <span class="muted">–</span>
                    <input type="text" inputmode="numeric" placeholder="20:00" aria-label="{WEEKDAY_LONG[r.weekday]} bis" bind:value={r.to} />
                  {/if}
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
      <label class="check wide"><input type="checkbox" bind:checked={draft.active} /> Aktiv (wird eingeplant)</label>
      <details class="wide">
        <summary>Erlaubte Schichten</summary>
        <div class="tpls">
          {#each store.plain.templates as t (t.id)}
            <label class="check"><input type="checkbox" checked={draft.allowedTemplateIds.includes(t.id)} onchange={(e) => toggleTemplate(t.id, (e.target as HTMLInputElement).checked)} /> {t.name}</label>
          {/each}
        </div>
        <p class="small muted">Keine Auswahl = alle passenden Schichten.</p>
      </details>
      {#if formError}<p class="err wide">{formError}</p>{/if}
    </div>
    {#snippet actions()}
      {#if !isNew}<button class="danger push" onclick={() => (confirmDelete = true)}>Löschen …</button>{/if}
      <button onclick={onclose}>Abbrechen</button>
      <button class="primary" onclick={save}>Speichern</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .form { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 16px; }
  .wide { grid-column: 1 / -1; }
  .check { display: flex; align-items: center; gap: 6px; }
  .tpls { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; margin: 8px 0 6px; }
  .hint { margin: 2px 0 0; }
  .training { margin-top: 6px; font-weight: 600; }
  .field > label { font-size: 12px; color: var(--muted); font-weight: 600; }
  summary { cursor: pointer; font-size: 12px; color: var(--muted); font-weight: 600; }
  .fixed { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
  .fixed-row { display: flex; align-items: center; gap: 8px; min-height: 36px; }
  .fixed-row .check { width: 120px; flex: none; }
  .fixed-row select { width: 130px; }
  .fixed-row input[type="text"] { width: 72px; text-align: center; }
  .err { color: var(--error); margin: 0; }
  .push { margin-right: auto; }
  input:not([type="checkbox"]), select { width: 100%; }
</style>
