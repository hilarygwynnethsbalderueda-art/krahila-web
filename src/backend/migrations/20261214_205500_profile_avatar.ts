import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "app_settings" ADD COLUMN IF NOT EXISTS "profile_avatar" varchar;
    ALTER TABLE "_app_settings_v" ADD COLUMN IF NOT EXISTS "version_profile_avatar" varchar;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    ALTER TABLE "app_settings" DROP COLUMN IF EXISTS "profile_avatar";
    ALTER TABLE "_app_settings_v" DROP COLUMN IF EXISTS "version_profile_avatar";
  `)
}
