CREATE TYPE "public"."status_page_theme" AS ENUM('system', 'light', 'dark');--> statement-breakpoint
ALTER TABLE "status_pages" ADD COLUMN "favicon_url" text;--> statement-breakpoint
ALTER TABLE "status_pages" ADD COLUMN "theme" "status_page_theme" DEFAULT 'system' NOT NULL;