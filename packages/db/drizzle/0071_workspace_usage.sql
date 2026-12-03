CREATE TABLE "workspace_monthly_notification_usage" (
	"organization_id" uuid NOT NULL,
	"month_start" date NOT NULL,
	"channels" bigint DEFAULT 0 NOT NULL,
	"status_page_updates" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "workspace_monthly_notification_usage_organization_id_month_start_pk" PRIMARY KEY("organization_id","month_start"),
	CONSTRAINT "usage_month_first_day" CHECK (extract(day from "workspace_monthly_notification_usage"."month_start") = 1),
	CONSTRAINT "usage_deliveries_nonnegative" CHECK ("workspace_monthly_notification_usage"."channels" >= 0 and "workspace_monthly_notification_usage"."status_page_updates" >= 0)
);
--> statement-breakpoint
-- Fence both outboxes before reading historical deliveries. Writers that resume after
-- the migration commits update the counters via the triggers below.
LOCK TABLE notification_deliveries, status_page_email_deliveries IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
CREATE FUNCTION count_workspace_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  completion timestamptz;
  channel_count integer := 0;
  update_count integer := 0;
BEGIN
  IF TG_TABLE_NAME = 'notification_deliveries' THEN
    IF TG_OP = 'UPDATE' AND OLD.delivered_at IS NOT NULL THEN RETURN NULL; END IF;
    completion := NEW.delivered_at;
    channel_count := 1;
  ELSE
    IF TG_OP = 'UPDATE' AND OLD.state = 'DELIVERED' AND OLD.completed_at IS NOT NULL THEN RETURN NULL; END IF;
    completion := NEW.completed_at;
    update_count := 1;
  END IF;

  INSERT INTO workspace_monthly_notification_usage AS usage
    (organization_id, month_start, channels, status_page_updates)
  VALUES
    (NEW.organization_id, date_trunc('month', completion AT TIME ZONE 'UTC')::date, channel_count, update_count)
  ON CONFLICT (organization_id, month_start) DO UPDATE SET
    channels = usage.channels + EXCLUDED.channels,
    status_page_updates = usage.status_page_updates + EXCLUDED.status_page_updates;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER count_workspace_channel_delivery
AFTER INSERT OR UPDATE OF delivered_at ON notification_deliveries
FOR EACH ROW WHEN (NEW.delivered_at IS NOT NULL)
EXECUTE FUNCTION count_workspace_delivery();
--> statement-breakpoint
CREATE TRIGGER count_workspace_subscriber_update
AFTER INSERT OR UPDATE OF state, completed_at ON status_page_email_deliveries
FOR EACH ROW WHEN (NEW.kind = 'EVENT' AND NEW.state = 'DELIVERED' AND NEW.completed_at IS NOT NULL)
EXECUTE FUNCTION count_workspace_delivery();
--> statement-breakpoint
-- Only the open month is reported. Count retained successes, including deliveries
-- first queued in an earlier month, by the time delivery actually completed.
WITH bounds AS (
  SELECT date_trunc('month', statement_timestamp() AT TIME ZONE 'UTC') AS month_start
), sources AS (
  SELECT organization_id, count(*) AS channels, 0::bigint AS status_page_updates
  FROM notification_deliveries CROSS JOIN bounds
  WHERE delivered_at >= (month_start AT TIME ZONE 'UTC')
    AND delivered_at < ((month_start + interval '1 month') AT TIME ZONE 'UTC')
  GROUP BY organization_id
  UNION ALL
  SELECT organization_id, 0::bigint, count(*)
  FROM status_page_email_deliveries CROSS JOIN bounds
  WHERE kind = 'EVENT' AND state = 'DELIVERED'
    AND completed_at >= (month_start AT TIME ZONE 'UTC')
    AND completed_at < ((month_start + interval '1 month') AT TIME ZONE 'UTC')
  GROUP BY organization_id
)
INSERT INTO workspace_monthly_notification_usage (organization_id, month_start, channels, status_page_updates)
SELECT organization_id, month_start::date, sum(channels), sum(status_page_updates)
FROM sources CROSS JOIN bounds
GROUP BY organization_id, month_start;
