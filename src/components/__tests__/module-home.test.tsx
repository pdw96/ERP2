import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ModuleHome } from "@/components/module-home";
import { AREAS } from "@/lib/areas";

describe("ModuleHome", () => {
  it("기준정보 — 품목 · 거래처의 등록 · 조회는 화면으로 가는 링크(ADR 0013)", () => {
    render(<ModuleHome href="/master" />);
    expect(screen.getByRole("heading", { name: "기준정보" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /품목 등록/ })).toHaveAttribute("href", "/master/items");
    expect(screen.getByRole("link", { name: /품목 조회/ })).toHaveAttribute("href", "/master/items/inquiry");
    expect(screen.getByRole("link", { name: /거래처 등록/ })).toHaveAttribute("href", "/master/partners");
    expect(screen.getByRole("link", { name: /거래처 조회/ })).toHaveAttribute("href", "/master/partners/inquiry");
    expect(screen.queryByText("준비 중입니다.")).toBeNull();
  });

  it("재고 — 창고 · 등록 넷 · 재고 실사 · 수불 이력 · 수불부 · 품목별 · 창고별 · LOT별 재고는 링크, 예상재고 · 할당 현황은 조각 「작업지시」와 함께 준비 중", () => {
    render(<ModuleHome href="/inventory" />);
    expect(screen.queryByText("준비 중입니다.")).toBeNull();
    const group = within(screen.getByRole("region", { name: "재고 기준정보" }));
    expect(group.getByRole("link", { name: /창고/ })).toHaveAttribute("href", "/inventory/warehouses");
    const inout = within(screen.getByRole("region", { name: "수불관리" }));
    expect(inout.getByRole("link", { name: /기타입고 등록/ })).toHaveAttribute("href", "/inventory/receipts");
    expect(inout.getByRole("link", { name: /기타출고 등록/ })).toHaveAttribute("href", "/inventory/issues");
    expect(inout.getByRole("link", { name: /재고이동 등록/ })).toHaveAttribute("href", "/inventory/transfers");
    expect(inout.getByRole("link", { name: /재고조정 등록/ })).toHaveAttribute("href", "/inventory/adjustments");
    expect(inout.getByRole("link", { name: /수불 이력/ })).toHaveAttribute("href", "/inventory/history");
    expect(inout.getByRole("link", { name: /수불부/ })).toHaveAttribute("href", "/inventory/ledger");
    expect(inout.getByRole("link", { name: /재고 실사/ })).toHaveAttribute("href", "/inventory/counts");
    const stock = within(screen.getByRole("region", { name: "재고관리" }));
    expect(stock.getByRole("link", { name: /품목별 재고/ })).toHaveAttribute("href", "/inventory/status/items");
    expect(stock.getByRole("link", { name: /창고별 재고/ })).toHaveAttribute("href", "/inventory/status/warehouses");
    expect(stock.getByRole("link", { name: /LOT별 재고/ })).toHaveAttribute("href", "/inventory/status/lots");
    // 예상재고는 조각 「작업지시」가 할당 현황과 함께 짓는다(ADR 0023 의 1).
    expect(stock.getByText("예상재고").parentElement).toHaveTextContent("준비 중 · 조각 「작업지시」");
    expect(stock.getByText("할당 현황").parentElement).toHaveTextContent("준비 중 · 조각 「작업지시」");
    expect(screen.queryAllByRole("link")).toHaveLength(11);
  });

  it("시스템 관리 — 공통코드 · 번호 규칙은 링크, 회사 정보 · 사용자 · 메뉴 관리 · 권한은 조각 「인사」가 짓는다", () => {
    render(<ModuleHome href="/system" />);
    expect(screen.getByRole("link", { name: /공통코드/ })).toHaveAttribute("href", "/system/codes");
    expect(screen.getByRole("link", { name: /번호 규칙/ })).toHaveAttribute("href", "/system/number-rules");
    expect(screen.getByText("회사 정보").parentElement).toHaveTextContent("준비 중 · 조각 「인사」");
    expect(screen.getByText("메뉴 관리").parentElement).toHaveTextContent("준비 중 · 조각 「인사」");
    expect(screen.getByText("권한").parentElement).toHaveTextContent("준비 중 · 조각 「인사」");
    expect(screen.queryAllByRole("link")).toHaveLength(2);
  });

  it("품질 — 「불량 유형」은 링크이고, 나머지 메뉴는 준비 중으로 메뉴 묶음에 보인다", () => {
    render(<ModuleHome href="/quality" />);
    expect(screen.queryByText("준비 중입니다.")).toBeNull();
    const group = within(screen.getByRole("region", { name: "품질 기준정보" }));
    expect(group.getByRole("link", { name: /불량 유형/ })).toHaveAttribute("href", "/quality/defect-types");
    expect(group.getByText("검사 항목 · 기준").parentElement).toHaveTextContent("준비 중 · 조각 「품질」");
    expect(screen.queryAllByRole("link")).toHaveLength(1);
  });

  it("영업 — 「영업 계획」의 판매계획 등록 · 판매계획 확정만 링크이고, 「영업 관리」의 메뉴는 조각 「영업」과 함께 준비 중", () => {
    render(<ModuleHome href="/sales" />);
    expect(screen.queryByText("준비 중입니다.")).toBeNull();
    const plan = within(screen.getByRole("region", { name: "영업 계획" }));
    expect(plan.getByRole("link", { name: /판매계획 등록/ })).toHaveAttribute("href", "/sales/plans");
    expect(plan.getByRole("link", { name: /판매계획 확정/ })).toHaveAttribute("href", "/sales/plans/confirm");
    expect(screen.getAllByRole("link")).toHaveLength(2);
    const manage = within(screen.getByRole("region", { name: "영업 관리" }));
    for (const soon of ["수주", "출하요청", "출하", "매출", "반품"])
      expect(manage.getByText(soon).parentElement).toHaveTextContent("준비 중 · 조각 「영업」");
    const basis = within(screen.getByRole("region", { name: "영업 기준정보" }));
    expect(basis.getByText("판매 단가").parentElement).toHaveTextContent("준비 중 · 조각 「영업」");
  });

  it("생산 — 「BOM 등록」 · 「BOM 조회」 · 「공정 등록」 · 「작업장 등록」 · 「라우팅」 · 「근무 캘린더」 · 「MPS」 · 「MRP」가 링크이고 메뉴 「BOM」은 없다(ADR 0026 의 6)", () => {
    render(<ModuleHome href="/production" />);
    const group = within(screen.getByRole("region", { name: "생산 기준정보" }));
    expect(group.getByRole("link", { name: /BOM 등록/ })).toHaveAttribute("href", "/production/bom");
    expect(group.getByRole("link", { name: /BOM 조회/ })).toHaveAttribute("href", "/production/bom/inquiry");
    expect(group.getByRole("link", { name: /공정 등록/ })).toHaveAttribute("href", "/production/processes");
    expect(group.getByRole("link", { name: /작업장 등록/ })).toHaveAttribute("href", "/production/work-centers");
    expect(group.getByRole("link", { name: /라우팅/ })).toHaveAttribute("href", "/production/routings");
    expect(group.getByRole("link", { name: /근무 캘린더/ })).toHaveAttribute("href", "/production/work-calendar");
    expect(group.queryByText(/^BOM$/)).toBeNull();
    const plan = within(screen.getByRole("region", { name: "생산계획" }));
    expect(plan.getByRole("link", { name: /MPS/ })).toHaveAttribute("href", "/production/mps");
    expect(plan.getByRole("link", { name: /MRP/ })).toHaveAttribute("href", "/production/mrp");
    expect(screen.getAllByRole("link")).toHaveLength(8);
  });

  it("목록에 없는 모듈이면 멈춘다 — 메뉴와 화면이 어긋나지 않게", () => {
    expect(() => render(<ModuleHome href="/unknown" />)).toThrow("알 수 없는 영역");
  });

  it("메뉴의 주소는 겹치지 않고, 모듈 아래에 있다", () => {
    const hrefs = AREAS.flatMap((a) =>
      a.groups.flatMap((g) => g.menus.flatMap((m) => (m.href ? [[a.href, m.href]] : []))),
    );
    expect(new Set(hrefs.map(([, h]) => h)).size).toBe(hrefs.length);
    for (const [area, href] of hrefs) expect(href.startsWith(`${area}/`)).toBe(true);
  });
});
