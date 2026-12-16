import { Module } from '@nestjs/common';
import { CustodyController } from './custody.controller';
import { CustodyService } from './custody.service';
import { InventoryController } from './inventory.controller';
import { InventoryKardexService } from './inventory-kardex.service';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

/**
 * Ola 3A.1 — Inventario/Kardex Dual (FULL/EMPTY/DAMAGED_LEAK/STANDARD),
 * Custodia de Motorizados y Compras/Proveedores (DEC-007, DEC-012, DEC-013).
 * Frontera estricta: sin escrituras en tablas de Comisiones ni Caja/Pagos (Ola 3B).
 */
@Module({
  controllers: [
    InventoryController,
    CustodyController,
    SuppliersController,
    PurchasesController,
  ],
  providers: [
    InventoryKardexService,
    CustodyService,
    SuppliersService,
    PurchasesService,
  ],
  exports: [
    InventoryKardexService,
    CustodyService,
    SuppliersService,
    PurchasesService,
  ],
})
export class InventoryPurchasingModule {}
