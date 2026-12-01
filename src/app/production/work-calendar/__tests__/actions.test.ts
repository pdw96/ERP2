// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

// 근무 캘린더의 입구 — 쉬는 요일 저장 · 날짜 하나 저장 · [예외 지우기](메뉴 「근무 캘린더」). 서면 같은 화면으로 돌아가 보던 달 · 날과 결과를 주소에 싣고,
// 거절되면 까닭을 그대로 돌려준다. DB 가 실패하면 오류 코드만 로그에 남긴다(넣은 글자는 남기지 않는다).

const h = vi.hoisted(() => ({ redirect: vi.fn(), weekdays: vi.fn(), day: vi.fn(), clear: vi.fn() }));
vi.mock("@/db/request", () => ({ withDb: (run: (db: unknown) => unknown) => run("db") }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/today", () => ({ koreaToday: () => "2026-12-10" }));
vi.mock("@/db/work-calendar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/work-calendar")>()),
  saveOffWeekdays: h.weekdays,
  saveCalendarDay: h.day,
  clearCalendarDay: h.clear,
}));

import { clearCalendarDayAction, saveCalendarDayAction, saveOffWeekdaysAction } from "../actions";

const visitorText = "방문자가넣은글자-비밀";
const form = (values: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) for (const one of [v].flat()) f.append(k, one);
  return f;
};
const serverError = () =>
  Object.assign(new Error("wrap"), {
    cause: {
      code: "40001",
      severity: "ERROR",
      message: `failing row (${visitorText})`,
      table_name: "work_calendar_days",
    },
  });

describe("근무 캘린더의 입구", () => {
  afterEach(() => vi.resetAllMocks());

  it("쉬는 요일 — 고른 요일을 모두 넘기고, 서면 보던 달 · 날과 「saved=weekdays」(같으면 same)를 싣는다", async () => {
    h.weekdays.mockResolvedValue({ ok: true, changed: true });
    await saveOffWeekdaysAction(null, form({ offWeekdays: ["6", "7"], month: "2026-12", day: "2026-12-16" }));
    expect(h.weekdays).toHaveBeenCalledWith("db", ["6", "7"]);
    expect(h.redirect).toHaveBeenLastCalledWith(
      "/production/work-calendar?month=2026-12&day=2026-12-16&saved=weekdays",
    );
    h.weekdays.mockResolvedValue({ ok: true, changed: false });
    await saveOffWeekdaysAction(null, form({ month: "2026-12" }));
    expect(h.weekdays).toHaveBeenLastCalledWith("db", []);
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2026-12&saved=same");
  });

  it("보던 달 · 날이 꼴에 맞지 않으면 싣지 않는다 — 경로 같은 값도 쿼리로만 걸러진다", async () => {
    h.weekdays.mockResolvedValue({ ok: true, changed: true });
    for (const [month, day] of [
      ["2026-13", "2026-02-30"],
      ["//evil.example", "https://evil.example"],
      ["", ""],
    ]) {
      await saveOffWeekdaysAction(null, form({ month, day }));
      expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?saved=weekdays");
    }
    await saveOffWeekdaysAction(null, form({ month: "2026-12", day: "2027-01-05" }));
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2026-12&saved=weekdays");
  });

  it("날짜 하나 — 날짜 · 근무 · 이름과 한국 시각의 오늘을 넘기고, 서면 그 날의 달 · 날과 「saved=day」를 싣는다", async () => {
    h.day.mockResolvedValue({ ok: true, changed: true });
    await saveCalendarDayAction(
      null,
      form({ date: "2027-01-05", working: "0", name: "설비 정기보수", month: "2026-12" }),
    );
    expect(h.day).toHaveBeenCalledWith("db", { date: "2027-01-05", working: "0", name: "설비 정기보수" }, "2026-12-10");
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2027-01&day=2027-01-05&saved=day");
    h.day.mockResolvedValue({ ok: true, changed: false });
    await saveCalendarDayAction(null, form({ date: "2026-12-16", working: "1" }));
    expect(h.day).toHaveBeenLastCalledWith("db", { date: "2026-12-16", working: "1", name: null }, "2026-12-10");
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2026-12&day=2026-12-16&saved=same");
  });

  it("[예외 지우기] — 서면 「saved=cleared」, 지울 예외가 없었으면 same", async () => {
    h.clear.mockResolvedValue({ ok: true, changed: true });
    await clearCalendarDayAction(null, form({ date: "2026-12-25" }));
    expect(h.clear).toHaveBeenCalledWith("db", "2026-12-25", "2026-12-10");
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2026-12&day=2026-12-25&saved=cleared");
    h.clear.mockResolvedValue({ ok: true, changed: false });
    await clearCalendarDayAction(null, form({ date: "2026-12-25" }));
    expect(h.redirect).toHaveBeenLastCalledWith("/production/work-calendar?month=2026-12&day=2026-12-25&saved=same");
  });

  it("거절되면 까닭을 그대로 돌려주고 옮기지 않는다", async () => {
    h.weekdays.mockResolvedValue({ ok: false, formError: "쉬는 요일을 모두 고르면 근무일이 없습니다" });
    h.day.mockResolvedValue({ ok: false, formError: "지난 날은 고치지 못합니다" });
    h.clear.mockResolvedValue({ ok: false, formError: "지난 날은 고치지 못합니다" });
    const all = ["1", "2", "3", "4", "5", "6", "7"];
    expect(await saveOffWeekdaysAction(null, form({ offWeekdays: all }))).toEqual({
      ok: false,
      formError: "쉬는 요일을 모두 고르면 근무일이 없습니다",
    });
    expect(await saveCalendarDayAction(null, form({ date: "2026-12-01", working: "0" }))).toEqual({
      ok: false,
      formError: "지난 날은 고치지 못합니다",
    });
    expect(await clearCalendarDayAction(null, form({ date: "2026-12-01" }))).toEqual({
      ok: false,
      formError: "지난 날은 고치지 못합니다",
    });
    expect(h.redirect).not.toHaveBeenCalled();
  });

  it.each([
    [
      "쉬는 요일 저장",
      "저장하지 못했습니다 — 잠시 뒤 다시 저장하세요",
      () => saveOffWeekdaysAction(null, form({ offWeekdays: visitorText })),
      h.weekdays,
    ],
    [
      "날짜 저장",
      "저장하지 못했습니다 — 잠시 뒤 다시 저장하세요",
      () => saveCalendarDayAction(null, form({ date: "2026-12-16", working: "0", name: visitorText })),
      h.day,
    ],
    [
      "예외 지우기",
      "지우지 못했습니다 — 잠시 뒤 다시 지우세요",
      () => clearCalendarDayAction(null, form({ date: visitorText })),
      h.clear,
    ],
  ])("%s 중 DB 가 실패하면 로그에 코드만 남기고 넣은 글자는 남기지 않는다", async (_, message, run, db) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    db.mockRejectedValue(serverError());
    expect(await run()).toEqual({ ok: false, formError: message });
    const logged = error.mock.calls.flat().join(" ");
    expect(logged).toContain("40001");
    expect(logged).not.toContain(visitorText);
    expect(h.redirect).not.toHaveBeenCalled();
  });
});
