<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./store.svelte";
  import type { ISODate } from "../domain/types";
  import { dayInfo, shiftType } from "../domain/calendar";
  import Icon from "./Icon.svelte";
  import { absenceOn, creditFactor, paidMinutes } from "../domain/hours";
  import { clearCell, placeTemplate, setAbsence, setShiftTimes, shiftsAt, templateTimes, toggleLock } from "../domain/actions";
  import { formatHours, formatTime, longDateLabel, parseTime, shiftLabel } from "../domain/time";
  import { describeWish, isAbsence, wishApplies } from "../domain/wishes";
  import { exactShift } from "../domain/availability";
  import { describeViolation } from "../domain/messages";

  let { employeeId, date, anchor, onclose }: { employeeId: string; date: ISODate; anchor: DOMRect; onclose: () => void } = $props();

  const data = $derived(store.plain);
  const emp = $derived(store.employee(employeeId));
  const day = $derived(dayInfo(data, date));
  /** The person's own fixed hours on this weekday, e.g. 13–20. */
  const ownTime = $derived(emp ? exactShift(emp, day, data.settings) : null);
  const shift = $derived(shiftsAt(data, employeeId, date)[0]);
  const absence = $derived(absenceOn(data.wishes, employeeId, date));
  const wishes = $derived(data.wishes.filter((w) => w.employeeId === employeeId && !isAbsence(w.kind) && wishApplies(w, date)));
  const issues = $derived(store.check.violations.filter((v) => v.employeeId === employeeId && v.date === date));
  const templates = $derived(
    data.templates
      .map((t) => {
        const times = templateTimes(data, t.id, date);
        return { t, times, type: times === null ? "mid" : t.forStudents ? "student" : shiftType(times, day) };
      })
      .filter((x) => x.times !== null)
      .sort((a, b) => Number(a.t.forStudents !== (emp?.kind === "student")) - Number(b.t.forStudents !== (emp?.kind === "student"))),
  );

  // svelte-ignore state_referenced_locally
  let from = $state(shift ? formatTime(shift.start) : "");
  // svelte-ignore state_referenced_locally
  let to = $state(shift ? formatTime(shift.end) : "");
  let timeError = $state("");

  $effect(() => {
    from = shift ? formatTime(shift.start) : "";
    to = shift ? formatTime(shift.end) : "";
  });

  let box: HTMLDivElement;
  let pos = $state({ left: 0, top: 0 });
  onMount(() => {
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    let left = anchor.right + 8;
    if (left + w > window.innerWidth - 8) left = Math.max(8, anchor.left - w - 8);
    let top = Math.min(anchor.top, window.innerHeight - h - 8);
    pos = { left, top: Math.max(64, top) };
    box.querySelector<HTMLButtonElement>("button.tpl")?.focus();
  });

  function useTemplate(id: string) {
    store.update((d) => { placeTemplate(d, employeeId, date, id); });
    onclose();
  }

  function applyTimes() {
    const start = parseTime(from);
    const end = parseTime(to);
    if (start === null || end === null) {
      timeError = "Bitte gültige Uhrzeiten eingeben.";
      return;
    }
    if (end <= start) {
      timeError = "Das Ende muss nach dem Beginn liegen.";
      return;
    }
    timeError = "";
    store.update((d) => setShiftTimes(d, employeeId, date, start, end));
    onclose();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape") onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="backdrop" role="presentation" onclick={onclose}></div>
<div class="editor" bind:this={box} style:left="{pos.left}px" style:top="{pos.top}px" role="dialog" aria-label="Zelle bearbeiten">
  <div class="head">
    <div>
      <strong>{emp?.name}</strong>
      <div class="small muted">{longDateLabel(date)}{day.holiday ? ` · ${day.holiday.name}` : ""}{day.special ? ` · ${day.special.name}` : ""}</div>
    </div>
    <button class="iconbtn" aria-label="Schließen" onclick={onclose}><Icon name="x" /></button>
  </div>

  {#if !day.hours}
    <p class="muted">Der Laden ist an diesem Tag geschlossen.</p>
  {:else}
    <div class="tpls">
      {#if ownTime}
        <button class="tpl {emp?.kind === 'student' ? 'student' : shiftType(ownTime, day)}" class:current={shift?.start === ownTime.start && shift?.end === ownTime.end}
          onclick={() => { store.update((d) => setShiftTimes(d, employeeId, date, ownTime.start, ownTime.end)); onclose(); }}>
          Feste Zeit <span class="time">{shiftLabel(ownTime.start, ownTime.end)}</span>
        </button>
      {/if}
      {#each templates as { t, times, type } (t.id)}
        <button class="tpl {type}" class:current={shift?.start === times!.start && shift?.end === times!.end} onclick={() => useTemplate(t.id)}>
          {t.name} <span class="time">{shiftLabel(times!.start, times!.end)}</span>
        </button>
      {/each}
    </div>
    <div class="times">
      <input type="text" inputmode="numeric" placeholder="hh:mm" aria-label="Beginn" bind:value={from} onkeydown={(e) => e.key === "Enter" && applyTimes()} />
      <span class="muted">–</span>
      <input type="text" inputmode="numeric" placeholder="hh:mm" aria-label="Ende" bind:value={to} onkeydown={(e) => e.key === "Enter" && applyTimes()} />
      <button class="small" onclick={applyTimes}>Übernehmen</button>
    </div>
    {#if timeError}<div class="err small">{timeError}</div>{/if}
    {#if shift}
      {@const factor = creditFactor(data.settings, date)}
      <div class="small muted">
        Arbeitszeit: {formatHours(paidMinutes(shift, data.settings) / 60)} Std. (nach Pausenabzug){#if factor !== 1}, zählt als {formatHours((paidMinutes(shift, data.settings) * factor) / 60)} Std. ({day.holiday ? "Feiertag" : "Sonntag"} ×{String(factor).replace(".", ",")}){/if}
      </div>
    {/if}
  {/if}

  <div class="days">
    <button class="day free" class:current={!shift && !absence} onclick={() => { store.update((d) => clearCell(d, employeeId, date)); onclose(); }}>Frei</button>
    <button class="day vacation" class:current={absence === "vacation"} onclick={() => { store.update((d) => setAbsence(d, employeeId, date, "vacation")); onclose(); }}>Urlaub</button>
    <button class="day sick" class:current={absence === "sick"} onclick={() => { store.update((d) => setAbsence(d, employeeId, date, "sick")); onclose(); }}>Krank</button>
  </div>
  {#if shift}
    <button class="lockbtn" onclick={() => store.update((d) => toggleLock(d, shift.id))} title="Gesperrte Schichten bleiben beim automatischen Planen unverändert.">
      <Icon name={shift.locked ? "unlock" : "lock"} size={15} />{shift.locked ? "Entsperren" : "Sperren"}
    </button>
  {/if}

  {#if wishes.length}
    <div class="label">Wünsche</div>
    <ul>
      {#each wishes as w (w.id)}
        <li>{describeWish(w)}{w.note ? ` – ${w.note}` : ""} <span class="muted small">({w.hard ? "verbindlich" : "wenn möglich"})</span></li>
      {/each}
    </ul>
  {/if}

  {#if issues.length}
    <div class="issues">
      {#each issues as v, i (i)}
        <div class="issue {v.severity}"><Icon name="alert" size={15} /><span>{describeViolation(v, data)}</span></div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 40; }
  .editor {
    position: fixed; z-index: 41; width: 320px; background: var(--surface); border: 1px solid var(--line);
    border-radius: 14px; box-shadow: var(--shadow-pop); padding: 12px; display: flex; flex-direction: column; gap: 8px;
  }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 2px 2px 4px; }
  .label { font-size: 12px; font-weight: 600; color: var(--muted); margin-top: 4px; }
  .tpls { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
  .tpl { flex-direction: column; align-items: flex-start; gap: 0; border: 0; border-radius: 8px; padding: 7px 9px; font-size: 13px; text-align: left; }
  .tpl .time { font-size: 11.5px; font-weight: 500; opacity: 0.85; }
  .tpl.early { background: var(--early); color: var(--early-fg); }
  .tpl.mid { background: var(--mid); color: var(--mid-fg); }
  .tpl.late { background: var(--late); color: var(--late-fg); }
  .tpl.student { background: var(--student); color: var(--student-fg); }
  .tpl:hover:not(:disabled) { filter: brightness(0.96); color: inherit; }
  .tpl.early:hover { color: var(--early-fg); }
  .tpl.mid:hover { color: var(--mid-fg); }
  .tpl.late:hover { color: var(--late-fg); }
  .tpl.student:hover { color: var(--student-fg); }
  .current { box-shadow: 0 0 0 2px var(--accent); }
  .times { display: flex; align-items: center; gap: 6px; }
  .times input { width: 74px; text-align: center; padding: 6px 8px; }
  .days { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-top: 4px; }
  .day { border: 0; border-radius: 8px; padding: 7px; font-size: 13px; }
  .day.free { background: var(--surface-2); color: var(--muted); }
  .day.vacation { background: var(--vacation); color: var(--vacation-fg); }
  .day.sick { background: var(--sick); color: var(--sick-fg); }
  .day:hover:not(:disabled) { filter: brightness(0.96); }
  .day.vacation:hover { color: var(--vacation-fg); }
  .day.sick:hover { color: var(--sick-fg); }
  .day.free:hover { color: var(--text); }
  .lockbtn { border: 0; background: var(--surface-2); color: var(--muted); padding: 7px; font-size: 13px; }
  .err { color: var(--error); }
  ul { margin: 0; padding-left: 18px; font-size: 13px; }
  .issues { display: flex; flex-direction: column; gap: 4px; }
  .issue { display: flex; gap: 6px; align-items: flex-start; padding: 7px 9px; border-radius: 8px; font-size: 12.5px; }
  .issue.error { background: var(--error-soft); color: var(--error); }
  .issue.warning { background: var(--warn-soft); color: var(--warn); }
</style>
