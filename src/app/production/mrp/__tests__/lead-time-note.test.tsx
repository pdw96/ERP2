import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LeadTimeNote } from "../lead-time-note";

// MRP 화면 머리말 아래 한 줄 — 리드타임을 세는 법(생산 = 근무 캘린더의 근무일, 구매 = 달력일)과 「근무 캘린더」로 가는 링크.

describe("리드타임 안내", () => {
  it("세는 법을 알리고 「근무 캘린더」로 잇는다", () => {
    render(<LeadTimeNote />);
    expect(screen.getByText(/생산은 근무 캘린더의 근무일, 구매는 달력일로 리드타임을 셉니다/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "근무 캘린더" })).toHaveAttribute("href", "/production/work-calendar");
  });
});
