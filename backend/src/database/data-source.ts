import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { entities } from './entities';
import { InitialSchema1796043600000 } from './migrations/1796043600000-InitialSchema';
import { AvailabilityAndFinance1796043601000 } from './migrations/1796043601000-AvailabilityAndFinance';

// A PostgreSQL DATE is a calendar date, not midnight in a server time zone.
require('pg').types.setTypeParser(1082, (value: string) => value);

const candidates = [resolve(__dirname, '../../..', '.env'), resolve(process.cwd(), '..', '.env'), resolve(process.cwd(), '.env')];
const rootEnv = candidates.find(existsSync);
if (rootEnv) config({ path: rootEnv, quiet: true });

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  username: process.env.DB_USERNAME || process.env.DB_USER || 'inmogestion_app',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE || process.env.DB_NAME || 'inmogestion360',
  entities,
  migrations: [InitialSchema1796043600000, AvailabilityAndFinance1796043601000],
  migrationsTableName: 'typeorm_migrations',
  synchronize: false,
  logging: false,
  extra: { max: 15, connectionTimeoutMillis: 10000, options: '-c timezone=America/Guayaquil' },
});
