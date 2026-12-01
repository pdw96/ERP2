import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CalendarMonth } from "../calendar-month";

// 월 달력(메뉴 「근무 캘린더」) — 월 ~ 일 일곱 칸의 주 줄. 휴무 칸은 바탕색을 달리하고 「휴무」와 이름을, 근무로 정한 예외는 「근무」를 보인다.
// 오늘은 표시하고, 오늘부터 고칠 수 있는 날은 ?month=&day= 링크, 지난 날은 글자만. 2026-12-01 은 화요일.

const cal = {
  month: "2026-12",
  offWeekdays: [6, 7],
  exceptions: [
    { date: "2026-12-25", working: false, name: "성탄절" },
    { date: "2026-12-19", working: true, name: null },
    { date: "2026-12-31", working: false, name: null },
  ],
  today: "2026-12-10",
};

const cell = (date: string) => screen.getByTestId(`day-${date}`);

describe("월 달력", () => {
  it("월 ~ 일 머리와 달의 날 수만큼 칸 — 첫 주의 앞 칸은 비어 있다", () => {
    render(<CalendarMonth {...cal} selected={null} />);
    expect(
      within(screen.getByRole("table"))
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["월", "화", "수", "목", "금", "토", "일"]);
    expect(screen.getAllByTestId(/^day-/)).toHaveLength(31);
    const firstRow = within(screen.getAllByRole("row")[1]).getAllByRole("cell");
    expect(firstRow[0]).toHaveTextContent("");
    expect(firstRow[1]).toHaveAttribute("data-testid", "day-2026-12-01");
  });

  it("쉬는 요일(토 · 일)과 휴무 예외는 「휴무」, 이름이 있으면 이름도 — 근무로 정한 예외는 「근무」", () => {
    render(<CalendarMonth {...cal} selected={null} />);
    expect(cell("2026-12-12")).toHaveTextContent("휴무");
    expect(cell("2026-12-12")).toHaveAttribute("data-off", "true");
    expect(cell("2026-12-25")).toHaveTextContent("휴무");
    expect(cell("2026-12-25")).toHaveTextContent("성탄절");
    expect(cell("2026-12-31")).toHaveTextContent("휴무");
    expect(cell("2026-12-19")).toHaveTextContent("근무");
    expect(cell("2026-12-19")).not.toHaveTextContent("휴무");
    expect(cell("2026-12-19")).toHaveAttribute("data-off", "false");
    expect(cell("2026-12-11")).not.toHaveTextContent(/휴무|근무/);
    expect(cell("2026-12-11")).toHaveAttribute("data-off", "false");
  });

  it("지난 날은 링크 없이, 오늘부터는 그 날을 고르는 링크 — 오늘은 「오늘」", () => {
    render(<CalendarMonth {...cal} selected={null} />);
    expect(within(cell("2026-12-09")).queryByRole("link")).toBeNull();
    expect(within(cell("2026-12-09")).getByText("9")).toBeInTheDocument();
    expect(within(cell("2026-12-11")).getByRole("link")).toHaveAttribute(
      "href",
      "/production/work-calendar?month=2026-12&day=2026-12-11",
    );
    expect(within(cell("2026-12-10")).getByRole("link")).toHaveAttribute(
      "href",
      "/production/work-calendar?month=2026-12&day=2026-12-10",
    );
    expect(cell("2026-12-10")).toHaveTextContent("오늘");
    expect(screen.getByRole("link", { name: "2026-12-25(금) 휴무 · 성탄절 — 고치기" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "2026-12-10(목) 근무 · 오늘 — 고치기" })).toBeInTheDocument();
    expect(cell("2026-12-11")).not.toHaveTextContent("오늘");
  });

  it("고칠 수 있는 끝((오늘의 해 + 3)-12-31) 뒤는 링크가 없다", () => {
    render(<CalendarMonth month="2030-01" offWeekdays={[]} exceptions={[]} today="2026-12-10" selected={null} />);
    expect(within(cell("2030-01-02")).queryByRole("link")).toBeNull();
  });

  it("오늘의 링크는 aria-current=date, 고른 날은 aria-current=true — 둘 다면 date", () => {
    const { unmount } = render(<CalendarMonth {...cal} selected="2026-12-16" />);
    expect(within(cell("2026-12-10")).getByRole("link")).toHaveAttribute("aria-current", "date");
    expect(within(cell("2026-12-16")).getByRole("link")).toHaveAttribute("aria-current", "true");
    expect(within(cell("2026-12-17")).getByRole("link")).not.toHaveAttribute("aria-current");
    unmount();
    render(<CalendarMonth {...cal} selected="2026-12-10" />);
    expect(within(cell("2026-12-10")).getByRole("link")).toHaveAttribute("aria-current", "date");
  });
});
