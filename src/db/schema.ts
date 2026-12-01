import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// 조각 「기준정보」의 테이블 다섯과 조각 「재고 수불」의 테이블(docs/schema.md · 설계도의 「이 조각의 테이블」).
// 코드의 꼴은 앵커볼트(ADR 0003 · 0009)라 DB 의 제약으로도 막는다 — 화면 · 서버를 건너뛴 값도 들어오지 않는다.
// 이 파일을 바꾸면 `npx drizzle-kit generate` 로 drizzle/ 의 마이그레이션을 만들어 함께 올린다.

const id = () => integer("id").primaryKey().generatedAlwaysAsIdentity();
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
// 품목의 수량 — 품목의 단위로 소수 셋째 자리까지.
const qty = (name: string) => numeric(name, { precision: 12, scale: 3, mode: "number" }).notNull().default(0);

/** 공통코드 묶음(Major). 화면에서 만들지 않고, 그것을 쓰는 조각의 PR 이 더한다. */
export const codeGroups = pgTable(
  "code_groups",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    isSystem: boolean("is_system").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    check("code_groups_code_format", sql`${t.code} ~ '^[A-Z][A-Z0-9_]{1,19}$'`),
    check("code_groups_name_length", sql`char_length(${t.name}) between 1 and 50`),
  ],
);

/** 공통코드 값(Minor). 묶음 + 코드가 겹치지 않는다. */
export const codes = pgTable(
  "codes",
  {
    id: id(),
    groupCode: text("group_code")
      .notNull()
      .references(() => codeGroups.code),
    code: text("code").notNull(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    unique("codes_group_code_code_unique").on(t.groupCode, t.code),
    check("codes_code_format", sql`${t.code} ~ '^[A-Z0-9][A-Z0-9_]{0,19}$'`),
    check("codes_name_length", sql`char_length(${t.name}) between 1 and 50`),
    check("codes_sort_order_range", sql`${t.sortOrder} between 0 and 999`),
  ],
);

/**
 * 단위 사양(조각 「재고 수불」 PR A, ADR 0017) — 공통코드 UNIT 의 값마다 기준 단위 · 배수 · 소수 자릿수.
 * 같은 기준의 단위 사이는 배수로 바꿔 넣는다(1 KG = 1000 G). 기준 단위는 그 자신이 기준인 단위(배수 1)여야 한다 —
 * (기준 단위, 기준 단위)가 이 표의 (단위, 기준 단위)를 가리키게 해 DB 가 막는다. 기준 · 배수는 등록 뒤 바꾸지 않는다(서버가 막는다).
 */
export const unitSpecs = pgTable(
  "unit_specs",
  {
    id: id(),
    unitGroup: text("unit_group").notNull().default("UNIT"),
    unit: text("unit").notNull(),
    baseUnit: text("base_unit").notNull(),
    factor: numeric("factor", { precision: 18, scale: 6, mode: "number" }).notNull(),
    decimals: smallint("decimals").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("unit_specs_unit_unique").on(t.unit),
    unique("unit_specs_unit_base_unique").on(t.unit, t.baseUnit),
    foreignKey({
      name: "unit_specs_unit_fk",
      columns: [t.unitGroup, t.unit],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "unit_specs_base_fk",
      columns: [t.baseUnit, t.baseUnit],
      foreignColumns: [t.unit, t.baseUnit],
    }),
    check("unit_specs_unit_group_fixed", sql`${t.unitGroup} = 'UNIT'`),
    check("unit_specs_factor_positive", sql`${t.factor} > 0`),
    check("unit_specs_base_factor_one", sql`${t.unit} <> ${t.baseUnit} or ${t.factor} = 1`),
    check("unit_specs_decimals_range", sql`${t.decimals} between 0 and 3`),
  ],
);

/**
 * 창고. 위치(랙 · 선반)는 두지 않는다(ADR 0003).
 * 불량창고(`is_defect`, 조각 「재고 수불」 PR B · ADR 0015) — 그 창고의 재고는 불량이라 가용에 들지 않고, 품목의 기본 창고로 고르지 못한다.
 */
export const warehouses = pgTable(
  "warehouses",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    isDefect: boolean("is_defect").notNull().default(false),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    // 품목의 기본 창고가 (번호, 불량창고 아님)을 가리키는 열쇠 — 불량창고를 기본 창고로 두는 것을 DB 가 막는다(ADR 0015).
    unique("warehouses_id_defect_unique").on(t.id, t.isDefect),
    check("warehouses_code_format", sql`${t.code} ~ '^WH-[0-9]{2,}$'`),
    check("warehouses_name_length", sql`char_length(${t.name}) between 1 and 50`),
  ],
);

/**
 * 공정(메뉴 「공정 등록」) — 생산에서 거치는 단계의 목록: 코드 · 공정명 · 비고 · 사용 여부. 지우지 않고 「사용 안 함」으로 둔다.
 * 코드는 영문 대문자로 시작하는 2 ~ 6자(`DA`, `WB`)이고 사람이 넣으며, 등록 뒤 바꾸지 않는다.
 * 꼴은 저자 판정 2026-11-18(메뉴 「공정 등록」).
 */
export const processes = pgTable(
  "processes",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    note: text("note").notNull().default(""),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    check("processes_code_format", sql`${t.code} ~ '^[A-Z][A-Z0-9]{1,5}$'`),
    check("processes_name_length", sql`char_length(${t.name}) between 1 and 50`),
    check("processes_note_length", sql`char_length(${t.note}) <= 500`),
  ],
);

/**
 * 작업장(메뉴 「작업장 등록」) — 공정을 하는 자리(설비 · 라인)의 목록: 코드 · 작업장명 · 공정 · 비고 · 사용 여부. 지우지 않고 「사용 안 함」으로 둔다.
 * 코드는 영문 대문자로 시작하는 2 ~ 10자(`DA-1`, `WB-L2`)이고 사람이 넣으며, 코드와 공정은 등록 뒤 바꾸지 않는다.
 * 작업장 하나에 공정 하나이고, 공정이 있는 동안 지우지 못한다(restrict). 꼴은 저자 판정 2026-11-18(ADR 0032).
 */
export const workCenters = pgTable(
  "work_centers",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    processId: integer("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "restrict" }),
    note: text("note").notNull().default(""),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    check(
      "work_centers_code_format",
      sql`${t.code} ~ '^[A-Z](-?[A-Z0-9])+$' and char_length(${t.code}) between 2 and 10`,
    ),
    check("work_centers_name_length", sql`char_length(${t.name}) between 1 and 50`),
    check("work_centers_note_length", sql`char_length(${t.note}) <= 500`),
    index("work_centers_process_idx").on(t.processId),
    // 라우팅 공정 줄이 (작업장, 공정)을 함께 가리키려면 이 쌍이 유일해야 한다(routing_steps_work_center_fk).
    unique("work_centers_id_process_unique").on(t.id, t.processId),
  ],
);

/**
 * 불량 유형(메뉴 「불량 유형」) — 검사 · 실적에서 고르는 불량의 이름 목록: 코드 · 불량유형명 · 대분류 · 비고 · 사용 여부.
 * 코드는 영문 대문자로 시작하는 2 ~ 10자(`CHIP`, `DA-VOID`)이고 사람이 넣으며, 등록 뒤 바꾸지 않고 지우지 않는다(「사용 안 함」으로 둔다).
 * 대분류는 공통코드 묶음 DEFECT_CLS 의 값 하나를 (묶음, 코드)로 가리킨다(품목의 분류와 같은 방식). 발생 공정은 아래 잇는 표로 여럿이다.
 */
export const defectTypes = pgTable(
  "defect_types",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    clsGroup: text("cls_group").notNull().default("DEFECT_CLS"),
    cls: text("cls").notNull(),
    note: text("note").notNull().default(""),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    check(
      "defect_types_code_format",
      sql`${t.code} ~ '^[A-Z](-?[A-Z0-9])+$' and char_length(${t.code}) between 2 and 10`,
    ),
    check("defect_types_name_length", sql`char_length(${t.name}) between 1 and 50`),
    check("defect_types_note_length", sql`char_length(${t.note}) <= 500`),
    check("defect_types_cls_group_fixed", sql`${t.clsGroup} = 'DEFECT_CLS'`),
    foreignKey({
      name: "defect_types_cls_fk",
      columns: [t.clsGroup, t.cls],
      foreignColumns: [codes.groupCode, codes.code],
    }),
  ],
);

/**
 * 불량 유형의 발생 공정 — 어느 공정에서 나는 불량인가(여럿). 한 불량 유형에 한 공정은 한 번이고, 하나도 없으면 「공통」(어느 공정에서나 후보)이다.
 * 공정이 있는 동안 지우지 못한다(restrict). 불량 유형은 지우는 길이 없어 cascade 는 시험 정리용이다.
 */
export const defectTypeProcesses = pgTable(
  "defect_type_processes",
  {
    defectTypeId: integer("defect_type_id")
      .notNull()
      .references(() => defectTypes.id, { onDelete: "cascade" }),
    processId: integer("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "restrict" }),
  },
  (t) => [
    primaryKey({ columns: [t.defectTypeId, t.processId] }),
    index("defect_type_processes_process_idx").on(t.processId),
  ],
);

/**
 * LOT 번호 규칙(조각 「재고 수불」 PR B, ADR 0016) — 머리 · 구분자 · 날짜 꼴 · 일련 자릿수. 번호는 늘 머리 → 날짜 → 일련이고,
 * 있는 조각 사이에 구분자를 넣는다(src/lib/number-rule.ts). 만드는 품목(반제품 · 완제품)에만 쓴다.
 * 유형마다 기본 규칙이 하나다(`default_for`) — 기본 규칙은 「사용 안 함」이 아니다. 규칙은 지우지 않는다.
 */
export const numberRules = pgTable(
  "number_rules",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    prefix: text("prefix").notNull().default(""),
    separator: text("separator").notNull().default(""),
    dateFormat: text("date_format").notNull().default(""),
    seqDigits: smallint("seq_digits").notNull(),
    defaultFor: text("default_for").unique(),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    check("number_rules_code_format", sql`${t.code} ~ '^[A-Z][A-Z0-9_]{1,19}$'`),
    check("number_rules_name_length", sql`char_length(${t.name}) between 1 and 50`),
    check("number_rules_prefix_format", sql`${t.prefix} ~ '^[A-Z0-9]{0,6}$'`),
    check("number_rules_separator_values", sql`${t.separator} in ('', '-', '_', '.')`),
    check("number_rules_date_format_values", sql`${t.dateFormat} in ('', 'YYMMDD', 'YYYYMMDD', 'YYMM')`),
    check("number_rules_seq_digits_range", sql`${t.seqDigits} between 2 and 6`),
    check("number_rules_default_for_values", sql`${t.defaultFor} in ('SF', 'FG')`),
    check("number_rules_default_active", sql`${t.defaultFor} is null or ${t.active}`),
  ],
);

/**
 * 번호 규칙의 일련 — 규칙 · 기간마다 마지막으로 낸 일련. 기간은 날짜 꼴로 쓴 날짜(`261105` · `20261105` · `2611`, 날짜 꼴이 없으면 빈 글자)라
 * 날짜 꼴의 단위로 다시 센다. LOT 번호를 저절로 붙일 때만 행이 생긴다 — 사람이 넣는 입구가 없다.
 */
export const numberRuleSeqs = pgTable(
  "number_rule_seqs",
  {
    id: id(),
    ruleCode: text("rule_code")
      .notNull()
      .references(() => numberRules.code),
    period: text("period").notNull().default(""),
    lastSeq: integer("last_seq").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("number_rule_seqs_rule_period_unique").on(t.ruleCode, t.period),
    check("number_rule_seqs_period_format", sql`${t.period} ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})?$'`),
    check("number_rule_seqs_last_seq_positive", sql`${t.lastSeq} >= 1`),
  ],
);

/**
 * 품목. 유형 · 조달구분 · 단위는 공통코드의 값만 받는다 — 묶음 칸(`*_group`)은 늘 같은 값이고, 묶음 + 코드로 공통코드를 가리킨다.
 * 코드는 유형 머리 + 네 자리 이상의 일련번호이고, 머리는 유형과 같다.
 */
export const items = pgTable(
  "items",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    spec: text("spec").notNull().default(""),
    itemTypeGroup: text("item_type_group").notNull().default("ITEM_TYPE"),
    itemType: text("item_type").notNull(),
    procurementGroup: text("procurement_group").notNull().default("PROC_TYPE"),
    procurement: text("procurement").notNull(),
    unitGroup: text("unit_group").notNull().default("UNIT"),
    unit: text("unit").notNull(),
    inspectIn: boolean("inspect_in").notNull().default(false),
    inspectOut: boolean("inspect_out").notNull().default(false),
    leadTimeDays: integer("lead_time_days").notNull().default(0),
    safetyStock: qty("safety_stock"),
    minLot: qty("min_lot"),
    lotMultiple: qty("lot_multiple"),
    // 분류(PR H, ADR 0012) — 대 · 중 · 소 를 따로 고른다. 비우면 없음(null)이고, 그때는 참조를 보지 않는다.
    cls1Group: text("cls1_group").notNull().default("ITEM_CLS1"),
    cls1: text("cls1"),
    cls2Group: text("cls2_group").notNull().default("ITEM_CLS2"),
    cls2: text("cls2"),
    cls3Group: text("cls3_group").notNull().default("ITEM_CLS3"),
    cls3: text("cls3"),
    note: text("note").notNull().default(""),
    // 재고 수불(PR B, ADR 0015 · 0016) — LOT 관리 여부, LOT 번호 규칙(반제품 · 완제품만, 비우면 유형의 기본 규칙),
    // 기본 입고 · 출고 창고(비우면 없음 — 기본 입고 창고는 기타입고가 창고 칸을 미리 채우고, 기본 출고 창고는 뒤 조각이 쓴다, ADR 0022 의 1).
    lotManaged: boolean("lot_managed").notNull().default(true),
    lotRuleCode: text("lot_rule_code"),
    defaultInWarehouseId: integer("default_in_warehouse_id"),
    defaultOutWarehouseId: integer("default_out_warehouse_id"),
    // 늘 false — 기본 창고의 참조가 (창고 번호, 이 칸)으로 창고의 (번호, 불량창고)를 가리킨다. 불량창고는 가리킬 수 없고,
    // 기본 창고인 창고를 불량창고로 바꾸는 쓰기도 DB 가 거절한다 — 동시에 저장해도 깨지지 않는다(리뷰 1회차).
    defaultWarehouseDefect: boolean("default_warehouse_defect").notNull().default(false),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "items_lot_rule_fk",
      columns: [t.lotRuleCode],
      foreignColumns: [numberRules.code],
    }),
    foreignKey({
      name: "items_default_in_warehouse_fk",
      columns: [t.defaultInWarehouseId, t.defaultWarehouseDefect],
      foreignColumns: [warehouses.id, warehouses.isDefect],
    }),
    foreignKey({
      name: "items_default_out_warehouse_fk",
      columns: [t.defaultOutWarehouseId, t.defaultWarehouseDefect],
      foreignColumns: [warehouses.id, warehouses.isDefect],
    }),
    check("items_default_warehouse_defect_fixed", sql`${t.defaultWarehouseDefect} = false`),
    check("items_lot_rule_made_only", sql`${t.lotRuleCode} is null or ${t.itemType} in ('SF', 'FG')`),
    foreignKey({
      name: "items_item_type_fk",
      columns: [t.itemTypeGroup, t.itemType],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "items_procurement_fk",
      columns: [t.procurementGroup, t.procurement],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "items_unit_fk",
      columns: [t.unitGroup, t.unit],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "items_cls1_fk",
      columns: [t.cls1Group, t.cls1],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "items_cls2_fk",
      columns: [t.cls2Group, t.cls2],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "items_cls3_fk",
      columns: [t.cls3Group, t.cls3],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    check("items_item_type_group_fixed", sql`${t.itemTypeGroup} = 'ITEM_TYPE'`),
    check("items_procurement_group_fixed", sql`${t.procurementGroup} = 'PROC_TYPE'`),
    check("items_unit_group_fixed", sql`${t.unitGroup} = 'UNIT'`),
    check("items_cls1_group_fixed", sql`${t.cls1Group} = 'ITEM_CLS1'`),
    check("items_cls2_group_fixed", sql`${t.cls2Group} = 'ITEM_CLS2'`),
    check("items_cls3_group_fixed", sql`${t.cls3Group} = 'ITEM_CLS3'`),
    check("items_code_format", sql`${t.code} ~ '^(RM|SF|FG|SM|CS)-[0-9]{4,}$' and left(${t.code}, 2) = ${t.itemType}`),
    check("items_name_length", sql`char_length(${t.name}) between 1 and 100`),
    check("items_spec_length", sql`char_length(${t.spec}) <= 100`),
    check("items_lead_time_range", sql`${t.leadTimeDays} between 0 and 365`),
    check("items_quantities_not_negative", sql`${t.safetyStock} >= 0 and ${t.minLot} >= 0 and ${t.lotMultiple} >= 0`),
    check("items_note_length", sql`char_length(${t.note}) <= 500`),
  ],
);

/**
 * 거래처. 한 거래처에 매입처 · 매출처 표시 — 하나 이상(ADR 0003).
 * 국가는 공통코드 COUNTRY 의 값이다(ADR 0011). 한국(KR)이면 사업자등록번호(000-00-00000)를, 아니면 해외 사업자번호(글자 그대로)를 둔다 —
 * 다른 쪽 칸은 비어 있다.
 */
export const partners = pgTable(
  "partners",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    isSupplier: boolean("is_supplier").notNull().default(false),
    isCustomer: boolean("is_customer").notNull().default(false),
    countryGroup: text("country_group").notNull().default("COUNTRY"),
    country: text("country").notNull().default("KR"),
    bizNo: text("biz_no"),
    foreignBizNo: text("foreign_biz_no"),
    // 설명용 칸(PR H, ADR 0012) — 비우면 빈 글자. 계산이 읽지 않는다.
    ceo: text("ceo").notNull().default(""),
    bizType: text("biz_type").notNull().default(""),
    bizItem: text("biz_item").notNull().default(""),
    address: text("address").notNull().default(""),
    phone: text("phone").notNull().default(""),
    email: text("email").notNull().default(""),
    contactName: text("contact_name").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    note: text("note").notNull().default(""),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "partners_country_fk",
      columns: [t.countryGroup, t.country],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    check("partners_country_group_fixed", sql`${t.countryGroup} = 'COUNTRY'`),
    check("partners_code_format", sql`${t.code} ~ '^BP-[0-9]{4,}$'`),
    check("partners_name_length", sql`char_length(${t.name}) between 1 and 100`),
    check("partners_role_required", sql`${t.isSupplier} or ${t.isCustomer}`),
    check("partners_biz_no_format", sql`${t.bizNo} is null or ${t.bizNo} ~ '^[0-9]{3}-[0-9]{2}-[0-9]{5}$'`),
    check(
      "partners_foreign_biz_no_length",
      sql`${t.foreignBizNo} is null or char_length(${t.foreignBizNo}) between 1 and 30`,
    ),
    check(
      "partners_biz_no_by_country",
      sql`(${t.country} = 'KR' and ${t.foreignBizNo} is null) or (${t.country} <> 'KR' and ${t.bizNo} is null)`,
    ),
    check("partners_ceo_length", sql`char_length(${t.ceo}) <= 50`),
    check("partners_biz_type_length", sql`char_length(${t.bizType}) <= 50`),
    check("partners_biz_item_length", sql`char_length(${t.bizItem}) <= 50`),
    check("partners_address_length", sql`char_length(${t.address}) <= 200`),
    check("partners_contact_name_length", sql`char_length(${t.contactName}) <= 50`),
    check("partners_note_length", sql`char_length(${t.note}) <= 500`),
    // 전화 — 숫자 · 붙임표 · + · 괄호 · 빈칸만 20자까지, 숫자가 하나 이상(src/lib/partner-fields.ts 의 PHONE 과 같다).
    check(
      "partners_phone_format",
      sql`${t.phone} = '' or (${t.phone} ~ '^[0-9+() -]{1,20}$' and ${t.phone} ~ '[0-9]')`,
    ),
    check(
      "partners_contact_phone_format",
      sql`${t.contactPhone} = '' or (${t.contactPhone} ~ '^[0-9+() -]{1,20}$' and ${t.contactPhone} ~ '[0-9]')`,
    ),
    // 이메일 — @ 하나를 사이에 두고 앞뒤가 비지 않고 뒤에 점이 있으며 빈칸이 없다, 100자까지(EMAIL 과 같다).
    check(
      "partners_email_format",
      sql`${t.email} = '' or (char_length(${t.email}) <= 100 and ${t.email} ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')`,
    ),
  ],
);

// ── 재고 수불(조각 「재고 수불」 PR C, ADR 0015 · 0016 · 0018) ─────────────────────────

/** 재고 수량 — 품목의 단위로 소수 셋째 자리까지(ADR 0018). 자릿수는 단위가 정하고(ADR 0017) 서버가 본다. */
const stockQty = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });

/**
 * 수불 전표 — 수불 등록 한 번(여러 줄). 번호는 `IV-YYYYMMDD-NNN`(수불 일자 · 그날의 일련, ADR 0016).
 * 유형은 공통코드 MOVE_TYPE, 사유는 조정(ADJ)일 때만 ADJ_REASON. 고치거나 지우는 길이 없다 — 취소는 새 전표다.
 * 취소 전표(`cancels_move_id`)는 원래 전표를 가리키고, 한 전표는 한 번만 취소된다(유일). 취소 전표는 취소되지 않는다 —
 * 참조가 (원래 전표, 늘 false)로 (번호, 취소 전표인가)를 가리켜 DB 가 막는다(기본 창고의 참조와 같은 꼴).
 */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: id(),
    code: text("code").notNull().unique(),
    moveDate: date("move_date", { mode: "string" }).notNull(),
    moveTypeGroup: text("move_type_group").notNull().default("MOVE_TYPE"),
    moveType: text("move_type").notNull(),
    reasonGroup: text("reason_group").notNull().default("ADJ_REASON"),
    reason: text("reason"),
    note: text("note").notNull().default(""),
    cancelsMoveId: integer("cancels_move_id").unique(),
    // 이 전표가 취소 전표인가 — `cancels_move_id` 에서 저절로. 취소 전표를 가리키는 취소를 막는 열쇠다.
    isCancel: boolean("is_cancel")
      .notNull()
      .generatedAlwaysAs(sql`cancels_move_id is not null`),
    // 늘 false — 취소가 가리키는 전표는 취소 전표가 아니다.
    cancelsCancel: boolean("cancels_cancel").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    unique("stock_moves_id_cancel_unique").on(t.id, t.isCancel),
    foreignKey({
      name: "stock_moves_cancels_fk",
      columns: [t.cancelsMoveId, t.cancelsCancel],
      foreignColumns: [t.id, t.isCancel],
    }),
    foreignKey({
      name: "stock_moves_move_type_fk",
      columns: [t.moveTypeGroup, t.moveType],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    foreignKey({
      name: "stock_moves_reason_fk",
      columns: [t.reasonGroup, t.reason],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    check("stock_moves_code_format", sql`${t.code} ~ '^IV-[0-9]{8}-[0-9]{3,}$'`),
    check("stock_moves_code_date", sql`substring(${t.code} from 4 for 8) = to_char(${t.moveDate}, 'YYYYMMDD')`),
    check("stock_moves_move_type_group_fixed", sql`${t.moveTypeGroup} = 'MOVE_TYPE'`),
    check("stock_moves_reason_group_fixed", sql`${t.reasonGroup} = 'ADJ_REASON'`),
    check("stock_moves_reason_adjust_only", sql`(${t.moveType} = 'ADJ') = (${t.reason} is not null)`),
    check("stock_moves_note_length", sql`char_length(${t.note}) <= 200`),
    check("stock_moves_cancels_cancel_fixed", sql`${t.cancelsCancel} = false`),
    check("stock_moves_cancel_not_self", sql`${t.cancelsMoveId} is null or ${t.cancelsMoveId} <> ${t.id}`),
  ],
);

/**
 * 수불 줄 — 품목 하나가 보내는 창고에서 나가고(`from`) 받는 창고로 든다(`to`). 입고는 받는 창고만, 출고는 보내는 창고만, 이동은 둘 다,
 * 조정은 늘리면 받는 창고 · 줄이면 보내는 창고다. 수량은 늘 0 보다 크다 — 취소는 보내는 · 받는 창고를 바꾼 줄이다.
 * 잔액(품목 · 창고 · LOT · 상태) = 그 키로 든 수량 − 나간 수량(ADR 0018). 일자는 전표의 일자를 옮겨 둔다 — 지난 날짜 음수 검사가
 * (일자, 줄 번호) 차례로 누계를 세운다(설계 「2026-11-09 — PR C 를 열기 전에 정한 것」).
 * LOT 를 끈 품목의 LOT 는 빈 글자다. 넣은 단위가 품목 단위와 다르면 넣은 수량 · 단위를 함께 남긴다(성공 기준 8).
 */
export const stockMoveLines = pgTable(
  "stock_move_lines",
  {
    id: id(),
    moveId: integer("move_id")
      .notNull()
      .references(() => stockMoves.id),
    lineNo: smallint("line_no").notNull(),
    moveDate: date("move_date", { mode: "string" }).notNull(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    lot: text("lot").notNull().default(""),
    status: text("status").notNull().default("AVAILABLE"),
    fromWarehouseId: integer("from_warehouse_id").references(() => warehouses.id),
    toWarehouseId: integer("to_warehouse_id").references(() => warehouses.id),
    qty: stockQty("qty").notNull(),
    enteredQty: stockQty("entered_qty").notNull(),
    enteredUnitGroup: text("entered_unit_group").notNull().default("UNIT"),
    enteredUnit: text("entered_unit").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("stock_move_lines_move_line_unique").on(t.moveId, t.lineNo),
    foreignKey({
      name: "stock_move_lines_entered_unit_fk",
      columns: [t.enteredUnitGroup, t.enteredUnit],
      foreignColumns: [codes.groupCode, codes.code],
    }),
    index("stock_move_lines_to_key_idx").on(t.itemId, t.toWarehouseId, t.lot, t.status, t.moveDate, t.id),
    index("stock_move_lines_from_key_idx").on(t.itemId, t.fromWarehouseId, t.lot, t.status, t.moveDate, t.id),
    check("stock_move_lines_line_no_range", sql`${t.lineNo} between 1 and 100`),
    check("stock_move_lines_lot_format", sql`${t.lot} ~ '^[A-Za-z0-9._-]{0,30}$'`),
    check("stock_move_lines_status_values", sql`${t.status} in ('AVAILABLE', 'QC')`),
    check(
      "stock_move_lines_warehouse_required",
      sql`${t.fromWarehouseId} is not null or ${t.toWarehouseId} is not null`,
    ),
    check("stock_move_lines_warehouses_differ", sql`${t.fromWarehouseId} is distinct from ${t.toWarehouseId}`),
    check("stock_move_lines_qty_positive", sql`${t.qty} > 0 and ${t.enteredQty} > 0`),
    check("stock_move_lines_entered_unit_group_fixed", sql`${t.enteredUnitGroup} = 'UNIT'`),
  ],
);

/**
 * 잔액 — 품목 · 창고 · LOT · 상태마다 지금 수량(ADR 0018). 수불 줄을 쓰는 같은 트랜잭션에서 고치고, 0 밑으로 가지 못한다.
 * 불량은 창고(불량창고)가, 검사대기는 상태 칸이 정한다(ADR 0015). 재고 계산(src/db/stock.ts) 말고는 고치지 않는다.
 */
export const stockBalances = pgTable(
  "stock_balances",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    lot: text("lot").notNull().default(""),
    status: text("status").notNull().default("AVAILABLE"),
    qty: stockQty("qty").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    unique("stock_balances_key_unique").on(t.itemId, t.warehouseId, t.lot, t.status),
    index("stock_balances_warehouse_idx").on(t.warehouseId),
    check("stock_balances_qty_not_negative", sql`${t.qty} >= 0`),
    check("stock_balances_lot_format", sql`${t.lot} ~ '^[A-Za-z0-9._-]{0,30}$'`),
    check("stock_balances_status_values", sql`${t.status} in ('AVAILABLE', 'QC')`),
  ],
);

// ── 재고 실사(조각 「재고 수불」 PR E, ADR 0015 · 0021) ─────────────────────────

/**
 * 재고 실사 — 창고 하나의 실물 수량을 세어 장부와 맞춘다. 번호는 `PI-YYYYMMDD-NNN`(처음 저장한 날 · 그날의 일련, ADR 0016).
 * 상태는 작성 중(DRAFT) · 확정(CONFIRMED) · 취소(CANCELED). 창고 하나에 작성 중인 실사는 하나다(부분 유일 인덱스).
 * `baseline_line_id` 는 장부를 불러올 때의 마지막 수불 줄 번호 — 확정 화면이 그 뒤 그 창고에 닿은 수불을 경고한다(설계 「PR E 를 열기 전에 정한 것」).
 * 확정하면 확정한 날과, 차이가 있었으면 그 조정 전표(사유 「실사 차이」)를 가리킨다. 확정 · 취소한 실사는 고치지 않는다.
 */
export const stockCounts = pgTable(
  "stock_counts",
  {
    id: id(),
    code: text("code").notNull().unique(),
    countDate: date("count_date", { mode: "string" }).notNull(),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id),
    status: text("status").notNull().default("DRAFT"),
    baselineLineId: integer("baseline_line_id").notNull().default(0),
    confirmedDate: date("confirmed_date", { mode: "string" }),
    adjustMoveId: integer("adjust_move_id")
      .unique()
      .references(() => stockMoves.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("stock_counts_one_draft_per_warehouse")
      .on(t.warehouseId)
      .where(sql`${t.status} = 'DRAFT'`),
    check("stock_counts_code_format", sql`${t.code} ~ '^PI-[0-9]{8}-[0-9]{3,}$'`),
    check("stock_counts_code_date", sql`substring(${t.code} from 4 for 8) = to_char(${t.countDate}, 'YYYYMMDD')`),
    check("stock_counts_status_values", sql`${t.status} in ('DRAFT', 'CONFIRMED', 'CANCELED')`),
    check("stock_counts_confirmed_date", sql`(${t.status} = 'CONFIRMED') = (${t.confirmedDate} is not null)`),
    check("stock_counts_adjust_confirmed_only", sql`${t.adjustMoveId} is null or ${t.status} = 'CONFIRMED'`),
    check("stock_counts_baseline_not_negative", sql`${t.baselineLineId} >= 0`),
  ],
);

/**
 * 실사 줄 — 품목 · LOT · 상태마다 실물 수량(품목 단위). 비운 실물 수량(null)은 작성 중에만 있다 — 확정은 모든 줄이 차야 한다.
 * `added` 는 장부에 없어 더한 줄(늘 가용). `book_qty` 는 확정하는 순간의 장부 — 실사 보기가 그때의 장부 · 실물 · 차이를 그대로 보인다.
 * 한 실사는 100줄까지다 — 차이가 조정 전표 한 장(100줄)에 다 들어간다(저자 판정).
 */
export const stockCountLines = pgTable(
  "stock_count_lines",
  {
    id: id(),
    countId: integer("count_id")
      .notNull()
      .references(() => stockCounts.id),
    lineNo: smallint("line_no").notNull(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    lot: text("lot").notNull().default(""),
    status: text("status").notNull().default("AVAILABLE"),
    added: boolean("added").notNull().default(false),
    countedQty: stockQty("counted_qty"),
    bookQty: stockQty("book_qty"),
    ...timestamps(),
  },
  (t) => [
    unique("stock_count_lines_line_unique").on(t.countId, t.lineNo),
    unique("stock_count_lines_key_unique").on(t.countId, t.itemId, t.lot, t.status),
    check("stock_count_lines_line_no_range", sql`${t.lineNo} between 1 and 100`),
    check("stock_count_lines_lot_format", sql`${t.lot} ~ '^[A-Za-z0-9._-]{0,30}$'`),
    check("stock_count_lines_status_values", sql`${t.status} in ('AVAILABLE', 'QC')`),
    check("stock_count_lines_added_available", sql`not ${t.added} or ${t.status} = 'AVAILABLE'`),
    check("stock_count_lines_counted_not_negative", sql`${t.countedQty} is null or ${t.countedQty} >= 0`),
    check("stock_count_lines_book_not_negative", sql`${t.bookQty} is null or ${t.bookQty} >= 0`),
  ],
);

// ── BOM(조각 「BOM」 PR A, ADR 0026) ─────────────────────────

// BOM 의 수량 — 기준수량은 부모 품목의 단위, 소요량은 자품목의 단위로 소수 셋째 자리까지(단위의 자릿수는 서버가 본다, ADR 0017).
const bomQty = (name: string) => numeric(name, { precision: 12, scale: 3, mode: "number" }).notNull();

/**
 * BOM 머리 — 부모 품목(반제품 · 완제품)마다 하나, 기준수량(부모 단위). 자품목 줄의 소요량은 「기준수량당 자품목의 양」이다(ADR 0026 의 1 · 5).
 * `updated_at` 이 버전이다 — 화면을 연 뒤 남이 저장한 BOM 을 덮지 않는다. 부모의 유형 · 순환 · 적용 기간 겹침은 서버가 BOM 의 잠금 아래 본다.
 */
export const boms = pgTable(
  "boms",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .unique()
      .references(() => items.id),
    baseQty: bomQty("base_qty"),
    ...timestamps(),
  },
  (t) => [unique("boms_id_item_unique").on(t.id, t.itemId), check("boms_base_qty_positive", sql`${t.baseQty} > 0`)],
);

/**
 * BOM 의 자품목 줄 — 자품목 · 소요량(기준수량당, 자품목 단위) · 로스율(%) · 적용 시작일 · 종료일(비우면 계속, 그날까지 씀) · 비고(ADR 0026 의 1 ~ 4 · 9).
 * 부모 품목을 줄에도 두어 (BOM, 부모)가 머리의 (번호, 품목)을 가리키게 하고, 부모 = 자품목을 DB 가 막는다. 한 BOM 은 200줄까지다.
 */
export const bomLines = pgTable(
  "bom_lines",
  {
    id: id(),
    bomId: integer("bom_id").notNull(),
    parentItemId: integer("parent_item_id").notNull(),
    lineNo: smallint("line_no").notNull(),
    childItemId: integer("child_item_id")
      .notNull()
      .references(() => items.id),
    qty: bomQty("qty"),
    lossRate: numeric("loss_rate", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validTo: date("valid_to", { mode: "string" }),
    note: text("note").notNull().default(""),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      name: "bom_lines_bom_fk",
      columns: [t.bomId, t.parentItemId],
      foreignColumns: [boms.id, boms.itemId],
    }),
    unique("bom_lines_line_unique").on(t.bomId, t.lineNo),
    index("bom_lines_child_idx").on(t.childItemId),
    check("bom_lines_line_no_range", sql`${t.lineNo} between 1 and 200`),
    check("bom_lines_not_self", sql`${t.parentItemId} <> ${t.childItemId}`),
    check("bom_lines_qty_positive", sql`${t.qty} > 0`),
    check("bom_lines_loss_rate_range", sql`${t.lossRate} >= 0 and ${t.lossRate} < 100`),
    check("bom_lines_valid_range", sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
    check("bom_lines_note_length", sql`char_length(${t.note}) <= 200`),
  ],
);

/**
 * BOM 의 고친 이력(조각 「BOM」 PR C, ADR 0028 의 3) — BOM 을 저장 · 지울 때마다 그 BOM 에 생긴 일 하나가 한 줄이다. 한 저장의 줄은 같은 일시(트랜잭션의 시작)를 갖는다.
 * 구분 — BOM 등록 · BOM 지움 · 기준수량 고침 · 줄 더함 · 줄 뺌 · 줄 고침. 전 · 후는 바뀐 칸만 든다(줄 더함은 후만, 줄 뺌은 전만). 부모 품목을 가리키고 BOM 머리는
 * 가리키지 않는다 — 지운 BOM 의 이력이 남게. 이력은 화면에서 고치거나 지우지 못하고, 매일 밤 되돌림이 비운다. 누가는 조각 「인사」 뒤(ADR 0028 의 4).
 */
export const bomChanges = pgTable(
  "bom_changes",
  {
    id: id(),
    parentItemId: integer("parent_item_id")
      .notNull()
      .references(() => items.id),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    kind: text("kind").notNull(),
    childItemId: integer("child_item_id").references(() => items.id),
    lineNo: smallint("line_no"),
    before: jsonb("before").$type<Record<string, string>>(),
    after: jsonb("after").$type<Record<string, string>>(),
  },
  (t) => [
    index("bom_changes_parent_idx").on(t.parentItemId, t.savedAt),
    check("bom_changes_kind", sql`${t.kind} in ('BOM_ADD', 'BOM_DEL', 'BASE', 'LINE_ADD', 'LINE_DEL', 'LINE_EDIT')`),
    check(
      "bom_changes_line_kinds",
      sql`(${t.kind} in ('LINE_ADD', 'LINE_DEL', 'LINE_EDIT')) = (${t.childItemId} is not null and ${t.lineNo} is not null)`,
    ),
    check("bom_changes_line_no_range", sql`${t.lineNo} is null or ${t.lineNo} between 1 and 200`),
  ],
);

// ── 라우팅(메뉴 「라우팅」) ─────────────────────────────────

/**
 * 라우팅 머리 — 품목(반제품 · 완제품)마다 하나. `updated_at` 이 버전이다 — 화면을 연 뒤 남이 저장한 라우팅을 덮지 않는다.
 * 품목의 유형 · 「사용 안 함」 검사는 서버가 본다.
 */
export const routings = pgTable("routings", {
  id: id(),
  itemId: integer("item_id")
    .notNull()
    .unique()
    .references(() => items.id),
  ...timestamps(),
});

/**
 * 라우팅의 공정 줄 — 순번(10 · 20 …, 저장할 때 서버가 매김) · 공정 · 작업장 · 준비시간(분) · 개당 작업시간(밀리초) · 비고.
 * 작업장은 그 줄 공정의 작업장만 가리킨다 — (작업장, 공정)이 작업장 표의 (번호, 공정)을 가리킨다. 한 라우팅은 50줄까지(서버가 본다).
 */
export const routingSteps = pgTable(
  "routing_steps",
  {
    id: id(),
    routingId: integer("routing_id")
      .notNull()
      .references(() => routings.id, { onDelete: "cascade" }),
    seq: smallint("seq").notNull(),
    processId: integer("process_id")
      .notNull()
      .references(() => processes.id),
    workCenterId: integer("work_center_id").notNull(),
    setupMin: integer("setup_min").notNull(),
    runMs: integer("run_ms").notNull(),
    note: text("note").notNull().default(""),
  },
  (t) => [
    foreignKey({
      name: "routing_steps_work_center_fk",
      columns: [t.workCenterId, t.processId],
      foreignColumns: [workCenters.id, workCenters.processId],
    }),
    unique("routing_steps_seq_unique").on(t.routingId, t.seq),
    index("routing_steps_work_center_idx").on(t.workCenterId),
    index("routing_steps_process_idx").on(t.processId),
    check("routing_steps_seq_range", sql`${t.seq} between 10 and 500 and ${t.seq} % 10 = 0`),
    check("routing_steps_setup_range", sql`${t.setupMin} between 0 and 1440`),
    check("routing_steps_run_range", sql`${t.runMs} between 0 and 3600000`),
    check("routing_steps_note_length", sql`char_length(${t.note}) <= 200`),
  ],
);

/**
 * 라우팅의 투입 자재 — 어느 공정(순번)에서 어떤 자재가 드는지. 한 자재는 한 라우팅에서 한 공정에만 붙는다.
 * (라우팅, 순번)이 공정 줄을 가리켜 줄이 지워지면 자재도 함께 지워진다. 자재가 BOM 의 자품목인지는 서버가 본다.
 */
export const routingMaterials = pgTable(
  "routing_materials",
  {
    id: id(),
    routingId: integer("routing_id").notNull(),
    seq: smallint("seq").notNull(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
  },
  (t) => [
    foreignKey({
      name: "routing_materials_step_fk",
      columns: [t.routingId, t.seq],
      foreignColumns: [routingSteps.routingId, routingSteps.seq],
    }).onDelete("cascade"),
    unique("routing_materials_item_unique").on(t.routingId, t.itemId),
  ],
);

/**
 * 라우팅의 고친 이력 — 라우팅을 저장 · 지울 때마다 생긴 일 하나가 한 줄이다. 한 저장의 줄은 같은 일시를 갖는다.
 * 구분 — 라우팅 등록 · 지움 · 공정 더함 · 뺌 · 고침 · 자재 붙임 · 옮김 · 뗌. 전 · 후는 바뀐 칸만 든다.
 * 품목을 가리키고 라우팅 머리는 가리키지 않는다 — 지운 라우팅의 이력이 남게. 이력은 화면에서 고치거나 지우지 못한다.
 */
export const routingChanges = pgTable(
  "routing_changes",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    kind: text("kind").notNull(),
    seq: smallint("seq"),
    materialItemId: integer("material_item_id").references(() => items.id),
    before: jsonb("before").$type<Record<string, string>>(),
    after: jsonb("after").$type<Record<string, string>>(),
  },
  (t) => [
    index("routing_changes_item_idx").on(t.itemId, t.savedAt),
    check(
      "routing_changes_kind",
      sql`${t.kind} in ('ROUTING_ADD', 'ROUTING_DEL', 'STEP_ADD', 'STEP_DEL', 'STEP_EDIT', 'MAT_ADD', 'MAT_MOVE', 'MAT_DEL')`,
    ),
    check("routing_changes_material_kinds", sql`(${t.kind} like 'MAT_%') = (${t.materialItemId} is not null)`),
  ],
);

// ── 판매계획(메뉴 「판매계획 등록」 · 「판매계획 확정」) ─────────────────────────────

/**
 * 판매계획 — 고객(거래처) × 완제품 × 주(그 주 월요일) 한 칸에 계획 수량 하나. 수량이 0 인 칸은 두지 않는다(지우면 줄이 없어진다).
 * 품목이 완제품인지 · 거래처가 매출처인지는 서버가 본다. 한 칸의 값은 품목 단위의 소수 자릿수 이하다(서버가 본다).
 */
export const salesPlans = pgTable(
  "sales_plans",
  {
    id: id(),
    partnerId: integer("partner_id")
      .notNull()
      .references(() => partners.id),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    qty: numeric("qty", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** 확정한 일시 — 비어 있으면 미확정이다(MPS 는 확정 칸만 읽는다). */
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [
    unique("sales_plans_cell_unique").on(t.partnerId, t.itemId, t.weekStart),
    index("sales_plans_item_week_idx").on(t.itemId, t.weekStart),
    check("sales_plans_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("sales_plans_qty_range", sql`${t.qty} > 0 and ${t.qty} <= 99999999`),
  ],
);

/**
 * 판매계획의 고친 이력 — 칸 하나를 고칠 때마다 한 줄(고객 · 품목 · 주 · 일시 · 전 · 후). 전이 비면 새로 정한 칸, 후가 비면 지운 칸이다.
 * 판매계획 칸을 가리키지 않아 지운 칸의 이력도 남는다. 이력은 화면에서 고치거나 지우지 못한다.
 */
export const salesPlanChanges = pgTable(
  "sales_plan_changes",
  {
    id: id(),
    partnerId: integer("partner_id")
      .notNull()
      .references(() => partners.id),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    before: numeric("before", { precision: 15, scale: 3, mode: "number" }),
    after: numeric("after", { precision: 15, scale: 3, mode: "number" }),
    /** 이력의 종류 — EDIT 수량을 고침 · CONFIRM 확정 · UNCONFIRM 확정 취소. 확정 줄의 전 · 후는 그때 수량이다. */
    kind: text("kind").notNull().default("EDIT"),
  },
  (t) => [
    index("sales_plan_changes_saved_at_idx").on(t.savedAt),
    check("sales_plan_changes_kind", sql`${t.kind} in ('EDIT', 'CONFIRM', 'UNCONFIRM')`),
    check("sales_plan_changes_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("sales_plan_changes_some", sql`${t.before} is not null or ${t.after} is not null`),
  ],
);

// ── MPS(메뉴 「MPS」) ──────────────────────────────────────────────────────────

/**
 * 고정한 MPS 칸 — 완제품 × 주(그 주 월요일) 하나에 고정 수량 하나(0 포함). 없으면 그 주는 시스템 안이다.
 * 품목이 완제품인지 · 수량이 품목 단위의 소수 자릿수 이하인지는 서버가 본다.
 */
export const mpsFixed = pgTable(
  "mps_fixed",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    qty: numeric("qty", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** 고정한 일시. */
    fixedAt: timestamp("fixed_at", { withTimezone: true }).notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("mps_fixed_cell_unique").on(t.itemId, t.weekStart),
    check("mps_fixed_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("mps_fixed_qty_range", sql`${t.qty} >= 0 and ${t.qty} <= 99999999`),
  ],
);

/**
 * MPS 고친 이력 — 칸 하나를 바꿀 때마다 한 줄. 전이 비면 새로 고정, 후가 비면 고정을 풂.
 * 고정 칸을 가리키지 않아 푼 칸의 이력도 남는다. 이력은 화면에서 고치거나 지우지 못한다.
 */
export const mpsChanges = pgTable(
  "mps_changes",
  {
    id: id(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    before: numeric("before", { precision: 15, scale: 3, mode: "number" }),
    after: numeric("after", { precision: 15, scale: 3, mode: "number" }),
    /** 이력의 종류 — EDIT 고침 · CONFIRM 확정 · UNCONFIRM 확정 취소. */
    kind: text("kind").notNull(),
  },
  (t) => [
    index("mps_changes_saved_at_idx").on(t.savedAt),
    check("mps_changes_kind", sql`${t.kind} in ('EDIT', 'CONFIRM', 'UNCONFIRM')`),
    check("mps_changes_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("mps_changes_some", sql`${t.before} is not null or ${t.after} is not null`),
  ],
);

// ── MRP(메뉴 「MRP」) ──────────────────────────────────────────────────────────

/** MRP 설정 — 줄은 하나(id 1)다. 「완성일 기준 요일」은 그 주의 필요 수량을 어느 요일에 맞춰 낼지 정한다(1 월 ~ 7 일). */
export const mrpSettings = pgTable(
  "mrp_settings",
  {
    id: integer("id").primaryKey(),
    dueWeekday: smallint("due_weekday").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("mrp_settings_single", sql`${t.id} = 1`),
    check("mrp_settings_due_weekday", sql`${t.dueWeekday} between 1 and 7`),
  ],
);

/** 완성일 기준 요일을 바꾼 이력 — 바꿀 때마다 한 줄(전 · 후). 화면에서 고치거나 지우지 못한다. */
export const mrpSettingChanges = pgTable(
  "mrp_setting_changes",
  {
    id: id(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
    before: smallint("before").notNull(),
    after: smallint("after").notNull(),
  },
  (t) => [
    index("mrp_setting_changes_changed_at_idx").on(t.changedAt),
    check("mrp_setting_changes_before", sql`${t.before} between 1 and 7`),
    check("mrp_setting_changes_after", sql`${t.after} between 1 and 7`),
  ],
);

/**
 * MRP 실행 — 실행 하나가 한 줄. `run_date` 는 한국 날짜이고, `seq_end` 는 이번 실행의 마지막 일련(계획오더가 없으면 그날 앞 실행의 값)이라
 * 같은 날 다음 실행이 이어 매긴다.
 */
export const mrpRuns = pgTable(
  "mrp_runs",
  {
    id: id(),
    ranAt: timestamp("ran_at", { withTimezone: true }).notNull(),
    runDate: date("run_date", { mode: "string" }).notNull(),
    dueWeekday: smallint("due_weekday"),
    seqEnd: integer("seq_end").notNull(),
    orderCount: integer("order_count").notNull(),
    // 이 실행이 페깅(잇기)을 저장했는가 — 페깅을 넣기 전의 실행은 false(없음)로 읽힌다.
    hasPegs: boolean("has_pegs").notNull().default(false),
  },
  (t) => [check("mrp_runs_due_weekday", sql`${t.dueWeekday} between 1 and 7`)],
);

/** 계획오더 — 실행이 낸 생산(MAKE) · 구매(BUY) 계획. 번호는 `PL-<실행일 여덟 자리>-<일련>`. 단위 · 자릿수는 그때 값을 남긴다. */
export const mrpPlannedOrders = pgTable(
  "mrp_planned_orders",
  {
    id: id(),
    runId: integer("run_id")
      .notNull()
      .references(() => mrpRuns.id, { onDelete: "cascade" }),
    number: text("number").notNull().unique(),
    kind: text("kind").notNull(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    qty: numeric("qty", { precision: 15, scale: 3, mode: "number" }).notNull(),
    unit: text("unit").notNull(),
    decimals: smallint("decimals").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    plannedStart: date("planned_start", { mode: "string" }).notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    lateDays: integer("late_days").notNull(),
    noBom: boolean("no_bom").notNull().default(false),
    // 완제품(MPS) 계획오더가 덮는 MPS 칸의 주(월요일)와 고정 여부 — 완제품이 아니면 null.
    mpsWeek: date("mps_week", { mode: "string" }),
    mpsFixed: boolean("mps_fixed"),
    // 입고 주(월요일) — MRP 표가 입고를 보이는 주. 완제품은 MPS 주, 아래 품목은 넷팅에서 모자란 주(생산 완성일이 휴무로 다른 주에 가도, ADR 0041).
    receiptWeek: date("receipt_week", { mode: "string" }).notNull(),
  },
  (t) => [
    index("mrp_planned_orders_run_idx").on(t.runId),
    check("mrp_planned_orders_number_format", sql`${t.number} ~ '^PL-[0-9]{8}-[0-9]{3,}$'`),
    check("mrp_planned_orders_kind", sql`${t.kind} in ('MAKE', 'BUY')`),
    check("mrp_planned_orders_qty", sql`${t.qty} > 0`),
    check("mrp_planned_orders_late_days", sql`${t.lateDays} >= 0`),
    check("mrp_planned_orders_receipt_week_monday", sql`extract(isodow from ${t.receiptWeek}) = 1`),
  ],
);

/** 실행이 읽은 품목별 값 — 그때의 가용재고 · 안전재고 · 최소 로트 · 로트 배수 · 리드타임 · 단위. 실행 뒤 품목이 바뀌어도 그 실행의 뜻이 그대로다. */
export const mrpRunItems = pgTable(
  "mrp_run_items",
  {
    id: id(),
    runId: integer("run_id")
      .notNull()
      .references(() => mrpRuns.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    fromMps: boolean("from_mps").notNull(),
    available: numeric("available", { precision: 15, scale: 3, mode: "number" }).notNull(),
    safety: numeric("safety", { precision: 15, scale: 3, mode: "number" }).notNull(),
    minLot: numeric("min_lot", { precision: 15, scale: 3, mode: "number" }).notNull(),
    lotMultiple: numeric("lot_multiple", { precision: 15, scale: 3, mode: "number" }).notNull(),
    leadTimeDays: integer("lead_time_days").notNull(),
    unit: text("unit").notNull(),
    decimals: smallint("decimals").notNull(),
    active: boolean("active").notNull(),
  },
  (t) => [unique("mrp_run_items_unique").on(t.runId, t.itemId)],
);

/** 실행이 셈한 품목 × 주(월요일)의 총소요 — 0 인 칸은 두지 않는다. */
export const mrpGross = pgTable(
  "mrp_gross",
  {
    id: id(),
    runId: integer("run_id")
      .notNull()
      .references(() => mrpRuns.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    weekStart: date("week_start", { mode: "string" }).notNull(),
    qty: numeric("qty", { precision: 15, scale: 3, mode: "number" }).notNull(),
  },
  (t) => [
    unique("mrp_gross_unique").on(t.runId, t.itemId, t.weekStart),
    check("mrp_gross_monday", sql`extract(isodow from ${t.weekStart}) = 1`),
    check("mrp_gross_qty", sql`${t.qty} > 0`),
  ],
);

/**
 * 페깅 — 소요 하나를 공급 하나가 얼마만큼 채우는가. ORDER = 윗 계획오더(demand)의 소요를 재고(supply null) 또는 계획오더(supply)가 채우는 몫,
 * SAFETY · SHORT = 계획오더가 채운 안전재고 · 가용 부족 메움, SURPLUS = 소요를 다 채우고 계획오더에 남는 수량(최소량 · 배수).
 * 끝수로 몫이 0 이 된 ORDER 줄은 qty 0(supply null)로 남는다 — 그래서 qty 검사는 ORDER 만 0 이상.
 */
export const mrpPegs = pgTable(
  "mrp_pegs",
  {
    id: id(),
    runId: integer("run_id")
      .notNull()
      .references(() => mrpRuns.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    kind: text("kind").notNull(),
    demandOrderId: integer("demand_order_id").references(() => mrpPlannedOrders.id, { onDelete: "cascade" }),
    supplyOrderId: integer("supply_order_id").references(() => mrpPlannedOrders.id, { onDelete: "cascade" }),
    needDate: date("need_date", { mode: "string" }),
    qty: numeric("qty", { precision: 15, scale: 3, mode: "number" }).notNull(),
  },
  (t) => [
    index("mrp_pegs_run_idx").on(t.runId),
    index("mrp_pegs_demand_idx").on(t.demandOrderId),
    index("mrp_pegs_supply_idx").on(t.supplyOrderId),
    check("mrp_pegs_kind", sql`${t.kind} in ('ORDER', 'SAFETY', 'SHORT', 'SURPLUS')`),
    check(
      "mrp_pegs_shape",
      sql`(${t.kind} = 'ORDER' and ${t.demandOrderId} is not null and ${t.needDate} is not null and ${t.qty} >= 0)
        or (${t.kind} <> 'ORDER' and ${t.demandOrderId} is null and ${t.needDate} is null and ${t.supplyOrderId} is not null and ${t.qty} > 0)`,
    ),
  ],
);

// ── 근무 캘린더(메뉴 「근무 캘린더」) ───────────────────────────────────────────────

/**
 * 근무 캘린더 설정 — 줄은 하나(id 1)다. 「쉬는 요일」은 매주 쉬는 요일의 번호(1 월 ~ 7 일)이고, 비면 매일 근무(교대 근무)다.
 * 일곱을 다 고르면 근무일이 없으므로 여섯까지다.
 */
export const workCalendarSettings = pgTable(
  "work_calendar_settings",
  {
    id: integer("id").primaryKey(),
    offWeekdays: smallint("off_weekdays")
      .array()
      .notNull()
      .default(sql`'{}'`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("work_calendar_settings_single", sql`${t.id} = 1`),
    check("work_calendar_settings_off_weekdays_range", sql`${t.offWeekdays} <@ '{1,2,3,4,5,6,7}'::smallint[]`),
    check("work_calendar_settings_off_weekdays_count", sql`cardinality(${t.offWeekdays}) <= 6`),
  ],
);

/**
 * 근무 캘린더의 날짜 예외 — 그날만 쉬는 요일과 달리 근무(true) · 휴무(false)로 정한다. 이름(「설날」 같은)은 휴무일에만 둔다.
 * 그날의 근무 여부는 예외가 있으면 예외, 없으면 쉬는 요일로 정한다(src/lib/work-calendar.ts).
 */
export const workCalendarDays = pgTable(
  "work_calendar_days",
  {
    day: date("day", { mode: "string" }).primaryKey(),
    working: boolean("working").notNull(),
    name: text("name"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("work_calendar_days_name_off_only", sql`${t.working} = false or ${t.name} is null`),
    check("work_calendar_days_name_length", sql`${t.name} is null or char_length(${t.name}) between 1 and 30`),
  ],
);

/** 근무 캘린더를 고친 이력 — 고칠 때마다 한 줄(전 · 후는 화면에 보이는 글자). 날짜가 비면 쉬는 요일을 바꾼 것이다. 화면에서 고치거나 지우지 못한다. */
export const workCalendarChanges = pgTable(
  "work_calendar_changes",
  {
    id: id(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
    day: date("day", { mode: "string" }),
    before: text("before").notNull(),
    after: text("after").notNull(),
  },
  (t) => [index("work_calendar_changes_changed_at_idx").on(t.changedAt)],
);
