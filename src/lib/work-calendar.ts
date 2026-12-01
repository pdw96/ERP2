import { addDays, WEEKDAY_NAMES } from "./mrp-calc";
import { fromMs, toMs } from "./weeks";

// 근무 캘린더 — 쉬는 요일과 날짜별 예외로 그날이 근무일인지 가르고, 근무일을 찾고, 입력을 검사한다.
// 날짜는 `YYYY-MM-DD` 글자고, 계산은 UTC(Date.UTC)로만 한다. 요일은 1(월) ~ 7(일).

export type WorkCalendar = {
  /** 쉬는 요일 1(월) ~ 7(일). */
  offWeekdays: readonly number[];
  /** 날짜 → 근무 여부 예외(true 근무 · false 휴무). */
  days: ReadonlyMap<string, boolean>;
};

/** 쉬는 요일도 예외도 없는 캘린더 — 날마다 근무일. */
export const NO_CALENDAR: WorkCalendar = { offWeekdays: [], days: new Map() };

/** 근무일을 찾으려 하루씩 옮기는 가장 큰 횟수 — 근무일을 만날 때마다 다시 센다(연이어 근무일이 없는 날의 수). */
export const WORKDAY_SEARCH_LIMIT = 400;

export class NoWorkdayError extends Error {
  constructor() {
    super("근무 캘린더에 근무일이 없습니다");
    this.name = "NoWorkdayError";
  }
}

/** 날짜의 요일 — 1(월) ~ 7(일). */
export function isoWeekday(date: string): number {
  const d = new Date(toMs(date)).getUTCDay(); // 0 = 일
  return d === 0 ? 7 : d;
}

/** 그날이 근무일인가 — 날짜 예외가 먼저, 없으면 쉬는 요일로. */
export function isWorkday(cal: WorkCalendar, date: string): boolean {
  const exception = cal.days.get(date);
  if (exception !== undefined) return exception;
  return !cal.offWeekdays.includes(isoWeekday(date));
}

/** date 에서 step(+1 · -1)씩 옮기며 처음 만나는 근무일. date 자신도 본다. */
function scan(cal: WorkCalendar, date: string, step: 1 | -1): string {
  let d = date;
  for (let i = 0; i <= WORKDAY_SEARCH_LIMIT; i++) {
    if (isWorkday(cal, d)) return d;
    d = addDays(d, step);
  }
  throw new NoWorkdayError();
}

/** date 이거나 그 앞의 가장 가까운 근무일. */
export const workdayOnOrBefore = (cal: WorkCalendar, date: string): string => scan(cal, date, -1);

/** date 이거나 그 뒤의 가장 가까운 근무일. */
export const workdayOnOrAfter = (cal: WorkCalendar, date: string): string => scan(cal, date, 1);

/** date 보다 앞의 n번째 근무일. n = 0 이면 date 그대로. */
export function workdaysBefore(cal: WorkCalendar, date: string, n: number): string {
  let d = date;
  let found = 0;
  let idle = 0; // 마지막 근무일 뒤로 근무일 없이 옮긴 날 수
  while (found < n) {
    if (idle >= WORKDAY_SEARCH_LIMIT) throw new NoWorkdayError();
    d = addDays(d, -1);
    if (isWorkday(cal, d)) {
      found++;
      idle = 0;
    } else idle++;
  }
  return d;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; formError: string };

/** 쉬는 요일 — `"1"` ~ `"7"` 글자만. 겹치면 하나로 모으고 오름차순. 일곱 모두는 거절한다. */
export function parseOffWeekdays(values: unknown[]): ParseResult<number[]> {
  const set = new Set<number>();
  for (const v of values) {
    if (typeof v !== "string" || !/^[1-7]$/.test(v)) return { ok: false, formError: "쉬는 요일이 올바르지 않습니다" };
    set.add(Number(v));
  }
  if (set.size === 7) return { ok: false, formError: "쉬는 요일을 모두 고르면 근무일이 없습니다" };
  return { ok: true, value: [...set].sort((a, b) => a - b) };
}

/** 고칠 수 있는 마지막 날 — 오늘의 해 + 3 의 12월 31일. */
export function editableUntil(today: string): string {
  return `${Number(today.slice(0, 4)) + 3}-12-31`;
}

const DATE_FORM = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX = 30;

/** 날짜별 예외 하나 — 날짜 · 근무("1") 또는 휴무("0") · 이름(휴무일 때만 남는다). */
export function parseCalendarDay(
  input: { date: unknown; working: unknown; name: unknown },
  today: string,
): ParseResult<{ date: string; working: boolean; name: string | null }> {
  const { date, working, name } = input;
  if (typeof date !== "string" || !DATE_FORM.test(date) || fromMs(toMs(date)) !== date)
    return { ok: false, formError: "날짜가 올바르지 않습니다" };
  if (date < today) return { ok: false, formError: "지난 날은 고치지 못합니다" };
  if (date > editableUntil(today)) return { ok: false, formError: `${editableUntil(today)} 까지만 고칠 수 있습니다` };
  if (working !== "1" && working !== "0") return { ok: false, formError: "근무 · 휴무를 고르세요" };
  if (working === "1") return { ok: true, value: { date, working: true, name: null } };
  const trimmed = typeof name === "string" ? name.trim() : "";
  // 제어 문자(U+0000–U+001F · U+007F)는 이름에 못 쓴다.
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return { ok: false, formError: "이름에 쓸 수 없는 글자가 있습니다" };
  // DB 의 char_length 처럼 코드 포인트로 센다.
  if ([...trimmed].length > NAME_MAX) return { ok: false, formError: `이름은 ${NAME_MAX}자까지입니다` };
  return { ok: true, value: { date, working: false, name: trimmed === "" ? null : trimmed } };
}

/** 이력에 남기는 글자 — 예외 없음 · 근무 · 휴무 · 휴무 · 이름. */
export function describeDay(state: { working: boolean; name: string | null } | null): string {
  if (state === null) return "예외 없음";
  if (state.working) return "근무";
  return state.name ? `휴무 · ${state.name}` : "휴무";
}

/** 쉬는 요일 글자 — 「토 · 일」, 없으면 「없음」. */
export function describeOffWeekdays(days: readonly number[]): string {
  return days.length === 0 ? "없음" : days.map((d) => WEEKDAY_NAMES[d - 1]).join(" · ");
}
