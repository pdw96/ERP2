import Link from "next/link";
import type { CalendarException } from "@/db/work-calendar";
import { WEEKDAY_NAMES } from "@/lib/mrp-calc";
import { isoWeekday } from "@/lib/work-calendar";
import { canEditDay, workCalendarHref } from "./paths";

// 그해의 날짜 예외(메뉴 「근무 캘린더」) — 날짜 차례로 날짜 · 요일 · 근무/휴무 · 이름. 쉬는 요일을 나중에 바꿔 요일 규칙과 같아진 예외도 지우지 않고
// 「요일과 같음」으로 보인다. 고칠 수 있는 날(오늘부터)은 날짜를 누르면 그 날을 고른다. 읽기만 한다.

export function CalendarExceptions({
  year,
  today,
  exceptions,
}: {
  year: number;
  today: string;
  exceptions: readonly CalendarException[];
}) {
  return (
    <section className="mt-10 max-w-3xl border-t border-rule pt-4" aria-labelledby="calendar-exceptions">
      <h2 id="calendar-exceptions" className="font-semibold">
        {year}년 예외
      </h2>
      {exceptions.length === 0 ? (
        <p className="mt-1 text-sm text-muted">{year}년에는 예외가 없습니다 — 모든 날이 쉬는 요일대로입니다</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            쉬는 요일과 달리 정한 날입니다. 「요일과 같음」은 쉬는 요일을 바꾼 뒤 요일대로와 같아진 예외입니다.
          </p>
          <div className="mt-2 overflow-x-auto border border-rule bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-floor">
                <tr>
                  {["날짜", "요일", "근무/휴무", "이름", "비고"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="border-b-2 border-machine px-3 py-2 font-semibold whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {exceptions.map((e) => (
                  <tr key={e.date} className="border-b border-rule last:border-b-0">
                    <td className="px-3 py-1.5 tabular-nums whitespace-nowrap">
                      {canEditDay(e.date, today) ? (
                        <Link
                          href={workCalendarHref(e.date.slice(0, 7), e.date)}
                          className="underline underline-offset-4"
                        >
                          {e.date}
                        </Link>
                      ) : (
                        e.date
                      )}
                    </td>
                    <td className="px-3 py-1.5">{WEEKDAY_NAMES[isoWeekday(e.date) - 1]}</td>
                    <td className={`px-3 py-1.5 ${e.working ? "" : "font-semibold"}`}>{e.working ? "근무" : "휴무"}</td>
                    <td className="px-3 py-1.5">{e.name ?? ""}</td>
                    <td className="px-3 py-1.5 text-muted">{e.sameAsWeekday ? "요일과 같음" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
