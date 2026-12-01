import { describe, expect, it } from "vitest";
import {
  NoWorkdayError,
  describeDay,
  describeOffWeekdays,
  editableUntil,
  isWorkday,
  isoWeekday,
  parseCalendarDay,
  parseOffWeekdays,
  workdayOnOrAfter,
  workdayOnOrBefore,
  workdaysBefore,
  type WorkCalendar,
} from "../work-calendar";

const cal = (offWeekdays: number[], days: [string, boolean][] = []): WorkCalendar => ({
  offWeekdays,
  days: new Map(days),
});

describe("근무 여부", () => {
  it("요일 번호는 월 1 ~ 일 7", () => {
    expect(isoWeekday("2026-12-14")).toBe(1);
    expect(isoWeekday("2026-12-12")).toBe(6);
    expect(isoWeekday("2026-12-13")).toBe(7);
  });
  it("쉬는 요일이면 휴무", () => {
    const c = cal([6, 7]);
    expect(isWorkday(c, "2026-12-12")).toBe(false);
    expect(isWorkday(c, "2026-12-14")).toBe(true);
  });
  it("예외가 쉬는 요일보다 앞선다", () => {
    expect(isWorkday(cal([6, 7], [["2026-12-12", true]]), "2026-12-12")).toBe(true);
    expect(isWorkday(cal([6, 7], [["2026-12-14", false]]), "2026-12-14")).toBe(false);
  });
});

describe("근무일 찾기", () => {
  const c = cal([6, 7]);
  it("앞의 n번째 근무일", () => {
    expect(workdaysBefore(c, "2026-12-14", 3)).toBe("2026-12-09");
    expect(workdaysBefore(c, "2026-12-14", 0)).toBe("2026-12-14");
  });
  it("그날 또는 앞 · 뒤의 근무일", () => {
    expect(workdayOnOrBefore(c, "2026-12-13")).toBe("2026-12-11");
    expect(workdayOnOrBefore(c, "2026-12-11")).toBe("2026-12-11");
    expect(workdayOnOrAfter(c, "2026-12-12")).toBe("2026-12-14");
  });
  it("예외 휴무를 건너뛴다", () => {
    const c2 = cal(
      [],
      ["2026-08-03", "2026-08-04", "2026-08-05"].map((d) => [d, false] as [string, boolean]),
    );
    expect(workdaysBefore(c2, "2026-08-06", 2)).toBe("2026-08-01");
  });
  it("긴 리드타임 — 상한은 근무일 사이의 간격이지 옮긴 날 수가 아니다", () => {
    const c4 = cal([6, 7], []);
    // 독립 계산 — 하루씩 물러서며 평일만 센다.
    let ms = Date.UTC(2027, 11, 1);
    let left = 365;
    while (left > 0) {
      ms -= 86400000;
      const wd = new Date(ms).getUTCDay();
      if (wd !== 0 && wd !== 6) left--;
    }
    expect(workdaysBefore(c4, "2027-12-01", 365)).toBe(new Date(ms).toISOString().slice(0, 10));
    // 쉬는 요일 여섯 — 7일에 하루만 근무해도 58번째 근무일을 찾는다.
    expect(() => workdaysBefore(cal([1, 2, 3, 4, 5, 6], []), "2027-12-01", 58)).not.toThrow();
  });
  it("근무일이 없으면 던진다", () => {
    const days: [string, boolean][] = [];
    for (let i = 0; i < 450; i++) {
      const d = new Date(Date.UTC(2026, 0, 4 + i * 7)).toISOString().slice(0, 10); // 일요일들
      days.push([d, false]);
    }
    const c3 = cal([1, 2, 3, 4, 5, 6], days);
    expect(() => workdayOnOrBefore(c3, "2027-12-01")).toThrow(NoWorkdayError);
    expect(() => workdaysBefore(c3, "2027-12-01", 1)).toThrow(NoWorkdayError);
    expect(() => workdayOnOrAfter(c3, "2026-02-01")).toThrow("근무 캘린더에 근무일이 없습니다");
  });
});

describe("입력 검사", () => {
  it("쉬는 요일", () => {
    expect(parseOffWeekdays(["7", "6", "6"])).toEqual({ ok: true, value: [6, 7] });
    expect(parseOffWeekdays([])).toEqual({ ok: true, value: [] });
    for (const bad of ["8", "1.0", " 1", "0", 1]) expect(parseOffWeekdays([bad]).ok).toBe(false);
    expect(parseOffWeekdays(["1", "2", "3", "4", "5", "6", "7"])).toEqual({
      ok: false,
      formError: "쉬는 요일을 모두 고르면 근무일이 없습니다",
    });
  });

  const today = "2026-11-24";
  const day = (date: unknown, working: unknown, name: unknown = "") => parseCalendarDay({ date, working, name }, today);
  it("날짜 범위", () => {
    expect(day("2026-11-23", "0")).toEqual({ ok: false, formError: "지난 날은 고치지 못합니다" });
    expect(day("2026-11-24", "0").ok).toBe(true);
    expect(day("2029-12-31", "0").ok).toBe(true);
    expect(day("2030-01-01", "0").ok).toBe(false);
    expect(day("2026-02-30", "0").ok).toBe(false);
    expect(day(123, "0").ok).toBe(false);
  });
  it("이름은 휴무일 때만", () => {
    expect(day("2026-12-25", "0", " 설날 ")).toEqual({
      ok: true,
      value: { date: "2026-12-25", working: false, name: "설날" },
    });
    expect(day("2026-12-25", "0", "  ")).toEqual({
      ok: true,
      value: { date: "2026-12-25", working: false, name: null },
    });
    expect(day("2026-12-25", "1", "특근")).toEqual({
      ok: true,
      value: { date: "2026-12-25", working: true, name: null },
    });
    expect(day("2026-12-25", "0", "가".repeat(30)).ok).toBe(true);
    expect(day("2026-12-25", "0", "가".repeat(31)).ok).toBe(false);
    expect(day("2026-12-25", "2").ok).toBe(false);
  });
  it("이름 길이는 글자(코드 포인트) 수로 센다", () => {
    expect(day("2026-12-25", "0", "😀".repeat(16)).ok).toBe(true);
    expect(day("2026-12-25", "0", "가".repeat(31)).ok).toBe(false);
  });
  it("이름에 제어 문자가 있으면 거절한다", () => {
    expect(day("2026-12-25", "0", "설날\u0000")).toEqual({
      ok: false,
      formError: "이름에 쓸 수 없는 글자가 있습니다",
    });
    expect(day("2026-12-25", "0", "설\u007f날").ok).toBe(false);
    expect(day("2026-12-25", "0", "설\n날").ok).toBe(false);
  });
  it("고칠 수 있는 끝", () => {
    expect(editableUntil("2026-11-24")).toBe("2029-12-31");
  });
});

describe("이력 글자", () => {
  it("describeDay", () => {
    expect(describeDay(null)).toBe("예외 없음");
    expect(describeDay({ working: true, name: null })).toBe("근무");
    expect(describeDay({ working: false, name: null })).toBe("휴무");
    expect(describeDay({ working: false, name: "설날" })).toBe("휴무 · 설날");
  });
  it("describeOffWeekdays", () => {
    expect(describeOffWeekdays([6, 7])).toBe("토 · 일");
    expect(describeOffWeekdays([])).toBe("없음");
  });
});
