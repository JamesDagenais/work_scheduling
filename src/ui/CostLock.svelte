<script lang="ts">
  // Salaries are confidential: first use sets a password, later visits unlock with it.
  import { store } from "./store.svelte";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";

  const setup = $derived(!store.plain.costVault);
  let password = $state("");
  let repeat = $state("");
  let error = $state("");
  let working = $state(false);
  let forgotDialog = $state(false);
  let first: HTMLInputElement | undefined = $state();

  $effect(() => first?.focus());

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = "";
    if (setup && password.length < 4) {
      error = "Bitte mindestens 4 Zeichen.";
      return;
    }
    if (setup && password !== repeat) {
      error = "Die beiden Passwörter stimmen nicht überein.";
      return;
    }
    working = true;
    try {
      if (setup) await store.setupCosts(password);
      else if (!(await store.unlockCosts(password))) error = "Falsches Passwort.";
    } catch (err) {
      error = `Das hat nicht geklappt: ${err instanceof Error ? err.message : err}`;
    } finally {
      working = false;
    }
  }

  function forget() {
    forgotDialog = false;
    store.resetCosts();
    password = "";
  }
</script>

<div class="lock">
  <form class="card" onsubmit={submit} aria-label={setup ? "Auswertung einrichten" : "Auswertung entsperren"}>
    <span class="icon"><Icon name="lock" size={22} /></span>
    {#if setup}
      <h2>Auswertung einrichten</h2>
      <p class="muted">Gehälter sind vertraulich. Sie werden verschlüsselt in der Plan-Datei gespeichert – wer die Datei öffnet, sieht sie nur mit diesem Passwort.</p>
      <label class="field"><span>Passwort</span><input bind:this={first} type="password" autocomplete="new-password" bind:value={password} /></label>
      <label class="field"><span>Passwort wiederholen</span><input type="password" autocomplete="new-password" bind:value={repeat} /></label>
      <p class="small muted">Gut merken: Ohne Passwort lassen sich die Gehälter nicht wiederherstellen, nur neu eintragen.</p>
    {:else}
      <h2>Auswertung ist geschützt</h2>
      <p class="muted">Bitte das Passwort eingeben, um Gehälter und Kosten zu sehen.</p>
      <label class="field"><span>Passwort</span><input bind:this={first} type="password" autocomplete="current-password" bind:value={password} /></label>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
    <button class="primary" type="submit" disabled={working || !password}>{setup ? "Schützen und weiter" : "Entsperren"}</button>
    {#if !setup}<button type="button" class="link" onclick={() => (forgotDialog = true)}>Passwort vergessen?</button>{/if}
  </form>
</div>

{#if forgotDialog}
  <Modal title="Passwort vergessen" onclose={() => (forgotDialog = false)}>
    <p>Ohne Passwort lassen sich die gespeicherten Gehälter nicht mehr lesen. Sie können gelöscht und danach mit einem neuen Passwort neu eingetragen werden. Der Dienstplan bleibt unverändert.</p>
    {#snippet actions()}
      <button onclick={() => (forgotDialog = false)}>Abbrechen</button>
      <button class="danger" onclick={forget}>Gehälter löschen</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .lock { min-height: calc(100vh - var(--bar-h)); display: grid; place-items: center; padding: 24px; background: var(--surface); }
  form { width: min(420px, 100%); display: flex; flex-direction: column; gap: 12px; box-shadow: var(--shadow); padding: 28px; }
  .icon { width: 44px; height: 44px; border-radius: 12px; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; }
  h2 { font-size: 19px; }
  p { margin: 0; }
  input { width: 100%; }
  .err { color: var(--error); font-weight: 600; }
  .link { border: 0; background: none; color: var(--muted); font-weight: 500; font-size: 13px; padding: 2px; align-self: center; }
</style>
