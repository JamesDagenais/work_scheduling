import { describe, expect, it } from "vitest";
import { demoData } from "../domain/demo";
import { AssistantError, AssistantSession, MODEL } from "./session";

/** Fake API: answers with the given messages in order and records every request body. */
function fakeApi(replies: object[], status = 200) {
  const bodies: string[] = [];
  const fetchImpl = (async (_url: unknown, init?: { body?: unknown }) => {
    bodies.push(String(init?.body ?? ""));
    const reply = replies[Math.min(bodies.length - 1, replies.length - 1)];
    return new Response(JSON.stringify(reply), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { bodies, fetchImpl };
}

const message = (content: object[], stop_reason: string) => ({
  id: "msg_1", type: "message", role: "assistant", model: MODEL, content, stop_reason, stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 10 },
});

const view = () => ({ data: demoData("2027-01"), month: "2027-01", today: "2026-12-15", proposals: [] });

describe("assistant session", () => {
  it("sends only codes and returns a proposal after a single model call", async () => {
    const api = fakeApi([
      message([{ type: "tool_use", id: "tu_1", name: "add_wish", input: { person: "P1", kind: "off", from: "2027-01-06", to: "2027-01-07", time: null, binding: true, weekdays: [], note: "" } }], "tool_use"),
      message([{ type: "text", text: "Gern geschehen, P1 ist eingetragen." }], "end_turn"),
    ]);
    const session = new AssistantSession("test-key", api.fetchImpl);
    const v = view();
    const result = await session.send("Anna möchte am 6. und 7. frei", v);

    expect(result.sent).toBe("P1 möchte am 6. und 7. frei");
    expect(result.reply).toBe("Ich habe einen Eintrag gemacht.");
    expect(result.changes).toHaveLength(1);
    expect(v.data.wishes.some((w) => w.from === "2027-01-06")).toBe(false); // the app applies it, not the session
    expect(api.bodies).toHaveLength(1); // no extra call just to confirm

    const first = JSON.parse(api.bodies[0]);
    expect(first.model).toBe(MODEL);
    expect(first.messages[0].content[0].text).toContain("Month shown in the plan: Januar 2027");

    // the tool result goes out with the next message, followed by the new text
    const next = await session.send("Danke", { ...v, proposals: ["#1 applied"] });
    expect(next.reply).toBe("Gern geschehen, Anna ist eingetragen.");
    const second = JSON.parse(api.bodies[1]);
    const lastUser = second.messages.at(-1).content;
    expect(lastUser[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu_1", is_error: false });
    expect(lastUser.at(-1)).toMatchObject({ type: "text", text: "Danke" });
    expect(lastUser[1].text).toContain("#1 applied");

    for (const body of api.bodies) {
      for (const e of v.data.employees) {
        for (const part of e.name.split(" ")) expect(body).not.toMatch(new RegExp(`\\b${part}\\b`));
      }
      expect(body).not.toMatch(/salary|Gehalt/i);
    }
  });

  it("asks the model again when a proposal was invalid or something was looked up", async () => {
    const api = fakeApi([
      message([{ type: "tool_use", id: "tu_1", name: "add_wish", input: { person: "P99", kind: "off", from: "2027-01-06", to: "2027-01-06", time: null, binding: true, weekdays: [], note: "" } }], "tool_use"),
      message([{ type: "text", text: "Wen meinen Sie?" }], "end_turn"),
    ]);
    const session = new AssistantSession("test-key", api.fetchImpl);
    const result = await session.send("Bobby will am 6. frei", view());
    expect(api.bodies).toHaveLength(2);
    expect(JSON.parse(api.bodies[1]).messages.at(-1).content[0]).toMatchObject({ type: "tool_result", is_error: true });
    expect(result).toMatchObject({ reply: "Wen meinen Sie?", changes: [] });
  });

  it("explains API errors in plain German and forgets the failed turn", async () => {
    const api = fakeApi([{ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }], 401);
    const session = new AssistantSession("wrong-key", api.fetchImpl);
    await expect(session.send("Hallo", view())).rejects.toThrow(AssistantError);
    await expect(session.send("Hallo", view())).rejects.toThrow(/API-Schlüssel/);
    expect(session.history).toHaveLength(0);
  });
});
