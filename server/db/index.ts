import { config } from '../config';
import { PostgresRepository } from './postgres';
import { SqliteRepository } from './sqlite';
import type { DatabaseRepository } from './types';

let instance: DatabaseRepository | null = null;

export async function initDatabase(): Promise<DatabaseRepository> {
  if (instance) return instance;
  if (config.databaseUrl) {
    const pg = new PostgresRepository(config.databaseUrl);
    await pg.init();
    instance = pg;
    console.info(`[db] Connected to PostgreSQL (${pg.locationLabel}).`);
  } else {
    const sqlite = new SqliteRepository(config.sqliteDbPath);
    await sqlite.init();
    instance = sqlite;
    console.info(`[db] Connected to local SQLite (${sqlite.locationLabel}). Set DATABASE_URL to switch to Supabase PostgreSQL.`);
  }
  return instance;
}

export function getDb(): DatabaseRepository {
  if (!instance) {
    throw new Error('Database not initialized. Call initDatabase() during server startup.');
  }
  return instance;
}

export async function closeDatabase(): Promise<void> {
  if (instance) {
    await instance.close();
    instance = null;
  }
}

export type { DatabaseRepository };
