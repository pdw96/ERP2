import Link from "next/link";
import { WORK_CALENDAR_PATH } from "@/app/production/work-calendar/paths";

/** MRP 화면 머리말 아래 한 줄 — 리드타임을 세는 법(생산 = 근무 캘린더의 근무일, 구매 = 달력일, ADR 0041)과 「근무 캘린더」로 가는 링크. */
export function LeadTimeNote() {
  return (
    <p className="mt-1 max-w-3xl text-sm text-muted">
      생산은 근무 캘린더의 근무일, 구매는 달력일로 리드타임을 셉니다 ·{" "}
      <Link href={WORK_CALENDAR_PATH} className="underline underline-offset-4">
        근무 캘린더
      </Link>
    </p>
  );
}
