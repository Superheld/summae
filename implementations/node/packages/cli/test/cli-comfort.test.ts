import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from '../src/cli.js';
import { asTable } from '../src/table.js';

/** Dry run, batch, backup and the table output. The SAME cases live in the PHP CliComfortTest. */
type Json = Record<string, unknown>;

function raw(...argv: string[]): { text: string; exit: number } {
  const out: string[] = [];
  const spy = vi.spyOn(console, 'log').mockImplementation((msg: unknown) => void out.push(String(msg)));
  process.exitCode = 0;
  try {
    run(['node', 'summae', ...argv]);
  } finally {
    spy.mockRestore();
  }
  return { text: out.join('\n'), exit: Number(process.exitCode) };
}

function cli(...argv: string[]): { json: Json; exit: number } {
  const { text, exit } = raw(...argv);
  return { json: JSON.parse(text) as Json, exit };
}

function books(): string {
  const dir = mkdtempSync(join(tmpdir(), 'summae-comfort-'));
  cli('init', '--name', 'T', '--pack', 'de', '--first-fiscal-year', '2026', '--dir', dir);
  return dir;
}

const invoice = (number: string, date = '2026-02-10'): Json => ({
  voucher: { voucherNumber: number, voucherDate: date },
  entryDate: date,
  text: number,
  lines: [
    { account: '1400', side: 'debit', money: { amount: '100.00', currency: 'EUR' } },
    { account: '4000', side: 'credit', money: { amount: '100.00', currency: 'EUR' } },
  ],
});

/** Everything the books hold, except when it was asked. */
const everything = (dir: string): unknown[] => [
  cli('report', 'journal', '--params', '{"fiscalYear":2026}', '--dir', dir).json,
  cli('report', 'openItems', '--dir', dir).json,
  cli('report', 'auditTrailIntegrity', '--dir', dir).json,
];

describe('CLI comfort', () => {
  afterEach(() => {
    process.exitCode = 0;
  });

  it('a dry run answers like the real thing and leaves nothing behind', () => {
    const dir = books();
    const before = everything(dir);

    const dry = cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-1')), '--dry-run', '--dir', dir);
    expect(dry.exit).toBe(0);
    expect(dry.json.dryRun).toBe(true);
    expect((dry.json.result as { entry: Json }).entry.sequenceNumber).toBe(1);
    expect(everything(dir)).toEqual(before);

    const refused = cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-1', '2031-01-01')), '--dry-run', '--dir', dir);
    const real = cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-1', '2031-01-01')), '--dir', dir);
    expect(refused).toEqual(real);
    expect(refused.exit).not.toBe(0);
  });

  it('a batch hands on what earlier steps answered', () => {
    const dir = books();
    const steps = [
      { op: 'postVoucher', input: invoice('R-1'), as: 'invoice' },
      { op: 'reverse', input: { entryId: '$invoice.entry.id', text: '$5 too much', entryDate: '2026-02-11' } },
      { op: 'finalize', input: { entryId: '$invoice.entry.id' } },
    ];

    const done = cli('batch', '--input', JSON.stringify({ steps }), '--dir', dir);
    expect(done.exit).toBe(0);
    expect(done.json.count).toBe(3);
    const entries = cli('report', 'journal', '--params', '{"fiscalYear":2026}', '--dir', dir).json.entries as Json[];
    expect(entries.map((entry) => entry.status)).toEqual(['finalized', 'entered']);
    expect(entries[1]?.reverses).toBe(entries[0]?.entryId);
  });

  it('a batch that fails books nothing and names the step', () => {
    const dir = books();
    const before = everything(dir);
    const steps = [
      { op: 'postVoucher', input: invoice('R-1'), as: 'invoice' },
      { op: 'postVoucher', input: invoice('R-2', '2031-01-01') },
    ];

    const failed = cli('batch', '--input', JSON.stringify({ steps }), '--dir', dir);
    const alone = cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-2', '2031-01-01')), '--dir', dir);
    expect(failed.json.error).toBe(alone.json.error);
    expect(failed.exit).toBe(alone.exit);
    expect((failed.json.details as Json).step).toBe(2);
    expect(failed.json.message).toBe(`step 2 (postVoucher): ${String(alone.json.message)}`);
    expect(everything(dir)).toEqual(before);

    const dry = cli('batch', '--input', JSON.stringify({ steps: steps.slice(0, 1) }), '--dry-run', '--dir', dir);
    expect([dry.json.dryRun, dry.json.count]).toEqual([true, 1]);
    expect(everything(dir)).toEqual(before);
  });

  it.each([
    ['no steps', {}],
    ['steps that are no list', { steps: { op: 'finalize' } }],
    ['a key nobody reads', { steps: [], dryRun: true }],
    ['a misspelled key in a step', { steps: [{ op: 'finalize', imput: {} }] }],
    ['a step without an operation', { steps: [{ input: {} }] }],
    ['a part the answer does not have', { steps: [{ op: 'createPartner', input: { name: 'A' }, as: 'a' }, { op: 'deactivatePartner', input: { partnerId: '$a.partner.id' } }] }],
  ])('a batch refuses %s', (_, input) => {
    const refused = cli('batch', '--input', JSON.stringify(input), '--dir', books());
    expect(refused.json.error).toBe('E_INPUT_INVALID');
    expect(refused.exit).not.toBe(0);
  });

  it('a backup is a workspace with the same books, and never overwrites one', () => {
    const dir = books();
    cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-1')), '--dir', dir);
    const copy = join(dir, 'backups', '1');

    expect(cli('backup', '--to', copy, '--dir', dir)).toEqual({ json: { backup: copy, files: ['summae.json', 'summae.sqlite'] }, exit: 0 });
    expect(everything(copy)).toEqual(everything(dir));

    cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-2')), '--dir', dir);
    const again = cli('backup', '--to', copy, '--dir', dir);
    expect(again.json.error).toBe('E_INPUT_INVALID');
    expect((cli('report', 'journal', '--params', '{"fiscalYear":2026}', '--dir', copy).json).count).toBe(1);

    const missing = join(dir, 'nobody');
    expect(cli('backup', '--to', join(dir, 'x'), '--dir', missing).exit).not.toBe(0);
  });

  it('a report as a table, and only the two formats', () => {
    const dir = books();
    cli('op', 'postVoucher', '--input', JSON.stringify(invoice('R-1')), '--dir', dir);

    expect(raw('report', 'trialBalance', '--params', '{"fiscalYear":2026}', '--format', 'table', '--dir', dir).text.split('\n').slice(-1)[0]).toBe(
      '4000               0.00        0.00       100.00  -100.00',
    );
    expect(cli('report', 'trialBalance', '--params', '{"fiscalYear":2026}', '--format', 'csv', '--dir', dir).json.error).toBe('E_INPUT_INVALID');
  });

  const cases = JSON.parse(
    readFileSync(new URL('../../../../../testing/scenarios/table/cases.json', import.meta.url), 'utf8'),
  ) as Array<{ name: string; answer: unknown; text: string }>;
  it.each(cases)('table: $name', ({ answer, text }) => {
    expect(asTable(answer)).toBe(text);
  });

  it('text that looks like console markup comes out as it went in (IMPL-080)', () => {
    const dir = books();
    const name = '<info>Info</info> & <fg=red>Red</> <error> GmbH';
    expect(cli('op', 'createPartner', '--input', JSON.stringify({ name }), '--dir', dir).json.name).toBe(name);
    expect(raw('report', 'auditLog', '--params', '{"objectType":"partner"}', '--format', 'table', '--dir', dir).text).toContain(name);
  });
});
