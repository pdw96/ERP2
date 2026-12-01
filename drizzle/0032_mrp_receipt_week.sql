-- 손으로 고친 차례 — drizzle-kit 은 "ADD COLUMN ... NOT NULL" 한 줄을 만들지만, 계획오더가 있는 DB(운영 · 미리보기 분기)에서는 빈 칸 때문에 실패한다.
-- 그래서 칸을 비울 수 있게 더하고 → 이미 있는 계획오더의 입고 주를 완성일이 든 주의 월요일로 채우고(지금까지 MRP 표가 입고를 보이던 주와 같다)
-- → 비울 수 없게 바꾸고 → 월요일만 받게 한다. 끝 모양(칸 · 제약)은 drizzle-kit 이 만든 것과 같다. 빈 DB 는 줄이 없어 채울 것이 없다.
ALTER TABLE "mrp_planned_orders" ADD COLUMN "receipt_week" date;--> statement-breakpoint
UPDATE "mrp_planned_orders" SET "receipt_week" = date_trunc('week', "due_date"::timestamp)::date WHERE "receipt_week" IS NULL;--> statement-breakpoint
ALTER TABLE "mrp_planned_orders" ALTER COLUMN "receipt_week" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "mrp_planned_orders" ADD CONSTRAINT "mrp_planned_orders_receipt_week_monday" CHECK (extract(isodow from "mrp_planned_orders"."receipt_week") = 1);
