<script lang="ts">
  import type { Snippet } from "svelte";
  import { store } from "./store.svelte";
  import Icon from "./Icon.svelte";
  import { downloadFile, hasFileAccess, isCancel, pickNewFile, rememberHandle, writeHandle } from "../storage/fileStore";

  /** Extra menu entries above the file entries; they receive a function that closes the menu. */
  let { children }: { children?: Snippet<[() => void]> } = $props();

  let open = $state(false);
  const close = () => (open = false);

  const time = (d: Date | null) => (d ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "");
  const today = () => new Date().toISOString().slice(0, 10);

  async function backup() {
    close();
    const name = `Dienstplan_Sicherung_${today()}.json`;
    if (!hasFileAccess()) {
      downloadFile(name, store.plain);
      return;
    }
    try {
      const handle = await pickNewFile(name);
      await writeHandle(handle, store.plain);
      store.notify(`Sicherung „${handle.name}“ gespeichert.`, "success");
    } catch (e) {
      if (!isCancel(e)) store.notify(`Sicherung fehlgeschlagen: ${e instanceof Error ? e.message : e}`, "error");
    }
  }

  /** Demo / browser mode: turn the current data into a real file. */
  async function saveAsFile() {
    close();
    try {
      const handle = await pickNewFile("Dienstplan.json");
      await writeHandle(handle, store.plain);
      await rememberHandle(handle);
      store.open(store.plain, "file", handle, handle.name);
      store.notify(`Gespeichert als „${handle.name}“.`, "success");
    } catch (e) {
      if (!isCancel(e)) store.notify(`Speichern fehlgeschlagen: ${e instanceof Error ? e.message : e}`, "error");
    }
  }

  async function closeFile() {
    close();
    if (store.mode === "file") await store.save();
    store.close();
  }
</script>

<svelte:window onkeydown={(e) => e.key === "Escape" && close()} />

{#if store.mode === "file" && store.saveState === "error"}
  <button class="save-error" title={store.saveError} onclick={() => store.save()}>Nicht gespeichert – erneut versuchen</button>
{:else}
  <span class="save" data-testid="save-status"
    title={store.mode === "file" ? `${store.fileName} · gespeichert ${time(store.savedAt)}` : ""}>
    {#if store.mode === "file"}
      {#if store.saveState === "saving"}<span class="dot saving"></span>Speichert …{:else}<span class="dot ok"></span>Gespeichert{/if}
    {:else if store.mode === "local"}<span class="dot ok"></span>Im Browser gespeichert
    {:else if store.mode === "demo"}<span class="dot demo"></span>Beispiel{/if}
  </span>
{/if}

<div class="wrap">
  <button class="iconbtn" aria-label="Mehr" aria-haspopup="menu" aria-expanded={open} onclick={() => (open = !open)}><Icon name="more" size={20} /></button>
  {#if open}
    <div class="backdrop" role="presentation" onclick={close}></div>
    <div class="menu" role="menu">
      {#if children}
        {@render children(close)}
        <hr />
      {/if}
      {#if store.mode === "file"}<div class="info">{store.fileName}</div>{/if}
      {#if store.mode === "demo" && hasFileAccess()}
        <button role="menuitem" onclick={saveAsFile}>Als Datei speichern …</button>
      {:else}
        <button role="menuitem" onclick={backup}>{hasFileAccess() ? "Sicherung speichern …" : "Sicherung herunterladen"}</button>
      {/if}
      <button role="menuitem" onclick={closeFile}>Datei schließen</button>
    </div>
  {/if}
</div>

<style>
  .save { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
  .dot.ok { background: var(--ok); }
  .dot.saving { background: #c99a2e; }
  .dot.demo { background: var(--line-strong); }
  .save-error { border: 0; padding: 6px 12px; border-radius: 999px; background: var(--error-soft); color: var(--error); font-size: 12px; font-weight: 600; }
  .wrap { position: relative; }
  .backdrop { position: fixed; inset: 0; z-index: 30; }
  .menu {
    position: absolute; right: 0; top: calc(100% + 6px); z-index: 31; min-width: 230px;
    background: var(--surface); border: 1px solid var(--line); border-radius: 12px;
    box-shadow: var(--shadow-pop); padding: 6px; display: flex; flex-direction: column;
  }
  .menu :global(button) { justify-content: flex-start; border: 0; background: none; padding: 8px 10px; text-align: left; width: 100%; font-weight: 500; }
  .menu :global(button:hover:not(:disabled)) { background: var(--surface-2); color: var(--text); }
  .menu :global(button.danger) { color: var(--error); }
  hr { border: 0; border-top: 1px solid var(--line); margin: 6px 4px; width: auto; }
  .info { font-size: 12px; color: var(--muted); padding: 4px 10px 6px; overflow-wrap: anywhere; }
</style>
