CREATE TABLE "work_calendar_changes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "work_calendar_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day" date,
	"before" text NOT NULL,
	"after" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_calendar_days" (
	"day" date PRIMARY KEY NOT NULL,
	"working" boolean NOT NULL,
	"name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_calendar_days_name_off_only" CHECK ("work_calendar_days"."working" = false or "work_calendar_days"."name" is null),
	CONSTRAINT "work_calendar_days_name_length" CHECK ("work_calendar_days"."name" is null or char_length("work_calendar_days"."name") between 1 and 30)
);
--> statement-breakpoint
CREATE TABLE "work_calendar_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"off_weekdays" smallint[] DEFAULT '{}' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_calendar_settings_single" CHECK ("work_calendar_settings"."id" = 1),
	CONSTRAINT "work_calendar_settings_off_weekdays_range" CHECK ("work_calendar_settings"."off_weekdays" <@ '{1,2,3,4,5,6,7}'::smallint[]),
	CONSTRAINT "work_calendar_settings_off_weekdays_count" CHECK (cardinality("work_calendar_settings"."off_weekdays") <= 6)
);
--> statement-breakpoint
CREATE INDEX "work_calendar_changes_changed_at_idx" ON "work_calendar_changes" USING btree ("changed_at");
--> statement-breakpoint
INSERT INTO "work_calendar_settings" ("id", "off_weekdays") VALUES (1, '{}') ON CONFLICT DO NOTHING;
