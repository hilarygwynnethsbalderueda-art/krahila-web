-- Krahila Multi-Organization Real-Time Webhook Sync Triggers (Supabase pg_net)
-- Replace {{WEBHOOK_URL}} (e.g. https://your-app.com/api/sync/webhook/cosmetics)
-- and {{ORG_SYNC_SECRET}} with your ORG_SYNC_SECRET before running in Supabase SQL Editor,
-- OR run `pnpm sync:setup -- --url https://your-app.com` to install automatically.

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.krahila_notify_sync_webhook()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  payload JSONB;
BEGIN
  payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    'old_record', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END
  );

  PERFORM net.http_post(
    url := '{{WEBHOOK_URL}}',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer {{ORG_SYNC_SECRET}}'
    ),
    body := payload
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  tbl TEXT;
  trg_name TEXT;
  synced_tables TEXT[] := ARRAY[
    'organization',
    'organizations',
    'organizations_categories',
    'organization_settings',
    'categories',
    'products',
    'products_attributes_size_grid',
    'product_variants',
    'inventory',
    'customers',
    'customer_addresses',
    'profiles',
    'orders',
    'order_items',
    'sales',
    'sale_items',
    'transactions',
    'transactions_items',
    'staff',
    'staff_members',
    'suppliers',
    'supplier_products'
  ];
BEGIN
  FOREACH tbl IN ARRAY synced_tables
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      trg_name := 'krahila_sync_' || tbl;
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I;', trg_name, tbl);
      EXECUTE format(
        'CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.krahila_notify_sync_webhook();',
        trg_name,
        tbl
      );
    END IF;
  END LOOP;
END
$$;
