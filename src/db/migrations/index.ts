export interface MigrationDescriptor {
  version: string;
  name: string;
  upFile: string;
  downFile: string;
  supabaseMigrationFile: string;
}

export const DB_MIGRATIONS: MigrationDescriptor[] = [
  {
    version: "20261211131000",
    name: "five_domain_architecture_v2",
    upFile: "src/db/migrations/001_five_domain_upgrade.up.sql",
    downFile: "src/db/migrations/001_five_domain_upgrade.down.sql",
    supabaseMigrationFile: "supabase/migrations/20261211131000_five_domain_architecture_v2.sql",
  },
  {
    version: "20261211132000",
    name: "migrate_legacy_to_five_domains",
    upFile: "src/db/migrations/002_migrate_legacy_data.up.sql",
    downFile: "src/db/migrations/002_migrate_legacy_data.down.sql",
    supabaseMigrationFile: "supabase/migrations/20261211132000_migrate_legacy_to_five_domains.sql",
  },
];
