"use client";

import { useActionState } from "react";
import { WEEKDAY_NAMES } from "@/lib/mrp-calc";
import { saveOffWeekdaysAction, type WorkCalendarActionState } from "./actions";
import { buttonClass, Failure } from "./failure";

// 쉬는 요일(메뉴 「근무 캘린더」) — 매주 쉬는 요일을 월 ~ 일 가운데 0 ~ 6개 고른다(회사 기준값, 처음 값 없음 — 교대 근무).
// 바꾸면 지난 날에도 그대로 닿고, 날짜 예외는 그대로 둔다. 보던 달 · 날을 함께 보내 같은 화면으로 돌아온다. 거절 · 실패의 까닭은 폼 아래에 보인다.

export function OffWeekdaysForm({
  offWeekdays,
  month,
  day,
}: {
  /** 지금의 쉬는 요일 — 1(월) ~ 7(일). */
  offWeekdays: readonly number[];
  /** 보던 달 `YYYY-MM`. */
  month: string;
  /** 고른 날 — 없으면 null. */
  day: string | null;
}) {
  const [state, action, pending] = useActionState<WorkCalendarActionState, FormData>(saveOffWeekdaysAction, null);
  return (
    <form action={action} className="mt-6 max-w-3xl border-y border-rule bg-white px-4 py-4">
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <legend className="float-left mr-2 font-semibold">쉬는 요일</legend>
        {WEEKDAY_NAMES.map((name, i) => (
          <label key={name} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              name="offWeekdays"
              value={String(i + 1)}
              defaultChecked={offWeekdays.includes(i + 1)}
              className="size-4 accent-machine"
            />
            {name}
          </label>
        ))}
        <input type="hidden" name="month" value={month} />
        {day && <input type="hidden" name="day" value={day} />}
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "저장 중…" : "저장"}
        </button>
      </fieldset>
      <p className="mt-1 text-sm text-muted">
        매주 라인이 쉬는 요일입니다. 바꾸면 지난 날에도 그대로 닿고, 날짜마다 정한 예외는 그대로 둡니다.
      </p>
      <Failure state={state} />
    </form>
  );
}
