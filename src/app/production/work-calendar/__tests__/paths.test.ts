import { describe, expect, it } from "vitest";
import {
  canEditDay,
  monthLabel,
  monthViewable,
  parseDay,
  parseMonth,
  shiftMonth,
  WORK_CALENDAR_PATH,
  workCalendarHref,
} from "../paths";

// 메뉴 「근무 캘린더」의 주소 — ?month=YYYY-MM(볼 수 있는 달: 오늘의 해 − 1 년 1월 ~ 해 + 3 년 12월, 그 밖 · 꼴이 틀리면 이번 달),
// ?day=YYYY-MM-DD(그 달 안의 달력에 있는 날만). 고칠 수 있는 날은 오늘 ~ (오늘의 해 + 3)-12-31.

const TODAY = "2026-11-24";

describe("근무 캘린더의 주소", () => {
  it("경로는 상수 하나", () => {
    expect(WORK_CALENDAR_PATH).toBe("/production/work-calendar");
  });

  it("parseMonth — 볼 수 있는 달이면 그대로, 꼴이 틀리거나 범위 밖 · 없으면 이번 달", () => {
    expect(parseMonth("2026-12", TODAY)).toBe("2026-12");
    expect(parseMonth("2025-01", TODAY)).toBe("2025-01");
    expect(parseMonth("2029-12", TODAY)).toBe("2029-12");
    expect(parseMonth("2026-13", TODAY)).toBe("2026-11");
    expect(parseMonth("2031-01", TODAY)).toBe("2026-11");
    expect(parseMonth("2030-01", TODAY)).toBe("2026-11");
    expect(parseMonth("2024-12", TODAY)).toBe("2026-11");
    for (const bad of ["2026-00", "2026-1", "202612", "abc", "//evil.example", ""])
      expect(parseMonth(bad, TODAY)).toBe("2026-11");
    expect(parseMonth(undefined, TODAY)).toBe("2026-11");
  });

  it("parseDay — 그 달 안의 달력에 있는 날만, 아니면 null", () => {
    expect(parseDay("2026-12-16", "2026-12")).toBe("2026-12-16");
    expect(parseDay("abc", "2026-12")).toBeNull();
    expect(parseDay("2026-11-30", "2026-12")).toBeNull();
    expect(parseDay("2026-02-30", "2026-02")).toBeNull();
    expect(parseDay("2026-12-1", "2026-12")).toBeNull();
    expect(parseDay(undefined, "2026-12")).toBeNull();
  });

  it("canEditDay — 오늘부터 (오늘의 해 + 3)-12-31 까지", () => {
    expect(canEditDay("2026-11-23", TODAY)).toBe(false);
    expect(canEditDay("2026-11-24", TODAY)).toBe(true);
    expect(canEditDay("2029-12-31", TODAY)).toBe(true);
    expect(canEditDay("2030-01-01", TODAY)).toBe(false);
  });

  it("shiftMonth · monthViewable · monthLabel", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 0)).toBe("2026-11");
    expect(monthViewable("2025-01", TODAY)).toBe(true);
    expect(monthViewable("2024-12", TODAY)).toBe(false);
    expect(monthViewable("2029-12", TODAY)).toBe(true);
    expect(monthViewable("2030-01", TODAY)).toBe(false);
    expect(monthLabel("2026-01")).toBe("2026년 1월");
    expect(monthLabel("2026-12")).toBe("2026년 12월");
  });

  it("workCalendarHref — 달, 고른 날이 있으면 그 날도", () => {
    expect(workCalendarHref("2026-12")).toBe("/production/work-calendar?month=2026-12");
    expect(workCalendarHref("2026-12", "2026-12-11")).toBe("/production/work-calendar?month=2026-12&day=2026-12-11");
  });
});
