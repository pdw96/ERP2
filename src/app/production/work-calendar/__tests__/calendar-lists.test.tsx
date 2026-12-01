import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarExceptions } from "../calendar-exceptions";
import { CalendarHistory } from "../calendar-history";

// 그해 예외 표와 고친 이력(메뉴 「근무 캘린더」). 예외는 날짜 · 요일 · 근무/휴무 · 이름, 쉬는 요일과 같아진 예외는 「요일과 같음」.
// 이력은 최근 것부터 「일시 · 무엇(쉬는 요일 또는 날짜) · 전 → 후」, 20줄까지. 일시는 한국 시각.

describe("그해 예외", () => {
  it("날짜 차례의 줄 — 요일 · 근무/휴무 · 이름 · 「요일과 같음」, 고칠 수 있는 날은 그 날로 가는 링크", () => {
    render(
      <CalendarExceptions
        year={2026}
        today="2026-09-01"
        exceptions={[
          { date: "2026-08-03", working: false, name: "설비 정기보수", sameAsWeekday: false },
          { date: "2026-09-25", working: false, name: "추석", sameAsWeekday: false },
          { date: "2026-12-19", working: true, name: null, sameAsWeekday: true },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "2026년 예외" })).toBeInTheDocument();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(
      rows.map((r) =>
        within(r)
          .getAllByRole("cell")
          .map((c) => c.textContent),
      ),
    ).toEqual([
      ["2026-08-03", "월", "휴무", "설비 정기보수", ""],
      ["2026-09-25", "금", "휴무", "추석", ""],
      ["2026-12-19", "토", "근무", "", "요일과 같음"],
    ]);
    expect(within(rows[0]).queryByRole("link")).toBeNull();
    expect(within(rows[1]).getByRole("link", { name: "2026-09-25" })).toHaveAttribute(
      "href",
      "/production/work-calendar?month=2026-09&day=2026-09-25",
    );
  });

  it("예외가 없으면 그렇다고 알린다", () => {
    render(<CalendarExceptions year={2028} today="2026-09-01" exceptions={[]} />);
    expect(screen.getByText("2028년에는 예외가 없습니다 — 모든 날이 쉬는 요일대로입니다")).toBeInTheDocument();
  });
});

describe("고친 이력", () => {
  it("「일시 · 무엇 · 전 → 후」 한 줄씩 — 날짜가 없으면 쉬는 요일", () => {
    render(
      <CalendarHistory
        changes={[
          {
            changedAt: new Date("2026-12-01T05:05:00Z"),
            day: "2026-12-16",
            before: "예외 없음",
            after: "휴무 · 설비 정기보수",
          },
          { changedAt: new Date("2026-12-01T01:00:00Z"), day: null, before: "없음", after: "토 · 일" },
        ]}
        total={2}
      />,
    );
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "2026-12-01 14:05 · 2026-12-16(수) · 예외 없음 → 휴무 · 설비 정기보수",
      "2026-12-01 10:00 · 쉬는 요일 · 없음 → 토 · 일",
    ]);
    expect(screen.queryByText(/최근 20줄만 보입니다/)).toBeNull();
  });

  it("21줄 이상이면 「최근 20줄만 보입니다(전체 N줄)」, 없으면 그리지 않는다", () => {
    const { unmount } = render(
      <CalendarHistory changes={[{ changedAt: new Date(), day: null, before: "없음", after: "일" }]} total={1234} />,
    );
    expect(screen.getByText("최근 20줄만 보입니다(전체 1,234줄)")).toBeInTheDocument();
    unmount();
    const { container } = render(<CalendarHistory changes={[]} total={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});
