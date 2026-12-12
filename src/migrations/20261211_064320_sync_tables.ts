import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_sync_states_last_status" AS ENUM('idle', 'syncing', 'success', 'error');
  CREATE TYPE "public"."enum__sync_states_v_version_last_status" AS ENUM('idle', 'syncing', 'success', 'error');
  CREATE TYPE "public"."enum_sync_mappings_collection_slug" AS ENUM('organizations', 'products', 'customers', 'transactions', 'staff-members');
  CREATE TYPE "public"."enum__sync_mappings_v_version_collection_slug" AS ENUM('organizations', 'products', 'customers', 'transactions', 'staff-members');
  ALTER TYPE "public"."enum_app_settings_preferences_currency" ADD VALUE IF NOT EXISTS 'PHP' BEFORE 'USD';
  ALTER TYPE "public"."enum__app_settings_v_version_preferences_currency" ADD VALUE IF NOT EXISTS 'PHP' BEFORE 'USD';
  CREATE TABLE "sync_states" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"org_slug" varchar NOT NULL,
  	"last_synced_at" varchar,
  	"last_webhook_at" varchar,
  	"last_run_at" varchar,
  	"last_status" "enum_sync_states_last_status" DEFAULT 'idle' NOT NULL,
  	"last_error" varchar,
  	"last_duration_ms" numeric DEFAULT 0,
  	"records_synced_organizations" numeric DEFAULT 0,
  	"records_synced_products" numeric DEFAULT 0,
  	"records_synced_customers" numeric DEFAULT 0,
  	"records_synced_transactions" numeric DEFAULT 0,
  	"records_synced_staff_members" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "sync_states_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "_sync_states_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_org_slug" varchar NOT NULL,
  	"version_last_synced_at" varchar,
  	"version_last_webhook_at" varchar,
  	"version_last_run_at" varchar,
  	"version_last_status" "enum__sync_states_v_version_last_status" DEFAULT 'idle' NOT NULL,
  	"version_last_error" varchar,
  	"version_last_duration_ms" numeric DEFAULT 0,
  	"version_records_synced_organizations" numeric DEFAULT 0,
  	"version_records_synced_products" numeric DEFAULT 0,
  	"version_records_synced_customers" numeric DEFAULT 0,
  	"version_records_synced_transactions" numeric DEFAULT 0,
  	"version_records_synced_staff_members" numeric DEFAULT 0,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_sync_states_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "sync_mappings" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"org_slug" varchar NOT NULL,
  	"collection_slug" "enum_sync_mappings_collection_slug" NOT NULL,
  	"remote_id" varchar NOT NULL,
  	"central_id" varchar NOT NULL,
  	"remote_updated_at" varchar,
  	"last_synced_at" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "sync_mappings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "_sync_mappings_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_org_slug" varchar NOT NULL,
  	"version_collection_slug" "enum__sync_mappings_v_version_collection_slug" NOT NULL,
  	"version_remote_id" varchar NOT NULL,
  	"version_central_id" varchar NOT NULL,
  	"version_remote_updated_at" varchar,
  	"version_last_synced_at" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "_sync_mappings_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  ALTER TABLE "app_settings" ALTER COLUMN "preferences_currency" SET DEFAULT 'PHP';
  ALTER TABLE "_app_settings_v" ALTER COLUMN "version_preferences_currency" SET DEFAULT 'PHP';
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "sync_states_id" uuid;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "sync_mappings_id" uuid;
  ALTER TABLE "sync_states_rels" ADD CONSTRAINT "sync_states_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."sync_states"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "sync_states_rels" ADD CONSTRAINT "sync_states_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "sync_states_rels" ADD CONSTRAINT "sync_states_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_states_v" ADD CONSTRAINT "_sync_states_v_parent_id_sync_states_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."sync_states"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_sync_states_v_rels" ADD CONSTRAINT "_sync_states_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_sync_states_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_states_v_rels" ADD CONSTRAINT "_sync_states_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_states_v_rels" ADD CONSTRAINT "_sync_states_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "sync_mappings_rels" ADD CONSTRAINT "sync_mappings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."sync_mappings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "sync_mappings_rels" ADD CONSTRAINT "sync_mappings_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "sync_mappings_rels" ADD CONSTRAINT "sync_mappings_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_mappings_v" ADD CONSTRAINT "_sync_mappings_v_parent_id_sync_mappings_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."sync_mappings"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_sync_mappings_v_rels" ADD CONSTRAINT "_sync_mappings_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_sync_mappings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_mappings_v_rels" ADD CONSTRAINT "_sync_mappings_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_sync_mappings_v_rels" ADD CONSTRAINT "_sync_mappings_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "sync_states_org_slug_idx" ON "sync_states" USING btree ("org_slug");
  CREATE INDEX "sync_states_updated_at_idx" ON "sync_states" USING btree ("updated_at");
  CREATE INDEX "sync_states_created_at_idx" ON "sync_states" USING btree ("created_at");
  CREATE INDEX "sync_states_rels_order_idx" ON "sync_states_rels" USING btree ("order");
  CREATE INDEX "sync_states_rels_parent_idx" ON "sync_states_rels" USING btree ("parent_id");
  CREATE INDEX "sync_states_rels_path_idx" ON "sync_states_rels" USING btree ("path");
  CREATE INDEX "sync_states_rels_admins_id_idx" ON "sync_states_rels" USING btree ("admins_id");
  CREATE INDEX "sync_states_rels_users_id_idx" ON "sync_states_rels" USING btree ("users_id");
  CREATE INDEX "_sync_states_v_parent_idx" ON "_sync_states_v" USING btree ("parent_id");
  CREATE INDEX "_sync_states_v_version_version_org_slug_idx" ON "_sync_states_v" USING btree ("version_org_slug");
  CREATE INDEX "_sync_states_v_version_version_updated_at_idx" ON "_sync_states_v" USING btree ("version_updated_at");
  CREATE INDEX "_sync_states_v_version_version_created_at_idx" ON "_sync_states_v" USING btree ("version_created_at");
  CREATE INDEX "_sync_states_v_created_at_idx" ON "_sync_states_v" USING btree ("created_at");
  CREATE INDEX "_sync_states_v_updated_at_idx" ON "_sync_states_v" USING btree ("updated_at");
  CREATE INDEX "_sync_states_v_rels_order_idx" ON "_sync_states_v_rels" USING btree ("order");
  CREATE INDEX "_sync_states_v_rels_parent_idx" ON "_sync_states_v_rels" USING btree ("parent_id");
  CREATE INDEX "_sync_states_v_rels_path_idx" ON "_sync_states_v_rels" USING btree ("path");
  CREATE INDEX "_sync_states_v_rels_admins_id_idx" ON "_sync_states_v_rels" USING btree ("admins_id");
  CREATE INDEX "_sync_states_v_rels_users_id_idx" ON "_sync_states_v_rels" USING btree ("users_id");
  CREATE INDEX "sync_mappings_org_slug_idx" ON "sync_mappings" USING btree ("org_slug");
  CREATE INDEX "sync_mappings_collection_slug_idx" ON "sync_mappings" USING btree ("collection_slug");
  CREATE INDEX "sync_mappings_remote_id_idx" ON "sync_mappings" USING btree ("remote_id");
  CREATE INDEX "sync_mappings_central_id_idx" ON "sync_mappings" USING btree ("central_id");
  CREATE INDEX "sync_mappings_updated_at_idx" ON "sync_mappings" USING btree ("updated_at");
  CREATE INDEX "sync_mappings_created_at_idx" ON "sync_mappings" USING btree ("created_at");
  CREATE UNIQUE INDEX "orgSlug_collectionSlug_remoteId_idx" ON "sync_mappings" USING btree ("org_slug","collection_slug","remote_id");
  CREATE INDEX "orgSlug_collectionSlug_centralId_idx" ON "sync_mappings" USING btree ("org_slug","collection_slug","central_id");
  CREATE INDEX "sync_mappings_rels_order_idx" ON "sync_mappings_rels" USING btree ("order");
  CREATE INDEX "sync_mappings_rels_parent_idx" ON "sync_mappings_rels" USING btree ("parent_id");
  CREATE INDEX "sync_mappings_rels_path_idx" ON "sync_mappings_rels" USING btree ("path");
  CREATE INDEX "sync_mappings_rels_admins_id_idx" ON "sync_mappings_rels" USING btree ("admins_id");
  CREATE INDEX "sync_mappings_rels_users_id_idx" ON "sync_mappings_rels" USING btree ("users_id");
  CREATE INDEX "_sync_mappings_v_parent_idx" ON "_sync_mappings_v" USING btree ("parent_id");
  CREATE INDEX "_sync_mappings_v_version_version_org_slug_idx" ON "_sync_mappings_v" USING btree ("version_org_slug");
  CREATE INDEX "_sync_mappings_v_version_version_collection_slug_idx" ON "_sync_mappings_v" USING btree ("version_collection_slug");
  CREATE INDEX "_sync_mappings_v_version_version_remote_id_idx" ON "_sync_mappings_v" USING btree ("version_remote_id");
  CREATE INDEX "_sync_mappings_v_version_version_central_id_idx" ON "_sync_mappings_v" USING btree ("version_central_id");
  CREATE INDEX "_sync_mappings_v_version_version_updated_at_idx" ON "_sync_mappings_v" USING btree ("version_updated_at");
  CREATE INDEX "_sync_mappings_v_version_version_created_at_idx" ON "_sync_mappings_v" USING btree ("version_created_at");
  CREATE INDEX "_sync_mappings_v_created_at_idx" ON "_sync_mappings_v" USING btree ("created_at");
  CREATE INDEX "_sync_mappings_v_updated_at_idx" ON "_sync_mappings_v" USING btree ("updated_at");
  CREATE INDEX "version_orgSlug_version_collectionSlug_version_remoteId_idx" ON "_sync_mappings_v" USING btree ("version_org_slug","version_collection_slug","version_remote_id");
  CREATE INDEX "version_orgSlug_version_collectionSlug_version_centralId_idx" ON "_sync_mappings_v" USING btree ("version_org_slug","version_collection_slug","version_central_id");
  CREATE INDEX "_sync_mappings_v_rels_order_idx" ON "_sync_mappings_v_rels" USING btree ("order");
  CREATE INDEX "_sync_mappings_v_rels_parent_idx" ON "_sync_mappings_v_rels" USING btree ("parent_id");
  CREATE INDEX "_sync_mappings_v_rels_path_idx" ON "_sync_mappings_v_rels" USING btree ("path");
  CREATE INDEX "_sync_mappings_v_rels_admins_id_idx" ON "_sync_mappings_v_rels" USING btree ("admins_id");
  CREATE INDEX "_sync_mappings_v_rels_users_id_idx" ON "_sync_mappings_v_rels" USING btree ("users_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sync_states_fk" FOREIGN KEY ("sync_states_id") REFERENCES "public"."sync_states"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sync_mappings_fk" FOREIGN KEY ("sync_mappings_id") REFERENCES "public"."sync_mappings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_sync_states_id_idx" ON "payload_locked_documents_rels" USING btree ("sync_states_id");
  CREATE INDEX "payload_locked_documents_rels_sync_mappings_id_idx" ON "payload_locked_documents_rels" USING btree ("sync_mappings_id");
  ALTER TABLE "sync_states" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_states_rels" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_states_v" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_states_v_rels" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_mappings" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_mappings_rels" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_mappings_v" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_mappings_v_rels" ENABLE ROW LEVEL SECURITY;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sync_states" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_states_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_states_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_states_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_mappings" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "sync_mappings_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_mappings_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_sync_mappings_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "sync_states" CASCADE;
  DROP TABLE "sync_states_rels" CASCADE;
  DROP TABLE "_sync_states_v" CASCADE;
  DROP TABLE "_sync_states_v_rels" CASCADE;
  DROP TABLE "sync_mappings" CASCADE;
  DROP TABLE "sync_mappings_rels" CASCADE;
  DROP TABLE "_sync_mappings_v" CASCADE;
  DROP TABLE "_sync_mappings_v_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_sync_states_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_sync_mappings_fk";
  
  ALTER TABLE "app_settings" ALTER COLUMN "preferences_currency" SET DATA TYPE text;
  ALTER TABLE "app_settings" ALTER COLUMN "preferences_currency" SET DEFAULT 'USD'::text;
  DROP TYPE "public"."enum_app_settings_preferences_currency";
  CREATE TYPE "public"."enum_app_settings_preferences_currency" AS ENUM('USD', 'EUR', 'GBP', 'JPY');
  ALTER TABLE "app_settings" ALTER COLUMN "preferences_currency" SET DEFAULT 'USD'::"public"."enum_app_settings_preferences_currency";
  ALTER TABLE "app_settings" ALTER COLUMN "preferences_currency" SET DATA TYPE "public"."enum_app_settings_preferences_currency" USING "preferences_currency"::"public"."enum_app_settings_preferences_currency";
  ALTER TABLE "_app_settings_v" ALTER COLUMN "version_preferences_currency" SET DATA TYPE text;
  ALTER TABLE "_app_settings_v" ALTER COLUMN "version_preferences_currency" SET DEFAULT 'USD'::text;
  DROP TYPE "public"."enum__app_settings_v_version_preferences_currency";
  CREATE TYPE "public"."enum__app_settings_v_version_preferences_currency" AS ENUM('USD', 'EUR', 'GBP', 'JPY');
  ALTER TABLE "_app_settings_v" ALTER COLUMN "version_preferences_currency" SET DEFAULT 'USD'::"public"."enum__app_settings_v_version_preferences_currency";
  ALTER TABLE "_app_settings_v" ALTER COLUMN "version_preferences_currency" SET DATA TYPE "public"."enum__app_settings_v_version_preferences_currency" USING "version_preferences_currency"::"public"."enum__app_settings_v_version_preferences_currency";
  DROP INDEX "payload_locked_documents_rels_sync_states_id_idx";
  DROP INDEX "payload_locked_documents_rels_sync_mappings_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "sync_states_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "sync_mappings_id";
  DROP TYPE "public"."enum_sync_states_last_status";
  DROP TYPE "public"."enum__sync_states_v_version_last_status";
  DROP TYPE "public"."enum_sync_mappings_collection_slug";
  DROP TYPE "public"."enum__sync_mappings_v_version_collection_slug";`)
}
