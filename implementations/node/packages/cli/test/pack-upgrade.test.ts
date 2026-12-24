import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { run } from '../src/cli.js';

/**
 * `summae pack show|upgrade` — moving existing books to another version of their pack.
 *
 * With a pack of its own: a shipped pack gains versions whenever the product does, and a test that
 * pinned one would stop it from moving. The SAME cases live in the PHP PackUpgradeTest.
 */
function cli(...argv: string[]): Record<string, unknown> {
  const out: string[] = [];
  const spy = vi.spyOn(console, 'log').mockImplementation((msg: unknown) => void out.push(String(msg)));
  const code = process.exitCode;
  try {
    run(['node', 'summae', ...argv]);
  } finally {
    spy.mockRestore();
    process.exitCode = code;
  }
  return JSON.parse(out[0] ?? '{}') as Record<string, unknown>;
}

const policy = { roundingMode: 'halfUpAwayFromZero', taxRoundingGranularity: 'perVoucher', currencyScale: 2 };

/** One version of the pack: a manifest and the chart it references. */
function publish(library: string, version: string, accounts: Array<[string, string, string]>): void {
  const write = (name: string, data: unknown): void => writeFileSync(join(library, name), JSON.stringify(data));
  write(`accounts-${version}.json`, {
    formatVersion: '0.11', id: 'tiny-accounts', kind: 'accounts', version, contributes: ['accounts'], dependsOn: [],
    data: { accounts: accounts.map(([number, name, type]) => ({ number, name, type })) },
  });
  write(`tiny-${version}.json`, {
    formatVersion: '0.11', id: 'tiny', name: 'Tiny', version,
    modules: [{ kind: 'accounts', id: 'tiny-accounts', version }],
    overrides: [], defaults: {}, packPolicy: policy,
  });
}

function books(): { dir: string; library: string } {
  const dir = mkdtempSync(join(tmpdir(), 'summae-pack-'));
  const library = join(dir, 'library');
  mkdirSync(library);
  publish(library, '1', [['1200', 'Bank', 'asset'], ['4900', 'Alt', 'revenue']]);
  cli('init', '--name', 'T', '--pack', 'tiny', '--pack-library', library, '--first-fiscal-year', '2026', '--dir', dir);
  publish(library, '2', [['1200', 'Bank', 'asset'], ['4900', 'Neu', 'revenue'], ['6300', 'Beratung', 'expense']]);
  return { dir, library };
}

describe('summae pack', () => {
  it('says which version the books are on and which one is available, and changes nothing', () => {
    const { dir, library } = books();
    const before = readFileSync(join(dir, 'summae.json'), 'utf8');

    expect(cli('pack', 'show', '--dir', dir, '--pack-library', library)).toEqual({
      pack: { id: 'tiny', version: '1' },
      available: '2',
      upgradable: true,
    });
    expect(readFileSync(join(dir, 'summae.json'), 'utf8')).toBe(before);
    expect(cli('report', 'systemDescription', '--dir', dir).pack).toEqual({ id: 'tiny', version: '1' });
  });

  it('adds what is new, leaves what is there, and records the change', () => {
    const { dir, library } = books();

    expect(cli('pack', 'upgrade', '--dir', dir, '--pack-library', library)).toEqual({
      pack: 'tiny',
      from: '1',
      to: '2',
      upgraded: true,
      accountsAdded: ['6300'],
      accountsDiffering: [{ number: '4900', name: { books: 'Alt', pack: 'Neu' } }],
    });

    expect(cli('report', 'systemDescription', '--dir', dir).pack).toEqual({ id: 'tiny', version: '2' });
    const log = cli('report', 'auditLog', '--dir', dir, '--params', '{"objectType":"pack"}');
    expect(log.records).toMatchObject([
      { action: 'changed', changes: { id: { from: 'tiny', to: 'tiny' }, version: { from: '1', to: '2' } } },
    ]);
    // The fiscal year was the tenant's, not the pack's: posting still works, on the new account.
    expect(
      cli('op', 'postVoucher', '--dir', dir, '--input', JSON.stringify({
        voucher: { voucherNumber: '1', voucherDate: '2026-02-01' },
        entryDate: '2026-02-01',
        text: 'Beratung',
        lines: [
          { account: '6300', side: 'debit', money: { amount: '10.00', currency: 'EUR' } },
          { account: '1200', side: 'credit', money: { amount: '10.00', currency: 'EUR' } },
        ],
      })),
    ).toHaveProperty('entry');
    expect(existsSync(join(dir, 'summae.json.1.bak'))).toBe(true);
  });

  it('does nothing twice', () => {
    const { dir, library } = books();
    cli('pack', 'upgrade', '--dir', dir, '--pack-library', library);

    expect(cli('pack', 'upgrade', '--dir', dir, '--pack-library', library)).toMatchObject({ upgraded: false, from: '2', to: '2' });
    expect(cli('report', 'auditLog', '--dir', dir, '--params', '{"objectType":"pack"}').count).toBe(1);
  });

  it('records the version of books that never named it', () => {
    const { dir, library } = books();
    // What 0.18.0 and earlier left behind: the record without a pack, the bundle with one.
    const config = JSON.parse(readFileSync(join(dir, 'summae.json'), 'utf8')) as { rules: Record<string, unknown> };
    const bundle = config.rules.ruleModules as Record<string, unknown>;
    writeFileSync(join(dir, 'summae.json'), JSON.stringify({ ...config, rules: { ...config.rules, pack: { id: 'tiny' }, ruleModules: { ...bundle, pack: undefined } } }));

    expect(cli('pack', 'show', '--dir', dir, '--pack-library', library).pack).toEqual({ id: 'tiny', version: null });
    expect(cli('pack', 'upgrade', '--dir', dir, '--pack-library', library)).toMatchObject({ from: null, to: '2', upgraded: true });
  });

  it('refuses a version, an action and a workspace it cannot serve, and leaves the file alone', () => {
    const { dir, library } = books();
    const before = readFileSync(join(dir, 'summae.json'), 'utf8');

    expect(cli('pack', 'upgrade', '--to', '9', '--dir', dir, '--pack-library', library)).toMatchObject({
      error: 'E_INPUT_INVALID',
      details: { pack: 'tiny@9', available: ['1', '2'] },
    });
    expect(cli('pack', 'downgrade', '--dir', dir).error).toBe('E_INPUT_INVALID');
    expect(readFileSync(join(dir, 'summae.json'), 'utf8')).toBe(before);

    const plain = mkdtempSync(join(tmpdir(), 'summae-pack-'));
    cli('init', '--name', 'T', '--dir', plain);
    expect(cli('pack', 'show', '--dir', plain).error).toBe('E_INPUT_INVALID');
  });

  it('puts the old rules back when the new ones cannot be opened', () => {
    const { dir, library } = books();
    const before = readFileSync(join(dir, 'summae.json'), 'utf8');
    // Resolves, and then an account in it cannot be created: the number is empty.
    publish(library, '3', [['1200', 'Bank', 'asset'], ['', 'Kaputt', 'expense']]);

    expect(cli('pack', 'upgrade', '--dir', dir, '--pack-library', library)).toHaveProperty('error');
    expect(readFileSync(join(dir, 'summae.json'), 'utf8')).toBe(before);
    expect(cli('report', 'trialBalance', '--dir', dir, '--params', '{"fiscalYear":2026}')).toHaveProperty('rows');
  });
});
