-- 손으로 쓴 마이그레이션(drizzle-kit generate --custom) — 메뉴 「근무 캘린더」의 데이터 쪽. 표와 설정 한 줄(쉬는 요일 없음)은 0030 이 만든다.
-- 데이터가 있는 DB(운영 · 미리보기 분기)에만 넣는다 — 빈 DB 는 배포 빌드가 「묶음 0 행」을 보고 샘플 전체를 넣는다(src/db/deploy.ts).
-- 날짜 예외가 이미 하나라도 있으면(방문자가 먼저 넣은 것 · 이미 이 SQL 이 넣은 것) 넣지 않는다. 그래서 다시 돌려도 바뀌지 않는다.
-- 값은 src/db/sample.ts 의 SAMPLE_WORK_CALENDAR.holidays 와 같다(시험이 견준다). 모두 휴무 예외이고, 고친 이력은 넣지 않는다(샘플의 시작점이다).
INSERT INTO "work_calendar_days" ("day", "working", "name")
SELECT v.day::date, false, v.name
FROM (
  VALUES
    ('2026-02-17', '설날'),
    ('2026-08-03', '설비 정기보수'),
    ('2026-08-04', '설비 정기보수'),
    ('2026-08-05', '설비 정기보수'),
    ('2026-09-25', '추석'),
    ('2027-02-07', '설날'),
    ('2027-08-02', '설비 정기보수'),
    ('2027-08-03', '설비 정기보수'),
    ('2027-08-04', '설비 정기보수'),
    ('2027-09-15', '추석')
) AS v(day, name)
WHERE EXISTS (SELECT 1 FROM "code_groups")
  AND NOT EXISTS (SELECT 1 FROM "work_calendar_days")
ORDER BY v.day
ON CONFLICT ("day") DO NOTHING;
