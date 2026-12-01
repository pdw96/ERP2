import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OffWeekdaysForm } from "../off-weekdays-form";

// 쉬는 요일(메뉴 「근무 캘린더」) — 월 ~ 일 일곱 칸을 골라 [저장]. 서버 동작은 흉내 낸다 — 고른 요일과 보던 달 · 날을 보내는지, 거절의 까닭을 그대로 보이는지 본다.

const h = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("../actions", () => ({ saveOffWeekdaysAction: h.save }));

describe("쉬는 요일", () => {
  afterEach(() => vi.resetAllMocks());

  it("월 ~ 일 일곱 칸이 있고 지금의 쉬는 요일이 골라져 있다", () => {
    render(<OffWeekdaysForm offWeekdays={[6, 7]} month="2026-12" day={null} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-label") ?? b.closest("label")?.textContent)).toEqual([
      "월",
      "화",
      "수",
      "목",
      "금",
      "토",
      "일",
    ]);
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, false, false, false, false, true, true]);
  });

  it("[저장]은 고른 요일과 보던 달 · 날을 보내고, 거절되면 까닭을 그대로 보인다", async () => {
    h.save.mockResolvedValue({ ok: false, formError: "쉬는 요일을 모두 고르면 근무일이 없습니다" });
    render(<OffWeekdaysForm offWeekdays={[]} month="2026-12" day="2026-12-16" />);
    fireEvent.click(screen.getByRole("checkbox", { name: "수" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "일" }));
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    const sent = h.save.mock.calls[0][1] as FormData;
    expect(sent.getAll("offWeekdays")).toEqual(["3", "7"]);
    expect(sent.get("month")).toBe("2026-12");
    expect(sent.get("day")).toBe("2026-12-16");
    expect(await screen.findByRole("alert")).toHaveTextContent("쉬는 요일을 모두 고르면 근무일이 없습니다");
  });

  it("고른 날이 없으면 day 를 보내지 않는다", async () => {
    h.save.mockResolvedValue({ ok: false, formError: "x" });
    render(<OffWeekdaysForm offWeekdays={[]} month="2026-12" day={null} />);
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect((h.save.mock.calls[0][1] as FormData).get("day")).toBeNull();
  });
});
