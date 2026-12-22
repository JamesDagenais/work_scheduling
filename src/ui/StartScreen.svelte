<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./store.svelte";
  import { emptyAppData } from "../domain/defaults";
  import { addDemoHistory, demoCostData, demoData } from "../domain/demo";
  import {
    ensurePermission, hasFileAccess, isCancel, lastHandle, loadLocal, pickExistingFile, pickNewFile,
    readHandle, readUpload, rememberHandle, saveLocal, writeHandle,
  } from "../storage/fileStore";

  const fileAccess = hasFileAccess();
  // Firefox has no direct file access at all; Edge (installed on every Windows laptop) does.
  const firefox = typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent);
  // A desktop shortcut that opens exactly this file in Edge, in its own window like a program.
  const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const fromDisk = typeof location !== "undefined" && location.protocol === "file:";
  // On Windows the real location of this file; elsewhere the usual Windows desktop as an example to adjust.
  const WINDOWS_DEFAULT = "file:///C:/Users/Benutzername/Desktop/Dienstplaner.html";
  const here = fromDisk ? location.href.split("#")[0] : "";
  const shortcutTarget = fromDisk ? `"${EDGE}" --app="${/^file:\/\/\/[A-Za-z]:\//.test(here) ? here : WINDOWS_DEFAULT}"` : "";
  let copied = $state(false);
  async function copyTarget() {
    try {
      await navigator.clipboard.writeText(shortcutTarget);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      // clipboard blocked: the text can still be selected and copied by hand
    }
  }
  let recent = $state<FileSystemFileHandle | null>(null);
  let hasLocalCopy = $state(false);
  let error = $state("");
  let upload = $state<HTMLInputElement>();

  onMount(async () => {
    if (fileAccess) recent = await lastHandle();
    try {
      hasLocalCopy = loadLocal() !== null;
    } catch {
      hasLocalCopy = false;
    }
  });

  function fail(e: unknown) {
    if (isCancel(e)) return;
    error = e instanceof Error ? e.message : String(e);
  }

  async function createNew() {
    error = "";
    try {
      const handle = await pickNewFile("Dienstplan.json");
      const data = emptyAppData();
      await writeHandle(handle, data);
      await rememberHandle(handle);
      store.open(data, "file", handle, handle.name);
    } catch (e) {
      fail(e);
    }
  }

  async function openExisting() {
    error = "";
    try {
      const handle = await pickExistingFile();
      const data = await readHandle(handle);
      await rememberHandle(handle);
      store.open(data, "file", handle, handle.name);
    } catch (e) {
      fail(e);
    }
  }

  async function openRecent() {
    if (!recent) return;
    error = "";
    try {
      if (!(await ensurePermission(recent))) {
        error = "Der Zugriff auf die Datei wurde nicht erlaubt.";
        return;
      }
      const data = await readHandle(recent);
      store.open(data, "file", recent, recent.name);
    } catch (e) {
      fail(e);
      if (!isCancel(e)) error = `„${recent.name}“ konnte nicht geöffnet werden (verschoben oder gelöscht?). Bitte über „Vorhandene Datei öffnen“ auswählen.`;
    }
  }

  function startLocal() {
    const data = loadLocal() ?? emptyAppData();
    saveLocal(data);
    store.open(data, "local");
  }

  async function onUpload(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    error = "";
    try {
      const data = await readUpload(file);
      saveLocal(data);
      store.open(data, "local");
    } catch (err) {
      fail(err);
    } finally {
      if (upload) upload.value = "";
    }
  }

  function openDemo() {
    store.open(addDemoHistory(demoData(store.month), store.month), "demo", null, "", demoCostData());
  }
</script>

<div class="start">
  <div class="card intro">
    <div class="brand"><span class="logo">D</span><h1>Dienstplaner</h1></div>
    <p class="muted">Monatliche Personaleinsatzplanung – mit automatischer Prüfung aller Regeln. Läuft komplett auf diesem Rechner, ohne Internet.</p>

    {#if fileAccess}
      {#if recent}
        <div class="recent">
          <div>
            <div class="small muted">Zuletzt geöffnet</div>
            <strong>{recent.name}</strong>
          </div>
          <button class="primary" onclick={openRecent}>Öffnen</button>
        </div>
      {/if}
      <div class="actions">
        <button class={recent ? "" : "primary"} onclick={createNew}>Neuen Dienstplan anlegen …</button>
        <button onclick={openExisting}>Vorhandene Datei öffnen …</button>
      </div>
      <p class="small muted hint">Alle Daten werden in <b>einer Datei</b> gespeichert, die Sie selbst auswählen – am besten auf OneDrive oder einem Netzlaufwerk, damit sie gesichert wird. Änderungen werden automatisch gespeichert.</p>
    {:else}
      {#if firefox}
        <div class="warning" data-testid="firefox-hint">
          <strong>Bitte in Microsoft Edge öffnen.</strong>
          Firefox kann nicht direkt in eine Datei speichern. Rechtsklick auf <b>Dienstplaner.html</b> → „Öffnen mit“ → <b>Microsoft Edge</b>.
          Am bequemsten mit einer Desktop-Verknüpfung (unten).
        </div>
        <p class="small muted">Notfalls geht es auch hier: Die Daten bleiben dann nur in Firefox gespeichert und gehen verloren, wenn der Browserverlauf gelöscht wird – bitte regelmäßig über „Sicherung herunterladen“ eine Kopie ablegen.</p>
      {:else}
        <div class="warning">
          Dieser Browser erlaubt keinen direkten Dateizugriff (vermutlich eine Firmeneinstellung). Die Daten werden deshalb im Browser gespeichert –
          bitte regelmäßig über „Sicherung herunterladen“ eine Kopie ablegen.
        </div>
      {/if}
      <div class="actions">
        <button class={firefox ? "" : "primary"} onclick={startLocal}>{hasLocalCopy ? "Weiter mit den Daten im Browser" : "Neuen Dienstplan anlegen"}</button>
        <button onclick={() => upload?.click()}>Sicherung hochladen …</button>
        <input type="file" accept=".json,application/json" hidden bind:this={upload} onchange={onUpload} />
      </div>
    {/if}

    {#if error}<p class="error">{error}</p>{/if}

    {#if shortcutTarget}
      <details class="shortcut" open={firefox}>
        <summary>Desktop-Verknüpfung anlegen (öffnet den Dienstplaner in Edge wie ein Programm)</summary>
        <ol class="small">
          <li>Rechtsklick auf den Desktop → <b>Neu</b> → <b>Verknüpfung</b>.</li>
          <li>Bei „Speicherort“ diesen Text einfügen:
            <span class="target"><code>{shortcutTarget}</code><button class="small" onclick={copyTarget}>{copied ? "Kopiert" : "Kopieren"}</button></span>
          </li>
          <li><b>Weiter</b>, als Namen „Dienstplaner“ eingeben, <b>Fertig stellen</b>.</li>
        </ol>
        <p class="small muted">Die Datei Dienstplaner.html danach nicht mehr verschieben – sonst die Verknüpfung neu anlegen.</p>
      </details>
    {/if}

    <div class="demo">
      <span class="small muted">Demo – wird nicht gespeichert</span>
      <div class="demo-actions">
        <button class="ghost" onclick={openDemo}>Beispiel ansehen</button>
      </div>
    </div>
  </div>
</div>

<style>
  .start { min-height: 100vh; display: flex; align-items: flex-start; justify-content: center; padding-top: 12vh; }
  .intro { width: 520px; max-width: calc(100vw - 32px); padding: 30px 32px; border-radius: 16px; box-shadow: var(--shadow); }
  .brand { display: flex; align-items: center; gap: 10px; }
  .logo { width: 34px; height: 34px; border-radius: 10px; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; font-weight: 700; font-size: 16px; }
  .intro > p { margin: 6px 0 20px; }
  .recent {
    display: flex; justify-content: space-between; align-items: center;
    border-radius: 12px; padding: 12px 14px; margin-bottom: 14px; background: var(--accent-soft);
  }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .hint { margin-top: 14px; }
  .warning { background: var(--warn-soft); color: var(--warn); padding: 10px 12px; border-radius: var(--radius); margin-bottom: 14px; }
  .error { color: var(--error); margin-top: 12px; }
  .shortcut { margin-top: 16px; font-size: 13px; }
  .shortcut summary { cursor: pointer; font-weight: 600; color: var(--muted); font-size: 12.5px; }
  .shortcut ol { margin: 8px 0 6px; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; }
  .shortcut p { margin: 0; }
  .target { display: flex; gap: 6px; align-items: flex-start; margin-top: 4px; }
  .target code { flex: 1; min-width: 0; word-break: break-all; font-size: 11.5px; background: var(--surface-2); border-radius: 6px; padding: 6px 8px; user-select: all; }
  .demo { margin-top: 18px; border-top: 1px solid var(--line); padding-top: 12px; }
  .demo-actions { display: flex; flex-wrap: wrap; gap: 4px 20px; margin-top: 2px; }
  .demo button { padding-left: 0; padding-right: 0; color: var(--accent); }
</style>
