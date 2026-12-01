import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoadFailed } from "@/components/load-failed";
import { first } from "@/db/master-shared";
import { withDb } from "@/db/request";
import { workCalendarView } from "@/db/work-calendar";
import { koreaToday } from "@/lib/today";
import { editableUntil, isWorkday } from "@/lib/work-calendar";
import { CalendarExceptions } from "./calendar-exceptions";
import { CalendarHistory } from "./calendar-history";
import { CalendarMonth } from "./calendar-month";
import { DayForm } from "./day-form";
import { workCalendarNotice } from "./notice";
import { OffWeekdaysForm } from "./off-weekdays-form";
import { canEditDay, monthLabel, monthViewable, parseDay, parseMonth, shiftMonth, workCalendarHref } from "./paths";

export const metadata: Metadata = { title: "근무 캘린더 — ERP2" };

// 생산 › 생산 기준정보 › 근무 캘린더 — 회사 생산 캘린더 하나(교대 근무자 기준). 쉬는 요일과 날짜 예외로 라인이 일하는 날을 정한다.
// ?month=(볼 수 있는 달) 의 월 달력, ?day=(그 달 안의 고칠 수 있는 날) 의 근무 · 휴무 폼, 그해의 예외 표, 고친 이력. ?saved= 는 저장 뒤의 알림이다.
export default function WorkCalendarPage({ searchParams }: PageProps<"/production/work-calendar">) {
  return (
    <section>
      <p className="text-sm text-muted">
        <Link href="/production" className="underline-offset-4 hover:underline">
          생산
        </Link>{" "}
        › 생산 기준정보 › 근무 캘린더
      </p>
      <h1 className="mt-1 flex flex-wrap items-baseline gap-x-3 text-3xl leading-tight font-semibold">
        근무 캘린더 <span className="text-base font-normal text-muted">생산 캘린더 — 교대 근무 기준</span>
      </h1>
      <p className="mt-1 max-w-3xl text-muted">
        쉬는 요일과 날짜 예외로 라인이 일하는 날을 정합니다. 교대 근무자(직접직) 기준입니다.
      </p>
      <Suspense fallback={<p className="mt-8 text-muted">불러오는 중입니다.</p>}>
        <Sheet searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Sheet({ searchParams }: Pick<PageProps<"/production/work-calendar">, "searchParams">) {
  const params = await searchParams;
  const notice = workCalendarNotice(params);
  await connection();
  // 오늘은 한 번만 읽는다 — 볼 수 있는 달 · 고칠 수 있는 날이 자정 앞뒤로 갈리지 않게.
  const today = koreaToday();
  // 해는 이미 거른 달에서만 꺼낸다 — workCalendarView 는 해를 다시 보지 않는다.
  const month = parseMonth(first(params.month), today);
  const year = Number(month.slice(0, 4));
  const picked = parseDay(first(params.day), month);
  const day = picked !== null && canEditDay(picked, today) ? picked : null;
  let view;
  try {
    view = await withDb((db) => workCalendarView(db, year));
  } catch (error) {
    return <LoadFailed error={error} what="근무 캘린더" />;
  }
  const { offWeekdays, exceptions, changes, total } = view;
  const cal = { offWeekdays, days: new Map(exceptions.map((e) => [e.date, e.working])) };
  const exception = day ? (exceptions.find((e) => e.date === day) ?? null) : null;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const thisMonth = today.slice(0, 7);

  return (
    <>
      {notice && (
        <p role="status" className="mt-6 max-w-3xl border-l-4 border-safety bg-white px-5 py-3">
          {notice}
        </p>
      )}
      {/* 열 때마다 새로 — 저장 뒤 같은 주소로 돌아와도 고른 값 · 거절의 까닭이 남지 않게. */}
      <OffWeekdaysForm key={randomUUID()} offWeekdays={offWeekdays} month={month} day={day} />
      <nav aria-label="달 넘기기" className="mt-8 flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2">
        {monthViewable(prev, today) && (
          <Link href={workCalendarHref(prev)} className="text-sm font-semibold underline underline-offset-4">
            ◀ {monthLabel(prev)}
          </Link>
        )}
        <h2 className="text-lg font-semibold tabular-nums">{monthLabel(month)}</h2>
        {monthViewable(next, today) && (
          <Link href={workCalendarHref(next)} className="text-sm font-semibold underline underline-offset-4">
            {monthLabel(next)} ▶
          </Link>
        )}
        {month !== thisMonth && (
          <Link href={workCalendarHref(thisMonth)} className="text-sm text-muted underline underline-offset-4">
            이번 달
          </Link>
        )}
      </nav>
      <CalendarMonth month={month} offWeekdays={offWeekdays} exceptions={exceptions} today={today} selected={day} />
      <p className="mt-1 max-w-3xl text-sm text-muted">
        회색 칸은 휴무입니다. 오늘부터 {editableUntil(today)} 까지의 날을 누르면 근무 · 휴무를 고칩니다. 지난 날은
        보기만 합니다.
      </p>
      {day && (
        <DayForm
          key={randomUUID()}
          date={day}
          working={isWorkday(cal, day)}
          exception={exception && { working: exception.working, name: exception.name }}
        />
      )}
      <CalendarExceptions year={year} today={today} exceptions={exceptions} />
      <CalendarHistory changes={changes} total={total} />
    </>
  );
}
