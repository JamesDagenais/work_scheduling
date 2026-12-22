// German labels shared by several components.
import type { EmployeeKind, ShiftPreference } from "../domain/types";

export const KINDS: { id: EmployeeKind; label: string; hint: string }[] = [
  { id: "regular", label: "Stammkraft", hint: "Vollzeit, Teilzeit oder Minijob – öffnet/schließt (wenn eingearbeitet), zählt zu den max. 3 pro Tag." },
  { id: "student", label: "Werkstudent", hint: "Kurze Unterstützungsschichten (Aushilfe), zählt nicht zu den max. 3 pro Tag." },
];

export const TRAINING_HINT = "Arbeitet immer zusammen mit einer eingearbeiteten Kraft (Buddy). Zählt nicht zu den max. 3 pro Tag und nie als Öffnung oder Schließung.";

export const kindLabel = (k: EmployeeKind) => KINDS.find((x) => x.id === k)!.label;
export const kindHint = (k: EmployeeKind) => KINDS.find((x) => x.id === k)!.hint;

export const PREFERENCES: { id: ShiftPreference; label: string }[] = [
  { id: "none", label: "Keine Präferenz" },
  { id: "early", label: "Hauptsächlich Früh" },
  { id: "mid", label: "Hauptsächlich Mitte" },
  { id: "late", label: "Hauptsächlich Spät" },
];
