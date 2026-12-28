import type { DomainCommand, DomainTransactionReceipt } from './contracts.js';

export type InventoryCommandType =
  | 'inventory.receive'
  | 'inventory.sell'
  | 'inventory.adjust'
  | 'inventory.transfer'
  | 'inventory.reserve'
  | 'inventory.release-reservation'
  | 'inventory.fulfill-reservation'
  | 'inventory.reverse-movement';

export interface InventoryCommandPayload {
  readonly productId: string;
  readonly warehouseId: string;
  readonly destinationWarehouseId?: string;
  readonly quantity: number; // exact integer > 0 (signed allowed only for adjust)
  readonly reason?: string;
  readonly reversesMovementId?: string;
}

export interface StockMovementRecord {
  readonly movementId: string;
  readonly operationId: string;
  readonly commandType: InventoryCommandType;
  readonly productId: string;
  readonly warehouseId: string;
  readonly quantityDelta: number;
  readonly reason: string | null;
  readonly transferGroupId: string | null;
  readonly reversesMovementId: string | null;
  readonly createdAt: string;
}

export interface StockPositionView {
  readonly productId: string;
  readonly warehouseId: string;
  readonly onHand: number;
  readonly reserved: number;
  readonly available: number;
  readonly scope: 'authoritative' | 'provisional_local';
}

export interface InventoryExecutionResult {
  readonly receipt: DomainTransactionReceipt;
  readonly movements: readonly StockMovementRecord[];
  readonly updatedPositions: readonly StockPositionView[];
}

/**
 * Immutable movement-based Inventory Transaction Engine (`DATA-010`, `DATA-011`, `DATA-016`).
 * Uses exact integer quantities; never silently clamps oversold stock to zero.
 * Laboratory simulation only — not a production ERP guarantee (`DATA-033`).
 */
export class InventoryTransactionEngine {
  private readonly movements: StockMovementRecord[] = [];
  private readonly onHand = new Map<string, number>();
  private readonly reserved = new Map<string, number>();
  private readonly receiptsByOpId = new Map<string, DomainTransactionReceipt>();
  private readonly movementsByOpId = new Map<string, readonly StockMovementRecord[]>();
  private movementCounter = 0;

  constructor(private readonly allowNegativeStock = false) {}

  private posKey(productId: string, warehouseId: string): string {
    return `${productId}::${warehouseId}`;
  }

  private nextMovementId(): string {
    this.movementCounter += 1;
    return `mov_${String(this.movementCounter).padStart(6, '0')}`;
  }

  public getPosition(
    productId: string,
    warehouseId: string,
    scope: 'authoritative' | 'provisional_local' = 'authoritative',
  ): StockPositionView {
    const key = this.posKey(productId, warehouseId);
    const onHand = this.onHand.get(key) ?? 0;
    const reserved = this.reserved.get(key) ?? 0;
    return {
      productId,
      warehouseId,
      onHand,
      reserved,
      available: onHand - reserved,
      scope,
    };
  }

  public listMovements(): readonly StockMovementRecord[] {
    return [...this.movements];
  }

  public listPositions(
    scope: 'authoritative' | 'provisional_local' = 'authoritative',
  ): readonly StockPositionView[] {
    const keys = new Set([...this.onHand.keys(), ...this.reserved.keys()]);
    return [...keys].sort().map((key) => {
      const [productId = '', warehouseId = ''] = key.split('::');
      return this.getPosition(productId, warehouseId, scope);
    });
  }

  /**
   * Reconciles materialized stock projections strictly from immutable movement logs.
   */
  public reconcileProjections(): {
    readonly matched: boolean;
    readonly checkedPositions: number;
    readonly mismatches: readonly {
      readonly productId: string;
      readonly warehouseId: string;
      readonly projected: number;
      readonly derived: number;
    }[];
  } {
    const derived = new Map<string, number>();
    for (const m of this.movements) {
      const k = this.posKey(m.productId, m.warehouseId);
      derived.set(k, (derived.get(k) ?? 0) + m.quantityDelta);
    }
    const allKeys = new Set([...this.onHand.keys(), ...derived.keys()]);
    const mismatches: {
      productId: string;
      warehouseId: string;
      projected: number;
      derived: number;
    }[] = [];
    for (const k of allKeys) {
      const projected = this.onHand.get(k) ?? 0;
      const d = derived.get(k) ?? 0;
      if (projected !== d) {
        const [productId = '', warehouseId = ''] = k.split('::');
        mismatches.push({
          productId,
          warehouseId,
          projected,
          derived: d,
        });
      }
    }
    return { matched: mismatches.length === 0, checkedPositions: allKeys.size, mismatches };
  }

  public execute(
    cmd: DomainCommand<InventoryCommandPayload>,
    options: { readonly authoritative?: boolean } = {},
  ): InventoryExecutionResult {
    const authoritative = options.authoritative ?? true;

    // Idempotent duplicate check (`DATA-011`).
    const existingReceipt = this.receiptsByOpId.get(cmd.operationId);
    if (existingReceipt) {
      return {
        receipt: { ...existingReceipt, status: 'duplicate' },
        movements: this.movementsByOpId.get(cmd.operationId) ?? [],
        updatedPositions: [this.getPosition(cmd.payload.productId, cmd.payload.warehouseId)],
      };
    }

    const reject = (reason: string): InventoryExecutionResult => {
      const receipt: DomainTransactionReceipt = {
        receiptId: `rcpt_${cmd.operationId}`,
        operationId: cmd.operationId,
        commandId: cmd.commandId,
        domainType: 'inventory',
        commandType: cmd.commandType,
        status: 'rejected',
        reason,
        affectedRecordIds: [],
        committedAt: cmd.createdAt,
        authoritative,
      };
      this.receiptsByOpId.set(cmd.operationId, receipt);
      this.movementsByOpId.set(cmd.operationId, []);
      return {
        receipt,
        movements: [],
        updatedPositions: [this.getPosition(cmd.payload.productId, cmd.payload.warehouseId)],
      };
    };

    const { productId, warehouseId, quantity } = cmd.payload;
    if (!Number.isSafeInteger(quantity)) {
      return reject('Quantity must be an exact safe integer.');
    }

    const cmdType = cmd.commandType as InventoryCommandType;
    const srcKey = this.posKey(productId, warehouseId);
    const currentOnHand = this.onHand.get(srcKey) ?? 0;
    const currentReserved = this.reserved.get(srcKey) ?? 0;
    const currentAvailable = currentOnHand - currentReserved;
    const created: StockMovementRecord[] = [];
    const affected: string[] = [];

    switch (cmdType) {
      case 'inventory.receive': {
        if (quantity <= 0) return reject('Receive quantity must be > 0.');
        const mov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId,
          quantityDelta: quantity,
          reason: cmd.payload.reason ?? null,
          transferGroupId: null,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        this.movements.push(mov);
        this.onHand.set(srcKey, currentOnHand + quantity);
        created.push(mov);
        affected.push(mov.movementId);
        break;
      }
      case 'inventory.sell': {
        if (quantity <= 0) return reject('Sale quantity must be > 0.');
        if (!this.allowNegativeStock && currentAvailable - quantity < 0) {
          return reject(
            `Insufficient available stock (${currentAvailable} available, requested ${quantity}). Sale rejected without clamping.`,
          );
        }
        const mov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId,
          quantityDelta: -quantity,
          reason: cmd.payload.reason ?? null,
          transferGroupId: null,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        this.movements.push(mov);
        this.onHand.set(srcKey, currentOnHand - quantity);
        created.push(mov);
        affected.push(mov.movementId);
        break;
      }
      case 'inventory.adjust': {
        if (quantity === 0) return reject('Adjustment quantity cannot be 0.');
        if (!this.allowNegativeStock && currentOnHand + quantity < 0) {
          return reject(`Adjustment would yield negative stock (${currentOnHand + quantity}).`);
        }
        const mov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId,
          quantityDelta: quantity,
          reason: cmd.payload.reason ?? 'authorized_adjustment',
          transferGroupId: null,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        this.movements.push(mov);
        this.onHand.set(srcKey, currentOnHand + quantity);
        created.push(mov);
        affected.push(mov.movementId);
        break;
      }
      case 'inventory.transfer': {
        const destId = cmd.payload.destinationWarehouseId;
        if (!destId || destId === warehouseId) {
          return reject('Transfer requires a distinct destinationWarehouseId.');
        }
        if (quantity <= 0) return reject('Transfer quantity must be > 0.');
        if (!this.allowNegativeStock && currentAvailable - quantity < 0) {
          return reject(
            `Insufficient stock in source warehouse (${currentAvailable} available, requested ${quantity}).`,
          );
        }
        const destKey = this.posKey(productId, destId);
        const destOnHand = this.onHand.get(destKey) ?? 0;
        const groupId = `trf_${cmd.operationId}`;
        const outMov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId,
          quantityDelta: -quantity,
          reason: cmd.payload.reason ?? `transfer_to:${destId}`,
          transferGroupId: groupId,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        const inMov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId: destId,
          quantityDelta: quantity,
          reason: cmd.payload.reason ?? `transfer_from:${warehouseId}`,
          transferGroupId: groupId,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        // Atomic paired update conserving total stock across warehouses.
        this.movements.push(outMov, inMov);
        this.onHand.set(srcKey, currentOnHand - quantity);
        this.onHand.set(destKey, destOnHand + quantity);
        created.push(outMov, inMov);
        affected.push(outMov.movementId, inMov.movementId);
        break;
      }
      case 'inventory.reserve': {
        if (quantity <= 0) return reject('Reservation quantity must be > 0.');
        if (currentAvailable - quantity < 0) {
          return reject(`Cannot reserve ${quantity}; only ${currentAvailable} available.`);
        }
        this.reserved.set(srcKey, currentReserved + quantity);
        affected.push(srcKey);
        break;
      }
      case 'inventory.release-reservation': {
        if (quantity <= 0) return reject('Release quantity must be > 0.');
        if (currentReserved < quantity) {
          return reject(`Cannot release ${quantity}; only ${currentReserved} reserved.`);
        }
        this.reserved.set(srcKey, currentReserved - quantity);
        affected.push(srcKey);
        break;
      }
      case 'inventory.fulfill-reservation': {
        if (quantity <= 0) return reject('Fulfill quantity must be > 0.');
        if (currentReserved < quantity) {
          return reject(`Cannot fulfill ${quantity}; only ${currentReserved} reserved.`);
        }
        const mov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId,
          warehouseId,
          quantityDelta: -quantity,
          reason: cmd.payload.reason ?? 'fulfill_reservation',
          transferGroupId: null,
          reversesMovementId: null,
          createdAt: cmd.createdAt,
        };
        this.movements.push(mov);
        this.reserved.set(srcKey, currentReserved - quantity);
        this.onHand.set(srcKey, currentOnHand - quantity);
        created.push(mov);
        affected.push(mov.movementId);
        break;
      }
      case 'inventory.reverse-movement': {
        const target = this.movements.find((m) => m.movementId === cmd.payload.reversesMovementId);
        if (!target) {
          return reject('Movement to reverse not found.');
        }
        const tgtKey = this.posKey(target.productId, target.warehouseId);
        const tgtOnHand = this.onHand.get(tgtKey) ?? 0;
        const delta = -target.quantityDelta;
        if (!this.allowNegativeStock && tgtOnHand + delta < 0) {
          return reject('Reversal would yield negative stock.');
        }
        const revMov: StockMovementRecord = {
          movementId: this.nextMovementId(),
          operationId: cmd.operationId,
          commandType: cmdType,
          productId: target.productId,
          warehouseId: target.warehouseId,
          quantityDelta: delta,
          reason: cmd.payload.reason ?? `reversal_of:${target.movementId}`,
          transferGroupId: null,
          reversesMovementId: target.movementId,
          createdAt: cmd.createdAt,
        };
        this.movements.push(revMov);
        this.onHand.set(tgtKey, tgtOnHand + delta);
        created.push(revMov);
        affected.push(revMov.movementId);
        break;
      }
      default:
        return reject(`Unsupported inventory command: ${cmd.commandType}`);
    }

    const receipt: DomainTransactionReceipt = {
      receiptId: `rcpt_${cmd.operationId}`,
      operationId: cmd.operationId,
      commandId: cmd.commandId,
      domainType: 'inventory',
      commandType: cmdType,
      status: 'accepted',
      reason: null,
      affectedRecordIds: affected,
      committedAt: cmd.createdAt,
      authoritative,
    };
    this.receiptsByOpId.set(cmd.operationId, receipt);
    this.movementsByOpId.set(cmd.operationId, created);

    const updatedPositions = [this.getPosition(productId, warehouseId)];
    if (cmd.payload.destinationWarehouseId) {
      updatedPositions.push(this.getPosition(productId, cmd.payload.destinationWarehouseId));
    }

    return { receipt, movements: created, updatedPositions };
  }
}
