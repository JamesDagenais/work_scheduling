import { describe, expect, it } from "vitest";
import { newEmployee } from "../domain/defaults";
import { maskNames, Pseudonyms, unmaskNames } from "./people";

const team = () => {
  const anna = newEmployee("e1", "Anna Becker");
  const ben = newEmployee("e2", "Ben Schulz");
  const annaS = newEmployee("e3", "Anna Schmidt");
  const greta = { ...newEmployee("e4", "Greta Wolf"), active: false };
  return [anna, ben, annaS, greta];
};

describe("names are replaced before sending", () => {
  it("replaces full names, first and last names, in any case", () => {
    const codes = new Pseudonyms();
    expect(maskNames("Ben Schulz will am 6. frei, schulz auch am 7.", team(), codes)).toBe("P2 will am 6. frei, P2 auch am 7.");
    expect(maskNames("ben kann nicht früh", team(), codes)).toBe("P2 kann nicht früh");
  });

  it("marks names that fit several people", () => {
    expect(maskNames("Anna hat Urlaub", team(), new Pseudonyms())).toBe("(P1 oder P3) hat Urlaub");
    expect(maskNames("Anna Becker hat Urlaub", team(), new Pseudonyms())).toBe("P1 hat Urlaub");
  });

  it("handles the genitive and leaves other words alone", () => {
    expect(maskNames("Bens Urlaub verschieben", team(), new Pseudonyms())).toBe("P2’s Urlaub verschieben");
    expect(maskNames("Benjamin und Bengt", team(), new Pseudonyms())).toBe("Benjamin und Bengt");
  });

  it("replaces short labels only in capitals, so 'ab' stays a word", () => {
    const codes = new Pseudonyms();
    expect(maskNames("BS ab dem 6. nicht früh", team(), codes)).toBe("P2 ab dem 6. nicht früh");
  });

  it("also hides former staff", () => {
    expect(maskNames("Greta kommt zurück", team(), new Pseudonyms())).toBe("P4 kommt zurück");
  });

  it("keeps codes stable when the team grows", () => {
    const codes = new Pseudonyms();
    codes.sync(team());
    codes.sync([newEmployee("e5", "Ida Neumann"), ...team()]);
    expect(codes.person("e1")).toBe("P1");
    expect(codes.person("e5")).toBe("P5");
  });

  it("turns codes back into names, with the full name when the first name is shared", () => {
    const codes = new Pseudonyms();
    codes.sync(team());
    expect(unmaskNames("P2 hat am 6. frei, P1 nicht. P12 gibt es nicht.", team(), codes))
      .toBe("Ben hat am 6. frei, Anna Becker nicht. P12 gibt es nicht.");
  });
});
