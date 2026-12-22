<script lang="ts">
  // Number field that commits on change (not on every keystroke), so each edit is one undo step.
  let { value, onchange, step = 1, min = 0, max, label, width = 80 }: {
    value: number;
    onchange: (v: number) => void;
    step?: number;
    min?: number;
    max?: number;
    label: string;
    width?: number;
  } = $props();

  function commit(e: Event) {
    const input = e.target as HTMLInputElement;
    const v = Number(input.value.replace(",", "."));
    if (input.value === "" || Number.isNaN(v) || v < min || (max !== undefined && v > max)) {
      input.value = String(value);
      return;
    }
    if (v !== value) onchange(v);
  }
</script>

<input type="number" aria-label={label} {step} {min} {max} value={value} style:width="{width}px" onchange={commit} />
