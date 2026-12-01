import { and, asc, count, desc, eq, gte, lte, sql } from "drizzle-orm";
import {
  describeDay,
  describeOffWeekdays,
  isoWeekday,
  parseCalendarDay,
  parseOffWeekdays,
  type WorkCalendar,
} from "@/lib/work-calendar";
import { limitMessage } from "./master-shared";
import { workCalendarChanges, workCalendarDays, workCalendarSettings } from "./schema";
import type { Db } from "./types";

// 근무 캘린더(메뉴 「근무 캘린더」)의 쉬는 요일 · 날짜 예외와 그 이력.
// - 표는 늘 설정 → 예외 → 이력의 차례로 만진다(밤 되돌림 RESET_TABLES 의 truncate 차례와 같게 — 잠금이 엇갈리지 않게).
// - 저장마다 한 트랜잭션: 잠금 → 지금 값 다시 읽기 → 같으면 쓰지 않음 → 상한 검사 → 쓰기 → 이력 한 줄.

/** 날짜 예외 전체의 등록 상한 — 매일 밤 되돌림이 샘플로 돌린다. */
export const WORK_CALENDAR_DAY_LIMIT = 1000;
/** 고친 이력 전체의 등록 상한 — 매일 밤 되돌림이 비운다. */
export const WORK_CALENDAR_CHANGE_LIMIT = 1000;
/** 화면에서 보이는 이력의 줄 수 상한. */
export const WORK_CALENDAR_HISTORY_SHOWN = 20;

const DAY_LIMIT_MESSAGE = limitMessage("근무 캘린더의 예외", WORK_CALENDAR_DAY_LIMIT);
const CHANGE_LIMIT_MESSAGE = limitMessage("근무 캘린더의 고친 이력", WORK_CALENDAR_CHANGE_LIMIT);

type SaveResult = { ok: true; changed: boolean } | { ok: false; formError: string };
type DayState = { working: boolean; name: string | null };

/**
 * 근무 캘린더를 고치는 일(쉬는 요일 · 예외 저장 · 밤 되돌림)이 쥐는 잠금 — 설정 표(work_calendar_settings)의 표 잠금이고, 트랜잭션이 끝나면 저절로 풀린다.
 * 권고 잠금이 아니라 표 잠금인 까닭은 lockMrp(src/db/mrp.ts)와 같다 — LOCK TABLE 은 스냅숏을 잡지 않아, 첫 문장으로 쥐면 그 뒤 읽기가 앞 저장의 커밋을 본다.
 * SHARE ROW EXCLUSIVE 는 같은 잠금끼리와 그 표의 쓰기를 막고, 화면의 읽기는 막지 않는다.
 */
export async function lockWorkCalendar(tx: Db): Promise<void> {
  await tx.execute(sql`lock table ${workCalendarSettings} in share row exclusive mode`);
}

/** 지금의 쉬는 요일 — 줄이 없으면 없음. DB 에 겹쳐 든 값도 parseOffWeekdays 로 하나로 모아 오름차순으로 돌린다. */
async function offWeekdaysOf(db: Db): Promise<number[]> {
  const [row] = await db
    .select({ offWeekdays: workCalendarSettings.offWeekdays })
    .from(workCalendarSettings)
    .where(eq(workCalendarSettings.id, 1));
  const parsed = parseOffWeekdays((row?.offWeekdays ?? []).map(String));
  // 일곱 모두 · 범위 밖은 저장 검사가 막아 DB 에 들지 않는다 — 들었다면 쉬는 요일 없음으로 읽는다.
  return parsed.ok ? parsed.value : [];
}

/** 근무 캘린더 전체 — 쉬는 요일과 예외 전부. MRP 가 제 트랜잭션 안에서 부른다(설정을 예외보다 먼저 읽는다). */
export async function loadWorkCalendar(db: Db): Promise<WorkCalendar> {
  const offWeekdays = await offWeekdaysOf(db);
  const rows = await db.select({ day: workCalendarDays.day, working: workCalendarDays.working }).from(workCalendarDays);
  return { offWeekdays, days: new Map(rows.map((r) => [r.day, r.working])) };
}

export type CalendarException = { date: string; working: boolean; name: string | null; sameAsWeekday: boolean };
export type CalendarChange = { changedAt: Date; day: string | null; before: string; after: string };

/** 예외의 근무 여부가 그 요일의 규칙(쉬는 요일이 아니면 근무)과 같은가 — 이름 없는 예외만 「요일과 같음」이다(이름 있는 휴무는 진짜 예외). */
const sameAsWeekday = (offWeekdays: readonly number[], date: string, working: boolean, name: string | null) =>
  name === null && working === !offWeekdays.includes(isoWeekday(date));

/** 화면 — 쉬는 요일, 그해의 예외(날짜 차례), 가장 새 이력 20줄과 이력 전체 줄 수. */
export async function workCalendarView(
  db: Db,
  year: number,
): Promise<{ offWeekdays: number[]; exceptions: CalendarException[]; changes: CalendarChange[]; total: number }> {
  const offWeekdays = await offWeekdaysOf(db);
  const rows = await db
    .select({ date: workCalendarDays.day, working: workCalendarDays.working, name: workCalendarDays.name })
    .from(workCalendarDays)
    .where(and(gte(workCalendarDays.day, `${year}-01-01`), lte(workCalendarDays.day, `${year}-12-31`)))
    .orderBy(asc(workCalendarDays.day));
  const changes = await db
    .select({
      changedAt: workCalendarChanges.changedAt,
      day: workCalendarChanges.day,
      before: workCalendarChanges.before,
      after: workCalendarChanges.after,
    })
    .from(workCalendarChanges)
    .orderBy(desc(workCalendarChanges.changedAt), desc(workCalendarChanges.id))
    .limit(WORK_CALENDAR_HISTORY_SHOWN);
  const [{ n }] = await db.select({ n: count() }).from(workCalendarChanges);
  return {
    offWeekdays,
    exceptions: rows.map((r) => ({ ...r, sameAsWeekday: sameAsWeekday(offWeekdays, r.date, r.working, r.name) })),
    changes,
    total: n,
  };
}

/** 이력이 상한에 닿았는가 — 한 줄을 더 넣으면 넘는가. */
async function changesFull(tx: Db): Promise<boolean> {
  const [{ n }] = await tx.select({ n: count() }).from(workCalendarChanges);
  return n + 1 > WORK_CALENDAR_CHANGE_LIMIT;
}

/** 쉬는 요일을 저장한다 — 같은 값이면 쓰지 않고, 바뀌면 이력 한 줄(날짜 없음)을 남긴다. 예외는 그대로 둔다. */
export async function saveOffWeekdays(db: Db, values: unknown[]): Promise<SaveResult> {
  const parsed = parseOffWeekdays(values);
  if (!parsed.ok) return parsed;
  const next = parsed.value;

  return db.transaction(async (tx): Promise<SaveResult> => {
    await lockWorkCalendar(tx);
    // 잠금을 쥔 뒤 지금 값을 읽는다 — 앞에서 본 뒤 남이 바꿨을 수 있다.
    const before = await offWeekdaysOf(tx);
    if (before.join() === next.join()) return { ok: true, changed: false };
    if (await changesFull(tx)) return { ok: false, formError: CHANGE_LIMIT_MESSAGE };

    await tx
      .insert(workCalendarSettings)
      .values({ id: 1, offWeekdays: next })
      .onConflictDoUpdate({ target: workCalendarSettings.id, set: { offWeekdays: next, updatedAt: new Date() } });
    await tx
      .insert(workCalendarChanges)
      .values({ day: null, before: describeOffWeekdays(before), after: describeOffWeekdays(next) });
    return { ok: true, changed: true };
  });
}

const sameState = (a: DayState | null, b: DayState | null) =>
  a === null || b === null ? a === b : a.working === b.working && a.name === b.name;

/**
 * 그날의 예외를 next 로 바꾼다(null 이면 지운다) — 부르는 쪽이 잠금을 쥔 트랜잭션에서 부른다.
 * 같으면 쓰지 않고, 새 날짜면 예외 상한을, 바뀌면 이력 상한을 본 뒤 쓰고 이력 한 줄을 남긴다.
 */
async function writeDay(tx: Db, date: string, next: DayState | null): Promise<SaveResult> {
  const [row] = await tx
    .select({ working: workCalendarDays.working, name: workCalendarDays.name })
    .from(workCalendarDays)
    .where(eq(workCalendarDays.day, date));
  const before: DayState | null = row ?? null;
  if (sameState(before, next)) return { ok: true, changed: false };

  if (before === null) {
    const [{ n }] = await tx.select({ n: count() }).from(workCalendarDays);
    if (n + 1 > WORK_CALENDAR_DAY_LIMIT) return { ok: false, formError: DAY_LIMIT_MESSAGE };
  }
  if (await changesFull(tx)) return { ok: false, formError: CHANGE_LIMIT_MESSAGE };

  if (next === null) await tx.delete(workCalendarDays).where(eq(workCalendarDays.day, date));
  else
    await tx
      .insert(workCalendarDays)
      .values({ day: date, ...next })
      .onConflictDoUpdate({ target: workCalendarDays.day, set: { ...next, updatedAt: new Date() } });
  await tx.insert(workCalendarChanges).values({ day: date, before: describeDay(before), after: describeDay(next) });
  return { ok: true, changed: true };
}

/**
 * 날짜 예외 하나를 저장한다. 요일 규칙과 같고 이름이 없으면 예외로 남길 까닭이 없어 그 줄을 지운다(없으면 아무것도 쓰지 않는다).
 * 쉬는 요일은 잠금을 쥔 뒤 읽는다 — 그 사이 남이 쉬는 요일을 바꿨을 수 있다.
 */
export async function saveCalendarDay(
  db: Db,
  input: { date: unknown; working: unknown; name: unknown },
  today: string,
): Promise<SaveResult> {
  const parsed = parseCalendarDay(input, today);
  if (!parsed.ok) return parsed;
  const { date, working, name } = parsed.value;

  return db.transaction(async (tx): Promise<SaveResult> => {
    await lockWorkCalendar(tx);
    const offWeekdays = await offWeekdaysOf(tx);
    const next = sameAsWeekday(offWeekdays, date, working, name) ? null : { working, name };
    return writeDay(tx, date, next);
  });
}

/** [예외 지우기] — 그날의 예외를 지운다. 없으면 아무것도 쓰지 않는다. */
export async function clearCalendarDay(db: Db, date: unknown, today: string): Promise<SaveResult> {
  // 날짜 검사(꼴 · 지난 날 · 고칠 수 있는 끝)는 예외 저장과 같다 — 근무 · 이름은 검사에 쓰이지 않는 자리 채움이다.
  const parsed = parseCalendarDay({ date, working: "1", name: null }, today);
  if (!parsed.ok) return parsed;

  return db.transaction(async (tx): Promise<SaveResult> => {
    await lockWorkCalendar(tx);
    return writeDay(tx, parsed.value.date, null);
  });
}
