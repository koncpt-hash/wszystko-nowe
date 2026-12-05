import { describe, expect, it } from "vitest";
import { encodePoints, projectOnRoute, routeEnds, routeLengthKm, routePositions, simplifyLine, sortByRoute } from "./route";

// Prosta trasa z południa na północ wzdłuż 21°E, ok. 111 km na stopień.
const line = [{ lat: 52, lng: 21 }, { lat: 53, lng: 21 }, { lat: 54, lng: 21 }];

describe("trasa", () => {
  it("długość", () => {
    expect(routeLengthKm(line)).toBeCloseTo(222.4, 0);
  });
  it("rzut punktu: km wzdłuż i odległość od trasy", () => {
    const r = projectOnRoute({ lat: 52.5, lng: 21.1 }, line);
    expect(r.alongKm).toBeCloseTo(55.6, 0);
    expect(r.offKm).toBeCloseTo(6.8, 0);
  });
  it("kierunek: z powrotem liczy od mety (KA-R1)", () => {
    const places = [{ id: "a", lat: 52.1, lng: 21 }, { id: "b", lat: 53.9, lng: 21 }];
    const there = routePositions(places, line, "there");
    const back = routePositions(places, line, "back");
    expect(sortByRoute(places, there).map((p) => p.id)).toEqual(["a", "b"]);
    expect(sortByRoute(places, back).map((p) => p.id)).toEqual(["b", "a"]);
    expect(back.get("b")!.km).toBeCloseTo(11.1, 0);
  });
  it("start i meta z nazwy", () => {
    expect(routeEnds("Warszawa → Ustronie Morskie")).toEqual(["Warszawa", "Ustronie Morskie"]);
    expect(routeEnds("Kraków -> Zakopane")).toEqual(["Kraków", "Zakopane"]);
  });
  it("upraszczanie zostawia zakręty, usuwa punkty na prostej", () => {
    const dense = Array.from({ length: 101 }, (_, i) => ({ lat: 52 + i / 100, lng: 21 }));
    const bent = [...dense, { lat: 53, lng: 22 }];
    const s = simplifyLine(bent);
    expect(s).toEqual([{ lat: 52, lng: 21 }, { lat: 53, lng: 21 }, { lat: 53, lng: 22 }]);
    expect(encodePoints(s)).toBe("52.00000,21.00000;53.00000,21.00000;53.00000,22.00000");
  });
});
