import { sql } from "drizzle-orm";
import { workCalendarSettings } from "./schema";
import type { Db } from "./types";

// 근무 캘린더(메뉴 「근무 캘린더」)의 쉬는 요일 · 날짜 예외와 그 이력.

/**
 * 근무 캘린더를 고치는 일(쉬는 요일 · 예외 저장 · 밤 되돌림)이 쥐는 잠금 — 설정 표(work_calendar_settings)의 표 잠금이고, 트랜잭션이 끝나면 저절로 풀린다.
 * 권고 잠금이 아니라 표 잠금인 까닭은 lockMrp(src/db/mrp.ts)와 같다 — LOCK TABLE 은 스냅숏을 잡지 않아, 첫 문장으로 쥐면 그 뒤 읽기가 앞 저장의 커밋을 본다.
 * SHARE ROW EXCLUSIVE 는 같은 잠금끼리와 그 표의 쓰기를 막고, 화면의 읽기는 막지 않는다.
 */
export async function lockWorkCalendar(tx: Db): Promise<void> {
  await tx.execute(sql`lock table ${workCalendarSettings} in share row exclusive mode`);
}
