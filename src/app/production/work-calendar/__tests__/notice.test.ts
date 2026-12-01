import { describe, expect, it } from "vitest";
import { workCalendarNotice } from "../notice";

// 주소에 실린 결과의 알림(메뉴 「근무 캘린더」) — ?saved=weekdays · day · cleared · same. 모르는 값이면 알림이 없다.

describe("workCalendarNotice", () => {
  it("저장 · 지우기 · 바뀐 것 없음", () => {
    expect(workCalendarNotice({ saved: "weekdays" })).toBe("쉬는 요일을 저장했습니다 — 지난 날에도 그대로 닿습니다");
    expect(workCalendarNotice({ saved: "day" })).toBe("그날의 근무 · 휴무를 저장했습니다");
    expect(workCalendarNotice({ saved: "cleared" })).toBe("예외를 지웠습니다 — 그날은 쉬는 요일대로입니다");
    expect(workCalendarNotice({ saved: "same" })).toBe("바뀐 것이 없습니다");
  });
  it("모르는 값 · 없으면 null — 같은 이름이 여럿이면 앞의 것", () => {
    expect(workCalendarNotice({})).toBeNull();
    expect(workCalendarNotice({ saved: "other" })).toBeNull();
    expect(workCalendarNotice({ saved: ["same", "day"] })).toBe("바뀐 것이 없습니다");
    expect(workCalendarNotice({ saved: ["x", "day"] })).toBeNull();
  });
});
