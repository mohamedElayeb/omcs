import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { AuditSession, AuditItem, Inventory, ProductVariant, SystemSetting, StockMovement, StockLedger } from '../../entities';
import { AuditStatus, StockMovementAction } from '../../common/enums';
import { EventsGateway } from '../events/events.gateway';
import { ActivityLogService } from '../activity-log/activity-log.service';

@Injectable()
export class AuditService {
    constructor(
        @InjectRepository(AuditSession) private sessionRepo: Repository<AuditSession>,
        @InjectRepository(AuditItem) private itemRepo: Repository<AuditItem>,
        @InjectRepository(Inventory) private invRepo: Repository<Inventory>,
        @InjectRepository(ProductVariant) private varRepo: Repository<ProductVariant>,
        @InjectRepository(SystemSetting) private settingRepo: Repository<SystemSetting>,
        private dataSource: DataSource,
        private events: EventsGateway,
        private activityLog: ActivityLogService,
    ) { }

    async createSession(branchId: string, name: string, userId: string): Promise<AuditSession> {
        const session = this.sessionRepo.create({
            branchId,
            name,
            status: AuditStatus.DRAFT,
            createdBy: userId,
        });
        const saved = await this.sessionRepo.save(session);
        await this.activityLog.log({
            action: 'AUDIT_CREATE',
            entityType: 'audit_session',
            entityId: saved.id,
            description: `إنشاء مسودة جلسة جرد: ${name}`,
            userId,
            branchId,
        });
        return saved;
    }

    async findAll(branchId?: string): Promise<AuditSession[]> {
        const qb = this.sessionRepo.createQueryBuilder('s')
            .leftJoinAndSelect('s.branch', 'b')
            .leftJoinAndSelect('s.creator', 'u');
        if (branchId) {
            qb.where('s.branchId = :bid', { bid: branchId });
        }
        return qb.orderBy('s.createdAt', 'DESC').getMany();
    }

    async findOne(id: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({
            where: { id },
            relations: ['branch', 'creator', 'approver', 'items', 'items.variant', 'items.variant.product'],
        });
        if (!session) throw new NotFoundException('Session not found');
        return session;
    }

    async startSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.DRAFT) {
            throw new BadRequestException('يمكن فقط بدء جلسات الجرد التي في حالة مسودة');
        }

        // Check if there is already an active session for this branch
        const active = await this.sessionRepo.findOne({
            where: { branchId: session.branchId, status: AuditStatus.ACTIVE },
        });
        if (active) {
            throw new BadRequestException('هناك جلسة جرد نشطة بالفعل لهذا الفرع. يرجى إتمامها أو إلغاؤها أولاً');
        }

        await this.dataSource.transaction(async (em) => {
            session.status = AuditStatus.ACTIVE;
            session.startedAt = new Date();
            await em.save(AuditSession, session);

            // Snapshot expected stock quantities
            const variants = await em.find(ProductVariant, { where: { isActive: true } });
            const inventories = await em.find(Inventory, { where: { branchId: session.branchId } });

            const expectedMap = new Map<string, number>();
            for (const inv of inventories) {
                const qty = inv.quantity || 0;
                expectedMap.set(inv.variantId, (expectedMap.get(inv.variantId) || 0) + qty);
            }

            const itemsToCreate: AuditItem[] = [];
            for (const variant of variants) {
                const expected = expectedMap.get(variant.id) || 0;
                if (expected > 0) {
                    itemsToCreate.push(em.create(AuditItem, {
                        sessionId: session.id,
                        variantId: variant.id,
                        expectedQty: expected,
                        countedQty: 0,
                        discrepancy: -expected,
                        costPrice: Number(variant.costPrice) || 0,
                        salePrice: Number(variant.salePrice) || 0,
                        notes: '',
                        isCounted: false,
                    }));
                }
            }

            const chunkSize = 100;
            for (let i = 0; i < itemsToCreate.length; i += chunkSize) {
                const chunk = itemsToCreate.slice(i, i + chunkSize);
                await em.save(AuditItem, chunk);
            }
        });

        // Refetch with relations
        const updated = await this.findOne(id);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.ACTIVE,
            branchId: updated.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_START',
            entityType: 'audit_session',
            entityId: id,
            description: `بدء عملية جرد نشطة وتجميد الفرع: ${updated.name}`,
            userId,
            branchId: updated.branchId,
        });

        return updated;
    }

    async scanBarcode(id: string, barcodeOrSku: string, quantity: number, userId: string): Promise<AuditItem> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('عملية الجرد غير نشطة حالياً');
        }

        const variant = await this.varRepo.findOne({
            where: { sku: barcodeOrSku },
            relations: ['product'],
        });
        if (!variant) throw new NotFoundException(`المنتج بالرمز ${barcodeOrSku} غير مسجل بالنظام`);

        let item = await this.itemRepo.findOne({
            where: { sessionId: id, variantId: variant.id },
        });

        if (!item) {
            item = this.itemRepo.create({
                sessionId: id,
                variantId: variant.id,
                expectedQty: 0,
                countedQty: quantity,
                discrepancy: quantity,
                costPrice: Number(variant.costPrice) || 0,
                salePrice: Number(variant.salePrice) || 0,
                notes: 'تمت إضافته أثناء المسح',
                isCounted: true,
            });
        } else {
            item.countedQty += quantity;
            item.discrepancy = item.countedQty - item.expectedQty;
            item.isCounted = true;
        }

        const saved = await this.itemRepo.save(item);

        this.events.emitAuditItemUpdated({
            sessionId: id,
            variantId: variant.id,
            countedQty: saved.countedQty,
            discrepancy: saved.discrepancy,
            expectedQty: saved.expectedQty,
            isCounted: saved.isCounted,
        });

        return saved;
    }

    async updateItemCount(id: string, variantId: string, countedQty: number, notes: string, userId: string): Promise<AuditItem> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('عملية الجرد غير نشطة حالياً');
        }

        let item = await this.itemRepo.findOne({
            where: { sessionId: id, variantId },
        });

        if (!item) {
            const variant = await this.varRepo.findOne({ where: { id: variantId } });
            if (!variant) throw new NotFoundException('المنتج غير موجود');
            item = this.itemRepo.create({
                sessionId: id,
                variantId,
                expectedQty: 0,
                countedQty,
                discrepancy: countedQty,
                costPrice: Number(variant.costPrice) || 0,
                salePrice: Number(variant.salePrice) || 0,
                notes,
                isCounted: true,
            });
        } else {
            item.countedQty = countedQty;
            item.discrepancy = countedQty - item.expectedQty;
            item.isCounted = true;
            if (notes !== undefined) item.notes = notes;
        }

        const saved = await this.itemRepo.save(item);

        this.events.emitAuditItemUpdated({
            sessionId: id,
            variantId,
            countedQty: saved.countedQty,
            discrepancy: saved.discrepancy,
            expectedQty: saved.expectedQty,
            isCounted: saved.isCounted,
        });

        return saved;
    }

    async submitSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('يمكن فقط تقديم جلسة جرد نشطة');
        }

        session.status = AuditStatus.SUBMITTED;
        const saved = await this.sessionRepo.save(session);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.SUBMITTED,
            branchId: saved.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_SUBMIT',
            entityType: 'audit_session',
            entityId: id,
            description: `تقديم نتائج جرد الفرع للمراجعة والاعتماد: ${saved.name}`,
            userId,
            branchId: saved.branchId,
        });

        return saved;
    }

    async approveSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.SUBMITTED) {
            throw new BadRequestException('يمكن فقط اعتماد جلسات الجرد التي تم تقديمها للمراجعة');
        }

        const items = await this.itemRepo.find({
            where: { sessionId: id },
            relations: ['variant'],
        });

        await this.dataSource.transaction(async (em) => {
            const todayStr = new Date().toISOString().slice(0, 10);
            const usdRateRow = await em.findOne(SystemSetting, { where: { key: 'parallelUsdRate' } });
            const usdRate = Number(usdRateRow?.value) || 6.30;

            for (const item of items) {
                const disc = item.discrepancy;
                if (disc === 0) continue;

                if (disc < 0) {
                    // Shortage (Deduct stock via FIFO)
                    let remaining = Math.abs(disc);
                    const batches = await em.find(Inventory, {
                        where: { variantId: item.variantId, branchId: session.branchId },
                        order: { createdAt: 'ASC' },
                    });

                    let totalCostConsumed = 0;
                    for (const batch of batches) {
                        if (remaining <= 0) break;
                        const take = Math.min(remaining, batch.quantity);
                        const batchUnitCost = Number(batch.costLydAtPurchase) || Number(item.variant?.costLydAtPurchase) || 0;
                        totalCostConsumed += batchUnitCost * take;

                        batch.quantity -= take;
                        await em.save(Inventory, batch);
                        remaining -= take;
                    }

                    // Log movement
                    const allBatches = await em.find(Inventory, { where: { variantId: item.variantId, branchId: session.branchId } });
                    const totalQtyAfter = allBatches.reduce((s, b) => s + b.quantity, 0);

                    await em.save(StockMovement, em.create(StockMovement, {
                        variantId: item.variantId,
                        branchId: session.branchId,
                        action: StockMovementAction.ADJUSTMENT,
                        quantityChange: disc, // negative
                        quantityAfter: totalQtyAfter,
                        performedBy: userId,
                    }));

                    // Stock ledger entry
                    const unitCost = totalCostConsumed / Math.abs(disc);
                    await em.save(StockLedger, em.create(StockLedger, {
                        variantId: item.variantId,
                        branchId: session.branchId,
                        movementType: 'ADJUSTMENT',
                        qtyDelta: disc,
                        qtyAfter: totalQtyAfter,
                        referenceType: 'audit',
                        referenceId: session.id,
                        unitCost,
                        note: `جرد وتسوية - عجز: ${disc}`,
                        createdBy: userId,
                    }));

                } else {
                    // Surplus (Add stock as dedicated Reconciliation batch)
                    const costLyd = Number(item.variant?.costPrice) || 0;
                    const costUsd = costLyd / usdRate;

                    const newBatch = em.create(Inventory, {
                        variantId: item.variantId,
                        branchId: session.branchId,
                        quantity: disc,
                        costLydAtPurchase: costLyd,
                        costUsd,
                        purchaseUsdRate: usdRate,
                        purchaseDate: `AUDIT-${todayStr}`,
                        auditSessionId: session.id,
                        lastRestocked: new Date(),
                    });
                    await em.save(Inventory, newBatch);

                    // Compute total qty after batch addition
                    const allBatches = await em.find(Inventory, { where: { variantId: item.variantId, branchId: session.branchId } });
                    const totalQtyAfter = allBatches.reduce((s, b) => s + b.quantity, 0);

                    // Log movement
                    await em.save(StockMovement, em.create(StockMovement, {
                        variantId: item.variantId,
                        branchId: session.branchId,
                        action: StockMovementAction.ADJUSTMENT,
                        quantityChange: disc, // positive
                        quantityAfter: totalQtyAfter,
                        performedBy: userId,
                    }));

                    // Stock ledger entry
                    await em.save(StockLedger, em.create(StockLedger, {
                        variantId: item.variantId,
                        branchId: session.branchId,
                        movementType: 'ADJUSTMENT',
                        qtyDelta: disc,
                        qtyAfter: totalQtyAfter,
                        referenceType: 'audit',
                        referenceId: session.id,
                        unitCost: costLyd,
                        note: `جرد وتسوية - زيادة: +${disc}`,
                        createdBy: userId,
                    }));
                }
            }

            session.status = AuditStatus.APPROVED;
            session.completedAt = new Date();
            session.approvedBy = userId;
            await em.save(AuditSession, session);
        });

        const approvedSession = await this.findOne(id);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.APPROVED,
            branchId: approvedSession.branchId,
        });

        // Trigger updates for POS / Inventory to refresh quantities
        for (const item of approvedSession.items) {
            const allBatches = await this.invRepo.find({ where: { variantId: item.variantId, branchId: approvedSession.branchId } });
            const totalQty = allBatches.reduce((s, b) => s + b.quantity, 0);
            this.events.emitInventoryUpdated({
                variantId: item.variantId,
                branchId: approvedSession.branchId,
                quantity: totalQty,
            });
        }

        await this.activityLog.log({
            action: 'AUDIT_APPROVE',
            entityType: 'audit_session',
            entityId: id,
            description: `اعتماد التسوية النهائية للجرد وإلغاء تجميد الفرع: ${approvedSession.name}`,
            userId,
            branchId: approvedSession.branchId,
        });

        return approvedSession;
    }

    async cancelSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status === AuditStatus.APPROVED || session.status === AuditStatus.CANCELLED) {
            throw new BadRequestException('لا يمكن إلغاء جلسة جرد معتمدة أو ملغاة بالفعل');
        }

        session.status = AuditStatus.CANCELLED;
        session.completedAt = new Date();
        const saved = await this.sessionRepo.save(session);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.CANCELLED,
            branchId: saved.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_CANCEL',
            entityType: 'audit_session',
            entityId: id,
            description: `إلغاء جلسة جرد الفرع وإلغاء تجميد الـ POS: ${saved.name}`,
            userId,
            branchId: saved.branchId,
        });

        return saved;
    }

    async pauseSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('يمكن فقط إيقاف جلسات الجرد النشطة مؤقتاً');
        }

        session.status = AuditStatus.PAUSED;
        const saved = await this.sessionRepo.save(session);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.PAUSED,
            branchId: saved.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_PAUSE',
            entityType: 'audit_session',
            entityId: id,
            description: `إلغاء تجميد الـ POS وتوقف الجرد مؤقتاً: ${saved.name}`,
            userId,
            branchId: saved.branchId,
        });

        return saved;
    }

    async resumeSession(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.PAUSED) {
            throw new BadRequestException('يمكن فقط استئناف جلسات الجرد الموقوفة مؤقتاً');
        }

        const active = await this.sessionRepo.findOne({
            where: { branchId: session.branchId, status: AuditStatus.ACTIVE },
        });
        if (active) {
            throw new BadRequestException('هناك جلسة جرد نشطة بالفعل لهذا الفرع. يرجى إتمامها أو إلغاؤها أولاً');
        }

        session.status = AuditStatus.ACTIVE;
        const saved = await this.sessionRepo.save(session);

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: AuditStatus.ACTIVE,
            branchId: saved.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_RESUME',
            entityType: 'audit_session',
            entityId: id,
            description: `استئناف جلسة الجرد وتجميد الـ POS: ${saved.name}`,
            userId,
            branchId: saved.branchId,
        });

        return saved;
    }

    async getActiveSession(branchId: string): Promise<AuditSession | null> {
        return this.sessionRepo.findOne({
            where: { branchId, status: AuditStatus.ACTIVE },
        });
    }

    async zeroUncounted(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('عملية الجرد غير نشطة حالياً');
        }

        await this.itemRepo.createQueryBuilder()
            .update(AuditItem)
            .set({
                countedQty: 0,
                discrepancy: () => '0 - expected_qty',
                isCounted: true,
            })
            .where('session_id = :id AND is_counted = false', { id })
            .execute();

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: session.status,
            branchId: session.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_UPDATE',
            entityType: 'audit_session',
            entityId: id,
            description: `تصفير جميع القطع غير المجرودة في الجلسة: ${session.name}`,
            userId,
            branchId: session.branchId,
        });

        return this.findOne(id);
    }

    async matchRemaining(id: string, userId: string): Promise<AuditSession> {
        const session = await this.sessionRepo.findOne({ where: { id } });
        if (!session) throw new NotFoundException('Session not found');
        if (session.status !== AuditStatus.ACTIVE) {
            throw new BadRequestException('عملية الجرد غير نشطة حالياً');
        }

        await this.itemRepo.createQueryBuilder()
            .update(AuditItem)
            .set({
                countedQty: () => 'expected_qty',
                discrepancy: 0,
                isCounted: true,
            })
            .where('session_id = :id AND is_counted = false', { id })
            .execute();

        this.events.emitAuditStatusChanged({
            sessionId: id,
            status: session.status,
            branchId: session.branchId,
        });

        await this.activityLog.log({
            action: 'AUDIT_UPDATE',
            entityType: 'audit_session',
            entityId: id,
            description: `مطابقة القطع المتبقية بالكميات المتوقعة في الجلسة: ${session.name}`,
            userId,
            branchId: session.branchId,
        });

        return this.findOne(id);
    }
}
