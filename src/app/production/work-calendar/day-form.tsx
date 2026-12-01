"use client";

import { useActionState, useState } from "react";
import { clearCalendarDayAction, saveCalendarDayAction, type WorkCalendarActionState } from "./actions";
import { buttonClass, Failure } from "./failure";
import { dateWithWeekday } from "./paths";

// 날짜 하나의 근무 · 휴무(메뉴 「근무 캘린더」) — 달력에서 고른 날(오늘부터)을 근무 또는 휴무로 정한다. 이름(「설날」 같은)은 휴무일에만 적고, 근무를 고르면 칸을 끈다.
// 고른 상태가 쉬는 요일대로이고 이름이 없으면 서버가 예외를 남기지 않는다. [예외 지우기]는 그날을 쉬는 요일대로 돌린다(예외가 있을 때만 보인다).

export function DayForm({
  date,
  working,
  exception,
}: {
  /** 고른 날 `YYYY-MM-DD`. */
  date: string;
  /** 지금 그날이 근무일인가(예외가 먼저, 없으면 쉬는 요일로). */
  working: boolean;
  /** 그날의 예외 — 없으면 null. */
  exception: { working: boolean; name: string | null } | null;
}) {
  const [saved, saveAction, saving] = useActionState<WorkCalendarActionState, FormData>(saveCalendarDayAction, null);
  const [cleared, clearAction, clearing] = useActionState<WorkCalendarActionState, FormData>(
    clearCalendarDayAction,
    null,
  );
  const [choice, setChoice] = useState<"1" | "0">(working ? "1" : "0");
  const now = exception
    ? `지금 ${exception.working ? "근무" : "휴무"}(예외${exception.name ? ` · ${exception.name}` : ""})`
    : `지금 ${working ? "근무" : "휴무"}(쉬는 요일대로)`;

  return (
    <section aria-labelledby="day-form" className="mt-4 max-w-3xl border-y-2 border-machine bg-white px-4 py-4">
      <h2 id="day-form" className="font-semibold">
        <span className="tabular-nums">{dateWithWeekday(date)}</span>{" "}
        <span className="font-normal text-muted">— {now}</span>
      </h2>
      <form action={saveAction} className="mt-3">
        <input type="hidden" name="date" value={date} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <fieldset className="flex items-center gap-3">
            <legend className="sr-only">근무 · 휴무</legend>
            {(
              [
                ["1", "근무"],
                ["0", "휴무"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="working"
                  value={value}
                  checked={choice === value}
                  onChange={() => setChoice(value)}
                  className="size-4 accent-machine"
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label htmlFor="day-name" className="font-semibold">
            이름<span className="font-normal text-muted">(휴무일만, 30자까지)</span>
          </label>
          <input
            id="day-name"
            name="name"
            defaultValue={exception?.name ?? ""}
            disabled={choice === "1"}
            placeholder="예: 설비 정기보수"
            className="w-56 min-w-0 rounded border border-rule bg-white px-3 py-2 disabled:bg-floor disabled:text-muted"
          />
          <button type="submit" disabled={saving} className={buttonClass}>
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
        <Failure state={saved} />
      </form>
      {exception && (
        <form action={clearAction} className="mt-3 border-t border-rule pt-3">
          <input type="hidden" name="date" value={date} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="submit" disabled={clearing} className={buttonClass}>
              {clearing ? "지우는 중…" : "예외 지우기"}
            </button>
            <p className="text-sm text-muted">그날을 쉬는 요일대로 돌립니다.</p>
          </div>
          <Failure state={cleared} />
        </form>
      )}
    </section>
  );
}
