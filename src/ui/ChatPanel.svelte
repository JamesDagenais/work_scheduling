<script lang="ts">
  // Chat assistant in the side panel: type wishes as sentences; changes apply at once and can be undone.
  import { tick, untrack } from "svelte";
  import { store } from "./store.svelte";
  import { assistant, type ProposalCard } from "./assistant.svelte";
  import { describeChange } from "../assistant/tools";
  import Icon from "./Icon.svelte";

  let input = $state("");
  let keyDraft = $state("");
  let list: HTMLElement | undefined = $state();
  let textarea: HTMLTextAreaElement | undefined = $state();

  // A different plan was opened: the conversation starts over.
  $effect.pre(() => {
    void store.generation;
    untrack(() => assistant.syncPlan());
  });

  // Keep the newest message in view.
  $effect(() => {
    void assistant.entries.length;
    void assistant.busy;
    void tick().then(() => list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" }));
  });

  const firstNames = $derived(store.visibleEmployees.filter((e) => e.active).map((e) => e.name.trim().split(/\s+/)[0]));
  const examples = $derived.by(() => {
    const [a, b, c] = firstNames;
    return [
      a && `${a} möchte am 6. und 7. frei`,
      b && `${b} kann vom 17. bis 19. nicht früh`,
      c && `${c} hat vom 12. bis 16. Urlaub`,
      "Welche Wünsche gibt es diesen Monat?",
    ].filter((x): x is string => !!x);
  });

  async function submit() {
    const text = input.trim();
    if (!text || assistant.busy) return;
    input = "";
    // Next to a person's details there may only be room for the input line: make space for the answer.
    if (list && list.clientHeight < 120) store.selected = null;
    await assistant.send(text);
    textarea?.focus();
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }

  function useExample(text: string) {
    input = text;
    textarea?.focus();
  }

  function saveKey(e: SubmitEvent) {
    e.preventDefault();
    if (!keyDraft.trim()) return;
    assistant.setKey(keyDraft);
    keyDraft = "";
  }
</script>

<div class="panel">
  <div class="head">
    <h2><Icon name="chat" size={17} /> Assistent <span class="badge">Test</span></h2>
    <button class="small open" onclick={() => (store.selected = null)}>Öffnen</button>
  </div>

  {#if !assistant.hasKey}
    <form class="setup" onsubmit={saveKey}>
      <p>Wünsche und Abwesenheiten einfach als Satz schreiben, z. B. „Anna möchte am 6. und 7. frei“. Der Assistent trägt sie direkt ein, mit „Rückgängig“ lässt sich jede Änderung zurücknehmen.</p>
      <label class="field"><span>Anthropic API-Schlüssel</span>
        <input type="password" bind:value={keyDraft} placeholder="sk-ant-…" autocomplete="off" spellcheck="false" />
      </label>
      <p class="small muted">Der Schlüssel bleibt in diesem Browser und wird nicht in der Plan-Datei gespeichert. Erstellen unter console.anthropic.com → API Keys.</p>
      <button class="primary" disabled={!keyDraft.trim()}>Speichern</button>
    </form>
  {:else}
    <div class="messages" bind:this={list}>
      {#if assistant.entries.length === 0}
        <div class="intro">
          <p>Schreiben Sie Wünsche, Urlaub oder Krankmeldungen als Satz. Daten ohne Monat gelten für den angezeigten Monat. Änderungen werden sofort eingetragen und lassen sich mit „Rückgängig“ zurücknehmen.</p>
          <div class="examples">
            {#each examples as ex (ex)}<button class="chip" onclick={() => useExample(ex)}>{ex}</button>{/each}
          </div>
        </div>
      {/if}

      {#each assistant.entries as entry (entry.id)}
        {#if entry.role === "user"}
          <div class="msg user">
            <div class="bubble">{entry.text}</div>
            {#if entry.sent !== undefined}
              <details class="sent">
                <summary>So gesendet</summary>
                <span>{entry.sent}</span>
              </details>
            {/if}
          </div>
        {:else if entry.role === "assistant"}
          <div class="msg bot">
            <div class="bubble">{entry.text}</div>
            {#if entry.card}{@render proposal(entry.card)}{/if}
            {#if entry.seconds !== undefined}<span class="time">{entry.seconds.toFixed(1).replace(".", ",")} s</span>{/if}
          </div>
        {:else}
          <div class="msg error" role="alert"><Icon name="alert" size={15} /><span>{entry.text}</span></div>
        {/if}
      {/each}

      {#if assistant.busy}
        <div class="msg bot"><div class="bubble typing" role="status" aria-label="Assistent denkt nach"><i></i><i></i><i></i></div></div>
      {/if}
    </div>

    <form class="composer" onsubmit={(e) => { e.preventDefault(); void submit(); }}>
      <textarea bind:this={textarea} rows="2" bind:value={input} {onkeydown}
        placeholder="z. B. Ben kann vom 17. bis 19. nicht früh" aria-label="Nachricht an den Assistenten"></textarea>
      <button class="primary send" aria-label="Senden" title="Senden (Enter)" disabled={!input.trim() || assistant.busy}><Icon name="send" size={16} /></button>
    </form>
    <p class="privacy">
      Namen werden vor dem Senden durch Kürzel (P1, P2 …) ersetzt, Gehälter nie gesendet.
      <button class="link" onclick={() => assistant.forgetKey()}>Schlüssel entfernen</button>
    </p>
  {/if}
</div>

{#snippet proposal(card: ProposalCard)}
  <div class="proposal {card.status}" aria-label="Änderung {card.no}">
    <ul>
      {#each card.changes as change, i (i)}
        {@const d = describeChange(change, store.plain)}
        <li><span class="action">{d.action}</span><b>{d.who}</b><span class="what">{d.what}</span></li>
      {/each}
    </ul>
    <div class="actions">
      <p class="state">
        {#if card.status === "applied"}<Icon name="check" size={14} /> Eingetragen
        {:else if card.status === "undone"}Rückgängig gemacht
        {:else}Nicht eingetragen: {card.note}{/if}
      </p>
      {#if card.status === "applied"}
        <button class="small ghost" onclick={() => assistant.undo(card)}><Icon name="undo" size={14} /> Rückgängig</button>
      {/if}
    </div>
    {#if card.status === "applied" && card.note}<p class="small muted">{card.note}</p>{/if}
  </div>
{/snippet}

<style>
  .panel { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; }
  .head { display: flex; align-items: center; justify-content: space-between; }
  .head h2 { display: flex; align-items: center; gap: 8px; margin: 0; }
  .setup { display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; }
  .setup p { margin: 0; }
  .setup .field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
  .setup button { align-self: flex-start; }

  .messages { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding: 2px 2px 6px; }
  .intro p { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  .examples { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
  .chip { border-radius: 999px; padding: 5px 12px; font-size: 12.5px; font-weight: 500; background: var(--surface); text-align: left; white-space: normal; }

  .msg { display: flex; flex-direction: column; gap: 4px; max-width: 92%; }
  .msg.user { align-self: flex-end; align-items: flex-end; }
  .msg.bot { align-self: flex-start; }
  .bubble { padding: 8px 12px; border-radius: 14px; font-size: 13.5px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
  .user .bubble { background: var(--accent); color: var(--on-accent); border-bottom-right-radius: 4px; }
  .bot .bubble { background: var(--surface); border: 1px solid var(--line); border-bottom-left-radius: 4px; }
  .msg.error { flex-direction: row; align-items: flex-start; gap: 6px; padding: 8px 12px; border-radius: 10px; background: var(--error-soft); color: var(--error); font-size: 13px; }
  .msg.error :global(svg) { margin-top: 2px; }

  .time { font-size: 11px; color: var(--muted); padding-left: 4px; }
  .sent { font-size: 11.5px; color: var(--muted); text-align: right; }
  .sent summary { cursor: pointer; }
  .sent span { display: block; margin-top: 2px; font-family: ui-monospace, monospace; font-size: 11.5px; background: var(--surface); border: 1px dashed var(--line-strong); border-radius: 8px; padding: 4px 8px; text-align: left; }

  .typing { display: flex; gap: 4px; padding: 11px 14px; }
  .typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--muted); animation: blink 1.2s infinite ease-in-out; }
  .typing i:nth-child(2) { animation-delay: 0.15s; }
  .typing i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes blink { 0%, 80%, 100% { opacity: 0.25; } 40% { opacity: 1; } }

  .proposal { background: var(--surface); border: 1px solid var(--accent); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
  .proposal.undone, .proposal.stale { border-color: var(--line); opacity: 0.75; }
  .proposal.applied { border-color: var(--ok); }
  .proposal ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .proposal li { display: flex; flex-wrap: wrap; gap: 2px 6px; font-size: 13px; line-height: 1.4; }
  .action { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 1px 6px; align-self: center; }
  .what { flex-basis: 100%; color: var(--text); }
  .actions { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .state { display: flex; align-items: center; gap: 4px; margin: 0; font-size: 12.5px; color: var(--muted); }
  .applied .state { color: var(--ok); font-weight: 600; }

  .composer { display: flex; gap: 6px; align-items: flex-end; }
  .composer textarea { flex: 1; resize: none; font-size: 13.5px; min-height: 44px; }
  .send { width: 40px; height: 40px; padding: 0; justify-content: center; }
  .privacy { margin: 0; font-size: 11.5px; color: var(--muted); line-height: 1.4; }
  .link { border: 0; background: none; padding: 0; font-size: 11.5px; color: var(--muted); text-decoration: underline; font-weight: 400; }
  .link:hover:not(:disabled) { color: var(--text); }

  .open { display: none; }

  /* The side panel (PlanView) gives the chat less height while a person is shown: keep what is needed to type. */
  @container chat (max-height: 230px) {
    .panel { gap: 6px; }
    .head h2 { font-size: 15px; }
    .intro, .privacy, .setup p { display: none; }
    .messages { padding: 0; }
    .setup { flex-direction: row; align-items: flex-end; }
    .setup .field { flex: 1; min-width: 0; }
  }
  @container chat (max-height: 82px) {
    .setup, .messages, .composer { display: none; }
    .open { display: inline-flex; }
  }
</style>
