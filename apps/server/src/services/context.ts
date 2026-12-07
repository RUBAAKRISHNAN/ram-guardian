import type { AppConfig } from '../config/env.js';
import type { Database } from '../database/client.js';

/** Dependencies shared by all services. Built once in createApp. */
export interface ServiceContext {
  db: Database;
  config: Pick<AppConfig, 'BCRYPT_ROUNDS' | 'SESSION_TTL_DAYS' | 'SHARE_CODE_PEPPER' | 'NODE_ENV'>;
}
