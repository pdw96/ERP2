// 메뉴 「근무 캘린더」의 알림 — 주소에 실린 결과(?saved=weekdays · day · cleared · same)를 문장으로. 모르는 값이면 알림을 내지 않는다.

type Params = Record<string, string | string[] | undefined>;

const NOTICE: Record<string, string> = {
  weekdays: "쉬는 요일을 저장했습니다 — 지난 날에도 그대로 닿습니다",
  day: "그날의 근무 · 휴무를 저장했습니다",
  cleared: "예외를 지웠습니다 — 그날은 쉬는 요일대로입니다",
  same: "바뀐 것이 없습니다",
};

/** 저장 · 지우기 뒤의 알림. 같은 이름이 여럿이면 앞의 것. */
export function workCalendarNotice(params: Params): string | null {
  const saved = Array.isArray(params.saved) ? params.saved[0] : params.saved;
  return saved !== undefined && Object.hasOwn(NOTICE, saved) ? NOTICE[saved] : null;
}
