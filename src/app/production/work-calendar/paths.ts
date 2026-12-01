import { WEEKDAY_NAMES } from "@/lib/mrp-calc";
import { editableUntil, isoWeekday } from "@/lib/work-calendar";
import { fromMs, toMs } from "@/lib/weeks";

// 메뉴 「근무 캘린더」의 주소 — 화면(달 넘기기 · 날 고르기)과 서버 동작(서고 돌아갈 주소)이 함께 쓴다. 경로는 이것뿐이고, 사용자 값으로 고르지 않는다.
// ?month=YYYY-MM 은 볼 수 있는 달(오늘의 해 − 1 년 1월 ~ 해 + 3 년 12월)만, ?day=YYYY-MM-DD 는 그 달 안의 날만 읽는다.

export const WORK_CALENDAR_PATH = "/production/work-calendar";

const MONTH = /^([0-9]{4})-(0[1-9]|1[0-2])$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** `YYYY-MM` 이고 달력에 있는 달인가. */
export const isMonth = (value: unknown): value is string => typeof value === "string" && MONTH.test(value);

/** `YYYY-MM-DD` 이고 달력에 있는 날인가. */
export const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE.test(value) && fromMs(toMs(value)) === value;

/** 볼 수 있는 달인가 — 오늘의 해 − 1 년 1월 ~ 해 + 3 년 12월. `YYYY-MM` 글자는 글자 차례가 곧 날짜 차례다. */
export function monthViewable(month: string, today: string): boolean {
  const year = Number(today.slice(0, 4));
  return isMonth(month) && month >= `${year - 1}-01` && month <= `${year + 3}-12`;
}

/** 주소의 달 — 볼 수 있는 달이 아니면(꼴이 틀림 · 범위 밖 · 없음) 이번 달. */
export function parseMonth(param: string | undefined, today: string): string {
  return param !== undefined && monthViewable(param, today) ? param : today.slice(0, 7);
}

/** 주소의 고른 날 — 그 달 안의 달력에 있는 날이 아니면 null. */
export function parseDay(param: string | undefined, month: string): string | null {
  return isDate(param) && param.slice(0, 7) === month ? param : null;
}

/** 고칠 수 있는 날인가 — 오늘부터 (오늘의 해 + 3)-12-31 까지. 지난 날은 보기만 한다. */
export const canEditDay = (date: string, today: string): boolean => date >= today && date <= editableUntil(today);

/** 달에서 n달 뒤(음수는 앞)의 달. */
export function shiftMonth(month: string, n: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** 「2026년 12월」. */
export const monthLabel = (month: string): string => `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`;

/** 근무 캘린더의 주소 — 달, 고른 날이 있으면 그 날도. */
export function workCalendarHref(month: string, day?: string | null): string {
  const query = new URLSearchParams({ month });
  if (day) query.set("day", day);
  return `${WORK_CALENDAR_PATH}?${query}`;
}

/** 「2026-12-16(수)」. */
export const dateWithWeekday = (date: string): string => `${date}(${WEEKDAY_NAMES[isoWeekday(date) - 1]})`;
