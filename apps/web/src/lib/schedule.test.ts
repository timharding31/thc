import { expect, it } from "vitest"
import { describeSchedule } from "./schedule"

it("puts common schedules in words and leaves the rest alone", () => {
  expect(["every 1m", "every 90m", "every 120m", "every 1440m"].map(describeSchedule)).toEqual(["Every minute", "Every 90 minutes", "Every 2 hours", "Every day"])
  expect(describeSchedule("30 7 * * *")).toMatch(/^Every day at .*7.30/)
  expect(describeSchedule("0 9 * * 1-5")).toMatch(/^Weekdays at /)
  expect(describeSchedule("0 9 * * 7")).toMatch(/^Every Sunday at /)
  for (const other of ["*/5 * * * *", "0 9 1 * *", "0 9 * * 1,3", "2026-12-24T09:00"]) expect(describeSchedule(other)).toBe(other)
})
