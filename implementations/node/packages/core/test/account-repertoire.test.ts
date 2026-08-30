import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ACCOUNT_SUBTYPES, ACCOUNT_TYPES } from '../src/substrate/types.js';

/**
 * Two closed repertoires, one shared declaration. `ACCOUNT_SUBTYPES` carries a docblock saying it
 * is published because "a claim nothing checks goes stale" — and nothing checked it. It went stale
 * the same week: format 0.10 added `inventory` and `provision` to the engine and to two shipped
 * packs, the CHANGELOG announced the growth "from eleven to thirteen", and
 * `format.schema.json` went on declaring eleven for two weeks with every gate green (IMPL-050).
 *
 * The schema is the shared source, so it is what both languages compare against — the same
 * arrangement `api-parameters.json` has with the parameter constants, and for the same reason:
 * two hand-kept lists agree until they do not, three lists against one file cannot drift silently.
 * ORDER matters as well as membership: these lists are reported to embeddings that build a select
 * out of them, and a repertoire that reshuffles between versions is a repertoire nobody can pin.
 *
 * The SAME check lives in the PHP AccountRepertoireTest.
 */
const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = join(here, '..', '..', '..', '..', '..', 'testing', 'testsuite', 'schema', 'format.schema.json');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as {
  $defs: { account: { properties: { type: { enum: string[] }; subtype: { enum: string[] } } } };
};

describe('the account repertoires equal the ones the format declares', () => {
  it('holds the five types against $defs/account/properties/type', () => {
    expect([...ACCOUNT_TYPES]).toStrictEqual(schema.$defs.account.properties.type.enum);
  });

  it('holds the thirteen subtypes against $defs/account/properties/subtype', () => {
    expect([...ACCOUNT_SUBTYPES]).toStrictEqual(schema.$defs.account.properties.subtype.enum);
  });
});
