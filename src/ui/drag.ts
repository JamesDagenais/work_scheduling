// Drag & drop payloads between the palette, the grid and the bin.

export const DRAG_TYPE = "application/x-dienstplan";

export type DragPayload =
  | { type: "shift"; id: string }
  | { type: "template"; id: string }
  | { type: "absence"; kind: "vacation" | "sick" };

export function startDrag(e: DragEvent, payload: DragPayload): void {
  if (!e.dataTransfer) return;
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = payload.type === "shift" ? "copyMove" : "copy";
}

export function readDrag(e: DragEvent): DragPayload | null {
  const text = e.dataTransfer?.getData(DRAG_TYPE);
  if (!text) return null;
  try {
    return JSON.parse(text) as DragPayload;
  } catch {
    return null;
  }
}
