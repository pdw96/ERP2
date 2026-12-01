import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayForm } from "../day-form";

// 날짜 하나의 근무 · 휴무(메뉴 「근무 캘린더」) — 근무/휴무 고르기 · 이름(휴무일만) · [저장] · [예외 지우기](예외가 있을 때만).
// 둘 다 서버 동작이라 흉내 낸다 — 보내는 칸과 거절의 까닭을 그대로 보이는지 본다.

const h = vi.hoisted(() => ({ save: vi.fn(), clear: vi.fn() }));
vi.mock("../actions", () => ({ saveCalendarDayAction: h.save, clearCalendarDayAction: h.clear }));

describe("날짜 하나의 근무 · 휴무", () => {
  afterEach(() => vi.resetAllMocks());

  it("지금 상태가 골라져 있고, 근무를 고르면 이름 칸을 끈다", () => {
    render(<DayForm date="2026-12-16" working={false} exception={{ working: false, name: "설비 정기보수" }} />);
    expect(screen.getByRole("radio", { name: "휴무" })).toBeChecked();
    const name = screen.getByLabelText(/이름/);
    expect(name).toHaveValue("설비 정기보수");
    expect(name).toBeEnabled();
    fireEvent.click(screen.getByRole("radio", { name: "근무" }));
    expect(screen.getByRole("radio", { name: "근무" })).toBeChecked();
    expect(name).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "휴무" }));
    expect(name).toBeEnabled();
  });

  it("근무일이면 근무가 골라져 있고 이름 칸은 꺼져 있다 — 예외가 없으면 [예외 지우기]가 없다", () => {
    render(<DayForm date="2026-12-16" working exception={null} />);
    expect(screen.getByRole("radio", { name: "근무" })).toBeChecked();
    expect(screen.getByLabelText(/이름/)).toBeDisabled();
    expect(screen.queryByRole("button", { name: "예외 지우기" })).toBeNull();
    expect(screen.getByText(/쉬는 요일대로/)).toBeInTheDocument();
  });

  it("[저장]은 날짜 · 근무 · 이름을 보내고, 거절되면 까닭을 그대로 보인다", async () => {
    h.save.mockResolvedValue({ ok: false, formError: "이름은 30자까지입니다" });
    render(<DayForm date="2026-12-16" working exception={null} />);
    fireEvent.click(screen.getByRole("radio", { name: "휴무" }));
    fireEvent.change(screen.getByLabelText(/이름/), { target: { value: "설비 정기보수" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    const sent = h.save.mock.calls[0][1] as FormData;
    expect(sent.get("date")).toBe("2026-12-16");
    expect(sent.get("working")).toBe("0");
    expect(sent.get("name")).toBe("설비 정기보수");
    expect(await screen.findByRole("alert")).toHaveTextContent("이름은 30자까지입니다");
  });

  it("[예외 지우기]는 날짜만 보내고, 거절되면 까닭을 그대로 보인다", async () => {
    h.clear.mockResolvedValue({ ok: false, formError: "지우지 못했습니다 — 잠시 뒤 다시 지우세요" });
    render(<DayForm date="2026-12-25" working={false} exception={{ working: false, name: "성탄절" }} />);
    fireEvent.click(screen.getByRole("button", { name: "예외 지우기" }));
    await waitFor(() => expect(h.clear).toHaveBeenCalled());
    const sent = h.clear.mock.calls[0][1] as FormData;
    expect(sent.get("date")).toBe("2026-12-25");
    expect(sent.get("working")).toBeNull();
    expect(await screen.findByRole("alert")).toHaveTextContent("지우지 못했습니다 — 잠시 뒤 다시 지우세요");
  });
});
