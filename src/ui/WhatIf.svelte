<script lang="ts">
  // "Was wäre wenn?": try other opening hours, shift times and staffing levels and see
  // how many hours the shop would need at least. Nothing changes until "Übernehmen".
  import { store } from "./store.svelte";
  import NumberInput from "./NumberInput.svelte";
  import TimeInput from "./TimeInput.svelte";
  import { applyLevers, monthNeed, sameLevers, withLevers, yearNeed, WEEK_MON_FIRST, type Levers } from "../domain/costs";
  import { formatHours, formatSignedHours, monthLabel, WEEKDAY_LONG, WEEKDAY_SHORT } from "../domain/time";
  import { signedEuro } from "./money";

  let { levers = $bindable(), base, baseMonth, baseYear, hourlyCost, hasSalaries }: {
    levers: Levers;
    base: Levers;
    /** Minimum need of the selected month / its year with the current settings, in hours. */
    baseMonth: number;
    baseYear: number;
    hourlyCost: number;
    hasSalaries: boolean;
  } = $props();

  const current = $derived($state.snapshot(levers) as Levers);
  const changed = $derived(!sameLevers(current, base));
  const scenario = $derived(withLevers(store.plain, current));
  const need = $derived(monthNeed(scenario, store.month));
  const year = $derived(Number(store.month.slice(0, 4)));
  const yearHours = $derived(changed ? yearNeed(scenario, year) : baseYear);
  const deltaMonth = $derived(Math.round((need.creditedHours - baseMonth) * 10) / 10);
  const deltaYear = $derived(Math.round(yearHours - baseYear));
  const problemDays = $derived(need.days.filter((d) => d.problems.length > 0).length);

  const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  const monday = $derived(levers.openingHours[1]);
  const baseMonday = $derived(base.openingHours[1]);

  function apply() {
    store.update((d) => applyLevers(d, current));
    store.notify("Übernommen. „Plan erstellen“ passt den Plan an die neuen Einstellungen an.", "success");
  }

  function toggleClosed(day: number, closed: boolean) {
    levers.openingHours[day] = closed ? null : { ...(base.openingHours[day] ?? { open: 7 * 60, close: 20 * 60 }) };
  }
</script>

<div class="card whatif">
  <div class="head">
    <div>
      <h2>Was wäre wenn?</h2>
      <p class="muted">Einstellungen ausprobieren: Wie viele Stunden braucht der Laden dann mindestens? Der Plan bleibt dabei unverändert.</p>
    </div>
    <div class="actions">
      <button disabled={!changed} onclick={() => (levers = structuredClone(base))}>Zurücksetzen</button>
      <button class="primary" disabled={!changed} onclick={apply}>Übernehmen</button>
    </div>
  </div>

  <div class="result" class:active={changed} data-testid="whatif-result">
    <div>
      <span class="label">Mindestbedarf {monthLabel(store.month)}</span>
      <span class="big">{formatHours(Math.round(baseMonth * 10) / 10)}{#if changed}<span class="arrow">{" → "}</span>{formatHours(Math.round(need.creditedHours * 10) / 10)}{/if} Std.</span>
    </div>
    <div>
      <span class="label">Unterschied im Monat</span>
      <span class="big" class:good={changed && deltaMonth < 0} class:bad={changed && deltaMonth > 0}>{changed ? `${formatSignedHours(deltaMonth)} Std.` : "–"}</span>
      {#if changed && hasSalaries}<span class="sub">≈ {signedEuro(deltaMonth * hourlyCost)}</span>{/if}
    </div>
    <div>
      <span class="label">Im Jahr {year}</span>
      <span class="big" class:good={changed && deltaYear < 0} class:bad={changed && deltaYear > 0}>{changed ? `${formatSignedHours(deltaYear)} Std.` : "–"}</span>
      {#if changed && hasSalaries}<span class="sub">≈ {signedEuro(deltaYear * hourlyCost)}</span>{/if}
    </div>
  </div>
  {#if problemDays > 0}
    <p class="warn">An {problemDays} {problemDays === 1 ? "Tag" : "Tagen"} lassen sich mit diesen Einstellungen nicht alle Regeln erfüllen (z. B. Ziel-Besetzung über dem Maximum pro Tag).</p>
  {/if}
  <p class="note">Feste Gehälter: Weniger Bedarf spart erst Geld, wenn dadurch weniger Vertragsstunden nötig sind – z. B. bei der nächsten Einstellung oder Vertragsänderung.</p>

  <div class="levers">
    <fieldset>
      <legend>Schichtbeginn & -ende</legend>
      <div class="lever" class:changed={levers.openerLeadMinutes !== base.openerLeadMinutes}>
        <span class="name">Vorbereitung vor Öffnung</span>
        <span class="ctl"><NumberInput label="Vorbereitung vor Öffnung" width={64} step={15} value={levers.openerLeadMinutes} onchange={(v) => (levers.openerLeadMinutes = v)} /> Min.</span>
        {#if monday && baseMonday}
          <span class="eff">Frühschicht Mo ab {clock(monday.open - levers.openerLeadMinutes)}{#if levers.openerLeadMinutes !== base.openerLeadMinutes || monday.open !== baseMonday.open}{" "}(bisher {clock(baseMonday.open - base.openerLeadMinutes)}){/if}</span>
        {/if}
      </div>
      <div class="lever" class:changed={levers.closerTrailMinutes !== base.closerTrailMinutes}>
        <span class="name">Abschluss nach Schließung</span>
        <span class="ctl"><NumberInput label="Abschluss nach Schließung" width={64} step={15} value={levers.closerTrailMinutes} onchange={(v) => (levers.closerTrailMinutes = v)} /> Min.</span>
        {#if monday && baseMonday}
          <span class="eff">Spätschicht Mo bis {clock(monday.close + levers.closerTrailMinutes)}{#if levers.closerTrailMinutes !== base.closerTrailMinutes || monday.close !== baseMonday.close}{" "}(bisher {clock(baseMonday.close + base.closerTrailMinutes)}){/if}</span>
        {/if}
      </div>
      {#each levers.midShifts as m, i (m.id)}
        <div class="lever" class:changed={differs(m, base.midShifts[i])}>
          <span class="name">{m.name}</span>
          <span class="ctl">
            <TimeInput label="Beginn {m.name}" value={m.start} onchange={(v) => (levers.midShifts[i].start = v)} />
            <span class="muted">–</span>
            <TimeInput label="Ende {m.name}" value={m.end} onchange={(v) => (levers.midShifts[i].end = v)} />
          </span>
        </div>
      {/each}
    </fieldset>

    <fieldset>
      <legend>Öffnungszeiten</legend>
      {#each WEEK_MON_FIRST as d (d)}
        {@const h = levers.openingHours[d]}
        <div class="day" class:changed={differs(h, base.openingHours[d])}>
          <span class="wd">{WEEKDAY_SHORT[d]}</span>
          {#if h}
            <TimeInput label="Öffnung {WEEKDAY_LONG[d]}" value={h.open} onchange={(v) => (levers.openingHours[d]!.open = v)} />
            <span class="muted">–</span>
            <TimeInput label="Schließung {WEEKDAY_LONG[d]}" value={h.close} onchange={(v) => (levers.openingHours[d]!.close = v)} />
          {:else}
            <span class="closed">geschlossen</span>
          {/if}
          <label class="check"><input type="checkbox" checked={!h} onchange={(e) => toggleClosed(d, e.currentTarget.checked)} /> zu</label>
        </div>
      {/each}
      <p class="hint">Feiertage richten sich nach dem Sonntag, außer sie haben eigene Zeiten in den Einstellungen.</p>
    </fieldset>

    <fieldset>
      <legend>Besetzung</legend>
      <div class="lever" class:changed={levers.maxRegularStaffPerDay !== base.maxRegularStaffPerDay}>
        <span class="name">Max. Stammkräfte pro Tag</span>
        <span class="ctl"><NumberInput label="Max. Stammkräfte pro Tag" width={64} min={1} value={levers.maxRegularStaffPerDay} onchange={(v) => (levers.maxRegularStaffPerDay = v)} /></span>
      </div>
      <div class="lever" class:changed={differs(levers.targetStaffPerWeekday, base.targetStaffPerWeekday)}>
        <span class="name">Ziel-Besetzung (Personen)</span>
        <span class="targets">
          {#each WEEK_MON_FIRST as d (d)}
            <span class="t"><small>{WEEKDAY_SHORT[d]}</small><NumberInput label="Ziel-Besetzung {WEEKDAY_LONG[d]}" width={46} value={levers.targetStaffPerWeekday[d]} onchange={(v) => (levers.targetStaffPerWeekday[d] = v)} /></span>
          {/each}
        </span>
      </div>
      <div class="lever" class:changed={levers.maxAloneMinutes !== base.maxAloneMinutes}>
        <span class="name">Höchstens allein</span>
        <span class="ctl"><NumberInput label="Höchstens allein" width={64} step={0.5} value={levers.maxAloneMinutes / 60} onchange={(v) => (levers.maxAloneMinutes = Math.round(v * 60))} /> Std.</span>
      </div>
      <div class="lever" class:changed={levers.minHandoverMinutes !== base.minHandoverMinutes}>
        <span class="name">Übergabe gemeinsam</span>
        <span class="ctl"><NumberInput label="Übergabe gemeinsam" width={64} step={15} value={levers.minHandoverMinutes} onchange={(v) => (levers.minHandoverMinutes = v)} /> Min.</span>
      </div>
    </fieldset>
  </div>
</div>

<style>
  .whatif { display: flex; flex-direction: column; gap: 14px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .head p { margin: 4px 0 0; font-size: 13px; }
  .actions { display: flex; gap: 8px; flex: none; }
  .result { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; }
  .result.active { border-color: var(--accent); background: var(--accent-soft); }
  .result > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .label { font-size: 12px; font-weight: 600; color: var(--muted); }
  .big { font-size: 22px; font-weight: 700; letter-spacing: -0.01em; }
  .arrow { color: var(--muted); font-weight: 500; }
  .big.good { color: var(--ok); }
  .big.bad { color: var(--error); }
  .sub { font-size: 13px; font-weight: 600; color: var(--text); }
  .note { margin: 0; font-size: 12.5px; color: var(--muted); }
  .warn { margin: 0; font-size: 13px; color: var(--warn); background: var(--warn-soft); border-radius: 10px; padding: 8px 12px; }
  .levers { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; }
  fieldset { border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px 14px; margin: 0; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  legend { font-weight: 700; font-size: 13px; padding: 0 4px; }
  .lever { display: flex; flex-direction: column; gap: 4px; border-left: 3px solid transparent; padding-left: 8px; margin-left: -11px; }
  .lever.changed, .day.changed { border-left-color: var(--accent); }
  .name { font-size: 12.5px; font-weight: 600; color: var(--muted); }
  .ctl { display: flex; align-items: center; gap: 6px; font-size: 13px; }
  .eff { font-size: 12px; color: var(--muted); }
  .day { display: flex; align-items: center; gap: 6px; border-left: 3px solid transparent; padding-left: 8px; margin-left: -11px; min-height: 34px; }
  .wd { width: 24px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
  .closed { color: var(--muted); font-size: 13px; width: 150px; }
  .check { display: flex; align-items: center; gap: 4px; font-size: 12.5px; color: var(--muted); margin-left: auto; }
  .targets { display: flex; flex-wrap: wrap; gap: 4px; }
  .t { display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .t small { font-size: 11px; color: var(--muted); }
  .hint { margin: 0; font-size: 11.5px; color: var(--muted); }
  @media (max-width: 760px) {
    .head { flex-direction: column; }
    .result { grid-template-columns: 1fr; }
  }
</style>
