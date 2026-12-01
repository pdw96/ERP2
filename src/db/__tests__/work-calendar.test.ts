// @vitest-environment node
import { count, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { limitMessage } from "@/db/master-shared";
import { resetToSample } from "@/db/reset";
import { workCalendarChanges, workCalendarDays } from "@/db/schema";
import type { Db } from "@/db/types";
import {
  clearCalendarDay,
  loadWorkCalendar,
  saveCalendarDay,
  saveOffWeekdays,
  WORK_CALENDAR_CHANGE_LIMIT,
  WORK_CALENDAR_DAY_LIMIT,
  WORK_CALENDAR_HISTORY_SHOWN,
  workCalendarView,
} from "@/db/work-calendar";
import { migratedDb } from "./pglite";

// 근무 캘린더(메뉴 「근무 캘린더」)의 쉬는 요일 · 날짜 예외 저장과 그 이력을 PGlite 에서 실제 SQL 로.
// 바탕은 2026-11-24(화)로 되돌린 샘플이다 — 쉬는 요일 없음, 휴무 예외 10줄.

const TODAY = "2026-11-24";

let handle: Awaited<ReturnType<typeof migratedDb>>;
let db: Db;
beforeAll(async () => {
  handle = await migratedDb();
  db = handle.db;
});
afterAll(() => handle.close());
beforeEach(() => resetToSample(db, TODAY));

const changeCount = async () => (await db.select({ n: count() }).from(workCalendarChanges))[0].n;
const dayCount = async () => (await db.select({ n: count() }).from(workCalendarDays))[0].n;

describe("상수 · 읽기", () => {
  it("상수", () => {
    expect([WORK_CALENDAR_DAY_LIMIT, WORK_CALENDAR_CHANGE_LIMIT, WORK_CALENDAR_HISTORY_SHOWN]).toEqual([
      1000, 1000, 20,
    ]);
  });

  it("샘플의 근무 캘린더 — 쉬는 요일 없음, 휴무 예외", async () => {
    const cal = await loadWorkCalendar(db);
    expect(cal.offWeekdays).toEqual([]);
    expect(cal.days.size).toBe(10);
    expect(cal.days.get("2027-02-07")).toBe(false);
    expect(cal.days.get("2026-12-16")).toBeUndefined();
  });

  it("설정 줄이 없으면 쉬는 요일은 없다", async () => {
    await db.execute(sql`delete from work_calendar_settings`);
    expect((await loadWorkCalendar(db)).offWeekdays).toEqual([]);
  });

  it("그해의 예외를 날짜 차례로 — 이력은 아직 없다", async () => {
    const v = await workCalendarView(db, 2026);
    expect(v.offWeekdays).toEqual([]);
    expect(v.exceptions).toEqual([
      { date: "2026-02-17", working: false, name: "설날", sameAsWeekday: false },
      { date: "2026-08-03", working: false, name: "설비 정기보수", sameAsWeekday: false },
      { date: "2026-08-04", working: false, name: "설비 정기보수", sameAsWeekday: false },
      { date: "2026-08-05", working: false, name: "설비 정기보수", sameAsWeekday: false },
      { date: "2026-09-25", working: false, name: "추석", sameAsWeekday: false },
    ]);
    expect(v.changes).toEqual([]);
    expect(v.total).toBe(0);
    expect((await workCalendarView(db, 2027)).exceptions.map((e) => e.date)).toEqual([
      "2027-02-07",
      "2027-08-02",
      "2027-08-03",
      "2027-08-04",
      "2027-09-15",
    ]);
  });

  it("화면에는 이력을 20줄까지 보이고 전체 줄 수는 따로 센다", async () => {
    await db.execute(
      sql`insert into work_calendar_changes (before, after) select '없음', '토' from generate_series(1, 25)`,
    );
    const v = await workCalendarView(db, 2026);
    expect(v.changes).toHaveLength(WORK_CALENDAR_HISTORY_SHOWN);
    expect(v.total).toBe(25);
  });
});

describe("쉬는 요일", () => {
  it("바꾸면 값이 바뀌고 이력이 한 줄 남는다", async () => {
    expect(await saveOffWeekdays(db, ["6", "7"])).toEqual({ ok: true, changed: true });
    const v = await workCalendarView(db, 2026);
    expect(v.offWeekdays).toEqual([6, 7]);
    expect(v.total).toBe(1);
    expect(v.changes[0]).toMatchObject({ day: null, before: "없음", after: "토 · 일" });
    expect(v.changes[0].changedAt).toBeInstanceOf(Date);
  });

  it("같은 값은 쓰지 않는다 — 겹치거나 차례가 달라도 같다", async () => {
    await saveOffWeekdays(db, ["6", "7"]);
    expect(await saveOffWeekdays(db, ["7", "6", "7"])).toEqual({ ok: true, changed: false });
    expect(await changeCount()).toBe(1);
  });

  it("DB 에 겹쳐 든 값도 같은 값으로 본다", async () => {
    await db.execute(sql`update work_calendar_settings set off_weekdays = '{7,6,6}'`);
    expect(await saveOffWeekdays(db, ["6", "7"])).toEqual({ ok: true, changed: false });
    expect(await saveOffWeekdays(db, ["7"])).toEqual({ ok: true, changed: true });
    expect((await workCalendarView(db, 2026)).changes[0]).toMatchObject({ before: "토 · 일", after: "일" });
  });

  it("일곱 모두 · 잘못된 값은 거절한다 — 값 · 이력 그대로", async () => {
    expect(await saveOffWeekdays(db, ["1", "2", "3", "4", "5", "6", "7"])).toEqual({
      ok: false,
      formError: "쉬는 요일을 모두 고르면 근무일이 없습니다",
    });
    expect(await saveOffWeekdays(db, ["8"])).toEqual({ ok: false, formError: "쉬는 요일이 올바르지 않습니다" });
    expect((await loadWorkCalendar(db)).offWeekdays).toEqual([]);
    expect(await changeCount()).toBe(0);
  });

  it("이력이 1,000줄이면 더 쌓지 않고 알린다", async () => {
    await db.execute(
      sql`insert into work_calendar_changes (before, after) select '없음', '토' from generate_series(1, ${WORK_CALENDAR_CHANGE_LIMIT})`,
    );
    expect(await saveOffWeekdays(db, ["6"])).toEqual({
      ok: false,
      formError: limitMessage("근무 캘린더의 고친 이력", WORK_CALENDAR_CHANGE_LIMIT),
    });
    expect((await loadWorkCalendar(db)).offWeekdays).toEqual([]);
  });
});

describe("날짜 예외", () => {
  it("휴무 예외를 저장하고, 요일 규칙과 같아지면 지운다", async () => {
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "설비 점검" }, TODAY)).toEqual({
      ok: true,
      changed: true,
    });
    let v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-16")).toEqual({
      date: "2026-12-16",
      working: false,
      name: "설비 점검",
      sameAsWeekday: false,
    });
    expect(v.changes[0]).toMatchObject({ day: "2026-12-16", before: "예외 없음", after: "휴무 · 설비 점검" });

    // 쉬는 요일이 없으니 근무는 요일 규칙과 같다 — 예외 줄이 지워진다.
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "1", name: "" }, TODAY)).toEqual({
      ok: true,
      changed: true,
    });
    v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-16")).toBeUndefined();
    expect(v.changes[0]).toMatchObject({ day: "2026-12-16", before: "휴무 · 설비 점검", after: "예외 없음" });
    expect(v.total).toBe(2);
  });

  it("요일 규칙과 같은 근무를 예외 없는 날에 저장하면 아무것도 쓰지 않는다", async () => {
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "1", name: "" }, TODAY)).toEqual({
      ok: true,
      changed: false,
    });
    expect(await dayCount()).toBe(10);
    expect(await changeCount()).toBe(0);
  });

  it("같은 값은 쓰지 않는다 — 이름의 앞뒤 공백은 뗀다", async () => {
    await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "설비 점검" }, TODAY);
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "  설비 점검 " }, TODAY)).toEqual({
      ok: true,
      changed: false,
    });
    expect(await changeCount()).toBe(1);
  });

  it("이름만 바꿔도 이력이 남는다 — 이름을 비우면 「휴무」", async () => {
    await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "설비 점검" }, TODAY);
    await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "" }, TODAY);
    const v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-16")).toMatchObject({ working: false, name: null });
    expect(v.changes[0]).toMatchObject({ before: "휴무 · 설비 점검", after: "휴무" });
  });

  it("쉬는 요일의 근무 예외는 남고, 쉬는 요일이 바뀌면 요일 규칙과 같다고 표시한다", async () => {
    await saveOffWeekdays(db, ["6", "7"]);
    expect(await saveCalendarDay(db, { date: "2026-12-19", working: "1", name: "무시" }, TODAY)).toEqual({
      ok: true,
      changed: true,
    });
    let v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-19")).toEqual({
      date: "2026-12-19",
      working: true,
      name: null,
      sameAsWeekday: false,
    });
    expect(v.changes[0]).toMatchObject({ day: "2026-12-19", before: "예외 없음", after: "근무" });

    await saveOffWeekdays(db, []);
    v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-19")).toEqual({
      date: "2026-12-19",
      working: true,
      name: null,
      sameAsWeekday: true,
    });
    expect((await loadWorkCalendar(db)).days.get("2026-12-19")).toBe(true);
  });

  it("쉬는 요일의 이름 있는 휴무는 진짜 예외다 — 요일과 같음이 아니다", async () => {
    await saveOffWeekdays(db, ["7"]);
    await saveCalendarDay(db, { date: "2026-12-20", working: "0", name: "추석 연휴" }, TODAY);
    const v = await workCalendarView(db, 2026);
    expect(v.exceptions.find((e) => e.date === "2026-12-20")).toEqual({
      date: "2026-12-20",
      working: false,
      name: "추석 연휴",
      sameAsWeekday: false,
    });
  });

  it("지난 날 · 잘못된 입력은 거절한다 — 예외 · 이력 그대로", async () => {
    expect(await saveCalendarDay(db, { date: "2026-02-17", working: "1", name: "" }, TODAY)).toEqual({
      ok: false,
      formError: "지난 날은 고치지 못합니다",
    });
    expect(await saveCalendarDay(db, { date: "2030-01-01", working: "0", name: "" }, TODAY)).toEqual({
      ok: false,
      formError: "2029-12-31 까지만 고칠 수 있습니다",
    });
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "2", name: "" }, TODAY)).toEqual({
      ok: false,
      formError: "근무 · 휴무를 고르세요",
    });
    expect((await loadWorkCalendar(db)).days.get("2026-02-17")).toBe(false);
    expect(await dayCount()).toBe(10);
    expect(await changeCount()).toBe(0);
  });

  it("예외가 1,000줄이면 새 날짜는 거절하고, 있던 날짜는 고친다", async () => {
    // 샘플 10줄 + 2028-01-01 부터 990일 = 1,000줄
    await db.execute(
      sql`insert into work_calendar_days (day, working) select date '2028-01-01' + g, false from generate_series(0, ${WORK_CALENDAR_DAY_LIMIT - 11}) g`,
    );
    expect(await dayCount()).toBe(WORK_CALENDAR_DAY_LIMIT);
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "" }, TODAY)).toEqual({
      ok: false,
      formError: limitMessage("근무 캘린더의 예외", WORK_CALENDAR_DAY_LIMIT),
    });
    expect(await saveCalendarDay(db, { date: "2028-01-01", working: "0", name: "점검" }, TODAY)).toEqual({
      ok: true,
      changed: true,
    });
    expect(await dayCount()).toBe(WORK_CALENDAR_DAY_LIMIT);
  });

  it("이력이 1,000줄이면 예외를 저장하지 않고 알린다", async () => {
    await db.execute(
      sql`insert into work_calendar_changes (before, after) select '없음', '토' from generate_series(1, ${WORK_CALENDAR_CHANGE_LIMIT})`,
    );
    expect(await saveCalendarDay(db, { date: "2026-12-16", working: "0", name: "" }, TODAY)).toEqual({
      ok: false,
      formError: limitMessage("근무 캘린더의 고친 이력", WORK_CALENDAR_CHANGE_LIMIT),
    });
    expect(await dayCount()).toBe(10);
  });

  it("차례로 두 번 고친 이력은 전 → 후가 이어진다 — 새것이 먼저", async () => {
    await saveCalendarDay(db, { date: "2027-02-07", working: "0", name: "설 연휴" }, TODAY);
    await saveCalendarDay(db, { date: "2027-02-07", working: "1", name: "" }, TODAY);
    const v = await workCalendarView(db, 2027);
    expect(v.changes.map((c) => [c.day, c.before, c.after])).toEqual([
      ["2027-02-07", "휴무 · 설 연휴", "예외 없음"],
      ["2027-02-07", "휴무 · 설날", "휴무 · 설 연휴"],
    ]);
    expect(v.changes[1].after).toBe(v.changes[0].before);
  });
});

describe("예외 지우기", () => {
  it("예외가 없으면 아무것도 쓰지 않는다", async () => {
    expect(await clearCalendarDay(db, "2026-12-16", TODAY)).toEqual({ ok: true, changed: false });
    expect(await changeCount()).toBe(0);
  });

  it("있으면 지우고 이력을 남긴다", async () => {
    expect(await clearCalendarDay(db, "2027-02-07", TODAY)).toEqual({ ok: true, changed: true });
    expect((await loadWorkCalendar(db)).days.has("2027-02-07")).toBe(false);
    expect((await workCalendarView(db, 2027)).changes[0]).toMatchObject({
      day: "2027-02-07",
      before: "휴무 · 설날",
      after: "예외 없음",
    });
  });

  it("지난 날 · 잘못된 날짜는 거절한다", async () => {
    expect(await clearCalendarDay(db, "2026-02-17", TODAY)).toEqual({
      ok: false,
      formError: "지난 날은 고치지 못합니다",
    });
    expect(await clearCalendarDay(db, "2026-13-01", TODAY)).toEqual({
      ok: false,
      formError: "날짜가 올바르지 않습니다",
    });
    expect(await clearCalendarDay(db, 20261216, TODAY)).toEqual({ ok: false, formError: "날짜가 올바르지 않습니다" });
    expect(await dayCount()).toBe(10);
  });

  it("이력이 1,000줄이면 지우지 않고 알린다", async () => {
    await db.execute(
      sql`insert into work_calendar_changes (before, after) select '없음', '토' from generate_series(1, ${WORK_CALENDAR_CHANGE_LIMIT})`,
    );
    expect(await clearCalendarDay(db, "2027-02-07", TODAY)).toEqual({
      ok: false,
      formError: limitMessage("근무 캘린더의 고친 이력", WORK_CALENDAR_CHANGE_LIMIT),
    });
    expect((await loadWorkCalendar(db)).days.get("2027-02-07")).toBe(false);
  });
});
