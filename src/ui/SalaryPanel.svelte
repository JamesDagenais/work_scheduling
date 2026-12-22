<script lang="ts">
  // Right-hand panel of the cost view: gross salaries per person and the assumptions behind the costs.
  import { store } from "./store.svelte";
  import Modal from "./Modal.svelte";
  import NumberInput from "./NumberInput.svelte";
  import { PAY_CATEGORY_LABELS, personCost, type CostData, type CostRates } from "../domain/costs";
  import { amountText, euro, euroCents, parseAmount } from "./money";

  let { costs }: { costs: CostData } = $props();

  const people = $derived(store.visibleEmployees.map((e) => personCost(e, costs)));
  const demo = $derived(store.mode === "demo");

  function setSalary(id: string, input: HTMLInputElement) {
    const value = parseAmount(input.value);
    if (value === undefined) {
      input.value = id in costs.salaries ? amountText(costs.salaries[id]) : "";
      return;
    }
    const salaries = { ...costs.salaries };
    if (value === null) delete salaries[id];
    else salaries[id] = value;
    void store.setCosts({ ...costs, salaries });
  }

  const setRate = (key: keyof CostRates, value: number) => void store.setCosts({ ...costs, rates: { ...costs.rates, [key]: value } });

  // ---- password change ----
  let pwDialog = $state(false);
  let pw = $state("");
  let pwRepeat = $state("");
  let pwError = $state("");
  async function changePassword() {
    if (pw.length < 4) return void (pwError = "Bitte mindestens 4 Zeichen.");
    if (pw !== pwRepeat) return void (pwError = "Die beiden Passwörter stimmen nicht überein.");
    await store.changeCostPassword(pw);
    pwDialog = false;
    store.notify("Passwort geändert.", "success");
  }
</script>

<div class="panel">
  <div>
    <h2>Gehälter</h2>
    <p class="hint">{demo ? "Beispielgehälter – im Beispiel wird nichts gespeichert." : "Brutto pro Monat. Verschlüsselt in der Datei gespeichert, nur mit Passwort sichtbar."}</p>
  </div>

  <ul class="people">
    {#each people as p (p.employee.id)}
      <li>
        <span class="avatar">{p.employee.short}</span>
        <div class="who">
          <label for="salary-{p.employee.id}">{p.employee.name}</label>
          {#if p.salary !== null}
            <small>{PAY_CATEGORY_LABELS[p.category]} +{p.rate.toLocaleString("de-DE")} %</small>
            <small>{euro(p.monthlyCost)} · {euroCents(p.hourlyCost)}/Std.</small>
          {:else}
            <small class="missing">Gehalt fehlt</small>
          {/if}
        </div>
        <span class="amount">
          <input id="salary-{p.employee.id}" type="text" inputmode="decimal" placeholder="–"
            value={p.salary !== null ? amountText(p.salary) : ""} onchange={(e) => setSalary(p.employee.id, e.currentTarget)} />
          <span class="muted">€</span>
        </span>
      </li>
    {/each}
  </ul>

  <details>
    <summary>Abgaben & Minijob-Grenze</summary>
    <div class="rates">
      <span>Arbeitgeberanteil Teil-/Vollzeit</span>
      <span><NumberInput label="Arbeitgeberanteil Teil-/Vollzeit" width={64} step={0.5} value={costs.rates.regular} onchange={(v) => setRate("regular", v)} /> %</span>
      <span>Arbeitgeberanteil Minijob</span>
      <span><NumberInput label="Arbeitgeberanteil Minijob" width={64} step={0.5} value={costs.rates.minijob} onchange={(v) => setRate("minijob", v)} /> %</span>
      <span>Arbeitgeberanteil Werkstudent</span>
      <span><NumberInput label="Arbeitgeberanteil Werkstudent" width={64} step={0.5} value={costs.rates.student} onchange={(v) => setRate("student", v)} /> %</span>
      <span>Minijob bis (2027: 633 €)</span>
      <span><NumberInput label="Minijob-Grenze" width={64} step={1} value={costs.minijobLimit} onchange={(v) => void store.setCosts({ ...costs, minijobLimit: v })} /> €</span>
    </div>
    <p class="hint">Gehälter bis zur Minijob-Grenze zählen als Minijob, egal welche Art.</p>
  </details>

  {#if !demo}
    <div class="foot">
      <button class="small" onclick={() => { pw = pwRepeat = pwError = ""; pwDialog = true; }}>Passwort ändern …</button>
    </div>
  {/if}
</div>

{#if pwDialog}
  <Modal title="Passwort ändern" onclose={() => (pwDialog = false)} width={420}>
    <div class="form">
      <label class="field"><span>Neues Passwort</span><input type="password" autocomplete="new-password" bind:value={pw} /></label>
      <label class="field"><span>Neues Passwort wiederholen</span><input type="password" autocomplete="new-password" bind:value={pwRepeat} /></label>
      {#if pwError}<p class="err" role="alert">{pwError}</p>{/if}
    </div>
    {#snippet actions()}
      <button onclick={() => (pwDialog = false)}>Abbrechen</button>
      <button class="primary" disabled={!pw} onclick={changePassword}>Ändern</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .panel { display: flex; flex-direction: column; gap: 16px; }
  h2 { font-size: 17px; margin-bottom: 4px; }
  .hint { font-size: 12.5px; color: var(--muted); line-height: 1.45; margin: 0; }
  .people { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  li { display: flex; align-items: center; gap: 10px; }
  .avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; font-size: 12px; font-weight: 700; flex: none; }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .who label { font-weight: 600; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: text; }
  .who small { font-size: 11.5px; color: var(--muted); line-height: 1.35; }
  .who small.missing { color: var(--warn); font-weight: 600; }
  .amount { display: flex; align-items: center; gap: 4px; flex: none; }
  .amount input { width: 78px; text-align: right; font-variant-numeric: tabular-nums; padding: 6px 8px; }
  details { border-top: 1px solid var(--line); padding-top: 12px; }
  summary { cursor: pointer; font-weight: 600; font-size: 13px; color: var(--muted); }
  .rates { display: grid; grid-template-columns: 1fr auto; gap: 6px 10px; align-items: center; font-size: 12.5px; margin: 10px 0 8px; }
  .rates > span:nth-child(even) { display: flex; align-items: center; gap: 4px; }
  .foot { border-top: 1px solid var(--line); padding-top: 12px; }
  .form { display: flex; flex-direction: column; gap: 12px; }
  .form input { width: 100%; }
  .err { color: var(--error); margin: 0; font-weight: 600; }
</style>
