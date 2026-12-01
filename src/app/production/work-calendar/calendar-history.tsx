import { WORK_CALENDAR_HISTORY_SHOWN, type CalendarChange } from "@/db/work-calendar";
import { koreaMinute } from "../mrp/mrp-setting-history";
import { dateWithWeekday } from "./paths";

// 근무 캘린더를 고친 이력(메뉴 「근무 캘린더」) — 최근 것부터 「일시 · 무엇(쉬는 요일 또는 날짜) · 전 → 후」 한 줄씩, 20줄까지. 일시는 한국 시각.
// 이력이 없으면 그리지 않는다. 누가 고쳤는지는 아직 남지 않는다 — 로그인이 생긴 뒤. 읽기만 한다.

export function CalendarHistory({ changes, total }: { changes: readonly CalendarChange[]; total: number }) {
  if (changes.length === 0) return null;
  return (
    <section className="mt-10 border-t border-rule pt-4" aria-labelledby="calendar-history">
      <h2 id="calendar-history" className="font-semibold">
        고친 이력
      </h2>
      <p className="text-sm text-muted">
        쉬는 요일 · 예외를 바꿀 때마다 한 줄씩 남습니다(최근 것부터). 일시는 한국 시각입니다. 누가 고쳤는지는 로그인이
        생긴 뒤 남깁니다.
      </p>
      {total > WORK_CALENDAR_HISTORY_SHOWN && (
        <p className="mt-1 text-sm">
          최근 {WORK_CALENDAR_HISTORY_SHOWN}줄만 보입니다(전체 {total.toLocaleString("ko-KR")}줄)
        </p>
      )}
      <ul className="mt-2 grid gap-1 text-sm tabular-nums">
        {changes.map((c, i) => (
          <li key={i}>
            <span className="text-muted">{koreaMinute(c.changedAt)}</span> ·{" "}
            {c.day === null ? "쉬는 요일" : dateWithWeekday(c.day)} · {c.before} → {c.after}
          </li>
        ))}
      </ul>
    </section>
  );
}
