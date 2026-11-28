'use client';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuthStore } from '../../lib/store';
import { productsApi, categoriesApi, settingsApi, branchesApi, inventoryApi } from '../../lib/api';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';
// Simple search — no complex component needed

const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000` : 'http://localhost:4000');

type GeneratorMode = 'pick' | 'matrix' | 'range' | 'paste';

// ─── Size Presets ───
const SIZE_PRESETS = {
    clothing: { label: '👕 Clothing', sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'] },
    jeans: {
        label: '👖 Jeans', sizes: [
            '28/30', '28/32', '28/34',
            '30/30', '30/32', '30/34', '30/36',
            '32/30', '32/32', '32/34', '32/36', '32/38',
            '34/30', '34/32', '34/34', '34/36', '34/38',
            '36/32', '36/34', '36/36', '36/38',
            '38/32', '38/34', '38/36', '38/38',
            '40/34', '40/36', '40/38',
            '42/34', '42/36', '42/38',
        ]
    },
    shoes: { label: '👟 Shoes', sizes: ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'] },
    polo: { label: '👔 Polo Shirts', sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL'] },
};
type SizePresetKey = keyof typeof SIZE_PRESETS;

// Map category names to size presets
const CATEGORY_PRESET_MAP: Record<string, SizePresetKey> = {
    'shoes': 'shoes',
    'jeans': 'jeans',
    'polo shirts': 'polo',
    'polo': 'polo',
    't-shirts': 'clothing',
    'jackets': 'clothing',
    'clothing': 'clothing',
    'hoodies': 'clothing',
    'sweaters': 'clothing',
};

// ─── Color Presets ───
const COLOR_PRESETS = [
    { name: 'Black', nameAr: 'أسود', hex: '#222222' },
    { name: 'White', nameAr: 'أبيض', hex: '#F5F5F5' },
    { name: 'Grey', nameAr: 'رمادي', hex: '#9E9E9E' },
    { name: 'Navy', nameAr: 'كحلي', hex: '#1B2A4A' },
    { name: 'Blue', nameAr: 'أزرق', hex: '#2196F3' },
    { name: 'Red', nameAr: 'أحمر', hex: '#E53935' },
    { name: 'Green', nameAr: 'أخضر', hex: '#43A047' },
    { name: 'Beige', nameAr: 'بيج', hex: '#D4C5A9' },
    { name: 'Brown', nameAr: 'بني', hex: '#795548' },
    { name: 'Olive', nameAr: 'زيتوني', hex: '#6B8E23' },
    { name: 'Burgundy', nameAr: 'خمري', hex: '#800020' },
    { name: 'Pink', nameAr: 'وردي', hex: '#E91E8C' },
    { name: 'Yellow', nameAr: 'أصفر', hex: '#FDD835' },
    { name: 'Orange', nameAr: 'برتقالي', hex: '#FF9800' },
    { name: 'Purple', nameAr: 'بنفسجي', hex: '#7B1FA2' },
    { name: 'Camel', nameAr: 'جملي', hex: '#C19A6B' },
];

interface VariantRow {
    sku: string;
    size: string;
    color: string;
    costUsd: string;
    sellUsd: string;
    costPrice: string;
    salePrice: string;
    marginOverride: string;
    quantity: string;
}

// Round UP to nearest 5 LYD for sale price (Libya requirement)
const roundUp5 = (price: number): number => Math.ceil(price / 5) * 5;

export default function ProductsPage() {
    const { token } = useAuthStore();
    const toast = useToast();
    const { t } = useTranslation();
    const [products, setProducts] = useState<any[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [inventory, setInventory] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [brandFilter, setBrandFilter] = useState('');
    const [stockFilter, setStockFilter] = useState<'all' | 'inStock' | 'lowStock' | 'outOfStock'>('all');
    const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
    const [showCreate, setShowCreate] = useState(false);
    const [newProduct, setNewProduct] = useState({ name: '', nameAr: '', brand: '', categoryId: '', supplierCode: '' });
    const [variants, setVariants] = useState<VariantRow[]>([]);
    const [creating, setCreating] = useState(false);
    const [wizardStep, setWizardStep] = useState(1); // 1=Info, 2=Variants, 3=Pricing

    // Edit product state
    const [editProduct, setEditProduct] = useState<any>(null);
    const [editForm, setEditForm] = useState({ name: '', nameAr: '', brand: '', categoryId: '' });
    const [editImageFiles, setEditImageFiles] = useState<File[]>([]);
    const [editImagePreviews, setEditImagePreviews] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);

    // Image upload state (create form — multi-image)
    const [imageFiles, setImageFiles] = useState<File[]>([]);
    const [imagePreviews, setImagePreviews] = useState<string[]>([]);
    const [dragActive, setDragActive] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const editFileInputRef = useRef<HTMLInputElement>(null);
    const [previewModal, setPreviewModal] = useState<string | null>(null);
    // Carousel index per product card
    const [cardImageIndex, setCardImageIndex] = useState<Record<string, number>>({});

    // ── Bulk Discount State ──
    const [showBulkDiscount, setShowBulkDiscount] = useState(false);
    const [bulkSelectMode, setBulkSelectMode] = useState(false);
    const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
    const [bulkDiscountType, setBulkDiscountType] = useState<'percent' | 'fixed' | 'reset'>('percent');
    const [bulkDiscountValue, setBulkDiscountValue] = useState('');
    const [bulkDiscountScope, setBulkDiscountScope] = useState<'all' | 'category' | 'selected'>('all');
    const [bulkDiscountReason, setBulkDiscountReason] = useState('');
    const [bulkDiscountLoading, setBulkDiscountLoading] = useState(false);

    const toggleSelectProduct = (id: string) => {
        setSelectedProductIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };
    const selectAllVisible = () => setSelectedProductIds(new Set(filteredProducts.map((p: any) => p.id)));
    const clearSelection = () => { setSelectedProductIds(new Set()); setBulkSelectMode(false); };

    const applyBulkDiscount = async () => {
        if (!token) return;
        if (bulkDiscountType !== 'reset' && !bulkDiscountValue) {
            toast.error('أدخل القيمة أولاً');
            return;
        }
        const val = Number(bulkDiscountValue);
        if (bulkDiscountType === 'percent' && (val <= -100 || val > 100)) {
            toast.error('النسبة يجب أن تكون بين -100 و 100');
            return;
        }
        setBulkDiscountLoading(true);
        try {
            const payload: any = { reason: bulkDiscountReason || undefined };
            if (bulkDiscountType === 'percent') payload.percentChange = val;
            else if (bulkDiscountType === 'fixed') payload.fixedSalePrice = val;
            else payload.resetDiscount = true;

            if (bulkDiscountScope === 'category' && categoryFilter) payload.categoryId = categoryFilter;
            if (bulkDiscountScope === 'selected') payload.productIds = Array.from(selectedProductIds);

            const result = await productsApi.bulkPriceUpdate(token, payload);
            toast.success(`✅ تم تحديث ${result.updated} variant بنجاح`);
            setShowBulkDiscount(false);
            setBulkDiscountValue('');
            setBulkSelectMode(false);
            setSelectedProductIds(new Set());
            loadData();
        } catch (e: any) {
            toast.error(e.message || 'خطأ في التحديث');
        }
        setBulkDiscountLoading(false);
    };

    // Generator state
    const [genMode, setGenMode] = useState<GeneratorMode>('pick');
    const [matrixSizes, setMatrixSizes] = useState('');
    const [matrixColors, setMatrixColors] = useState('');
    const [rangeFrom, setRangeFrom] = useState('');
    const [rangeTo, setRangeTo] = useState('');
    const [rangeStep, setRangeStep] = useState('1');
    const [rangeColors, setRangeColors] = useState('');
    // Quick pick state
    const [pickPreset, setPickPreset] = useState<SizePresetKey>('clothing');
    const [pickedSizes, setPickedSizes] = useState<Set<string>>(new Set());
    const [pickColors, setPickColors] = useState('');
    const [pickedColors, setPickedColors] = useState<Set<string>>(new Set());
    const [pasteText, setPasteText] = useState('');
    const [bulkCost, setBulkCost] = useState('');
    const [bulkSale, setBulkSale] = useState('');
    const [bulkCostUsd, setBulkCostUsd] = useState('');
    const [bulkSellUsd, setBulkSellUsd] = useState('');

    // Helper: compute LYD from USD for display
    const costLydFromUsd = (costUsd: string) => {
        const n = Number(costUsd);
        if (!n || n <= 0) return '';
        return (n * (Number(purchaseUsdRate) || usdRate)).toFixed(2);
    };
    const saleLydFromUsd = (sellUsd: string) => {
        const n = Number(sellUsd);
        if (!n || n <= 0) return '';
        return String(roundUp5(n * sellingUsdRate));
    };

    // USD rates & margin
    const [usdRate, setUsdRate] = useState(6.30);          // purchase rate (parallelUsdRate)
    const [sellingUsdRate, setSellingUsdRate] = useState(6.30); // selling rate
    const [defaultMargin, setDefaultMargin] = useState(35);

    // Purchase data
    const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
    const [purchaseUsdRate, setPurchaseUsdRate] = useState('');

    // Initial stock
    const [branches, setBranches] = useState<any[]>([]);
    const [initialBranchId, setInitialBranchId] = useState('');

    // Validation
    const [errors, setErrors] = useState<string[]>([]);

    // Helper: get total stock for a variant across all branches from inventory data
    const getVariantStock = (variantId: string) => {
        return inventory
            .filter((i: any) => i.variantId === variantId)
            .reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0);
    };

    const loadData = async () => {
        if (!token) return;
        const query = new URLSearchParams();
        if (search) query.set('search', search);
        if (categoryFilter) query.set('categoryId', categoryFilter);
        try {
            const [p, c, s, b, inv] = await Promise.all([
                productsApi.findAll(token, query.toString()),
                categoriesApi.findAll(token),
                settingsApi.getAll(token),
                branchesApi.findAll(token),
                inventoryApi.findAll(token),
            ]);
            setProducts(p);
            setCategories(c);
            setBranches(b);
            setInventory(inv);
            const purchaseRate = Number(s.parallelUsdRate) || 6.30;
            const sellRate = Number(s.sellingUsdRate) || purchaseRate;
            setUsdRate(purchaseRate);
            setSellingUsdRate(sellRate);
            setDefaultMargin(Number(s.defaultMarginPercent) || 35);
            if (!purchaseUsdRate) setPurchaseUsdRate(String(purchaseRate));
            if (b.length > 0 && !initialBranchId) setInitialBranchId(b[0].id);
        } catch (err) { console.error(err); }
        finally { setLoading(false); }
    };

    useEffect(() => { loadData(); }, [token, categoryFilter]);

    // Search input ref for focus shortcut
    const searchInputRef = useRef<HTMLInputElement>(null);

    // Debounced server search
    useEffect(() => {
        if (!search.trim()) return;
        const t = setTimeout(() => { loadData(); }, 300);
        return () => clearTimeout(t);
    }, [search]);

    // Ctrl+K / "/" shortcut to focus search
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName))) {
                e.preventDefault();
                searchInputRef.current?.focus();
            }
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, []);

    // Derive unique brands from loaded products
    const brands = useMemo(() => {
        const set = new Set<string>();
        products.forEach((p: any) => { if (p.brand) set.add(p.brand); });
        return Array.from(set).sort();
    }, [products]);

    // Client-side instant filter (search + category + brand + stock)
    const filteredProducts = useMemo(() => {
        return products.filter((p: any) => {
            // Text search
            if (search.trim()) {
                const q = search.toLowerCase().trim();
                const name = (p.name || '').toLowerCase();
                const nameAr = (p.nameAr || '').toLowerCase();
                const brand = (p.brand || '').toLowerCase();
                const cat = (p.category?.name || '').toLowerCase();
                const skus = (p.variants || []).map((v: any) => (v.sku || '').toLowerCase()).join(' ');
                const sizes = (p.variants || []).map((v: any) => (v.size || '').toLowerCase()).join(' ');
                if (!(name.includes(q) || nameAr.includes(q) || brand.includes(q) || cat.includes(q) || skus.includes(q) || sizes.includes(q))) return false;
            }
            // Brand filter
            if (brandFilter && p.brand !== brandFilter) return false;
            // Stock filter
            const vs = p.variants || [];
            const totalQty = vs.reduce((s: number, v: any) => s + getVariantStock(v.id), 0);
            if (stockFilter !== 'all' && stockFilter !== 'outOfStock') {
                const hasLow = vs.some((v: any) => {
                    const qty = Number(v.quantity) || 0;
                    const thresh = Number(v.lowStockThreshold) || 5;
                    return qty > 0 && qty <= thresh;
                });
                if (stockFilter === 'inStock' && totalQty <= 0) return false;
                if (stockFilter === 'lowStock' && !hasLow) return false;
            }
            if (stockFilter === 'outOfStock' && totalQty > 0) return false;
            return true;
        });
    }, [products, search, brandFilter, stockFilter]);

    // Image helpers
    const imgSrc = (imageUrl?: string) => {
        if (!imageUrl) return '';
        if (imageUrl.startsWith('http')) return imageUrl;
        return `${API_URL}${imageUrl}`;
    };

    const handleImageSelect = (file: File) => {
        const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!validTypes.includes(file.type)) { toast.warning('Only JPG, PNG, WEBP images allowed'); return; }
        if (file.size > 50 * 1024 * 1024) { toast.warning('Max file size is 50MB'); return; }
        setImageFiles(prev => [...prev, file]);
        const reader = new FileReader();
        reader.onload = (e) => setImagePreviews(prev => [...prev, e.target?.result as string]);
        reader.readAsDataURL(file);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault(); setDragActive(false);
        if (e.dataTransfer.files?.[0]) handleImageSelect(e.dataTransfer.files[0]);
    };

    const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setDragActive(true); };
    const handleDragLeave = () => setDragActive(false);

    // ─── GENERATORS ───
    const parseSeparated = (s: string): string[] =>
        s.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);

    // Compute LYD prices from USD
    // costLyd = costUsd × purchaseUsdRate (immutable historical cost)
    // saleLyd = sellUsd × sellingUsdRate (or fallback: margin-based from costUsd)
    const calcFromUsd = (costUsdStr: string, sellUsdStr?: string, marginStr?: string) => {
        const costUsd = Number(costUsdStr);
        const sellUsdVal = Number(sellUsdStr);
        const rateToUse = Number(purchaseUsdRate) || usdRate;

        const costLyd = costUsd > 0 ? Math.round(costUsd * rateToUse * 100) / 100 : 0;

        let saleLyd = 0;
        if (sellUsdVal > 0) {
            // Primary: sellUsd × sellingUsdRate
            saleLyd = roundUp5(sellUsdVal * sellingUsdRate);
        } else if (costUsd > 0) {
            // Fallback: margin-based from costUsd
            const margin = Number(marginStr) || defaultMargin;
            saleLyd = roundUp5(costLyd / (1 - margin / 100));
        }

        return {
            costPrice: costLyd > 0 ? String(costLyd) : '',
            salePrice: saleLyd > 0 ? String(saleLyd) : '',
        };
    };

    const makeRow = (size: string, color: string): VariantRow => {
        const calc = calcFromUsd(bulkCostUsd, bulkSellUsd);
        return {
            sku: '', size, color,
            costUsd: bulkCostUsd, sellUsd: bulkSellUsd,
            costPrice: calc.costPrice || bulkCost,
            salePrice: calc.salePrice || bulkSale,
            marginOverride: '',
            quantity: '1',
        };
    };

    const generateMatrix = () => {
        const sizes = parseSeparated(matrixSizes);
        const typedColors = parseSeparated(matrixColors);
        const allColors = [...Array.from(pickedColors), ...typedColors.filter(c => !pickedColors.has(c))];
        if (sizes.length === 0) { toast.warning('Enter at least one size'); return; }
        const rows: VariantRow[] = [];
        if (allColors.length === 0) {
            for (const size of sizes) rows.push(makeRow(size, ''));
        } else {
            for (const size of sizes) for (const color of allColors)
                rows.push(makeRow(size, color));
        }
        setVariants(prev => [...prev, ...rows]);
        setPickedColors(new Set());
        setMatrixColors('');
    };

    const generateRange = () => {
        const from = Number(rangeFrom), to = Number(rangeTo), step = Number(rangeStep) || 1;
        if (isNaN(from) || isNaN(to) || from > to) { toast.warning('Invalid range'); return; }
        const typedColors = parseSeparated(rangeColors);
        const allColors = [...Array.from(pickedColors), ...typedColors.filter(c => !pickedColors.has(c))];
        const rows: VariantRow[] = [];
        for (let s = from; s <= to; s += step) {
            const size = String(s);
            if (allColors.length === 0) rows.push(makeRow(size, ''));
            else for (const color of allColors) rows.push(makeRow(size, color));
        }
        setVariants(prev => [...prev, ...rows]);
        setPickedColors(new Set());
        setRangeColors('');
    };

    const generatePaste = () => {
        const lines = pasteText.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) { toast.warning('Paste at least one line'); return; }
        const rows: VariantRow[] = [];
        for (const line of lines) {
            const parts = line.split(/[\t,]+/).map(p => p.trim());
            rows.push(makeRow(parts[0] || '', parts[1] || ''));
        }
        setVariants(prev => [...prev, ...rows]);
    };

    // Quick pick: toggle a size on/off
    const togglePickSize = (size: string) => {
        setPickedSizes(prev => {
            const next = new Set(prev);
            if (next.has(size)) next.delete(size); else next.add(size);
            return next;
        });
    };

    // Quick pick: toggle a color on/off
    const togglePickColor = (color: string) => {
        setPickedColors(prev => {
            const next = new Set(prev);
            if (next.has(color)) next.delete(color); else next.add(color);
            return next;
        });
    };

    // Quick pick: select all sizes in current preset
    const pickAll = () => {
        setPickedSizes(new Set(SIZE_PRESETS[pickPreset].sizes));
    };

    // Quick pick: clear all sizes
    const pickNone = () => setPickedSizes(new Set());

    // Quick pick: select all colors
    const pickAllColors = () => {
        setPickedColors(new Set(COLOR_PRESETS.map(c => c.name)));
    };

    // Quick pick: clear all colors
    const pickNoColors = () => setPickedColors(new Set());

    // Quick pick: generate variants from selected sizes + colors
    const generateFromPick = () => {
        if (pickedSizes.size === 0) { toast.warning('Select at least one size'); return; }
        // Combine picked colors with any typed colors
        const typedColors = parseSeparated(pickColors);
        const allColors = [...Array.from(pickedColors), ...typedColors.filter(c => !pickedColors.has(c))];
        const sizes = SIZE_PRESETS[pickPreset].sizes.filter(s => pickedSizes.has(s)); // maintain order
        const rows: VariantRow[] = [];
        for (const size of sizes) {
            if (allColors.length === 0) rows.push(makeRow(size, ''));
            else for (const color of allColors) rows.push(makeRow(size, color));
        }
        setVariants(prev => [...prev, ...rows]);
        setPickedSizes(new Set()); // clear after generating
        setPickedColors(new Set());
        setPickColors('');
    };

    const autoGenerateSkus = async () => {
        if (!token || variants.length === 0) return;
        try {
            const { skus } = await productsApi.getNextSkus(token, variants.length);
            setVariants(prev => prev.map((v, idx) => ({
                ...v,
                sku: skus[idx] || String(parseInt(skus[skus.length - 1], 10) + idx - skus.length + 1),
            })));
            toast.success('SKUs generated');
        } catch (err) {
            toast.error('Failed to generate SKUs');
        }
    };

    const applyCostToAll = () => { if (bulkCost) setVariants(prev => prev.map(v => ({ ...v, costPrice: bulkCost }))); };
    const applySaleToAll = () => {
        if (!bulkSale) return;
        const rounded = String(roundUp5(Number(bulkSale)));
        setVariants(prev => prev.map(v => ({ ...v, salePrice: rounded })));
    };
    const applyCostUsdToAll = () => {
        if (!bulkCostUsd && !bulkSellUsd) return;
        setVariants(prev => prev.map(v => {
            const newCostUsd = bulkCostUsd || v.costUsd;
            const newSellUsd = bulkSellUsd || v.sellUsd;
            const calc = calcFromUsd(newCostUsd, newSellUsd, v.marginOverride);
            return { ...v, costUsd: newCostUsd, sellUsd: newSellUsd, costPrice: calc.costPrice || v.costPrice, salePrice: calc.salePrice || v.salePrice };
        }));
    };
    const removeVariant = (idx: number) => setVariants(prev => prev.filter((_, i) => i !== idx));
    const updateVariant = (idx: number, field: keyof VariantRow, value: string) => {
        setVariants(prev => prev.map((v, i) => {
            if (i !== idx) return v;
            const updated = { ...v, [field]: value };
            // Auto-calc when costUsd, sellUsd, or marginOverride changes
            if (field === 'costUsd' || field === 'sellUsd' || field === 'marginOverride') {
                const cUsd = field === 'costUsd' ? value : v.costUsd;
                const sUsd = field === 'sellUsd' ? value : v.sellUsd;
                const mOvr = field === 'marginOverride' ? value : v.marginOverride;
                const calc = calcFromUsd(cUsd, sUsd, mOvr);
                if (calc.costPrice) updated.costPrice = calc.costPrice;
                if (calc.salePrice) updated.salePrice = calc.salePrice;
            }
            return updated;
        }));
    };

    // Round sale price on blur (when user manually types a value)
    const roundSalePriceOnBlur = (idx: number) => {
        setVariants(prev => prev.map((v, i) => {
            if (i !== idx) return v;
            const n = Number(v.salePrice);
            if (n > 0) return { ...v, salePrice: String(roundUp5(n)) };
            return v;
        }));
    };

    // ─── VALIDATION ───
    const validate = (): string[] => {
        const errs: string[] = [];
        if (!newProduct.name.trim()) errs.push('Product name is required');
        if (variants.length === 0) errs.push('Add at least one variant');
        const skus = new Set<string>(), combos = new Set<string>();
        variants.forEach((v, i) => {
            if (!v.sku.trim()) errs.push(`Row ${i + 1}: SKU is required`);
            else if (skus.has(v.sku.toUpperCase())) errs.push(`Duplicate SKU: ${v.sku}`);
            else skus.add(v.sku.toUpperCase());
            const combo = `${v.size.toLowerCase()}__${v.color.toLowerCase()}`;
            if (combos.has(combo)) errs.push(`Duplicate Size/Color: ${v.size} / ${v.color || '(none)'}`);
            else combos.add(combo);
            // Must have USD values OR manual LYD values
            const hasCostUsd = v.costUsd && Number(v.costUsd) > 0;
            const hasSellUsd = v.sellUsd && Number(v.sellUsd) > 0;
            const hasCostLyd = v.costPrice && !isNaN(Number(v.costPrice)) && Number(v.costPrice) > 0;
            const hasSaleLyd = v.salePrice && !isNaN(Number(v.salePrice)) && Number(v.salePrice) > 0;
            if (!hasCostUsd && !hasCostLyd) errs.push(`Row ${i + 1}: Enter Cost USD`);
            if (!hasSellUsd && !hasSaleLyd) errs.push(`Row ${i + 1}: Enter Sell USD`);
        });
        return errs;
    };

    // ─── CREATE ───
    const handleCreate = async () => {
        const errs = validate();
        if (errs.length > 0) { setErrors(errs); return; }
        setErrors([]);
        if (!token) return;
        setCreating(true);
        try {
            // Step 1: Upload first image if selected (becomes primary/imageUrl)
            let imageUrl: string | undefined;
            if (imageFiles.length > 0) {
                const uploadResult = await productsApi.uploadImage(token, imageFiles[0]);
                imageUrl = uploadResult.imageUrl;
            }

            // Step 2: Create product with variants + purchase data + initial stock
            const rateAtPurchase = Number(purchaseUsdRate) || usdRate;
            const created = await productsApi.create(token, {
                ...newProduct,
                nameAr: newProduct.name,
                supplierCode: newProduct.supplierCode || undefined,
                imageUrl,
                variants: variants.map(v => {
                    // Compute LYD from USD at submission time
                    const costUsd = v.costUsd ? Number(v.costUsd) : undefined;
                    const sellUsd = v.sellUsd ? Number(v.sellUsd) : undefined;
                    const computedCostLyd = costUsd ? Math.round(costUsd * rateAtPurchase * 100) / 100 : Number(v.costPrice) || 0;
                    const computedSaleLyd = sellUsd ? roundUp5(sellUsd * sellingUsdRate) : roundUp5(Number(v.salePrice) || 0);

                    return {
                        sku: v.sku.trim(), size: v.size.trim(), color: v.color.trim(),
                        costUsd,
                        sellUsd,
                        costPrice: computedCostLyd,
                        salePrice: computedSaleLyd,
                        marginPercent: v.marginOverride ? Number(v.marginOverride) : undefined,
                        purchaseUsdRate: costUsd ? rateAtPurchase : undefined,
                        costLydAtPurchase: computedCostLyd,
                        purchaseDate: purchaseDate || undefined,
                    };
                }),
                initialStock: initialBranchId ? {
                    branchId: initialBranchId,
                    quantities: Object.fromEntries(
                        variants.filter(v => v.sku.trim() && Number(v.quantity) > 0)
                            .map(v => [v.sku.trim(), Number(v.quantity)])
                    ),
                } : undefined,
            });
            // Step 3: Upload additional images to product_images table
            if (created?.id && imageFiles.length > 0) {
                // First image as primary
                await productsApi.addImage(token, created.id, imageFiles[0], true);
                // Additional images
                for (let i = 1; i < imageFiles.length; i++) {
                    await productsApi.addImage(token, created.id, imageFiles[i]);
                }
            }
            setShowCreate(false);
            resetForm();
            loadData();
        } catch (err: any) { toast.error(err.message); }
        finally { setCreating(false); }
    };

    const resetForm = () => {
        setNewProduct({ name: '', nameAr: '', brand: '', categoryId: '', supplierCode: '' });
        setVariants([]);
        setMatrixSizes(''); setMatrixColors('');
        setRangeFrom(''); setRangeTo(''); setRangeStep('1'); setRangeColors('');
        setPasteText('');
        setBulkCost(''); setBulkSale(''); setBulkCostUsd(''); setBulkSellUsd('');
        setErrors([]);
        setImageFiles([]); setImagePreviews([]);
        setPurchaseDate(new Date().toISOString().slice(0, 10));
        setWizardStep(1);
    };

    // ─── EDIT PRODUCT ───
    const openEdit = (p: any) => {
        setEditProduct(p);
        setEditForm({ name: p.name || '', nameAr: p.nameAr || '', brand: p.brand || '', categoryId: p.categoryId || p.category?.id || '' });
        // Load existing images
        const existingImages = (p.images || []).map((img: any) => imgSrc(img.imageUrl));
        setEditImagePreviews(existingImages.length > 0 ? existingImages : (p.imageUrl ? [imgSrc(p.imageUrl)] : []));
        setEditImageFiles([]);
    };

    const handleEditSave = async () => {
        if (!token || !editProduct) return;
        setSaving(true);
        try {
            // Upload new images
            for (const file of editImageFiles) {
                await productsApi.addImage(token, editProduct.id, file);
            }
            // Update product fields
            await productsApi.update(token, editProduct.id, {
                ...editForm,
                nameAr: editForm.name,
            });
            // Update variant sizes (existing) and create new variants
            for (const v of editProduct.variants || []) {
                if (v._isNew) {
                    await productsApi.addVariant(token, editProduct.id, {
                        sku: v.sku, size: v.size, color: v.color,
                        costPrice: Number(v.costPrice) || 0,
                        salePrice: Number(v.salePrice) || 0,
                        originalPrice: Number(v.originalPrice) || 0,
                    });
                } else {
                    await productsApi.updateVariant(token, v.id, {
                        size: v.size,
                        costPrice: Number(v.costPrice) || 0,
                        salePrice: Number(v.salePrice) || 0,
                        originalPrice: Number(v.originalPrice) || 0,
                    });
                }
            }
            setEditProduct(null);
            loadData();
        } catch (err: any) { toast.error(err.message); }
        finally { setSaving(false); }
    };

    // Auto-select size preset when category changes
    const handleCategoryChange = (categoryId: string) => {
        setNewProduct(prev => ({ ...prev, categoryId }));
        const cat = categories.find((c: any) => c.id === categoryId);
        if (cat) {
            const preset = CATEGORY_PRESET_MAP[cat.name.toLowerCase()];
            if (preset) {
                setPickPreset(preset);
                setPickedSizes(new Set());
            }
        }
    };

    const fmt = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // ─── Shared UI Model ───
    interface ProductUIModel {
        id: string;
        name: string;
        nameAr: string;
        brand: string;
        category: string;
        imageUrl: string;
        imageUrls: string[];
        sizes: string[];
        prices: number[];
        priceDisplay: string;
        margins: string[];
        marginDisplay: string;
        marginAvg: number;
        totalQty: number;
        lowStock: boolean;
        variantCount: number;
        hasDiscount: boolean;
        maxOriginal: number;
        minCurrent: number;
        raw: any;
    }

    const productModels = useMemo((): ProductUIModel[] => {
        return filteredProducts.map((p: any) => {
            const vs = p.variants || [];
            const allPrices = vs.map((v: any) => Number(v.salePrice)).filter((n: number) => n > 0);
            const allOriginals = vs.map((v: any) => Number(v.originalPrice || v.salePrice)).filter((n: number) => n > 0);
            const uniquePrices = [...new Set(allPrices)] as number[];
            const allMargins = vs.map((v: any) => Number(v.profitMargin || 0).toFixed(1));
            const uniqueMargins = [...new Set(allMargins)] as string[];
            const sizes: string[] = vs.map((v: any) => v.size).filter(Boolean);
            const totalQty = vs.reduce((s: number, v: any) => s + getVariantStock(v.id), 0);
            const lowStock = totalQty > 0 && totalQty <= 5;
            const marginAvg = allMargins.length > 0 ? allMargins.reduce((s: number, m: string) => s + Number(m), 0) / allMargins.length : 0;

            // Price display: show min current price + max original price if different
            const minCurrent = uniquePrices.length > 0 ? Math.min(...uniquePrices) : 0;
            const maxOriginal = allOriginals.length > 0 ? Math.max(...allOriginals) : 0;
            const hasDiscount = maxOriginal > 0 && minCurrent > 0 && maxOriginal > minCurrent;

            let priceDisplay = '—';
            if (uniquePrices.length === 1) priceDisplay = `${fmt(uniquePrices[0])}`;
            else if (uniquePrices.length > 1) priceDisplay = `${fmt(minCurrent)}–${fmt(Math.max(...uniquePrices))}`;

            let marginDisplay = '—';
            if (uniqueMargins.length === 1) marginDisplay = `${uniqueMargins[0]}%`;
            else if (uniqueMargins.length > 1) marginDisplay = `${uniqueMargins[0]}–${uniqueMargins[uniqueMargins.length - 1]}%`;

            const imageUrls = (p.images || []).length > 0
                ? (p.images as any[]).map((img: any) => imgSrc(img.imageUrl))
                : (p.imageUrl ? [imgSrc(p.imageUrl)] : []);

            return {
                id: p.id,
                name: p.name || '',
                nameAr: p.nameAr || '',
                brand: p.brand || '',
                category: p.category?.name || '',
                imageUrl: imageUrls[0] || '',
                imageUrls,
                sizes,
                prices: uniquePrices,
                priceDisplay,
                margins: uniqueMargins,
                marginDisplay,
                marginAvg,
                totalQty,
                lowStock,
                variantCount: vs.length,
                hasDiscount,
                maxOriginal,
                minCurrent,
                raw: p,
            };
        });
    }, [filteredProducts, inventory]);

    // Restore viewMode from localStorage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const saved = localStorage.getItem('productsViewMode');
            if (saved === 'grid' || saved === 'table') setViewMode(saved);
        }
    }, []);

    const handleViewModeChange = (mode: 'grid' | 'table') => {
        setViewMode(mode);
        if (typeof window !== 'undefined') localStorage.setItem('productsViewMode', mode);
    };

    if (loading) return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>{t('common.loading')}</div>;

    return (
        <div>
            {/* ─── TOOLBAR (Sales-page style) ─── */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
                {/* Search Input */}
                <div className="simple-search" style={{ minWidth: 200, maxWidth: 320, flex: 1 }}>
                    <div className="simple-search__wrap">
                        <span className="simple-search__icon">🔍</span>
                        <input
                            ref={searchInputRef}
                            type="text"
                            className="simple-search__input"
                            value={search}
                            onChange={e => { setSearch(e.target.value); if (!e.target.value) loadData(); }}
                            placeholder={t('products.searchPlaceholder')}
                            autoComplete="off"
                            spellCheck={false}
                        />
                        {search && (
                            <button
                                className="simple-search__clear"
                                onClick={() => { setSearch(''); searchInputRef.current?.focus(); loadData(); }}
                                type="button"
                            >✕</button>
                        )}
                    </div>
                </div>

                {/* Stock Quick Chips */}
                <div style={{ display: 'flex', gap: 4 }}>
                    {[
                        { key: 'all' as const, label: t('products.stockAll') },
                        { key: 'inStock' as const, label: t('products.inStockBadge') },
                        { key: 'lowStock' as const, label: t('products.lowStockBadge') },
                        { key: 'outOfStock' as const, label: t('products.archiveBadge') },
                    ].map(chip => (
                        <button
                            key={chip.key}
                            className={`btn btn-secondary btn-sm ${stockFilter === chip.key ? 'filter-chip--active' : ''}`}
                            style={{ fontSize: 11, padding: '4px 10px' }}
                            onClick={() => setStockFilter(chip.key)}
                        >{chip.label}</button>
                    ))}
                </div>

                {/* Category Dropdown */}
                <select className="branch-selector" value={categoryFilter}
                    onChange={e => setCategoryFilter(e.target.value)}>
                    <option value="">{t('products.allCategories')}</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>

                {/* Brand Dropdown */}
                <select className="branch-selector" value={brandFilter}
                    onChange={e => setBrandFilter(e.target.value)}>
                    <option value="">{t('products.allBrands')}</option>
                    {brands.map(b => <option key={b} value={b}>{b}</option>)}
                </select>

                {/* Right side: count + view + add */}
                <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{filteredProducts.length} {t('products.title')}</span>
                    {/* View Switcher */}
                    <div className="view-switcher">
                        <button
                            className={`view-switcher__btn ${viewMode === 'grid' ? 'view-switcher__btn--active' : ''}`}
                            onClick={() => handleViewModeChange('grid')}
                        >▦</button>
                        <button
                            className={`view-switcher__btn ${viewMode === 'table' ? 'view-switcher__btn--active' : ''}`}
                            onClick={() => handleViewModeChange('table')}
                        >☰</button>
                    </div>
                    <button className="btn btn-primary" onClick={() => { resetForm(); setShowCreate(true); }}>{t('products.newProduct')}</button>
                    {/* Bulk Discount Button */}
                    <button
                        className="btn btn-secondary"
                        onClick={() => { setBulkDiscountScope('all'); setShowBulkDiscount(true); }}
                        style={{
                            background: 'rgba(245,158,11,0.15)',
                            border: '1px solid rgba(245,158,11,0.4)',
                            color: '#f59e0b', fontWeight: 700,
                        }}
                    >
                        ⚡ تخفيضات جماعية
                    </button>
                    {/* Select mode toggle */}
                    <button
                        className="btn btn-secondary"
                        onClick={() => { setBulkSelectMode(!bulkSelectMode); setSelectedProductIds(new Set()); }}
                        style={{
                            background: bulkSelectMode ? 'rgba(245,158,11,0.3)' : 'var(--bg-secondary)',
                            border: bulkSelectMode ? '1px solid #f59e0b' : '1px solid var(--border)',
                            color: bulkSelectMode ? '#f59e0b' : 'var(--text-muted)',
                            fontWeight: 700, fontSize: 12,
                        }}
                    >
                        {bulkSelectMode ? '✕ إلغاء التحديد' : '☑ تحديد منتجات'}
                    </button>
                </div>
            </div>

            {/* ── Bulk Select Floating Bar ── */}
            {bulkSelectMode && (
                <div style={{
                    position: 'sticky', top: 10, zIndex: 100,
                    background: 'rgba(245,158,11,0.95)', backdropFilter: 'blur(12px)',
                    borderRadius: 12, padding: '10px 16px',
                    display: 'flex', alignItems: 'center', gap: 12,
                    boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
                    marginBottom: 12, color: '#000',
                }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>
                        ✓ {selectedProductIds.size} منتج محدد
                    </span>
                    <button className="btn btn-sm" onClick={selectAllVisible}
                        style={{ background: 'rgba(0,0,0,0.15)', color: '#000', fontSize: 11, padding: '3px 10px' }}>
                        تحديد الكل ({filteredProducts.length})
                    </button>
                    <button className="btn btn-sm" onClick={() => {
                        setBulkDiscountScope('selected');
                        setShowBulkDiscount(true);
                    }}
                        style={{ background: '#000', color: '#f59e0b', fontWeight: 700, fontSize: 12, padding: '4px 14px' }}>
                        ⚡ تطبيق تخفيض على المحددين
                    </button>
                    <button className="btn btn-sm" onClick={clearSelection}
                        style={{ marginInlineStart: 'auto', background: 'rgba(0,0,0,0.2)', color: '#000', fontSize: 11 }}>
                        ✕ إلغاء التحديد
                    </button>
                </div>
            )}

            {/* ═══════════ GRID VIEW ═══════════ */}
            {viewMode === 'grid' && (
                <div className="product-grid">
                    {productModels.length === 0 && (
                        <div className="product-grid__empty">
                            <div className="product-grid__empty-icon">📦</div>
                            <div className="product-grid__empty-text">{t('products.emptyTitle')}</div>
                            <div style={{ fontSize: 13, marginTop: 6 }}>{t('products.emptySubtitle')}</div>
                        </div>
                    )}
                    {productModels.map(pm => (
                        <div key={pm.id} className="product-card"
                            style={{
                                outline: selectedProductIds.has(pm.id) ? '2px solid #f59e0b' : undefined,
                                position: 'relative',
                            }}
                            onClick={() => {
                                if (bulkSelectMode) { toggleSelectProduct(pm.id); return; }
                                openEdit(pm.raw);
                            }}
                        >
                            {/* Select checkbox (bulk mode) */}
                            {bulkSelectMode && (
                                <div style={{
                                    position: 'absolute', top: 8, right: 8, zIndex: 10,
                                    width: 22, height: 22, borderRadius: 6,
                                    background: selectedProductIds.has(pm.id) ? '#f59e0b' : 'rgba(0,0,0,0.5)',
                                    border: '2px solid #f59e0b',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: 13, color: '#000', fontWeight: 900,
                                }}>
                                    {selectedProductIds.has(pm.id) ? '✓' : ''}
                                </div>
                            )}
                            {/* Image Carousel */}
                            <div className="product-card__image">
                                {(() => {
                                    const imgs = pm.imageUrls;
                                    const idx = cardImageIndex[pm.id] || 0;
                                    const currentImg = imgs[idx] || pm.imageUrl;
                                    return (
                                        <>
                                            {currentImg ? (
                                                <img src={currentImg} alt={pm.name} loading="lazy" />
                                            ) : (
                                                <span className="product-card__image-placeholder">📦</span>
                                            )}
                                            {imgs.length > 1 && (
                                                <>
                                                    <button onClick={e => { e.stopPropagation(); setCardImageIndex(prev => ({ ...prev, [pm.id]: (idx - 1 + imgs.length) % imgs.length })); }}
                                                        style={{ position: 'absolute', left: 4, top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.5)', color: '#fff', border: 'none', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>‹</button>
                                                    <button onClick={e => { e.stopPropagation(); setCardImageIndex(prev => ({ ...prev, [pm.id]: (idx + 1) % imgs.length })); }}
                                                        style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', background: 'rgba(0,0,0,0.5)', color: '#fff', border: 'none', borderRadius: '50%', width: 24, height: 24, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>›</button>
                                                    <div style={{ position: 'absolute', bottom: 6, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 3 }}>
                                                        {imgs.map((_, di) => (
                                                            <span key={di} style={{ width: 6, height: 6, borderRadius: '50%', background: di === idx ? '#fff' : 'rgba(255,255,255,0.4)', transition: 'background 0.2s' }} />
                                                        ))}
                                                    </div>
                                                </>
                                            )}
                                            {imgs.length > 1 && (
                                                <span style={{ position: 'absolute', top: 6, right: 6, background: 'rgba(0,0,0,0.5)', color: '#fff', fontSize: 9, padding: '2px 5px', borderRadius: 4 }}>{idx + 1}/{imgs.length}</span>
                                            )}
                                        </>
                                    );
                                })()}
                                {/* Category pill */}
                                {pm.category && (
                                    <span className="product-card__category">{pm.category}</span>
                                )}
                                {/* Stock badge */}
                                {pm.lowStock ? (
                                    <span className="product-card__stock-badge product-card__stock-badge--low">⚠ {t('products.lowStockBadge')}</span>
                                ) : pm.totalQty > 0 ? (
                                    <span className="product-card__stock-badge product-card__stock-badge--ok">{pm.totalQty} {t('products.totalQty')}</span>
                                ) : (
                                    <span className="product-card__stock-badge product-card__stock-badge--none">{t('products.noStockBadge')}</span>
                                )}
                            </div>

                            {/* Body */}
                            <div className="product-card__body">
                                <div className="product-card__name">{pm.nameAr || pm.name}</div>
                                {pm.nameAr && pm.name && (
                                    <div className="product-card__name-ar">{pm.name}</div>
                                )}
                                {pm.brand && (
                                    <div className="product-card__brand">{pm.brand}</div>
                                )}

                                {/* المقاسات */}
                                {pm.sizes.length > 0 && (
                                    <div className="product-card__sizes">
                                        {pm.sizes.slice(0, 6).map((s, i) => (
                                            <span key={i} className="product-card__size-badge">{s}</span>
                                        ))}
                                        {pm.sizes.length > 6 && (
                                            <span className="product-card__size-more">+{pm.sizes.length - 6}</span>
                                        )}
                                    </div>
                                )}

                                {/* Price + Margin */}
                                <div className="product-card__price-row">
                                    {pm.hasDiscount ? (
                                        <span style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                                            <span style={{
                                                fontSize: 11, color: 'var(--text-muted)',
                                                textDecoration: 'line-through',
                                            }}>
                                                {fmt(pm.maxOriginal)}
                                            </span>
                                            <span className="product-card__price" style={{ color: '#22c55e' }}>
                                                {fmt(pm.minCurrent)} <small>{t('common.lyd')}</small>
                                            </span>
                                        </span>
                                    ) : (
                                        <span className="product-card__price">
                                            {pm.priceDisplay} <small>{t('common.lyd')}</small>
                                        </span>
                                    )}
                                    {pm.marginDisplay !== '—' && (
                                        <span className={`product-card__margin ${pm.marginAvg < 15 ? 'product-card__margin--low' : ''}`}>
                                            {pm.marginDisplay}
                                        </span>
                                    )}
                                </div>

                                {/* Variant count */}
                                <div className="product-card__variant-count">
                                    📋 {t('products.variantsCount', { count: pm.variantCount })}
                                </div>
                            </div>

                            {/* Quick Actions */}
                            <div className="product-card__actions">
                                <button className="product-card__action-btn"
                                    onClick={e => { e.stopPropagation(); openEdit(pm.raw); }}>
                                    ✏️ {t('products.editAction')}
                                </button>
                                <button className="product-card__action-btn"
                                    onClick={e => { e.stopPropagation(); window.location.href = `/inventory?search=${encodeURIComponent(pm.name)}`; }}>
                                    🏪 {t('products.inventoryAction')}
                                </button>
                                <button className="product-card__action-btn"
                                    onClick={e => { e.stopPropagation(); if (pm.imageUrl) setPreviewModal(pm.imageUrl); }}>
                                    👁 {t('products.viewAction')}
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* ═══════════ TABLE VIEW ═══════════ */}
            {viewMode === 'table' && (
                <div className="card">
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th style={{ width: 36, textAlign: 'center' }}>
                                        {/* Select-all checkbox */}
                                        <div onClick={() => {
                                            if (selectedProductIds.size === filteredProducts.length) {
                                                setSelectedProductIds(new Set());
                                            } else {
                                                selectAllVisible();
                                                setBulkSelectMode(true);
                                            }
                                        }} style={{
                                            width: 18, height: 18, borderRadius: 5, margin: 'auto',
                                            border: '2px solid #f59e0b', cursor: 'pointer',
                                            background: selectedProductIds.size > 0 ? '#f59e0b' : 'transparent',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            fontSize: 11, color: '#000', fontWeight: 900,
                                        }}>
                                            {selectedProductIds.size > 0 ? '✓' : ''}
                                        </div>
                                    </th>
                                    <th style={{ width: 52 }}></th>
                                    <th>{t('products.th.product')}</th>
                                    <th>{t('products.th.brand')}</th>
                                    <th>{t('products.th.category')}</th>
                                    <th>{t('products.th.sizes')}</th>
                                    <th>{t('products.th.price')}</th>
                                    <th>{t('products.th.margin')}</th>
                                    <th style={{ width: 60 }}></th>
                                </tr>
                            </thead>
                            <tbody>
                                {productModels.map(pm => {
                                    const isSelected = selectedProductIds.has(pm.id);
                                    return (
                                    <tr key={pm.id}
                                        style={{
                                            cursor: 'pointer',
                                            background: isSelected ? 'rgba(245,158,11,0.08)' : undefined,
                                            outline: isSelected ? '1px solid rgba(245,158,11,0.4)' : undefined,
                                            transition: 'background 0.15s',
                                        }}
                                        onClick={() => {
                                            if (bulkSelectMode) { toggleSelectProduct(pm.id); return; }
                                            openEdit(pm.raw);
                                        }}
                                    >
                                        {/* Checkbox cell */}
                                        <td onClick={e => { e.stopPropagation(); toggleSelectProduct(pm.id); setBulkSelectMode(true); }}
                                            style={{ textAlign: 'center', width: 36, padding: '0 4px' }}>
                                            <div style={{
                                                width: 18, height: 18, borderRadius: 5, margin: 'auto',
                                                border: `2px solid ${isSelected ? '#f59e0b' : 'var(--border)'}`,
                                                background: isSelected ? '#f59e0b' : 'transparent',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                fontSize: 11, color: '#000', fontWeight: 900,
                                                transition: 'all 0.15s', cursor: 'pointer',
                                            }}>
                                                {isSelected ? '✓' : ''}
                                            </div>
                                        </td>
                                        <td>
                                            <div style={{
                                                width: 44, height: 44, borderRadius: 8, overflow: 'hidden',
                                                background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center',
                                                justifyContent: 'center', border: '1px solid var(--border)',
                                            }}>
                                                {pm.imageUrl ? (
                                                    <img src={pm.imageUrl} alt="" loading="lazy"
                                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                ) : (
                                                    <span style={{ fontSize: 18, opacity: 0.3 }}>📦</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <div style={{ fontWeight: 600 }}>{pm.nameAr || pm.name}</div>
                                            {pm.nameAr && pm.name && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{pm.name}</div>}
                                        </td>
                                        <td>{pm.brand || '—'}</td>
                                        <td>{pm.category || '—'}</td>
                                        <td>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                                                {pm.sizes.slice(0, 6).map((s, i) => (
                                                    <span key={i} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 4, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}>{s}</span>
                                                ))}
                                                {pm.sizes.length > 6 && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>+{pm.sizes.length - 6}</span>}
                                            </div>
                                        </td>
                                        <td>
                                            <div style={{ color: 'var(--gold)', fontWeight: 600 }}>
                                                {pm.priceDisplay !== '—' ? `${pm.priceDisplay} ${t('common.lyd')}` : '—'}
                                            </div>
                                        </td>
                                        <td>
                                            <span style={{ color: pm.marginAvg > 0 ? 'var(--green)' : 'var(--text-muted)' }}>
                                                {pm.marginDisplay}
                                            </span>
                                        </td>
                                        <td>
                                            <button className="btn btn-secondary btn-sm" onClick={(e) => { e.stopPropagation(); openEdit(pm.raw); }}
                                                style={{ padding: '4px 10px', fontSize: 11 }}>✏️ {t('products.editAction')}</button>
                                        </td>
                                    </tr>
                                    );
                                })}
                                {productModels.length === 0 && (
                                    <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>{t('products.noProducts')}</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* ═══════════ CREATE PRODUCT MODAL ═══════════ */}
            {/* ═══════════ CREATE PRODUCT WIZARD ═══════════ */}
            {showCreate && (
                <div className="modal-overlay" onClick={() => setShowCreate(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{
                        maxWidth: 760, width: '96vw', maxHeight: '92vh',
                        overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0,
                    }}>
                        {/* ── Wizard Header ── */}
                        <div style={{
                            padding: '20px 24px 0', background: 'var(--card)',
                            borderBottom: '1px solid var(--border)',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>📦 منتج جديد</h2>
                                <button onClick={() => setShowCreate(false)} style={{
                                    background: 'none', border: 'none', fontSize: 20,
                                    cursor: 'pointer', color: 'var(--text-muted)', lineHeight: 1,
                                }}>✕</button>
                            </div>
                            {/* Step indicator */}
                            <div style={{ display: 'flex', gap: 0, marginBottom: -1 }}>
                                {[['1', 'معلومات المنتج'], ['2', 'المقاسات والألوان'], ['3', 'الأسعار والمخزون']].map(([n, label], i) => {
                                    const step = i + 1;
                                    const active = wizardStep === step;
                                    const done = wizardStep > step;
                                    return (
                                        <div key={n} onClick={() => { if (done || (step === 2 && newProduct.name)) setWizardStep(step); }}
                                            style={{
                                                flex: 1, textAlign: 'center', padding: '8px 4px 10px',
                                                borderBottom: active ? '2px solid var(--gold)' : '2px solid transparent',
                                                cursor: done ? 'pointer' : 'default', transition: 'all .2s',
                                                opacity: !active && !done ? 0.5 : 1,
                                            }}>
                                            <span style={{
                                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                width: 24, height: 24, borderRadius: '50%', fontSize: 12, fontWeight: 700,
                                                marginBottom: 4, marginInlineEnd: 6,
                                                background: done ? '#22c55e' : active ? 'var(--gold)' : 'var(--border)',
                                                color: done || active ? '#000' : 'var(--text-muted)',
                                            }}>{done ? '✓' : n}</span>
                                            <span style={{ fontSize: 12, fontWeight: active ? 700 : 400, color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}>{label}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* ── Scrollable Content ── */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>

                            {/* ════ STEP 1: Product Info ════ */}
                            {wizardStep === 1 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                                    <div>
                                        <label className="form-label" style={{ marginBottom: 8, display: 'block' }}>📷 صور المنتج</label>
                                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                                            {imagePreviews.map((prev, idx) => (
                                                <div key={idx} style={{ position: 'relative', width: 80, height: 80, borderRadius: 10, overflow: 'hidden', border: '2px solid var(--border)' }}>
                                                    <img src={prev} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                    <button onClick={() => { setImageFiles(f => f.filter((_, i) => i !== idx)); setImagePreviews(p => p.filter((_, i) => i !== idx)); }}
                                                        style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.65)', color: '#fff', border: 'none', borderRadius: '50%', width: 20, height: 20, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                                                    {idx === 0 && <span style={{ position: 'absolute', bottom: 2, left: 2, background: 'var(--gold)', color: '#000', fontSize: 8, padding: '1px 4px', borderRadius: 4, fontWeight: 700 }}>رئيسية</span>}
                                                </div>
                                            ))}
                                            <div onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
                                                onClick={() => fileInputRef.current?.click()}
                                                style={{
                                                    width: 80, height: 80, borderRadius: 10,
                                                    border: `2px dashed ${dragActive ? 'var(--gold)' : 'var(--border)'}`,
                                                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                                    cursor: 'pointer', fontSize: 11, color: 'var(--text-muted)', background: 'var(--bg)',
                                                    transition: 'all .2s',
                                                }}>
                                                <span style={{ fontSize: 22 }}>+</span>
                                                <span>إضافة صورة</span>
                                            </div>
                                            <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="image/*" multiple onChange={e => { Array.from(e.target.files || []).forEach(handleImageSelect); e.target.value = ''; }} />
                                        </div>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                                        <div style={{ gridColumn: 'span 2' }}>
                                            <label className="form-label">اسم المنتج *</label>
                                            <input className="form-input" value={newProduct.name} placeholder="مثال: Zara Jacket Men"
                                                onChange={e => setNewProduct(p => ({ ...p, name: e.target.value }))}
                                                style={{ fontSize: 15 }} autoFocus />
                                        </div>
                                        <div>
                                            <label className="form-label">الماركة / البراند</label>
                                            <input className="form-input" value={newProduct.brand} placeholder="مثال: Nike, Zara"
                                                onChange={e => setNewProduct(p => ({ ...p, brand: e.target.value }))} />
                                        </div>
                                        <div>
                                            <label className="form-label">الفئة</label>
                                            <select className="form-input" value={newProduct.categoryId} onChange={e => handleCategoryChange(e.target.value)}>
                                                <option value="">— اختر فئة —</option>
                                                {categories.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                            </select>
                                        </div>
                                        <div style={{ gridColumn: 'span 2' }}>
                                            <label className="form-label">🏷️ كود المورد</label>
                                            <input className="form-input" value={newProduct.supplierCode}
                                                placeholder="الكود الذي يأتي مع البضاعة (اختياري)"
                                                onChange={e => setNewProduct(p => ({ ...p, supplierCode: e.target.value }))} />
                                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>للمرجعية مع المورد فقط — لا يُستخدم في الباركود</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* ════ STEP 2: Sizes & Colors ════ */}
                            {wizardStep === 2 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {(['pick', 'matrix', 'range', 'paste'] as GeneratorMode[]).map(m => (
                                            <button key={m} className={`btn btn-sm ${genMode === m ? 'btn-primary' : 'btn-secondary'}`}
                                                onClick={() => setGenMode(m)}>
                                                {m === 'pick' ? '👆 اختيار سريع' : m === 'matrix' ? '🔢 مصفوفة' : m === 'range' ? '📏 نطاق' : '📋 لصق'}
                                            </button>
                                        ))}
                                    </div>

                                    {genMode === 'pick' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                {(Object.keys(SIZE_PRESETS) as SizePresetKey[]).map(key => (
                                                    <button key={key} className={`btn btn-sm ${pickPreset === key ? 'btn-primary' : 'btn-secondary'}`}
                                                        onClick={() => { setPickPreset(key); setPickedSizes(new Set()); }}>
                                                        {SIZE_PRESETS[key].label}
                                                    </button>
                                                ))}
                                            </div>
                                            <div>
                                                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                                                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>المقاسات:</span>
                                                    <button className="btn btn-sm btn-secondary" onClick={pickAll} style={{ fontSize: 11 }}>الكل</button>
                                                    <button className="btn btn-sm btn-secondary" onClick={pickNone} style={{ fontSize: 11 }}>مسح</button>
                                                </div>
                                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                    {SIZE_PRESETS[pickPreset].sizes.map(size => {
                                                        const sel = pickedSizes.has(size);
                                                        return (
                                                            <button key={size} onClick={() => togglePickSize(size)}
                                                                style={{
                                                                    padding: '5px 12px', borderRadius: 8, border: '1px solid',
                                                                    borderColor: sel ? 'var(--gold)' : 'var(--border)',
                                                                    background: sel ? 'var(--gold)' : 'var(--card)',
                                                                    color: sel ? '#000' : 'var(--text-secondary)',
                                                                    fontWeight: sel ? 700 : 400, fontSize: 13, cursor: 'pointer', transition: 'all .15s',
                                                                }}>{size}</button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            <div>
                                                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                                                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>الألوان (اختياري):</span>
                                                    <button className="btn btn-sm btn-secondary" onClick={pickAllColors} style={{ fontSize: 11 }}>الكل</button>
                                                    <button className="btn btn-sm btn-secondary" onClick={pickNoColors} style={{ fontSize: 11 }}>مسح</button>
                                                </div>
                                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                    {COLOR_PRESETS.map(c => {
                                                        const sel = pickedColors.has(c.name);
                                                        return (
                                                            <button key={c.name} onClick={() => togglePickColor(c.name)} title={c.nameAr}
                                                                style={{
                                                                    display: 'flex', alignItems: 'center', gap: 4,
                                                                    padding: '4px 10px', borderRadius: 20, border: '2px solid',
                                                                    borderColor: sel ? 'var(--gold)' : 'var(--border)',
                                                                    background: sel ? 'var(--gold)22' : 'var(--card)',
                                                                    cursor: 'pointer', fontSize: 12, transition: 'all .15s',
                                                                }}>
                                                                <span style={{ width: 12, height: 12, borderRadius: '50%', background: c.hex, border: '1px solid #ccc', flexShrink: 0 }} />
                                                                {c.nameAr}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                            <button className="btn btn-primary" onClick={generateFromPick}
                                                disabled={pickedSizes.size === 0} style={{ alignSelf: 'flex-start' }}>
                                                ➕ إضافة {pickedSizes.size} مقاس{pickedColors.size > 0 ? ` × ${pickedColors.size} لون` : ''}
                                            </button>
                                        </div>
                                    )}

                                    {genMode === 'matrix' && (
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                            <div><label className="form-label">المقاسات (فاصل بفاصلة)</label><input className="form-input" value={matrixSizes} placeholder="S, M, L, XL" onChange={e => setMatrixSizes(e.target.value)} /></div>
                                            <div><label className="form-label">الألوان (فاصل بفاصلة)</label><input className="form-input" value={matrixColors} placeholder="Black, White" onChange={e => setMatrixColors(e.target.value)} /></div>
                                            <button className="btn btn-primary" style={{ gridColumn: 'span 2', justifyContent: 'center' }} onClick={generateMatrix}>➕ توليد</button>
                                        </div>
                                    )}

                                    {genMode === 'range' && (
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr) 1fr', gap: 10 }}>
                                            <div><label className="form-label">من</label><input className="form-input" type="number" value={rangeFrom} onChange={e => setRangeFrom(e.target.value)} /></div>
                                            <div><label className="form-label">إلى</label><input className="form-input" type="number" value={rangeTo} onChange={e => setRangeTo(e.target.value)} /></div>
                                            <div><label className="form-label">الخطوة</label><input className="form-input" type="number" value={rangeStep} onChange={e => setRangeStep(e.target.value)} /></div>
                                            <div><label className="form-label">الألوان</label><input className="form-input" value={rangeColors} placeholder="اختياري" onChange={e => setRangeColors(e.target.value)} /></div>
                                            <button className="btn btn-primary" style={{ gridColumn: 'span 4', justifyContent: 'center' }} onClick={generateRange}>➕ توليد</button>
                                        </div>
                                    )}

                                    {genMode === 'paste' && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            <label className="form-label">الصق المقاسات (سطر لكل مقاس)</label>
                                            <textarea className="form-input" rows={5} value={pasteText} placeholder={'42\n43\n44'} onChange={e => setPasteText(e.target.value)} />
                                            <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={generatePaste}>➕ إضافة</button>
                                        </div>
                                    )}

                                    {variants.length > 0 && (
                                        <div style={{ marginTop: 8 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                                <span style={{ fontWeight: 700, fontSize: 13 }}>✅ المتغيرات ({variants.length})</span>
                                                <button className="btn btn-sm btn-secondary" style={{ fontSize: 11, color: '#ef4444' }} onClick={() => setVariants([])}>حذف الكل</button>
                                            </div>
                                            <div className="table-container" style={{ maxHeight: 220 }}>
                                                <table>
                                                    <thead><tr><th>المقاس</th><th>اللون</th><th>SKU</th><th></th></tr></thead>
                                                    <tbody>
                                                        {variants.map((v, i) => (
                                                            <tr key={i}>
                                                                <td><input className="form-input" value={v.size} style={{ width: 70 }} onChange={e => updateVariant(i, 'size', e.target.value)} /></td>
                                                                <td><input className="form-input" value={v.color} style={{ width: 80 }} onChange={e => updateVariant(i, 'color', e.target.value)} /></td>
                                                                <td><input className="form-input" value={v.sku} style={{ width: 100 }} onChange={e => updateVariant(i, 'sku', e.target.value)} /></td>
                                                                <td><button onClick={() => removeVariant(i)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 14 }}>✕</button></td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                            <button className="btn btn-sm btn-secondary" style={{ marginTop: 6 }} onClick={autoGenerateSkus}>🔢 توليد SKU تلقائياً</button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* ════ STEP 3: Pricing & Stock ════ */}
                            {wizardStep === 3 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                                    <div style={{ background: 'var(--bg)', borderRadius: 10, padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
                                        <div><label className="form-label">📅 تاريخ الشراء</label><input type="date" className="form-input" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></div>
                                        <div><label className="form-label">💱 سعر الشراء (USD)</label><input className="form-input" type="number" value={purchaseUsdRate} placeholder={String(usdRate)} onChange={e => setPurchaseUsdRate(e.target.value)} /></div>
                                        <div>
                                            <label className="form-label">📦 الفرع (مخزون أولي)</label>
                                            <select className="form-input" value={initialBranchId} onChange={e => setInitialBranchId(e.target.value)}>
                                                <option value="">— بدون —</option>
                                                {branches.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
                                            </select>
                                        </div>
                                    </div>
                                    <div style={{ background: 'var(--bg)', borderRadius: 10, padding: 14 }}>
                                        <div style={{ fontWeight: 600, marginBottom: 10, fontSize: 13 }}>⚡ تطبيق سعر موحد</div>
                                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                                            <div><label className="form-label">تكلفة USD</label><input className="form-input" style={{ width: 100 }} type="number" value={bulkCostUsd} onChange={e => setBulkCostUsd(e.target.value)} placeholder="0.00" /></div>
                                            <div><label className="form-label">بيع USD</label><input className="form-input" style={{ width: 100 }} type="number" value={bulkSellUsd} onChange={e => setBulkSellUsd(e.target.value)} placeholder="0.00" /></div>
                                            <button className="btn btn-secondary" onClick={applyCostUsdToAll}>تطبيق USD</button>
                                            <div><label className="form-label">تكلفة (د.ل)</label><input className="form-input" style={{ width: 100 }} type="number" value={bulkCost} onChange={e => setBulkCost(e.target.value)} placeholder="0.000" /></div>
                                            <div><label className="form-label">بيع (د.ل)</label><input className="form-input" style={{ width: 100 }} type="number" value={bulkSale} onChange={e => setBulkSale(e.target.value)} placeholder="0.000" /></div>
                                            <button className="btn btn-secondary" onClick={() => { applyCostToAll(); applySaleToAll(); }}>تطبيق د.ل</button>
                                        </div>
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>🔢 الأسعار والكميات لكل مقاس</div>
                                        <div className="table-container">
                                            <table>
                                                <thead>
                                                    <tr>
                                                        <th>المقاس</th><th>اللون</th>
                                                        <th>تكلفة USD</th><th>بيع USD</th>
                                                        <th>تكلفة د.ل</th><th>بيع د.ل</th>
                                                        {initialBranchId && <th>الكمية</th>}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {variants.map((v, i) => (
                                                        <tr key={i}>
                                                            <td style={{ fontWeight: 600 }}>{v.size || '—'}</td>
                                                            <td style={{ fontSize: 12 }}>{v.color || '—'}</td>
                                                            <td><input className="form-input" style={{ width: 75 }} type="number" value={v.costUsd} onChange={e => updateVariant(i, 'costUsd', e.target.value)} /></td>
                                                            <td><input className="form-input" style={{ width: 75 }} type="number" value={v.sellUsd} onChange={e => updateVariant(i, 'sellUsd', e.target.value)} /></td>
                                                            <td><input className="form-input" style={{ width: 85 }} type="number" value={v.costPrice} onChange={e => updateVariant(i, 'costPrice', e.target.value)} /></td>
                                                            <td><input className="form-input" style={{ width: 85 }} type="number" value={v.salePrice} onChange={e => updateVariant(i, 'salePrice', e.target.value)} onBlur={() => roundSalePriceOnBlur(i)} /></td>
                                                            {initialBranchId && <td><input className="form-input" style={{ width: 70 }} type="number" value={v.quantity} onChange={e => updateVariant(i, 'quantity', e.target.value)} /></td>}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                    {errors.length > 0 && (
                                        <div style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, padding: 12 }}>
                                            {errors.map((e, i) => <div key={i} style={{ color: '#dc2626', fontSize: 13 }}>⚠️ {e}</div>)}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* ── Wizard Footer ── */}
                        <div style={{
                            padding: '14px 24px', borderTop: '1px solid var(--border)',
                            display: 'flex', gap: 10, justifyContent: 'space-between',
                            background: 'var(--card)',
                        }}>
                            <button className="btn btn-secondary"
                                onClick={() => wizardStep === 1 ? setShowCreate(false) : setWizardStep(s => s - 1)}>
                                {wizardStep === 1 ? '✕ إلغاء' : '← رجوع'}
                            </button>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                {newProduct.name && <span className="badge badge-gold" style={{ fontSize: 11 }}>{newProduct.name}</span>}
                                {variants.length > 0 && <span className="badge" style={{ fontSize: 11, background: 'var(--bg)' }}>{variants.length} متغير</span>}
                            </div>
                            {wizardStep < 3 ? (
                                <button className="btn btn-primary"
                                    disabled={wizardStep === 1 && !newProduct.name.trim()}
                                    onClick={() => {
                                        if (wizardStep === 2 && variants.length === 0) {
                                            toast.warning('أضف مقاساً واحداً على الأقل');
                                            return;
                                        }
                                        setWizardStep(s => s + 1);
                                    }}>التالي →</button>
                            ) : (
                                <button className="btn btn-primary" onClick={handleCreate}
                                    disabled={creating || variants.length === 0}>
                                    {creating ? '⏳ جاري الإنشاء...' : `✅ إنشاء المنتج (${variants.length} متغير)`}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

{/* ═══════════ EDIT PRODUCT MODAL ═══════════ */}
            {editProduct && (
                <div className="modal-overlay" onClick={() => setEditProduct(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{
                        maxWidth: 640, width: '95vw', padding: 0, overflow: 'hidden',
                        borderRadius: 16, border: '1px solid var(--border)',
                    }}>
                        {/* ── Header ── */}
                        <div style={{
                            padding: '18px 24px', borderBottom: '1px solid var(--border)',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            background: 'var(--bg-secondary)',
                        }}>
                            <div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>تعديل المنتج</div>
                                <div style={{ fontSize: 16, fontWeight: 700 }}>{editProduct.name}</div>
                            </div>
                            <button onClick={() => setEditProduct(null)} style={{
                                background: 'none', border: '1px solid var(--border)', borderRadius: 8,
                                color: 'var(--text-muted)', cursor: 'pointer', padding: '4px 10px', fontSize: 13,
                            }}>✕</button>
                        </div>

                        {/* ── Body ── */}
                        <div style={{ padding: '20px 24px', maxHeight: '70vh', overflowY: 'auto' }}>

                            {/* Row 1: Image + Basic Info */}
                            <div style={{ display: 'flex', gap: 16, marginBottom: 20 }}>
                                {/* Images */}
                                <div style={{ flexShrink: 0 }}>
                                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>الصور</div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                        {editImagePreviews.map((prev, idx) => (
                                            <div key={idx} style={{
                                                position: 'relative', width: 60, height: 60,
                                                borderRadius: 8, overflow: 'hidden',
                                                border: idx === 0 ? '2px solid var(--gold)' : '1px solid var(--border)',
                                            }}>
                                                <img src={prev} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                <button onClick={async () => {
                                                    const serverImages = editProduct?.images || [];
                                                    if (idx < serverImages.length && token) {
                                                        try { await productsApi.removeImage(token, serverImages[idx].id); } catch (e) { }
                                                    }
                                                    setEditImagePreviews(p => p.filter((_, i) => i !== idx));
                                                    if (idx >= (serverImages.length || 0)) {
                                                        const newIdx = idx - (serverImages.length || 0);
                                                        setEditImageFiles(f => f.filter((_, i) => i !== newIdx));
                                                    }
                                                }} style={{
                                                    position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.65)',
                                                    color: '#fff', border: 'none', borderRadius: '50%', width: 16, height: 16,
                                                    fontSize: 9, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                }}>✕</button>
                                                {idx === 0 && <span style={{
                                                    position: 'absolute', bottom: 2, left: 2,
                                                    background: 'var(--gold)', color: '#000',
                                                    fontSize: 7, padding: '1px 4px', borderRadius: 3, fontWeight: 800,
                                                }}>1ST</span>}
                                            </div>
                                        ))}
                                        <div onClick={() => editFileInputRef.current?.click()} style={{
                                            width: 60, height: 60, borderRadius: 8,
                                            border: '2px dashed var(--border)', background: 'var(--bg-tertiary)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            cursor: 'pointer', fontSize: 20, color: 'var(--text-muted)',
                                            transition: 'border-color 0.2s',
                                        }}>+</div>
                                        <input ref={editFileInputRef} type="file" accept=".jpg,.jpeg,.png,.webp" hidden multiple
                                            onChange={e => {
                                                if (e.target.files) {
                                                    Array.from(e.target.files).forEach(f => {
                                                        setEditImageFiles(prev => [...prev, f]);
                                                        const reader = new FileReader();
                                                        reader.onload = (ev) => setEditImagePreviews(prev => [...prev, ev.target?.result as string]);
                                                        reader.readAsDataURL(f);
                                                    });
                                                }
                                            }} />
                                    </div>
                                </div>

                                {/* Name + Brand + Category */}
                                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>اسم المنتج *</div>
                                        <input className="form-input" value={editForm.name}
                                            onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                                            style={{ fontSize: 13, padding: '7px 10px' }} />
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                        <div>
                                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>الماركة</div>
                                            <input className="form-input" value={editForm.brand}
                                                onChange={e => setEditForm({ ...editForm, brand: e.target.value })}
                                                style={{ fontSize: 13, padding: '7px 10px' }} />
                                        </div>
                                        <div>
                                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>الفئة</div>
                                            <select className="form-input" value={editForm.categoryId}
                                                onChange={e => setEditForm({ ...editForm, categoryId: e.target.value })}
                                                style={{ fontSize: 13, padding: '7px 10px' }}>
                                                <option value="">{t('products.selectCategoryOption')}</option>
                                                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Variants Section */}
                            <div>
                                <div style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                    marginBottom: 10,
                                }}>
                                    <div>
                                        <span style={{ fontSize: 13, fontWeight: 700 }}>المقاسات والأسعار</span>
                                        <span style={{
                                            marginRight: 8, fontSize: 11, background: 'var(--bg-tertiary)',
                                            padding: '2px 8px', borderRadius: 20, color: 'var(--text-muted)',
                                        }}>{(editProduct.variants || []).length} مقاس</span>
                                    </div>
                                    <button style={{
                                        fontSize: 12, padding: '5px 12px', borderRadius: 8,
                                        background: 'var(--bg-tertiary)', border: '1px solid var(--border)',
                                        color: 'var(--text-secondary)', cursor: 'pointer',
                                    }} onClick={async () => {
                                        const existing = editProduct.variants || [];
                                        let nextSkuVal = '';
                                        if (token) {
                                            try {
                                                const res = await productsApi.getNextSkus(token, 1);
                                                if (res?.skus?.[0]) nextSkuVal = res.skus[0];
                                            } catch (e) { }
                                        }
                                        if (!nextSkuVal) {
                                            const nums = existing.map((v: any) => v.sku).filter((s: any) => s && /^[0-9]+$/.test(s)).map((s: any) => parseInt(s, 10));
                                            nextSkuVal = nums.length > 0 ? String(Math.max(...nums) + 1) : String(Date.now()).slice(-6);
                                        }
                                        let candidate = nextSkuVal;
                                        while (existing.some((v: any) => v.sku === candidate)) candidate = String(parseInt(candidate, 10) + 1);
                                        setEditProduct({ ...editProduct, variants: [...existing, { _isNew: true, size: '', color: '', sku: candidate, costPrice: existing[0]?.costPrice || 0, salePrice: existing[0]?.salePrice || 0, originalPrice: existing[0]?.originalPrice || 0 }] });
                                    }}>+ مقاس جديد</button>
                                </div>

                                {/* Column headers */}
                                <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: '80px 1fr 1fr 1fr 32px',
                                    gap: 6, padding: '4px 10px',
                                    fontSize: 10, color: 'var(--text-muted)', fontWeight: 600,
                                    textAlign: 'center',
                                }}>
                                    <span>المقاس</span>
                                    <span>السعر الأصلي</span>
                                    <span>سعر البيع</span>
                                    <span>التكلفة</span>
                                    <span></span>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 240, overflowY: 'auto' }}>
                                    {(editProduct.variants || []).map((v: any, idx: number) => {
                                        const skuRaw = v.sku || '';
                                        const isAutoSku = /^\d+_[A-Z0-9]+$/.test(skuRaw) || /^[A-Z0-9]+_\d+$/.test(skuRaw);
                                        const showSku = !isAutoSku && skuRaw;
                                        const hasStock = getVariantStock(v.id) > 0;
                                        return (
                                            <div key={v.id || `new-${idx}`} style={{
                                                display: 'grid',
                                                gridTemplateColumns: '80px 1fr 1fr 1fr 32px',
                                                gap: 6, alignItems: 'center',
                                                padding: '6px 10px', borderRadius: 10,
                                                background: v._isNew ? 'rgba(34,197,94,0.06)' : 'var(--bg-tertiary)',
                                                border: v._isNew ? '1px solid rgba(34,197,94,0.3)' : '1px solid var(--border)',
                                            }}>
                                                {/* Size */}
                                                <div style={{ textAlign: 'center' }}>
                                                    <input className="form-input" placeholder="مقاس" value={v.size || ''}
                                                        style={{
                                                            textAlign: 'center', padding: '5px 4px',
                                                            fontSize: 13, fontWeight: 700,
                                                        }}
                                                        onChange={e => {
                                                            const updated = [...(editProduct.variants || [])];
                                                            updated[idx] = { ...updated[idx], size: e.target.value };
                                                            setEditProduct({ ...editProduct, variants: updated });
                                                        }} />
                                                    {showSku && <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2, fontFamily: 'monospace' }}>{skuRaw}</div>}
                                                    {hasStock && <div style={{ fontSize: 9, color: '#22c55e', marginTop: 1 }}>● {getVariantStock(v.id)}</div>}
                                                </div>

                                                {/* Original Price */}
                                                <input className="form-input" placeholder="الأصلي" value={v.originalPrice !== undefined ? v.originalPrice : ''}
                                                    style={{ textAlign: 'center', padding: '5px 4px', fontSize: 12 }}
                                                    onChange={e => {
                                                        const updated = [...(editProduct.variants || [])];
                                                        updated[idx] = { ...updated[idx], originalPrice: e.target.value };
                                                        setEditProduct({ ...editProduct, variants: updated });
                                                    }} />

                                                {/* Sale Price */}
                                                <input className="form-input" placeholder="البيع" value={v.salePrice !== undefined ? v.salePrice : ''}
                                                    style={{ textAlign: 'center', padding: '5px 4px', fontSize: 12, color: '#22c55e', fontWeight: 600 }}
                                                    onChange={e => {
                                                        const updated = [...(editProduct.variants || [])];
                                                        updated[idx] = { ...updated[idx], salePrice: e.target.value };
                                                        setEditProduct({ ...editProduct, variants: updated });
                                                    }} />

                                                {/* Cost */}
                                                <input className="form-input" placeholder="التكلفة" value={v.costPrice !== undefined ? v.costPrice : ''}
                                                    style={{ textAlign: 'center', padding: '5px 4px', fontSize: 12 }}
                                                    onChange={e => {
                                                        const updated = [...(editProduct.variants || [])];
                                                        updated[idx] = { ...updated[idx], costPrice: e.target.value };
                                                        setEditProduct({ ...editProduct, variants: updated });
                                                    }} />

                                                {/* Delete */}
                                                <button onClick={async (e) => {
                                                    e.preventDefault();
                                                    if (v._isNew) {
                                                        setEditProduct({ ...editProduct, variants: (editProduct.variants || []).filter((_: any, i: number) => i !== idx) });
                                                    } else {
                                                        if (!window.confirm(`حذف مقاس "${v.size || v.sku}"؟`)) return;
                                                        if (token) {
                                                            try {
                                                                await productsApi.deleteVariant(token, v.id);
                                                                setEditProduct({ ...editProduct, variants: (editProduct.variants || []).filter((_: any, i: number) => i !== idx) });
                                                                toast.success('تم الحذف');
                                                            } catch (err: any) { toast.error(err.message); }
                                                        }
                                                    }
                                                }} style={{
                                                    background: 'none', border: 'none', color: '#ef4444',
                                                    cursor: 'pointer', fontSize: 15, padding: 0,
                                                    opacity: 0.5, transition: 'opacity 0.15s',
                                                }} title="حذف">✕</button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* ── Footer ── */}
                        <div style={{
                            padding: '14px 24px', borderTop: '1px solid var(--border)',
                            display: 'flex', gap: 10, background: 'var(--bg-secondary)',
                        }}>
                            <button style={{
                                padding: '9px 16px', borderRadius: 9, cursor: 'pointer', fontSize: 13,
                                background: 'rgba(220,38,38,0.12)', color: '#ef4444',
                                border: '1px solid rgba(220,38,38,0.25)',
                            }} onClick={async () => {
                                if (!token || !editProduct) return;
                                if (!window.confirm(`حذف "${editProduct.name}" نهائياً؟`)) return;
                                try {
                                    await productsApi.deleteProduct(token, editProduct.id);
                                    toast.success('تم الحذف');
                                    setEditProduct(null);
                                    loadData();
                                } catch (err: any) { toast.error(err.message); }
                            }}>🗑️ حذف</button>
                            <button className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}
                                onClick={() => setEditProduct(null)}>إلغاء</button>
                            <button className="btn btn-primary" style={{ flex: 2, justifyContent: 'center' }}
                                onClick={handleEditSave} disabled={saving}>
                                {saving ? '...' : '✅ حفظ التغييرات'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Image Preview Modal */}
            {
                previewModal && (
                    <div className="modal-overlay" onClick={() => setPreviewModal(null)}>
                        <div onClick={e => e.stopPropagation()} style={{
                            maxWidth: 500, maxHeight: '80vh', borderRadius: 12, overflow: 'hidden',
                            boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
                        }}>
                            <img src={previewModal} alt="Product" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        </div>
                    </div>
                )
            }

            {/* ══════════ BULK DISCOUNT MODAL ══════════ */}
            {showBulkDiscount && (
                <div className="modal-overlay" onClick={() => setShowBulkDiscount(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{
                        maxWidth: 480, width: '90vw',
                    }}>
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
                            <span style={{ fontSize: 28 }}>⚡</span>
                            <div>
                                <h2 style={{ margin: 0, fontSize: 20 }}>تخفيضات جماعية</h2>
                                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                                    تعديل أسعار البيع لعدة منتجات دفعة واحدة
                                </p>
                            </div>
                        </div>

                        {/* STEP 1 — Scope */}
                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                                1. على أي منتجات تُطبَّق؟
                            </label>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                                {[
                                    { key: 'all', label: '🌍 الكل', sub: `${filteredProducts.length} منتج` },
                                    { key: 'category', label: '📂 فئة محددة', sub: categoryFilter ? categories.find((c: any) => c.id === categoryFilter)?.name || '—' : 'اختر فئة أعلاه' },
                                    { key: 'selected', label: '✅ المحددون', sub: `${selectedProductIds.size} محدد` },
                                ].map(s => (
                                    <button key={s.key}
                                        onClick={() => {
                                            setBulkDiscountScope(s.key as any);
                                            if (s.key === 'selected' && !bulkSelectMode) {
                                                setShowBulkDiscount(false);
                                                setBulkSelectMode(true);
                                            }
                                        }}
                                        style={{
                                            padding: '10px 8px', borderRadius: 10, textAlign: 'center',
                                            border: bulkDiscountScope === s.key
                                                ? '2px solid #f59e0b'
                                                : '1px solid var(--border)',
                                            background: bulkDiscountScope === s.key
                                                ? 'rgba(245,158,11,0.12)'
                                                : 'var(--bg-secondary)',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <div style={{ fontSize: 14, fontWeight: 700 }}>{s.label}</div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{s.sub}</div>
                                    </button>
                                ))}
                            </div>
                            {bulkDiscountScope === 'selected' && selectedProductIds.size === 0 && (
                                <div style={{
                                    marginTop: 8, padding: '8px 12px', borderRadius: 8,
                                    background: 'rgba(245,158,11,0.1)', fontSize: 12, color: '#f59e0b',
                                }}>
                                    ℹ️ أغلق هذه النافذة وحدد المنتجات بالضغط عليها، ثم اضغط "تطبيق تخفيض على المحددين"
                                </div>
                            )}
                        </div>

                        {/* STEP 2 — Type */}
                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                                2. نوع التعديل
                            </label>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
                                {[
                                    { key: 'percent', label: '% نسبة خصم', icon: '📉', example: 'مثال: -20' },
                                    { key: 'fixed', label: 'سعر ثابت', icon: '🔖', example: 'مثال: 250 د.ل' },
                                    { key: 'reset', label: 'إلغاء التخفيض', icon: '↩️', example: 'استعادة أعلى سعر' },
                                ].map(t => (
                                    <button key={t.key}
                                        onClick={() => setBulkDiscountType(t.key as any)}
                                        style={{
                                            padding: '10px 8px', borderRadius: 10, textAlign: 'center',
                                            border: bulkDiscountType === t.key
                                                ? '2px solid #f59e0b'
                                                : '1px solid var(--border)',
                                            background: bulkDiscountType === t.key
                                                ? 'rgba(245,158,11,0.12)'
                                                : 'var(--bg-secondary)',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <div style={{ fontSize: 20 }}>{t.icon}</div>
                                        <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>{t.label}</div>
                                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{t.example}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* STEP 3 — Value */}
                        {bulkDiscountType !== 'reset' && (
                            <div style={{ marginBottom: 20 }}>
                                <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 8 }}>
                                    3. {bulkDiscountType === 'percent' ? 'نسبة الخصم (سالبة = تخفيض)' : 'السعر الجديد (د.ل)'}
                                </label>
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <input
                                        className="form-input"
                                        type="number"
                                        value={bulkDiscountValue}
                                        onChange={e => setBulkDiscountValue(e.target.value)}
                                        placeholder={bulkDiscountType === 'percent' ? '-20  (خصم 20%)  أو  +10  (رفع 10%)' : '250'}
                                        dir="ltr"
                                        style={{ flex: 1, fontSize: 18, fontWeight: 700, textAlign: 'center' }}
                                        autoFocus
                                    />
                                    <span style={{ fontSize: 18, color: 'var(--text-muted)' }}>
                                        {bulkDiscountType === 'percent' ? '%' : 'د.ل'}
                                    </span>
                                </div>
                                {/* Quick shortcuts for percent */}
                                {bulkDiscountType === 'percent' && (
                                    <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                                        {[-50, -40, -30, -20, -10, +10, +20].map(v => (
                                            <button key={v} onClick={() => setBulkDiscountValue(String(v))}
                                                style={{
                                                    padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700,
                                                    border: '1px solid var(--border)', cursor: 'pointer',
                                                    background: bulkDiscountValue === String(v)
                                                        ? (v < 0 ? '#22c55e' : '#f59e0b')
                                                        : 'var(--bg-secondary)',
                                                    color: bulkDiscountValue === String(v) ? '#000' : 'var(--text-primary)',
                                                }}
                                            >
                                                {v > 0 ? '+' : ''}{v}%
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Reason (optional) */}
                        <div style={{ marginBottom: 24 }}>
                            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                                سبب التغيير (اختياري — يُحفظ في سجل الأسعار)
                            </label>
                            <input className="form-input" value={bulkDiscountReason}
                                onChange={e => setBulkDiscountReason(e.target.value)}
                                placeholder="مثال: تخفيضات نهاية الموسم" />
                        </div>

                        {/* Summary */}
                        <div style={{
                            padding: '12px 16px', borderRadius: 10,
                            background: 'rgba(245,158,11,0.08)',
                            border: '1px solid rgba(245,158,11,0.3)',
                            marginBottom: 20, fontSize: 13,
                        }}>
                            <strong>ملخص العملية:</strong>{' '}
                            {bulkDiscountType === 'percent' && bulkDiscountValue &&
                                `${Number(bulkDiscountValue) < 0 ? 'تخفيض' : 'رفع'} بنسبة ${Math.abs(Number(bulkDiscountValue))}% على `}
                            {bulkDiscountType === 'fixed' && bulkDiscountValue &&
                                `ضبط السعر على ${bulkDiscountValue} د.ل لـ`}
                            {bulkDiscountType === 'reset' && 'إلغاء التخفيض واستعادة أعلى سعر لـ'}
                            {' '}
                            <strong style={{ color: '#f59e0b' }}>
                                {bulkDiscountScope === 'all' && `جميع المنتجات (${filteredProducts.length})`}
                                {bulkDiscountScope === 'category' && `فئة: ${categories.find((c: any) => c.id === categoryFilter)?.name || 'غير محددة'}`}
                                {bulkDiscountScope === 'selected' && `${selectedProductIds.size} منتج محدد`}
                            </strong>
                        </div>

                        {/* Buttons */}
                        <div style={{ display: 'flex', gap: 10 }}>
                            <button className="btn btn-secondary" style={{ flex: 1 }}
                                onClick={() => setShowBulkDiscount(false)}>
                                إلغاء
                            </button>
                            <button
                                className="btn btn-primary"
                                style={{
                                    flex: 2,
                                    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                                    color: '#000', fontWeight: 800,
                                    opacity: (bulkDiscountType !== 'reset' && !bulkDiscountValue) ||
                                        (bulkDiscountScope === 'selected' && selectedProductIds.size === 0) ? 0.4 : 1,
                                }}
                                disabled={bulkDiscountLoading ||
                                    (bulkDiscountType !== 'reset' && !bulkDiscountValue) ||
                                    (bulkDiscountScope === 'selected' && selectedProductIds.size === 0)}
                                onClick={applyBulkDiscount}
                            >
                                {bulkDiscountLoading ? '⏳ جاري التحديث...' : '✅ تطبيق الآن'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div >

    );
}
