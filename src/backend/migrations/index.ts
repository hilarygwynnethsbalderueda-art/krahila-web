import * as migration_20261208_201311_initial from './20261208_201311_initial';
import * as migration_20261211_064320_sync_tables from './20261211_064320_sync_tables';
import * as migration_20261214_205500_profile_avatar from './20261214_205500_profile_avatar';

export const migrations = [
  {
    up: migration_20261208_201311_initial.up,
    down: migration_20261208_201311_initial.down,
    name: '20261208_201311_initial',
  },
  {
    up: migration_20261211_064320_sync_tables.up,
    down: migration_20261211_064320_sync_tables.down,
    name: '20261211_064320_sync_tables',
  },
  {
    up: migration_20261214_205500_profile_avatar.up,
    down: migration_20261214_205500_profile_avatar.down,
    name: '20261214_205500_profile_avatar',
  },
];
