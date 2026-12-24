import { Currency, DeterministicIdGenerator, type Tenant } from '@superheld/summae-core';
import { describeAtomicity } from '../../core/test/atomicity-cases.js';
import type { TenantBuilder } from '../../core/test/audit-cases.js';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { TABLE_PREFIX } from '../src/schema-installer.js';
import { installSchema } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/** Against real persistence the store is the tables — read raw, past every repository. */
const databases = new WeakMap<Tenant, SyncDb>();

const persistedTenant: TenantBuilder = (clock, ids = new DeterministicIdGenerator(clock)) => {
  const db = new SyncDb(':memory:');
  installSchema(db);
  const tenant = DatabaseTenantFactory.build(db, clock, ids, { name: 'Atomic GmbH', baseCurrency: Currency.of('EUR') });
  databases.set(tenant, db);
  return tenant;
};

describeAtomicity('persisted (knex)', persistedTenant, (tenant) => {
  const db = databases.get(tenant)!;
  return db
    .all(db.table('sqlite_master').where('type', 'table').where('name', 'like', `${TABLE_PREFIX}%`).orderBy('name'))
    .map(({ name }) => [name, db.all(db.table(String(name)))]);
});
