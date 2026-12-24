import { DomainError, TenantOperations } from '@superheld/summae-core';
import { Command } from 'commander';
import { describeApi, listApi } from './api-description.js';
import { runBatch } from './batch.js';
import { exitCodeFor } from './exit-codes.js';
import { readJsonArgument } from './json-argument.js';
import { defaultPackLibraryDir, packToRules } from './pack-library.js';
import { asTable } from './table.js';
import { CLI_VERSION } from './version.js';
import { showPack, upgradePack } from './pack-upgrade.js';
import { Workspace } from './workspace.js';


function emit(value: unknown): void {
  console.log(JSON.stringify(value));
}

/**
 * Every failure leaves as one line of JSON — the CLI's output contract holds for
 * unanticipated errors too, not just for domain errors (api.md F-IO-003).
 *
 * A caller that parses stdout must never be handed a stack trace: an agent or app
 * cannot branch on one, and a crash mid-pipeline looks like a transport failure
 * rather than a rejected input. Anything that is not a `DomainError` (malformed
 * JSON input, a value object rejecting a parameter, a missing workspace) becomes
 * `E_UNEXPECTED` with exit code 1 — which is what the error-code contract already
 * reserves for "unknown error", so no catalogue entry is added or moved.
 *
 * `E_UNEXPECTED` is deliberately NOT a catalogue code: seeing it means summae
 * failed to classify the problem, and that is a bug report, not a case to handle.
 */
function reportError(error: unknown): void {
  if (error instanceof DomainError) {
    emit({
      error: error.errorCode,
      message: error.message,
      details: Object.keys(error.details).length === 0 ? {} : error.details,
    });
    process.exitCode = exitCodeFor(error.errorCode);
    return;
  }
  emit({
    error: 'E_UNEXPECTED',
    message: error instanceof Error ? error.message : String(error),
    details: {},
  });
  process.exitCode = 1;
}

interface CommonOptions {
  dir: string;
}
interface PackOptions extends CommonOptions {
  to?: string;
  packLibrary: string;
}
interface InitOptions extends CommonOptions {
  name: string;
  currency: string;
  rules?: string;
  pack?: string;
  packLibrary?: string;
  firstFiscalYear?: string;
}

/** Builds the CLI — counterpart to PHP's Symfony Console app. */
export function buildProgram(): Command {
  const program = new Command();
  program.name('summae').description('summae — accounting via JSON input/output').version(CLI_VERSION);

  program
    .command('init')
    .description('Create workspace (summae.json + SQLite database)')
    .requiredOption('--name <name>', 'Tenant name')
    .option('--currency <iso>', 'Base currency (ISO 4217)', 'EUR')
    .option('--rules <file>', 'JSON file with pack data (alternative to --pack)')
    .option('--pack <id>', 'Select shipped pack from the library (e.g. "de", "default")')
    .option('--pack-library <dir>', 'Path to the pack library', defaultPackLibraryDir)
    .option('--first-fiscal-year <year>', 'Create first fiscal year (e.g. 2026)')
    .option('--dir <dir>', 'Working directory', '.')
    .action((opts: InitOptions) => {
      try {
        initialize(opts);
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('op')
    .description('Run write operation (post, postVoucher, settle, …)')
    .argument('<operation>', 'Operation name per api.md')
    .option('--input <json>', 'Input as JSON or @file', '{}')
    .option('--dry-run', 'Only say what would happen')
    .option('--dir <dir>', 'Working directory', '.')
    .action((operation: string, opts: CommonOptions & { input: string; dryRun?: true }) => {
      try {
        const payload = readJsonArgument(opts.input, 'input');
        const workspace = Workspace.in(opts.dir);
        // Configuration persists itself now, the same way the ledger always has (SPEC-015). This
        // used to carry a write-back for `importMapping` alone — the one of the five configuration
        // operations whose disappearance somebody had noticed. The other four returned success and
        // changed nothing that outlived the process.
        const tenant = workspace.tenant();
        const execute = () => new TenantOperations(tenant).execute(operation, payload);
        emit(opts.dryRun === true ? { dryRun: true, result: tenant.dryRun(execute) } : execute());
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('batch')
    .description('Run several write operations, all of them or none')
    .requiredOption('--input <json>', '{"steps": [{"op", "input", "as"}]} as JSON or @file')
    .option('--dry-run', 'Only say what would happen')
    .option('--dir <dir>', 'Working directory', '.')
    .action((opts: CommonOptions & { input: string; dryRun?: true }) => {
      try {
        const payload = readJsonArgument(opts.input, 'input');
        const tenant = Workspace.in(opts.dir).tenant();
        const execute = () => runBatch(new TenantOperations(tenant), payload);
        emit(opts.dryRun === true ? { dryRun: true, ...tenant.dryRun(execute) } : tenant.atomically(execute));
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('backup')
    .description('Copy the workspace; the copy is a workspace too')
    .requiredOption('--to <dir>', 'Directory for the copy, created if it is missing')
    .option('--dir <dir>', 'Working directory', '.')
    .action((opts: CommonOptions & { to: string }) => {
      try {
        emit(Workspace.in(opts.dir).backup(opts.to));
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('report')
    .description('Compute projection (trialBalance, cashBasisReport, vatReturn, …)')
    .argument('<projection>', 'Projection name per api.md')
    .option('--params <json>', 'Parameters as JSON or @file', '{}')
    .option('--format <format>', 'json, or table for reading', 'json')
    .option('--dir <dir>', 'Working directory', '.')
    .action((projection: string, opts: CommonOptions & { params: string; format: string }) => {
      try {
        const params = readJsonArgument(opts.params, 'params');
        if (opts.format !== 'json' && opts.format !== 'table') {
          throw new DomainError('E_INPUT_INVALID', `report: unknown format "${opts.format}" — json or table`, { format: opts.format });
        }
        const answer = new TenantOperations(Workspace.in(opts.dir).tenant()).project(projection, params);
        if (opts.format === 'table') console.log(asTable(answer));
        else emit(answer);
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('list')
    .description('Every operation (summae op) and projection (summae report), one sentence each')
    .action(() => {
      try {
        emit(listApi());
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('describe')
    .description('One operation or projection: its fields and an example')
    .argument('<name>', 'A name from summae list')
    .action((name: string) => {
      try {
        emit(describeApi(name));
      } catch (error) {
        reportError(error);
      }
    });

  program
    .command('pack')
    .description('Show which pack version the books are on, or move them to a newer one')
    .argument('<action>', 'show | upgrade')
    .option('--to <version>', 'Version to move to (default: the newest in the library)')
    .option('--pack-library <dir>', 'Path to the pack library', defaultPackLibraryDir)
    .option('--dir <dir>', 'Working directory', '.')
    .action((action: string, opts: PackOptions) => {
      try {
        if (action !== 'show' && action !== 'upgrade') {
          throw new DomainError('E_INPUT_INVALID', `pack: unknown action "${action}" — show or upgrade`, { action });
        }
        emit(action === 'show' ? showPack(opts) : upgradePack(opts));
      } catch (error) {
        reportError(error);
      }
    });

  return program;
}


/**
 * `--first-fiscal-year` went through `Number()` unchecked: `""` became 0 and the workspace was
 * created for the year 0000, which nothing could address afterwards.
 */
function parseFirstFiscalYear(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const year = Number(raw);
  if (raw.trim() === '' || !Number.isSafeInteger(year) || year <= 0) {
    throw new DomainError('E_INPUT_INVALID', 'init: --first-fiscal-year must be a positive whole number', {
      firstFiscalYear: raw,
    });
  }
  return year;
}

/** The init command's body — extracted so the command can wrap it in the error boundary. */
function initialize(opts: InitOptions): void {
    // The help calls them alternatives; the code took the pack branch and dropped --rules without
    // a word, so "pack plus my own accounts" silently became "pack".
    if (typeof opts.pack === 'string' && typeof opts.rules === 'string') {
      throw new DomainError('E_INPUT_INVALID', 'init: --pack and --rules are alternatives — pass one of them', {
        pack: opts.pack,
        rules: opts.rules,
      });
    }

    const firstFiscalYear = parseFirstFiscalYear(opts.firstFiscalYear);

    let rules: Record<string, unknown>;
    if (typeof opts.pack === 'string') {
      rules = packToRules(opts.pack, opts.packLibrary ?? defaultPackLibraryDir);
      if (firstFiscalYear !== null) {
        const y = String(firstFiscalYear).padStart(4, '0');
        rules.fiscalYears = [{ year: firstFiscalYear, start: `${y}-01-01`, end: `${y}-12-31` }];
      }
    } else {
      rules = typeof opts.rules === 'string' ? readJsonArgument(`@${opts.rules}`, 'rules') : {};
    }

    const workspace = Workspace.in(opts.dir);
    workspace.initialize(opts.name, opts.currency, rules);

    // SF-01: create master data from the rules file directly — immediately postable.
    // Everything past this point can still fail on the rules file's content, and a workspace is
    // already on disk. Without the rollback below, one bad account left a config and a database
    // behind and every retry answered "Workspace already exists": a dead-end directory whose only
    // way out is deleting files by hand.
    const created = { accounts: 0, fiscalYears: 0 };
    try {
      const tenant = workspace.tenant();
      const ops = new TenantOperations(tenant);
      tenant.atomically(() => {
        for (const account of Array.isArray(rules.accounts) ? rules.accounts : []) {
          if (account !== null && typeof account === 'object') {
            ops.execute('createAccount', account as Record<string, unknown>);
            created.accounts++;
          }
        }
        for (const fiscalYear of Array.isArray(rules.fiscalYears) ? rules.fiscalYears : []) {
          if (fiscalYear !== null && typeof fiscalYear === 'object') {
            ops.execute('createFiscalYear', fiscalYear as Record<string, unknown>);
            created.fiscalYears++;
          }
        }
      });
    } catch (error) {
      workspace.discard();
      throw error;
    }

    emit({ initialized: true, tenant: opts.name, baseCurrency: opts.currency, created });
}

/**
 * Parsing the command line is part of the output contract too (IMPL-060).
 *
 * `summae report trialBalance --bogus` used to print commander's own `error: unknown option` and
 * exit 1 — not JSON, and the PHP side answered with a Symfony stack trace and exit 255. The CLI's
 * contract is "one line of JSON, exit code = error code", and it has to hold for the argument
 * parser as well: an operator that pipes stdout into a parser gets a transport failure otherwise,
 * for what is an ordinary typo.
 *
 * `--help` and `--version` still leave through commander's own exit, with code 0. They are not
 * errors and never were.
 */
export function run(argv: string[]): void {
  // Applied to the SUBCOMMANDS as well, which is the part that is easy to miss: commander's
  // `exitOverride` and `configureOutput` are per-command, not inherited, and every real invocation
  // goes through `init`, `op` or `report` rather than the program itself. `writeErr` is silenced
  // because commander prints its own `error: …` line before throwing, and two shapes of error
  // output is one more than the contract allows.
  const program = buildProgram();
  const silence = { writeErr: () => {} };
  program.exitOverride().configureOutput(silence);
  for (const command of program.commands) {
    command.exitOverride().configureOutput(silence);
  }

  try {
    program.parse(argv);
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';

    if (code === 'commander.helpDisplayed' || code === 'commander.help' || code === 'commander.version') {
      return;
    }

    reportError(new DomainError('E_INPUT_INVALID', (error as Error).message, { argv: argv.slice(2).join(' ') }));
  }
}
