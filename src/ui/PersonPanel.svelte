<script lang="ts">
  import { store } from "./store.svelte";
  import Icon from "./Icon.svelte";
  import type { Wish } from "../domain/types";
  import { TRAINING_HINT, kindHint, kindLabel } from "./labels";
  import { monthAccount } from "../domain/hours";
  import { dayInfo, shiftType } from "../domain/calendar";
  import { addMonths, dayLabel, daysOfMonth, formatHours, formatSignedHours } from "../domain/time";
  import { describeWish, isAbsence } from "../domain/wishes";
  import { describeFixedTimes, hasFixedTimes, SHIFT_TYPE_LABELS } from "../domain/availability";

  let { employeeId }: { employeeId: string } = $props();

  const data = $derived(store.plain);
  const emp = $derived(store.employee(employeeId));
  const acc = $derived(emp ? monthAccount(data, store.month, emp) : null);
  const monthStart = $derived(daysOfMonth(store.month)[0]);
  const prevOpen = $derived.by(() => {
    const prev = data.months[addMonths(store.month, -1)];
    return prev !== undefined && !prev.closed;
  });
  const hoursIssue = $derived(store.check.violations.some((v) => v.code === "HOURS_RANGE" && v.employeeId === employeeId));

  /** This person's wishes from this month on. */
  const wishes = $derived(
    data.wishes.filter((w) => w.employeeId === employeeId && w.to >= monthStart).sort((a, b) => a.from.localeCompare(b.from)),
  );

  const counts = $derived.by(() => {
    const c = { early: 0, mid: 0, late: 0 };
    for (const a of data.months[store.month]?.assignments ?? []) {
      if (a.employeeId === employeeId) c[shiftType(a, dayInfo(data, a.date))]++;
    }
    return c;
  });

  const visibleIds = $derived(store.visibleEmployees.map((e) => e.id));

  /** Swap the column with the next visible neighbour on the left (-1) or right (+1). */
  function move(delta: -1 | 1) {
    const pos = visibleIds.indexOf(employeeId);
    const neighbour = visibleIds[pos + delta];
    if (!neighbour) return;
    store.update((d) => {
      const i = d.employees.findIndex((e) => e.id === employeeId);
      const j = d.employees.findIndex((e) => e.id === neighbour);
      [d.employees[i], d.employees[j]] = [d.employees[j], d.employees[i]];
    });
  }

  function period(w: Wish): string {
    return w.from === w.to ? dayLabel(w.from) : `${dayLabel(w.from)} – ${dayLabel(w.to)}`;
  }

  const percent = $derived(acc && acc.target > 0 ? Math.min(100, (acc.credited / acc.target) * 100) : 0);
</script>

{#if emp && acc}
  <div class="panel" aria-label="Person {emp.name}">
    <header>
      <span class="avatar">{emp.short}</span>
      <div class="who">
        <h2>{emp.name}</h2>
        <span class="muted">{formatHours(acc.credited)} von {formatHours(acc.target)} Std. im Monat</span>
      </div>
      <button class="iconbtn" aria-label="Schließen" onclick={() => (store.selected = null)}><Icon name="x" /></button>
    </header>

    <div class="bar" role="presentation"><i style:width="{percent}%" class:bad={hoursIssue}></i></div>
    <dl>
      <div><dt>Saldo</dt><dd data-testid="balance">{formatSignedHours(acc.balance)}</dd></div>
      <div>
        <dt title={prevOpen ? "Der Vormonat ist noch nicht abgeschlossen – der Übertrag kann sich noch ändern." : ""}>Übertrag{prevOpen ? " (vorläufig)" : ""}</dt>
        <dd data-testid="carry">{formatSignedHours(acc.carryIn)}</dd>
      </div>
      {#if emp.kind !== "student"}
        <div class="line"><dt>Schichten</dt><dd>Früh {counts.early} · Mitte {counts.mid} · Spät {counts.late}</dd></div>
      {/if}
      {#if acc.bonusHours > 0}
        <div class="line">
          <dt title="Stunden an Sonn- und Feiertagen zählen ×{String(data.settings.sundayHolidayFactor).replace('.', ',')}">So/Feiertag</dt>
          <dd>+{formatHours(acc.bonusHours)} Std. angerechnet</dd>
        </div>
      {/if}
    </dl>

    <div class="chips">
      <span class="val" title={emp.inTraining ? TRAINING_HINT : kindHint(emp.kind)}>{kindLabel(emp.kind)}{emp.inTraining ? " · in Einarbeitung" : ""}</span>
      {#if emp.kind !== "student"}
        <span class="chip" class:no={!emp.canOpen} title={emp.canOpen ? "Für die Öffnung eingearbeitet" : "Nicht für die Öffnung eingearbeitet"}>{#if emp.canOpen}<Icon name="check" size={14} />{/if}Öffnen</span>
        <span class="chip" class:no={!emp.canClose} title={emp.canClose ? "Für die Schließung eingearbeitet" : "Nicht für die Schließung eingearbeitet"}>{#if emp.canClose}<Icon name="check" size={14} />{/if}Schließen</span>
        {#if emp.preference !== "none"}<span class="chip pref">Bevorzugt {SHIFT_TYPE_LABELS[emp.preference]}</span>{/if}
      {/if}
      {#if hasFixedTimes(emp)}<span class="chip pref" title="Wird nur zu diesen Zeiten eingeplant">Nur {describeFixedTimes(emp)}</span>{/if}
    </div>

    <div class="wishes">
      <div class="wishes-head">
        <span class="label">Wünsche</span>
        <button class="small addwish" onclick={() => store.addWish(employeeId)}><Icon name="plus" size={14} /> Wunsch</button>
      </div>
      {#each wishes as w (w.id)}
        <button class="wish" onclick={() => store.editWish(w)}>
          <span><b>{describeWish(w)}</b><small>{period(w)}{w.note ? ` · ${w.note}` : ""}</small></span>
          {#if !isAbsence(w.kind)}<span class="tag" class:hard={w.hard}>{w.hard ? "verbindlich" : "wenn möglich"}</span>{/if}
        </button>
      {:else}
        <p class="none">Keine Wünsche.</p>
      {/each}
    </div>

    <footer>
      <button class="edit" onclick={() => store.editEmployee(emp)}>Person bearbeiten</button>
      <button class="iconbtn" aria-label="Spalte nach links" title="Spalte nach links" disabled={visibleIds[0] === employeeId} onclick={() => move(-1)}><Icon name="left" /></button>
      <button class="iconbtn" aria-label="Spalte nach rechts" title="Spalte nach rechts" disabled={visibleIds[visibleIds.length - 1] === employeeId} onclick={() => move(1)}><Icon name="right" /></button>
    </footer>
  </div>
{/if}

<style>
  /* Kept low on purpose: the basic details must fit next to the plan without scrolling, even on a zoomed laptop. */
  .panel { display: flex; flex-direction: column; gap: 12px; }
  header { display: flex; align-items: center; gap: 12px; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; font-size: 14px; font-weight: 700; flex: none; }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .who .muted { font-size: 13px; }
  h2 { font-size: 16px; line-height: 1.3; overflow-wrap: anywhere; }
  .label { font-size: 12px; font-weight: 600; color: var(--muted); }
  .val { font-weight: 600; font-size: 13px; margin-right: 4px; }
  .bar { height: 6px; border-radius: 6px; background: var(--line); overflow: hidden; flex: none; }
  .bar i { display: block; height: 100%; background: var(--accent); border-radius: 6px; }
  .bar i.bad { background: var(--error); }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 20px; margin: 0; font-size: 13px; }
  dl > div { display: flex; justify-content: space-between; gap: 8px; }
  dl > .line { grid-column: 1 / -1; }
  dt { color: var(--muted); }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
  .chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--ok-soft); color: var(--ok); }
  .chip.no { background: var(--surface); color: var(--muted); border: 1px solid var(--line); }
  .chip.pref { background: var(--accent-soft); color: var(--accent); }
  .wishes { display: flex; flex-direction: column; gap: 5px; }
  .wishes-head { display: flex; align-items: center; justify-content: space-between; }
  .addwish { padding: 3px 9px; }
  .wish { justify-content: space-between; gap: 8px; text-align: left; white-space: normal; padding: 5px 10px; border-color: var(--line); font-weight: 400; line-height: 1.35; }
  .wish:hover:not(:disabled) { color: var(--text); }
  .wish b { display: block; font-weight: 600; font-size: 13px; }
  .wish small { display: block; color: var(--muted); font-size: 12px; }
  .tag { font-size: 11px; font-weight: 600; color: var(--muted); white-space: nowrap; }
  .tag.hard { color: var(--accent); }
  .none { margin: 0; color: var(--muted); font-size: 13px; }
  footer { display: flex; align-items: center; gap: 4px; }
  .edit { flex: 1; }

  @media (max-height: 640px) {
    .panel { gap: 8px; }
    .avatar { width: 36px; height: 36px; }
    .edit { padding-block: 5px; }
  }
</style>
