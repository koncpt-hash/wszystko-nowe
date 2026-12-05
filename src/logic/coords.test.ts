import { describe, expect, it } from "vitest";
import { parseCoords } from "./coords";

const ok = (lat: number, lng: number) => ({ ok: true, lat, lng });

describe("parseCoords", () => {
  it("dwie liczby z kropką", () => {
    expect(parseCoords("52.2297, 21.0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("52.2297,21.0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords(" 52.2297 21.0122 ")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("(52.2297, 21.0122)")).toEqual(ok(52.2297, 21.0122));
  });
  it("polski przecinek dziesiętny", () => {
    expect(parseCoords("52,2297 21,0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("52,2297, 21,0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("52,2297; 21,0122")).toEqual(ok(52.2297, 21.0122));
  });
  it("odwrócona kolejność", () => {
    expect(parseCoords("21.0122, 52.2297")).toEqual(ok(52.2297, 21.0122));
  });
  it("stopnie z półkulą", () => {
    const r = parseCoords(`52°13'47.0"N 21°00'44.0"E`);
    expect(r.ok && r.lat).toBeCloseTo(52.22972, 4);
    expect(r.ok && r.lng).toBeCloseTo(21.01222, 4);
    expect(parseCoords("52.2297° N, 21.0122° E")).toEqual(ok(52.2297, 21.0122));
  });
  it("linki Google Maps i Apple Mapy", () => {
    expect(parseCoords("https://www.google.com/maps/place/Pa%C5%82ac/@52.2310,21.0060,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d52.2318!4d21.0067")).toEqual(ok(52.2318, 21.0067));
    expect(parseCoords("https://www.google.com/maps/@52.2310,21.0060,15z")).toEqual(ok(52.231, 21.006));
    expect(parseCoords("https://www.google.com/maps/search/?api=1&query=52.2297,21.0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("https://maps.google.com/?q=52.2297,21.0122")).toEqual(ok(52.2297, 21.0122));
    expect(parseCoords("https://maps.apple.com/?ll=52.2297,21.0122&q=Pin")).toEqual(ok(52.2297, 21.0122));
  });
  it("błędy", () => {
    expect(parseCoords("")).toEqual({ ok: false, reason: "empty" });
    expect(parseCoords("https://maps.app.goo.gl/AbC123")).toEqual({ ok: false, reason: "short-link" });
    expect(parseCoords("ul. Marszałkowska 1")).toEqual({ ok: false, reason: "unreadable" });
    expect(parseCoords("40.7128, -74.0060")).toEqual({ ok: false, reason: "outside" });
  });
});
