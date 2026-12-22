import { describe, expect, it } from "vitest";
import {
  etaMinutes,
  haversineKm,
  simulatedStatus,
  travelMinutes,
} from "../src/server/services/commerce";

describe("eta", () => {
  it("same location: zero distance, buffer only", () => {
    expect(haversineKm(12.97, 77.59, 12.97, 77.59)).toBe(0);
    expect(travelMinutes(0)).toBe(5);
    expect(etaMinutes(18, 0)).toBe(23);
  });

  it("25 km at 25 km/h is 60 minutes plus buffer", () => {
    expect(travelMinutes(25)).toBe(65);
  });
});

describe("order simulator", () => {
  const placed = new Date("2026-12-22T12:00:00Z");
  const at = (seconds: number) => new Date(placed.getTime() + seconds * 1000);

  it("walks the lifecycle", () => {
    expect(simulatedStatus(placed, at(0))).toBe("PLACED");
    expect(simulatedStatus(placed, at(45))).toBe("ACCEPTED");
    expect(simulatedStatus(placed, at(120))).toBe("PREPARING");
    expect(simulatedStatus(placed, at(240))).toBe("OUT_FOR_DELIVERY");
    expect(simulatedStatus(placed, at(600))).toBe("DELIVERED");
  });
});
