import Link from "next/link";
import { addDays, WEEKDAY_NAMES } from "@/lib/mrp-calc";
import { isoWeekday, isWorkday } from "@/lib/work-calendar";
import { canEditDay, dateWithWeekday, monthLabel, workCalendarHref } from "./paths";

// 월 달력(메뉴 「근무 캘린더」) — 월 ~ 일 일곱 칸의 주 줄. 근무 여부는 isWorkday(예외가 먼저, 없으면 쉬는 요일)로 가른다. 읽기만 한다.
// - 휴무 칸은 바탕색을 달리하고 「휴무」와 이름을, 쉬는 요일과 달리 근무로 정한 예외는 「근무」를 보인다.
// - 오늘은 노란 숫자와 「오늘」(aria-current=date), 고른 날은 테두리(aria-current=true). 오늘부터 고칠 수 있는 끝까지의 날은 그 날을 고르는 링크(?month=&day=), 지난 날은 글자만.

type Exception = { date: string; working: boolean; name: string | null };

export function CalendarMonth({
  month,
  offWeekdays,
  exceptions,
  today,
  selected,
}: {
  /** 보이는 달 `YYYY-MM`. */
  month: string;
  /** 쉬는 요일 1(월) ~ 7(일). */
  offWeekdays: readonly number[];
  /** 예외 — 그 달 밖의 것이 섞여도 된다. */
  exceptions: readonly Exception[];
  /** 한국 시각의 오늘. */
  today: string;
  /** 고른 날 — 없으면 null. */
  selected: string | null;
}) {
  const byDate = new Map(exceptions.map((e) => [e.date, e]));
  const cal = { offWeekdays, days: new Map(exceptions.map((e) => [e.date, e.working])) };
  const first = `${month}-01`;
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  // 칸 — 첫 주의 앞은 비우고(null), 마지막 주의 뒤도 일곱 칸이 차도록 비운다.
  const cells: (string | null)[] = [
    ...Array.from({ length: isoWeekday(first) - 1 }, () => null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <div className="mt-2 max-w-3xl overflow-x-auto">
      <table className="w-full min-w-[22rem] table-fixed border-collapse bg-white text-sm">
        <caption className="sr-only">
          {monthLabel(month)} 근무 캘린더 — 휴무일은 칸 색을 달리하고 이름을 보입니다
        </caption>
        <thead>
          <tr>
            {WEEKDAY_NAMES.map((name, i) => (
              <th
                key={name}
                scope="col"
                className={`border border-rule bg-floor py-1.5 font-semibold ${offWeekdays.includes(i + 1) ? "text-muted" : ""}`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((date, i) =>
                date === null ? (
                  <td key={`blank-${i}`} className="border border-rule bg-floor/60" />
                ) : (
                  <DayCell
                    key={date}
                    date={date}
                    working={isWorkday(cal, date)}
                    exception={byDate.get(date)}
                    today={today}
                    selected={date === selected}
                    month={month}
                  />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayCell({
  date,
  working,
  exception,
  today,
  selected,
  month,
}: {
  date: string;
  working: boolean;
  exception: Exception | undefined;
  today: string;
  selected: boolean;
  month: string;
}) {
  const isToday = date === today;
  const day = Number(date.slice(8, 10));
  const body = (
    <>
      <span className="flex items-center justify-between gap-1">
        <span
          className={`tabular-nums ${isToday ? "rounded bg-safety px-1.5 font-semibold" : ""} ${date < today ? "text-muted" : ""}`}
        >
          {day}
        </span>
        {isToday && <span className="text-xs font-semibold">오늘</span>}
      </span>
      {!working && <span className="mt-1 block text-xs font-semibold">휴무</span>}
      {working && exception && <span className="mt-1 block text-xs font-semibold text-machine">근무</span>}
      {exception?.name && <span className="block text-xs leading-tight break-words">{exception.name}</span>}
    </>
  );
  return (
    <td
      data-testid={`day-${date}`}
      data-off={String(!working)}
      className={`h-20 border border-rule p-0 align-top ${working ? "" : "bg-rule/50"}`}
    >
      {canEditDay(date, today) ? (
        <Link
          href={workCalendarHref(month, date)}
          aria-label={`${dateWithWeekday(date)} ${working ? "근무" : "휴무"}${exception?.name ? ` · ${exception.name}` : ""}${isToday ? " · 오늘" : ""} — 고치기`}
          aria-current={isToday ? "date" : selected ? "true" : undefined}
          className={`block h-full min-h-20 p-1.5 hover:bg-safety/20 focus-visible:-outline-offset-2 ${
            selected ? "outline-2 -outline-offset-2 outline-machine" : ""
          }`}
        >
          {body}
        </Link>
      ) : (
        <div className="h-full min-h-20 p-1.5">{body}</div>
      )}
    </td>
  );
}
