import type { DomainCommand, DomainTransactionReceipt } from './contracts.js';

export const CURRENCY_SCALES: Readonly<Record<string, number>> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  KWD: 3,
  BHD: 3,
};

export interface JournalEntryRecord {
  readonly entryId: string;
  readonly transactionId: string;
  readonly accountId: string;
  readonly direction: 'debit' | 'credit';
  readonly amountMinor: string; // exact positive integer string (BigInt compatible)
}

export interface JournalTransactionRecord {
  readonly transactionId: string;
  readonly operationId: string;
  readonly currency: string;
  readonly description: string;
  readonly status: 'posted' | 'reversed';
  readonly reversesTransactionId: string | null;
  readonly entries: readonly JournalEntryRecord[];
  readonly postedAt: string;
}

export interface LedgerAccountRecord {
  readonly accountId: string;
  readonly name: string;
  readonly currency: string;
  readonly kind: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  readonly allowNegativeBalance: boolean;
  readonly balanceMinor: string; // exact signed integer string
}

export interface PostJournalPayload {
  readonly currency: string;
  readonly description: string;
  readonly entries: readonly {
    readonly accountId: string;
    readonly direction: 'debit' | 'credit';
    readonly amountMinor: string;
  }[];
  readonly reversesTransactionId?: string;
}

const POSITIVE_BIGINT_PATTERN = /^[1-9]\d{0,29}$/;

/**
 * Formats an exact minor-unit `BigInt` string using the currency's true decimal scale (`DATA-012`, `DATA-013`).
 * Zero floating-point arithmetic is used.
 */
export function formatMinorUnits(amountMinor: string, currency: string): string {
  const scale = CURRENCY_SCALES[currency];
  if (scale === undefined) {
    throw new Error(`Unsupported currency "${currency}".`);
  }
  const value = BigInt(amountMinor);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const sign = negative ? '-' : '';
  if (scale === 0) return `${sign}${currency} ${abs.toString()}`;
  const digits = abs.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const frac = digits.slice(digits.length - scale);
  return `${sign}${currency} ${whole}.${frac}`;
}

/**
 * Educational Double-Entry Financial Ledger Engine (`DATA-012`–`DATA-015`).
 * Zero floating-point arithmetic; immutable posted entries; compensating reversals;
 * lost-acknowledgement idempotency by `operationId`.
 * Laboratory simulation only — NOT a banking or regulated payment product (`DATA-033`).
 */
export class FinancialLedgerEngine {
  private readonly accounts = new Map<string, LedgerAccountRecord>();
  private readonly transactions: JournalTransactionRecord[] = [];
  private readonly receiptsByOpId = new Map<string, DomainTransactionReceipt>();
  private readonly txByOpId = new Map<string, JournalTransactionRecord>();
  private txCounter = 0;

  public registerAccount(account: Omit<LedgerAccountRecord, 'balanceMinor'>): void {
    if (CURRENCY_SCALES[account.currency] === undefined) {
      throw new Error(`Unsupported currency code "${account.currency}".`);
    }
    if (this.accounts.has(account.accountId)) {
      throw new Error(`Account "${account.accountId}" already exists.`);
    }
    this.accounts.set(account.accountId, { ...account, balanceMinor: '0' });
  }

  public getAccount(accountId: string): LedgerAccountRecord | undefined {
    return this.accounts.get(accountId);
  }

  public listAccounts(): readonly LedgerAccountRecord[] {
    return [...this.accounts.values()].sort((a, b) => a.accountId.localeCompare(b.accountId));
  }

  public listTransactions(): readonly JournalTransactionRecord[] {
    return [...this.transactions];
  }

  /**
   * Computes exact signed trial balance per currency strictly from immutable journal entries.
   */
  public computeTrialBalance(currency: string): {
    readonly currency: string;
    readonly totalDebitsMinor: string;
    readonly totalCreditsMinor: string;
    readonly balanced: boolean;
  } {
    let debits = 0n;
    let credits = 0n;
    for (const tx of this.transactions) {
      if (tx.currency !== currency) continue;
      for (const e of tx.entries) {
        const amt = BigInt(e.amountMinor);
        if (e.direction === 'debit') debits += amt;
        else credits += amt;
      }
    }
    return {
      currency,
      totalDebitsMinor: debits.toString(),
      totalCreditsMinor: credits.toString(),
      balanced: debits === credits,
    };
  }

  public post(cmd: DomainCommand<PostJournalPayload>): {
    readonly receipt: DomainTransactionReceipt;
    readonly transaction: JournalTransactionRecord | null;
  } {
    // Idempotent duplicate check (`DATA-011`, Scenario C).
    const existing = this.receiptsByOpId.get(cmd.operationId);
    if (existing) {
      return {
        receipt: { ...existing, status: 'duplicate' },
        transaction: this.txByOpId.get(cmd.operationId) ?? null,
      };
    }

    const reject = (reason: string) => {
      const receipt: DomainTransactionReceipt = {
        receiptId: `rcpt_${cmd.operationId}`,
        operationId: cmd.operationId,
        commandId: cmd.commandId,
        domainType: 'financial-ledger',
        commandType: cmd.commandType,
        status: 'rejected',
        reason,
        affectedRecordIds: [],
        committedAt: cmd.createdAt,
        authoritative: true,
      };
      this.receiptsByOpId.set(cmd.operationId, receipt);
      return { receipt, transaction: null };
    };

    const { currency, entries, description } = cmd.payload;
    if (CURRENCY_SCALES[currency] === undefined) {
      return reject(`Unsupported currency "${currency}".`);
    }
    if (!Array.isArray(entries) || entries.length < 2) {
      return reject('Double-entry journal requires at least 2 entries.');
    }

    let totalDebits = 0n;
    let totalCredits = 0n;
    const balanceDeltas = new Map<string, bigint>();

    for (const entry of entries) {
      if (!POSITIVE_BIGINT_PATTERN.test(entry.amountMinor)) {
        return reject('Entry amountMinor must be a positive integer string (no floats).');
      }
      const acct = this.accounts.get(entry.accountId);
      if (!acct) return reject(`Unknown account "${entry.accountId}".`);
      if (acct.currency !== currency) {
        return reject(
          `Account "${entry.accountId}" currency (${acct.currency}) mismatches journal currency (${currency}).`,
        );
      }
      const amt = BigInt(entry.amountMinor);
      if (entry.direction === 'debit') {
        totalDebits += amt;
        balanceDeltas.set(acct.accountId, (balanceDeltas.get(acct.accountId) ?? 0n) + amt);
      } else {
        totalCredits += amt;
        balanceDeltas.set(acct.accountId, (balanceDeltas.get(acct.accountId) ?? 0n) - amt);
      }
    }

    if (totalDebits !== totalCredits) {
      return reject(
        `Unbalanced journal: debits (${totalDebits.toString()}) !== credits (${totalCredits.toString()}).`,
      );
    }

    // Validate nonnegative balance constraints atomically before mutating anything.
    for (const [acctId, delta] of balanceDeltas) {
      const acct = this.accounts.get(acctId);
      if (!acct) return reject(`Unknown account "${acctId}".`);
      const next = BigInt(acct.balanceMinor) + delta;
      if (!acct.allowNegativeBalance && next < 0n) {
        return reject(`Account "${acctId}" forbids negative balance (${next.toString()}).`);
      }
    }

    this.txCounter += 1;
    const txId = `jtx_${String(this.txCounter).padStart(6, '0')}`;
    const builtEntries: JournalEntryRecord[] = entries.map((e, i) => ({
      entryId: `${txId}_e${i + 1}`,
      transactionId: txId,
      accountId: e.accountId,
      direction: e.direction,
      amountMinor: e.amountMinor,
    }));

    const tx: JournalTransactionRecord = {
      transactionId: txId,
      operationId: cmd.operationId,
      currency,
      description,
      status: 'posted',
      reversesTransactionId: cmd.payload.reversesTransactionId ?? null,
      entries: builtEntries,
      postedAt: cmd.createdAt,
    };

    // Atomic commit of journal + entry + balance projection + receipt.
    this.transactions.push(tx);
    for (const [acctId, delta] of balanceDeltas) {
      const acct = this.accounts.get(acctId);
      if (!acct) continue;
      this.accounts.set(acctId, {
        ...acct,
        balanceMinor: (BigInt(acct.balanceMinor) + delta).toString(),
      });
    }

    const receipt: DomainTransactionReceipt = {
      receiptId: `rcpt_${cmd.operationId}`,
      operationId: cmd.operationId,
      commandId: cmd.commandId,
      domainType: 'financial-ledger',
      commandType: cmd.commandType,
      status: 'accepted',
      reason: null,
      affectedRecordIds: [txId, ...builtEntries.map((e) => e.entryId)],
      committedAt: cmd.createdAt,
      authoritative: true,
    };
    this.receiptsByOpId.set(cmd.operationId, receipt);
    this.txByOpId.set(cmd.operationId, tx);
    return { receipt, transaction: tx };
  }

  /**
   * Reverses a posted journal transaction with an explicit compensating entry (`DATA-014`, `DATA-015`).
   * Original transaction history is preserved immutably.
   */
  public reverse(input: {
    readonly commandId: string;
    readonly operationId: string;
    readonly workspaceId: string;
    readonly projectId: string;
    readonly deviceId: string;
    readonly collectionId: string;
    readonly originalTransactionId: string;
    readonly reason: string;
    readonly reversedAt: string;
  }): {
    readonly receipt: DomainTransactionReceipt;
    readonly transaction: JournalTransactionRecord | null;
  } {
    const idx = this.transactions.findIndex((t) => t.transactionId === input.originalTransactionId);
    const original = idx >= 0 ? this.transactions[idx] : undefined;
    if (!original) {
      return {
        receipt: {
          receiptId: `rcpt_${input.operationId}`,
          operationId: input.operationId,
          commandId: input.commandId,
          domainType: 'financial-ledger',
          commandType: 'ledger.reverse',
          status: 'rejected',
          reason: `Original transaction "${input.originalTransactionId}" not found.`,
          affectedRecordIds: [],
          committedAt: input.reversedAt,
          authoritative: true,
        },
        transaction: null,
      };
    }

    const result = this.post({
      commandId: input.commandId,
      operationId: input.operationId,
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      deviceId: input.deviceId,
      collectionId: input.collectionId,
      domainType: 'financial-ledger',
      commandType: 'ledger.reverse',
      schemaVersion: 1,
      createdAt: input.reversedAt,
      payload: {
        currency: original.currency,
        description: `Reversal of ${original.transactionId}: ${input.reason}`,
        reversesTransactionId: original.transactionId,
        entries: original.entries.map((e) => ({
          accountId: e.accountId,
          direction: e.direction === 'debit' ? 'credit' : 'debit',
          amountMinor: e.amountMinor,
        })),
      },
    });

    if (result.receipt.status === 'accepted') {
      this.transactions[idx] = { ...original, status: 'reversed' };
    }
    return result;
  }
}
