import type { WorkCalendarActionState } from "./actions";

// 근무 캘린더 폼의 거절 · 실패의 까닭 — 그 폼 아래(role=alert)에 그대로 보인다(MRP 폼과 같은 꼴).
export function Failure({ state }: { state: WorkCalendarActionState }) {
  if (!state) return null;
  return (
    <p role="alert" className="mt-2 max-w-3xl border-l-4 border-red-700 bg-white px-4 py-3 text-sm font-semibold">
      {state.formError}
    </p>
  );
}

export const buttonClass =
  "rounded border border-machine bg-white px-5 py-2 font-semibold hover:bg-floor disabled:cursor-not-allowed disabled:opacity-50";
