ALTER TABLE "status_page_domains" DROP CONSTRAINT "status_page_domains_hostname_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "status_page_domains_verified_hostname_unique" ON "status_page_domains" USING btree ("hostname") WHERE "status_page_domains"."verified_at" is not null;
--> statement-breakpoint
-- The previous HTTPS proof covered only the binding ID. Fence old attempts and
-- schedule verified owners for a fresh check with the immutable page ID.
UPDATE "status_page_domains"
SET "https_verified_at" = NULL,
    "https_error" = NULL,
    "check_token" = NULL,
    "last_checked_at" = CASE WHEN "verified_at" IS NOT NULL THEN NULL ELSE "last_checked_at" END;
