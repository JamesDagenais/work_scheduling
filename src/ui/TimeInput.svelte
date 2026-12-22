<script lang="ts">
  import { formatTime, parseTime } from "../domain/time";

  let { value, onchange, label, disabled = false }: { value: number; onchange: (minutes: number) => void; label: string; disabled?: boolean } = $props();

  function commit(e: Event) {
    const input = e.target as HTMLInputElement;
    const v = parseTime(input.value);
    if (v === null) {
      input.value = formatTime(value);
      return;
    }
    if (v !== value) onchange(v);
  }
</script>

<input type="text" class="time" inputmode="numeric" placeholder="hh:mm" aria-label={label} {disabled} value={formatTime(value)} onchange={commit} />

<style>
  .time { width: 66px; text-align: center; }
</style>
