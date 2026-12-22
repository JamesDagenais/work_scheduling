<script lang="ts">
  import { store } from "./store.svelte";
  import { describeViolation, VIOLATION_TITLES } from "../domain/messages";
  import { dayLabel, shiftLabel, WEEKDAY_SHORT, weekdayOf } from "../domain/time";
  import type { Violation } from "../domain/checker";
  import type { Assignment, ISODate } from "../domain/types";
  import { compactDays, emptyOpenDays, withoutEmptyDayNoise } from "../domain/summary";
  import { suggestFixes } from "../domain/scheduler";
  import { applySchedule } from "../domain/actions";
  import Icon from "./Icon.svelte";

  let showWarnings = $state(true);

  const emptyDays = $derived(emptyOpenDays(store.plain, store.month));
  const shown = $derived(withoutEmptyDayNoise(store.check.violations, emptyDays));
  const errors = $derived(shown.filter((v) => v.severity === "error"));
  const warnings = $derived(shown.filter((v) => v.severity === "warning"));
  const errorCount = $derived(errors.length + (emptyDays.length ? 1 : 0));

  // ---- suggested fix: first "Vorschlag" shows the changes, then "Übernehmen" applies them ----
  const suggestion = $derived(store.suggestion?.month === store.month ? store.suggestion : null);
  const useful = $derived(!!suggestion && suggestion.changes.length > 0 && suggestion.errorsAfter < suggestion.errorsBefore);

  function suggest() {
    const month = store.month;
    store.busy = "Lösung wird gesucht …";
    // Let the overlay appear before the (few seconds of) calculation starts.
    setTimeout(() => {
      try {
        store.suggestion = suggestFixes(store.plain, month, { seed: Math.floor(Math.random() * 1e9) });
      } catch (e) {
        store.notify(`Vorschlag fehlgeschlagen: ${e instanceof Error ? e.message : e}`, "error");
      } finally {
        store.busy = "";
      }
    }, 60);
  }

  function apply() {
    const s = suggestion;
    if (!s) return;
    store.update((d) => applySchedule(d, s.month, s.assignments));
    store.notify(
      s.errorsAfter === 0 ? "Vorschlag übernommen – keine Fehler mehr." : `Vorschlag übernommen – noch ${s.errorsAfter} Fehler.`,
      "success",
    );
  }

  const cellText = (list: Assignment[]) => (list.length ? list.map((a) => shiftLabel(a.start, a.end)).join(", ") : "frei");
  const firstName = (id: string) => store.employee(id)?.name.split(/\s+/)[0] ?? "–";
  const when = (date: ISODate) => `${WEEKDAY_SHORT[weekdayOf(date)]} ${dayLabel(date)}`;

  function where(v: Violation): string {
    return v.date ? when(v.date) : "Monat";
  }

  function focusRow(date: ISODate | undefined) {
    const row = date ? document.getElementById(`row-${date}`) : document.querySelector("tfoot");
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: "smooth" });
    row.classList.remove("flash");
    void (row as HTMLElement).offsetWidth;
    row.classList.add("flash");
  }
</script>

<div class="panel">
  <h2>Prüfung</h2>
  {#if store.check.violations.length === 0}
    <p class="all-ok"><Icon name="check" size={16} /> Alle Regeln erfüllt.</p>
  {:else}
    {#if errorCount > 0}
      <div class="group">
        <div class="group-head">
          <span class="group-title">Fehler ({errorCount})</span>
          {#if !store.monthClosed}
            {#if useful}
              <button class="primary small" onclick={apply}><Icon name="check" size={14} /> Übernehmen</button>
            {:else}
              <button class="small" onclick={suggest}><Icon name="spark" size={14} /> Vorschlag</button>
            {/if}
          {/if}
        </div>

        {#if suggestion}
          <div class="suggestion" aria-label="Vorschlag">
            {#if useful}
              <div class="sg-head">
                <b>{suggestion.changes.length} {suggestion.changes.length === 1 ? "Änderung" : "Änderungen"}</b>
                <span>– danach {suggestion.errorsAfter === 0 ? "keine Fehler" : `${suggestion.errorsAfter} Fehler`}{suggestion.warningsAfter ? `, ${suggestion.warningsAfter} Hinweis${suggestion.warningsAfter === 1 ? "" : "e"}` : ""}</span>
              </div>
              <ul>
                {#each suggestion.changes as c (c.employeeId + c.date)}
                  <li>
                    <button class="change" onclick={() => focusRow(c.date)}>
                      <span class="when">{when(c.date)}</span>
                      <b>{firstName(c.employeeId)}</b>
                      <span class="from">{cellText(c.before)}</span>
                      <Icon name="right" size={13} />
                      <span class="to">{cellText(c.after)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
              <button class="discard" onclick={() => (store.suggestion = null)}>Verwerfen</button>
            {:else}
              <p class="none">Keine bessere Lösung gefunden. Manche Fehler lassen sich mit dem aktuellen Team nicht vermeiden, z. B. wenn Stunden fehlen.</p>
            {/if}
          </div>
        {/if}

        {#if emptyDays.length}
          <button class="item error" onclick={() => focusRow(emptyDays[0])}>
            <Icon name="alert" size={16} />
            <span><b>Noch nicht besetzt:</b> {compactDays(emptyDays)}</span>
          </button>
        {/if}
        {#each errors as v, i (i)}
          <button class="item error" onclick={() => focusRow(v.date)}>
            <Icon name="alert" size={16} />
            <span><b>{where(v)}:</b> {VIOLATION_TITLES[v.code]} – {describeViolation(v, store.plain)}</span>
          </button>
        {/each}
      </div>
    {:else}
      <p class="all-ok"><Icon name="check" size={16} /> Keine Fehler.</p>
    {/if}
    {#if warnings.length}
      <div class="group">
        <label class="group-title"><input type="checkbox" bind:checked={showWarnings} /> Hinweise ({warnings.length})</label>
        {#if showWarnings}
          {#each warnings as v, i (i)}
            <button class="item warning" onclick={() => focusRow(v.date)}>
              <Icon name="alert" size={16} />
              <span><b>{where(v)}:</b> {VIOLATION_TITLES[v.code]} – {describeViolation(v, store.plain)}</span>
            </button>
          {/each}
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .panel { display: flex; flex-direction: column; gap: 12px; }
  .all-ok { display: flex; align-items: center; gap: 6px; color: var(--ok); font-weight: 600; margin: 0; }
  .group { display: flex; flex-direction: column; gap: 6px; }
  .group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; }
  .group-title { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .item {
    justify-content: flex-start; align-items: flex-start; gap: 8px; width: 100%; text-align: left; white-space: normal;
    border: 0; border-radius: 10px; padding: 9px 12px; font-size: 13px; font-weight: 400; line-height: 1.4;
  }
  .item :global(svg) { margin-top: 1px; }
  .item b { font-weight: 600; }
  .item.error { background: var(--error-soft); color: var(--error); }
  .item.warning { background: var(--warn-soft); color: var(--warn); }
  .item:hover:not(:disabled) { filter: brightness(0.97); color: inherit; }
  .item.error:hover:not(:disabled) { color: var(--error); }
  .item.warning:hover:not(:disabled) { color: var(--warn); }

  .suggestion { background: var(--surface); border: 1px solid var(--accent); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
  .sg-head { font-size: 13px; }
  .sg-head b { color: var(--accent); }
  .sg-head span { color: var(--muted); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .change {
    width: 100%; justify-content: flex-start; gap: 6px; border: 0; background: none; padding: 5px 6px; border-radius: 8px;
    font-size: 12.5px; font-weight: 400; white-space: normal; flex-wrap: wrap; text-align: left;
  }
  .change:hover:not(:disabled) { background: var(--surface-2); color: var(--text); }
  .change b { font-weight: 600; }
  .when { color: var(--muted); min-width: 64px; }
  .from { color: var(--muted); text-decoration: line-through; }
  .to { color: var(--accent); font-weight: 600; }
  .change :global(svg) { color: var(--muted); }
  .discard { align-self: flex-start; border: 0; background: none; padding: 2px 6px; font-size: 12.5px; color: var(--muted); font-weight: 500; }
  .none { margin: 0; font-size: 13px; color: var(--muted); }
</style>
