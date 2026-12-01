"use server";

import { redirect } from "next/navigation";
import { withDb } from "@/db/request";
import { describeFailure } from "@/db/status";
import { clearCalendarDay, saveCalendarDay, saveOffWeekdays } from "@/db/work-calendar";
import { koreaToday } from "@/lib/today";
import { isDate, isMonth, WORK_CALENDAR_PATH } from "./paths";

// 근무 캘린더의 입구 — 쉬는 요일 저장 · 날짜 하나 저장 · [예외 지우기](메뉴 「근무 캘린더」). 누구나 부를 수 있는 POST 라(데모는 로그인이 없다, ADR 0004)
// 화면을 믿지 않고 src/db/work-calendar.ts 가 다시 본다. 오늘(지난 날 막기)은 서버가 한국 시각으로 정한다. 실패 로그는 오류 코드만 남긴다 — 넣은 글자는 남기지 않는다.

export type WorkCalendarActionState = { ok: false; formError: string } | null;

type Result = { ok: true; changed: boolean } | { ok: false; formError: string };

/** 서고 돌아갈 주소 — 경로는 상수이고, 달 · 날은 꼴이 맞을 때만(날은 그 달 안일 때만) 싣는다. 끝에 결과. */
function backHref(month: unknown, day: unknown, saved: string): string {
  const query = new URLSearchParams();
  if (isMonth(month)) {
    query.set("month", month);
    if (isDate(day) && day.slice(0, 7) === month) query.set("day", day);
  }
  query.set("saved", saved);
  return `${WORK_CALENDAR_PATH}?${query}`;
}

/** 셋이 같은 꼴 — DB 에 맡기고, 예외는 코드만 로그에 남겨 「잠시 뒤 다시」를 돌려주고, 거절은 까닭 그대로, 서면 돌아간다(바뀐 것이 없으면 same). */
async function run(
  what: string,
  failure: string,
  write: () => Promise<Result>,
  back: (saved: string) => string,
  done: string,
): Promise<WorkCalendarActionState> {
  let result: Result;
  try {
    result = await write();
  } catch (error) {
    console.error(`근무 캘린더 ${what} 실패: ${describeFailure(error, "code-only")}`);
    return { ok: false, formError: failure };
  }
  if (!result.ok) return { ok: false, formError: result.formError };
  redirect(back(result.changed ? done : "same"));
}

const SAVE_FAILED = "저장하지 못했습니다 — 잠시 뒤 다시 저장하세요";

/** 쉬는 요일 저장 — 고른 요일(offWeekdays, 여럿)을 넘긴다. 서면 보던 달 · 날로 돌아간다. */
export async function saveOffWeekdaysAction(_: unknown, form: FormData): Promise<WorkCalendarActionState> {
  return run(
    "쉬는 요일 저장",
    SAVE_FAILED,
    () => withDb((db) => saveOffWeekdays(db, form.getAll("offWeekdays"))),
    (saved) => backHref(form.get("month"), form.get("day"), saved),
    "weekdays",
  );
}

/** 날짜 하나 저장 — 날짜 · 근무("1") 또는 휴무("0") · 이름. 서면 그 날의 달과 그 날로 돌아간다(날짜가 꼴에 맞지 않으면 저장 검사가 거절한다). */
export async function saveCalendarDayAction(_: unknown, form: FormData): Promise<WorkCalendarActionState> {
  const date = form.get("date");
  return run(
    "날짜 저장",
    SAVE_FAILED,
    () =>
      withDb((db) => saveCalendarDay(db, { date, working: form.get("working"), name: form.get("name") }, koreaToday())),
    (saved) => backHref(typeof date === "string" ? date.slice(0, 7) : null, date, saved),
    "day",
  );
}

/** [예외 지우기] — 그 날의 예외를 지운다. 서면 그 날의 달과 그 날로 돌아간다. */
export async function clearCalendarDayAction(_: unknown, form: FormData): Promise<WorkCalendarActionState> {
  const date = form.get("date");
  return run(
    "예외 지우기",
    "지우지 못했습니다 — 잠시 뒤 다시 지우세요",
    () => withDb((db) => clearCalendarDay(db, date, koreaToday())),
    (saved) => backHref(typeof date === "string" ? date.slice(0, 7) : null, date, saved),
    "cleared",
  );
}
