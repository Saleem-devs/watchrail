CREATE TABLE "workspace_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" uuid,
	"actor_id" uuid NOT NULL,
	"actor_name" text,
	"actor_type" varchar(16) NOT NULL,
	"actor_credential_id" uuid,
	"resource_type" varchar(24) NOT NULL,
	"resource_id" uuid NOT NULL,
	"resource_name" text,
	"action" varchar(32) NOT NULL,
	"occurred_at" timestamp (3) with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "workspace_audit_actor_kind" CHECK ("workspace_audit_events"."actor_type" in ('user','api_key','principal','development') and ("workspace_audit_events"."actor_type"='api_key') = ("workspace_audit_events"."actor_credential_id" is not null)),
	CONSTRAINT "workspace_audit_resource_action" CHECK (
      ("workspace_audit_events"."resource_type"='monitor' and "workspace_audit_events"."action" in ('created','renamed','updated','paused','resumed','archived')) or
      ("workspace_audit_events"."resource_type"='api_credential' and "workspace_audit_events"."action" in ('created','revoked')) or
      ("workspace_audit_events"."resource_type"='secret' and "workspace_audit_events"."action" in ('created','description_updated','rotated','archived')) or
      ("workspace_audit_events"."resource_type"='maintenance_window' and "workspace_audit_events"."action" in ('created','updated','archived')) or
      ("workspace_audit_events"."resource_type"='incident' and "workspace_audit_events"."action" in ('acknowledged','silenced','unsilenced','manually_resolved')) or
      ("workspace_audit_events"."resource_type"='status_page_incident' and "workspace_audit_events"."action" in ('published','updated','resolved')))
);
--> statement-breakpoint
CREATE INDEX "workspace_audit_time_idx" ON "workspace_audit_events" USING btree ("organization_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "workspace_audit_resource_time_idx" ON "workspace_audit_events" USING btree ("organization_id","resource_type","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);
--> statement-breakpoint
-- Only intentionally public-to-workspace display fields are projected. Notes, messages,
-- monitor configuration, recorded secret values, and auth credentials never enter the log.
CREATE VIEW workspace_audit_history_source AS
SELECT a.id AS source_id, a.organization_id, NULL::uuid AS project_id, a.actor_id,
       'secret'::text AS resource_type, a.secret_id AS resource_id, s.key::text AS resource_name,
       lower(a.action::text) AS action, a.occurred_at
FROM workspace_secret_audit_events a
JOIN workspace_secrets s ON (s.organization_id,s.id)=(a.organization_id,a.secret_id)
UNION ALL
SELECT a.id, a.organization_id, a.project_id, a.actor_id,
       'maintenance_window', a.maintenance_window_id, v.name, lower(a.action::text), a.occurred_at
FROM maintenance_window_audit_events a
LEFT JOIN maintenance_window_versions v ON (v.organization_id,v.project_id,v.maintenance_window_id,v.version_number)
                                         = (a.organization_id,a.project_id,a.maintenance_window_id,a.version_number)
UNION ALL
SELECT a.id, a.organization_id, m.project_id, a.actor_id,
       'incident', a.incident_id, NULL, lower(a.action::text), a.occurred_at
FROM incident_action_events a
JOIN incidents i ON (i.organization_id,i.id)=(a.organization_id,a.incident_id)
JOIN monitors m ON (m.organization_id,m.id)=(i.organization_id,i.monitor_id)
UNION ALL
SELECT a.id, a.organization_id, p.project_id, a.created_by_actor_id,
       'status_page_incident', a.incident_id, i.title,
       CASE WHEN a.sequence=1 THEN 'published' WHEN a.state='RESOLVED' THEN 'resolved' ELSE 'updated' END,
       a.created_at
FROM status_page_incident_updates a
JOIN status_page_incidents i ON (i.organization_id,i.id)=(a.organization_id,a.incident_id)
JOIN status_pages p ON (p.organization_id,p.id)=(i.organization_id,i.status_page_id);
--> statement-breakpoint
CREATE FUNCTION capture_workspace_audit_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO workspace_audit_events
    (organization_id,project_id,actor_id,actor_type,actor_name,resource_type,resource_id,resource_name,action,occurred_at)
  SELECT h.organization_id,h.project_id,h.actor_id,'principal',u.name,h.resource_type,h.resource_id,h.resource_name,h.action,h.occurred_at
  FROM workspace_audit_history_source h LEFT JOIN "user" u ON u.id=h.actor_id
  WHERE h.organization_id=NEW.organization_id AND h.source_id=NEW.id AND h.resource_type=TG_ARGV[0];
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace audit source event could not be projected';
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
CREATE TRIGGER workspace_audit_secret AFTER INSERT ON workspace_secret_audit_events
FOR EACH ROW EXECUTE FUNCTION capture_workspace_audit_history('secret');
--> statement-breakpoint
CREATE TRIGGER workspace_audit_maintenance AFTER INSERT ON maintenance_window_audit_events
FOR EACH ROW EXECUTE FUNCTION capture_workspace_audit_history('maintenance_window');
--> statement-breakpoint
CREATE TRIGGER workspace_audit_incident AFTER INSERT ON incident_action_events
FOR EACH ROW EXECUTE FUNCTION capture_workspace_audit_history('incident');
--> statement-breakpoint
CREATE TRIGGER workspace_audit_status_incident AFTER INSERT ON status_page_incident_updates
FOR EACH ROW EXECUTE FUNCTION capture_workspace_audit_history('status_page_incident');
--> statement-breakpoint
-- Trigger creation locks the source tables until migration commit. Source transactions
-- committed earlier are backfilled; writers that resume afterward fire the new trigger.
-- Historical evidence records principal IDs, but contains no actor-name snapshots.
INSERT INTO workspace_audit_events
  (organization_id,project_id,actor_id,actor_type,resource_type,resource_id,resource_name,action,occurred_at)
SELECT organization_id,project_id,actor_id,'principal',resource_type,resource_id,resource_name,action,occurred_at
FROM workspace_audit_history_source;
--> statement-breakpoint
CREATE FUNCTION preserve_workspace_audit_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Workspace audit events are append-only' USING ERRCODE='55000';
END
$$;
--> statement-breakpoint
CREATE TRIGGER workspace_audit_immutable BEFORE UPDATE OR DELETE ON workspace_audit_events
FOR EACH ROW EXECUTE FUNCTION preserve_workspace_audit_event();
