import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';
import { Product, ProductVariant, Category, PriceHistory, Inventory, User } from '../../entities';
import { ProductImage } from '../../entities/product-image.entity';
import { EventsGateway } from '../events/events.gateway';
import { ActivityLogService } from '../activity-log/activity-log.service';

// Round UP to nearest 5 LYD (Libya pricing convention)
const roundUp5 = (price: number): number => Math.ceil(price / 5) * 5;

@Injectable()
export class ProductsService {
    constructor(
        @InjectRepository(Product) private productRepo: Repository<Product>,
        @InjectRepository(ProductVariant) private variantRepo: Repository<ProductVariant>,
        @InjectRepository(Category) private categoryRepo: Repository<Category>,
        @InjectRepository(PriceHistory) private priceHistoryRepo: Repository<PriceHistory>,
        @InjectRepository(Inventory) private invRepo: Repository<Inventory>,
        @InjectRepository(ProductImage) private imageRepo: Repository<ProductImage>,
        private dataSource: DataSource,
        private events: EventsGateway,
        private activityLog: ActivityLogService,
    ) { }

    // ── Categories ──
    findAllCategories() { return this.categoryRepo.find(); }
    createCategory(data: Partial<Category>) { return this.categoryRepo.save(this.categoryRepo.create(data)); }

    // ── Products ──
    findAll(query?: { categoryId?: string; brand?: string; search?: string }) {
        const qb = this.productRepo.createQueryBuilder('p')
            .leftJoinAndSelect('p.variants', 'v')
            .leftJoinAndSelect('p.category', 'c')
            .leftJoinAndSelect('p.images', 'img')
            .where('p.isActive = true');
        if (query?.categoryId) qb.andWhere('p.categoryId = :cid', { cid: query.categoryId });
        if (query?.brand) qb.andWhere('p.brand ILIKE :brand', { brand: `%${query.brand}%` });
        if (query?.search) qb.andWhere('(p.name ILIKE :s OR p.brand ILIKE :s)', { s: `%${query.search}%` });
        return qb.orderBy('p.createdAt', 'DESC').addOrderBy('img.sortOrder', 'ASC').getMany();
    }

    async findOne(id: string) {
        const product = await this.productRepo.findOne({
            where: { id },
            relations: ['variants', 'category', 'images'],
        });
        if (!product) throw new NotFoundException('Product not found');
        return product;
    }

    async findBySku(sku: string) {
        const variant = await this.variantRepo.findOne({
            where: { sku },
            relations: ['product', 'product.category', 'product.images'],
        });
        if (!variant) throw new NotFoundException('Product variant not found');
        return variant;
    }

    // ── Generate next sequential numeric SKU ──
    async getNextSkus(count: number = 1): Promise<string[]> {
        // Find the highest numeric SKU currently in the database
        const result = await this.variantRepo.createQueryBuilder('v')
            .select('v.sku', 'sku')
            .where("v.sku ~ '^[0-9]+$'")
            .orderBy('CAST(v.sku AS INTEGER)', 'DESC')
            .limit(1)
            .getRawOne();

        let nextNum = 1001; // Default start
        if (result?.sku) {
            nextNum = parseInt(result.sku, 10) + 1;
        }

        const skus: string[] = [];
        for (let i = 0; i < count; i++) {
            skus.push(String(nextNum + i));
        }
        return skus;
    }

    async create(data: {
        name: string; nameAr?: string; brand?: string; supplierCode?: string; categoryId?: string; imageUrl?: string;
        variants?: Partial<ProductVariant>[];
        initialStock?: { branchId: string; quantities?: Record<string, number> };
    }, userId?: string) {
        const product = this.productRepo.create({
            name: data.name, nameAr: data.nameAr, brand: data.brand, supplierCode: data.supplierCode,
            categoryId: data.categoryId, imageUrl: data.imageUrl,
        });
        const saved = await this.productRepo.save(product);

        if (data.variants?.length) {
            // Check for duplicate sizes/colors within the incoming variants
            const seenCombos = new Set<string>();
            const uniqueVariants: Partial<ProductVariant>[] = [];
            for (const v of data.variants) {
                const comboKey = `${(v.size || '').trim().toLowerCase()}__${(v.color || '').trim().toLowerCase()}`;
                if (!seenCombos.has(comboKey)) {
                    seenCombos.add(comboKey);
                    uniqueVariants.push(v);
                } else {
                    console.log(`Skipping duplicate incoming variant size=${v.size} color=${v.color}`);
                }
            }

            // Pre-generate numeric SKUs for variants that need them (not numeric or empty)
            const needSkuCount = uniqueVariants.filter(v => !v.sku || !v.sku.trim() || !/^[0-9]+$/.test(v.sku.trim())).length;
            const autoSkus = needSkuCount > 0 ? await this.getNextSkus(needSkuCount) : [];
            let autoSkuIdx = 0;

            for (const v of uniqueVariants) {
                const cp = Number(v.costPrice || 0);
                const sp = roundUp5(Number(v.salePrice || 0));
                const margin = sp && cp ? ((sp - cp) / sp) * 100 : null;

                // Auto-assign numeric SKU if not provided or if not purely numeric
                let sku = (v.sku && v.sku.trim()) ? v.sku.trim() : '';
                if (!sku || !/^[0-9]+$/.test(sku)) {
                    sku = autoSkus[autoSkuIdx++];
                }

                const variant = await this.variantRepo.save(this.variantRepo.create({
                    ...v,
                    sku,
                    productId: saved.id,
                    salePrice: sp as any, // Always use rounded value
                    profitMargin: margin != null ? Math.round(margin * 100) / 100 : undefined,
                    // Preserve purchase data
                    purchaseUsdRate: v.purchaseUsdRate ? Number(v.purchaseUsdRate) : undefined,
                    costLydAtPurchase: v.costLydAtPurchase ? Number(v.costLydAtPurchase) : (cp || undefined),
                    purchaseDate: v.purchaseDate || undefined,
                }));

                // Create inventory batch with purchase cost data for this variant
                if (data.initialStock?.branchId) {
                    const qty = data.initialStock.quantities?.[variant.id] ||
                        data.initialStock.quantities?.[v.sku as string] || 0;
                    await this.invRepo.save(this.invRepo.create({
                        variantId: variant.id,
                        branchId: data.initialStock.branchId,
                        quantity: qty,
                        // Propagate purchase cost to inventory batch
                        costUsd: v.costUsd ? Number(v.costUsd) : undefined,
                        purchaseUsdRate: v.purchaseUsdRate ? Number(v.purchaseUsdRate) : undefined,
                        costLydAtPurchase: v.costLydAtPurchase ? Number(v.costLydAtPurchase) : (cp || undefined),
                        purchaseDate: v.purchaseDate || new Date().toISOString().slice(0, 10),
                    }));
                }
            }
        }
        const result = await this.findOne(saved.id);
        this.events.emitProductChanged({ productId: saved.id, action: 'created' });
        this.activityLog.log({
            action: 'PRODUCT_CREATE',
            entityType: 'product',
            entityId: saved.id,
            description: `إنشاء منتج: ${data.name} — ${data.variants?.length || 0} متغير`,
            details: { name: data.name, brand: data.brand, variants: data.variants?.length },
            userId,
        }).catch(e => console.error('Activity log failed:', e.message));
        return result;
    }

    async update(id: string, data: Partial<Product>, userId?: string) {
        await this.findOne(id);
        await this.productRepo.update(id, data);
        const result = await this.findOne(id);
        this.events.emitProductChanged({ productId: id, action: 'updated' });
        this.activityLog.log({
            action: 'PRODUCT_EDIT',
            entityType: 'product',
            entityId: id,
            description: `تعديل منتج: ${result.name}`,
            details: { changes: data },
            userId,
        }).catch(e => console.error('Activity log failed:', e.message));
        return result;
    }

    // ── Variants ──
    async addVariant(productId: string, data: Partial<ProductVariant>) {
        await this.findOne(productId);

        // Normalize size and color
        const sizeNormalized = data.size ? data.size.trim().toLowerCase() : '';
        const colorNormalized = data.color ? data.color.trim().toLowerCase() : '';

        // Prevent duplicate variants (same size and color)
        const existing = await this.variantRepo.findOne({
            where: {
                productId,
                size: sizeNormalized || IsNull(),
                color: colorNormalized || IsNull(),
                isActive: true,
            }
        });
        if (existing) {
            throw new BadRequestException(`Variant with size "${data.size || ''}" and color "${data.color || ''}" already exists for this product`);
        }

        // Auto-generate numeric SKU if not provided or not numeric (e.g. contains '-NEW')
        let sku = data.sku ? data.sku.trim() : '';
        if (!sku || sku.includes('-NEW') || !/^[0-9]+$/.test(sku)) {
            const autoSkus = await this.getNextSkus(1);
            sku = autoSkus[0];
        }

        const margin = data.salePrice && data.costPrice
            ? ((Number(data.salePrice) - Number(data.costPrice)) / Number(data.salePrice)) * 100
            : null;
        
        const result = await this.variantRepo.save(this.variantRepo.create({
            ...data,
            sku,
            productId,
            profitMargin: margin ?? undefined,
        }));
        this.events.emitProductChanged({ productId, action: 'updated' });
        return result;
    }

    async updateVariant(variantId: string, data: Partial<ProductVariant>, changedBy: string, reason?: string) {
        const variant = await this.variantRepo.findOne({ where: { id: variantId } });
        if (!variant) throw new NotFoundException('Variant not found');

        // Check if size or color changes would create a duplicate
        if (data.size !== undefined || data.color !== undefined) {
            const newSize = data.size !== undefined ? data.size.trim().toLowerCase() : (variant.size ? variant.size.toLowerCase() : '');
            const newColor = data.color !== undefined ? data.color.trim().toLowerCase() : (variant.color ? variant.color.toLowerCase() : '');
            
            const existing = await this.variantRepo.findOne({
                where: {
                    productId: variant.productId,
                    size: newSize || IsNull(),
                    color: newColor || IsNull(),
                    isActive: true,
                }
            });
            if (existing && existing.id !== variantId) {
                throw new BadRequestException(`Another variant with size "${data.size || variant.size}" and color "${data.color || variant.color}" already exists`);
            }
        }

        // Log price change if price is being updated
        const priceChanged = (data.salePrice && roundUp5(Number(data.salePrice)) !== Number(variant.salePrice))
            || (data.costPrice && Number(data.costPrice) !== Number(variant.costPrice));

        // Always round sale price to nearest 5
        if (data.salePrice) {
            data.salePrice = roundUp5(Number(data.salePrice)) as any;
        }

        if (priceChanged) {
            await this.priceHistoryRepo.save(this.priceHistoryRepo.create({
                variantId,
                oldCostPrice: variant.costPrice,
                newCostPrice: data.costPrice ? Number(data.costPrice) : variant.costPrice,
                oldSalePrice: variant.salePrice,
                newSalePrice: data.salePrice ? Number(data.salePrice) : variant.salePrice,
                changedBy,
                reason,
            }));
        }

        if (data.salePrice || data.costPrice) {
            const sp = Number(data.salePrice ?? variant.salePrice);
            const cp = Number(data.costPrice ?? variant.costPrice);
            data.profitMargin = ((sp - cp) / sp) * 100;
        }

        // Never allow changing historical purchase data through price updates
        delete (data as any).purchaseUsdRate;
        delete (data as any).costLydAtPurchase;
        delete (data as any).purchaseDate;
        delete (data as any).reason; // reason is for price history, not a variant column

        await this.variantRepo.update(variantId, data);
        const result = await this.variantRepo.findOne({ where: { id: variantId }, relations: ['product'] });
        if (result?.product?.id) {
            this.events.emitProductChanged({ productId: result.product.id, action: 'updated' });
        }
        // Activity log for price/variant update
        if (priceChanged) {
            this.activityLog.log({
                action: 'PRICE_UPDATE',
                entityType: 'variant',
                entityId: variantId,
                description: `تحديث سعر ${result?.product?.name || ''} (${variant.size || variant.color || 'default'}): ${variant.salePrice} → ${data.salePrice || variant.salePrice}`,
                details: {
                    productName: result?.product?.name,
                    sku: variant.sku,
                    oldSalePrice: variant.salePrice,
                    newSalePrice: data.salePrice || variant.salePrice,
                    reason,
                },
                userId: changedBy,
            }).catch(e => console.error('Activity log failed:', e.message));
        }
        return result;
    }

    // ── Bulk Price Update ──
    async bulkPriceUpdate(
        userId: string,
        opts: {
            percentChange?: number;    // e.g. -20 = 20% discount
            fixedSalePrice?: number;   // set exact price in LYD
            resetDiscount?: boolean;   // restore to max price in product
            categoryId?: string;
            brand?: string;
            productIds?: string[];     // restrict to specific products
            reason?: string;
        },
    ) {
        const qb = this.variantRepo.createQueryBuilder('v')
            .leftJoinAndSelect('v.product', 'p');
        if (opts.categoryId) qb.andWhere('p.categoryId = :cid', { cid: opts.categoryId });
        if (opts.brand) qb.andWhere('p.brand ILIKE :b', { b: `%${opts.brand}%` });
        if (opts.productIds?.length) qb.andWhere('p.id IN (:...pids)', { pids: opts.productIds });

        const variants = await qb.getMany();
        let updated = 0;

        // If resetDiscount: find max salePrice per product and restore all variants to it
        const productMaxPriceMap = new Map<string, number>();
        if (opts.resetDiscount) {
            for (const v of variants) {
                const pid = (v as any).product?.id || v.productId;
                const cur = productMaxPriceMap.get(pid) || 0;
                if (Number(v.salePrice) > cur) productMaxPriceMap.set(pid, Number(v.salePrice));
            }
        }

        for (const v of variants) {
            const oldSalePrice = Number(v.salePrice);
            let newSalePrice: number;

            if (opts.fixedSalePrice && opts.fixedSalePrice > 0) {
                newSalePrice = roundUp5(opts.fixedSalePrice);
            } else if (opts.resetDiscount) {
                const pid = (v as any).product?.id || v.productId;
                newSalePrice = productMaxPriceMap.get(pid) || oldSalePrice;
            } else if (opts.percentChange !== undefined) {
                const multiplier = 1 + (opts.percentChange / 100);
                newSalePrice = roundUp5(oldSalePrice * multiplier);
            } else {
                continue;
            }

            if (newSalePrice === oldSalePrice) continue;

            await this.priceHistoryRepo.save(this.priceHistoryRepo.create({
                variantId: v.id,
                oldCostPrice: v.costPrice,
                newCostPrice: v.costPrice,
                oldSalePrice,
                newSalePrice,
                changedBy: userId,
                reason: opts.reason ||
                    (opts.fixedSalePrice ? `Set fixed price ${newSalePrice} LYD` :
                    opts.resetDiscount ? 'Reset discount (restore max price)' :
                    `Bulk ${(opts.percentChange || 0) > 0 ? '+' : ''}${opts.percentChange}% adjustment`),
            }));

            const cp = Number(v.costPrice);
            const margin = newSalePrice > 0 ? ((newSalePrice - cp) / newSalePrice) * 100 : 0;
            await this.variantRepo.update(v.id, {
                salePrice: newSalePrice,
                profitMargin: Math.round(margin * 100) / 100,
            });
            updated++;
        }

        return { updated, opts };
    }

    // ── Price History ──
    getPriceHistory(variantId?: string) {
        const qb = this.priceHistoryRepo.createQueryBuilder('ph')
            .leftJoinAndSelect('ph.variant', 'v')
            .leftJoinAndSelect('v.product', 'p')
            .leftJoinAndSelect('ph.changedByUser', 'u');
        if (variantId) qb.where('ph.variantId = :vid', { vid: variantId });
        return qb.orderBy('ph.changedAt', 'DESC').limit(100).getMany();
    }

    // ── Ensure inventory rows exist ──
    async ensureInventoryRows(variantIds: string[], branchId: string) {
        for (const variantId of variantIds) {
            const existing = await this.invRepo.findOne({ where: { variantId, branchId } });
            if (!existing) {
                await this.invRepo.save(this.invRepo.create({ variantId, branchId, quantity: 0 }));
            }
        }
    }

    // ── Product Images ──
    async addImage(productId: string, imageUrl: string, isPrimary = false) {
        await this.findOne(productId);
        const maxOrder = await this.imageRepo.createQueryBuilder('img')
            .where('img.productId = :pid', { pid: productId })
            .select('MAX(img.sortOrder)', 'maxSort')
            .getRawOne();
        const sortOrder = (maxOrder?.maxSort ?? -1) + 1;

        // If isPrimary, unset other primaries
        if (isPrimary) {
            await this.imageRepo.update({ productId }, { isPrimary: false });
            // Also update product.imageUrl for backward compat
            await this.productRepo.update(productId, { imageUrl });
        }

        // If this is the first image, make it primary automatically
        const count = await this.imageRepo.count({ where: { productId } });
        if (count === 0) {
            isPrimary = true;
            await this.productRepo.update(productId, { imageUrl });
        }

        const img = await this.imageRepo.save(this.imageRepo.create({
            productId, imageUrl, sortOrder, isPrimary,
        }));
        this.events.emitProductChanged({ productId, action: 'updated' });
        return img;
    }

    async removeImage(imageId: string) {
        const img = await this.imageRepo.findOne({ where: { id: imageId } });
        if (!img) throw new NotFoundException('Image not found');
        await this.imageRepo.remove(img);

        // If removed image was primary, promote next image
        if (img.isPrimary) {
            const next = await this.imageRepo.findOne({
                where: { productId: img.productId },
                order: { sortOrder: 'ASC' },
            });
            if (next) {
                await this.imageRepo.update(next.id, { isPrimary: true });
                await this.productRepo.update(img.productId, { imageUrl: next.imageUrl });
            } else {
                await this.productRepo.update(img.productId, { imageUrl: null as any });
            }
        }
        this.events.emitProductChanged({ productId: img.productId, action: 'updated' });
        return { deleted: true };
    }

    async getImages(productId: string) {
        return this.imageRepo.find({
            where: { productId },
            order: { sortOrder: 'ASC' },
        });
    }

    async deleteProduct(productId: string, userId?: string) {
        const product = await this.productRepo.findOne({
            where: { id: productId },
            relations: ['variants', 'images'],
        });
        if (!product) throw new NotFoundException('Product not found');

        // Delete in order: images → inventory → variants → product
        await this.imageRepo.delete({ productId });
        for (const v of product.variants || []) {
            await this.invRepo.delete({ variantId: v.id });
        }
        await this.variantRepo.delete({ productId });
        await this.productRepo.remove(product);

        this.activityLog.log({
            action: 'PRODUCT_DELETE',
            entityType: 'product',
            entityId: productId,
            description: `حذف منتج: ${product.name}`,
            details: { name: product.name },
            userId,
        }).catch(e => console.error('Activity log failed:', e.message));

        return { deleted: true, id: productId };
    }

    async deleteVariant(variantId: string) {
        const variant = await this.variantRepo.findOne({ where: { id: variantId } });
        if (!variant) throw new NotFoundException('Variant not found');
        await this.invRepo.delete({ variantId });
        await this.variantRepo.remove(variant);
        return { deleted: true, id: variantId };
    }
}
