import * as mariadb from 'mariadb';
import type { DbConfig } from './config.ts';

export const createDbPool = (config: DbConfig): mariadb.Pool =>
  mariadb.createPool({ ...config, connectionLimit: 5 });
