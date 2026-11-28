'use client';
import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useAuthStore } from '../../lib/store';
import { productsApi, inventoryApi } from '../../lib/api';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';

// ─── Label Presets (mm) ───
const LABEL_PRESETS = [
    { name: '50×30mm', w: 50, h: 30 },
    { name: '40×30mm', w: 40, h: 30 },
    { name: '60×40mm', w: 60, h: 40 },
    { name: '70×35mm', w: 70, h: 35 },
    { name: 'Custom', w: 0, h: 0 },
];

// ─── Template Presets (layout arrangements) ───
const TEMPLATE_PRESETS = [
    {
        name: '🔝 Classic Top',
        desc: 'Name top, barcode center, SKU + price bottom',
        config: { namePosition: 'top' as const, showName: true, showBarcode: true, showSku: true, showPrice: true, nameFontSize: 8, skuFontSize: 7, priceFontSize: 10, barcodeHeight: 10, barcodeXScale: 1.5, paddingX: 2, paddingY: 1, marginTop: 1, marginBottom: 1 },
    },
    {
        name: '💰 Price Focus',
        desc: 'Large price top, barcode below, no name',
        config: { namePosition: 'top' as const, showName: false, showBarcode: true, showSku: true, showPrice: true, nameFontSize: 8, skuFontSize: 6, priceFontSize: 14, barcodeHeight: 8, barcodeXScale: 1.2, paddingX: 2, paddingY: 1, marginTop: 1, marginBottom: 1 },
    },
    {
        name: '📦 Compact',
        desc: 'Small label, minimal elements',
        config: { namePosition: 'top' as const, showName: true, showBarcode: true, showSku: false, showPrice: true, nameFontSize: 6, skuFontSize: 6, priceFontSize: 8, barcodeHeight: 7, barcodeXScale: 1.0, paddingX: 1, paddingY: 0.5, marginTop: 0.5, marginBottom: 0.5 },
    },
    {
        name: '🏷️ Wide Barcode',
        desc: 'Tall barcode, name bottom',
        config: { namePosition: 'bottom' as const, showName: true, showBarcode: true, showSku: true, showPrice: true, nameFontSize: 7, skuFontSize: 7, priceFontSize: 9, barcodeHeight: 14, barcodeXScale: 2.0, paddingX: 1, paddingY: 1, marginTop: 1, marginBottom: 1 },
    },
    {
        name: '🔠 SKU Only',
        desc: 'Barcode + SKU text only, no price or name',
        config: { namePosition: 'top' as const, showName: false, showBarcode: true, showSku: true, showPrice: false, nameFontSize: 8, skuFontSize: 8, priceFontSize: 10, barcodeHeight: 12, barcodeXScale: 1.8, paddingX: 2, paddingY: 2, marginTop: 1, marginBottom: 1 },
    },
];

// mm to px at 96dpi → 1mm ≈ 3.78px
const mmToPx = (mm: number) => Math.round(mm * 3.78);

interface LabelConfig {
    width: number;  // mm
    height: number; // mm
    marginTop: number;
    marginBottom: number;
    marginLeft: number;
    marginRight: number;
    paddingX: number;
    paddingY: number;
    showName: boolean;
    showSku: boolean;
    showPrice: boolean;
    showBarcode: boolean;
    showStoreName: boolean;
    storeName: string;
    storeNameFontSize: number;
    nameFontSize: number;
    skuFontSize: number;
    priceFontSize: number;
    barcodeHeight: number; // mm
    barcodeXScale: number; // barcode bar width multiplier (0.5 – 3.0)
    namePosition: 'top' | 'bottom';
    columnsPerRow: number;
    thermalMode: boolean;
    swapOrientation: boolean; // Swap @page W/H for printers that auto-rotate landscape
}

interface SelectedProduct {
    productName: string;
    sku: string;
    size: string;
    color: string;
    salePrice: number;
    variantId: string;
    copies: number;
}

const DEFAULT_CONFIG: LabelConfig = {
    width: 50,
    height: 30,
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
    paddingX: 0,
    paddingY: 0,
    showName: true,
    showSku: true,
    showPrice: true,
    showBarcode: true,
    showStoreName: true,
    storeName: 'outlet master',
    storeNameFontSize: 7,
    nameFontSize: 8,
    skuFontSize: 7,
    priceFontSize: 10,
    barcodeHeight: 10,
    barcodeXScale: 1.5,
    namePosition: 'top',
    columnsPerRow: 1,
    thermalMode: true,
    swapOrientation: false,
};

// Round UP to nearest 5 LYD
const roundUp5 = (n: number) => Math.ceil(n / 5) * 5;

// Sanitize SKU for barcode encoding (CODE128 only supports ASCII)
const sanitizeForBarcode = (sku: string): string => {
    // Strip all non-ASCII characters
    const ascii = sku.replace(/[^\x20-\x7E]/g, '').trim();
    if (ascii.length >= 3) return ascii;
    // Fallback: generate a numeric code from the original string
    let h = 0;
    for (let i = 0; i < sku.length; i++) h = ((h << 5) - h + sku.charCodeAt(i)) | 0;
    return 'OM' + Math.abs(h % 100000000).toString().padStart(8, '0');
};

// Check if a SKU is barcode-safe (ASCII only)
const isBarcodeCompatible = (sku: string): boolean => {
    return /^[\x20-\x7E]{3,}$/.test(sku);
};

export default function BarcodesPage() {
    const { token, selectedBranchId, branches, setSelectedBranch } = useAuthStore();
    const toast = useToast();
    const { t } = useTranslation();
    const translatedTemplatePresets = useMemo(() => [
        {
            name: t('barcodes.presetClassicTopName'),
            desc: t('barcodes.presetClassicTopDesc'),
            config: TEMPLATE_PRESETS[0].config,
        },
        {
            name: t('barcodes.presetPriceFocusName'),
            desc: t('barcodes.presetPriceFocusDesc'),
            config: TEMPLATE_PRESETS[1].config,
        },
        {
            name: t('barcodes.presetCompactName'),
            desc: t('barcodes.presetCompactDesc'),
            config: TEMPLATE_PRESETS[2].config,
        },
        {
            name: t('barcodes.presetWideBarcodeName'),
            desc: t('barcodes.presetWideBarcodeDesc'),
            config: TEMPLATE_PRESETS[3].config,
        },
        {
            name: t('barcodes.presetSkuOnlyName'),
            desc: t('barcodes.presetSkuOnlyDesc'),
            config: TEMPLATE_PRESETS[4].config,
        },
    ], [t]);
    const [products, setProducts] = useState<any[]>([]);
    const [selected, setSelected] = useState<SelectedProduct[]>([]);
    const [config, setConfig] = useState<LabelConfig>({ ...DEFAULT_CONFIG });
    const [labelPresetIdx, setLabelPresetIdx] = useState(0);
    const [templatePresetIdx, setTemplatePresetIdx] = useState(0);
    const [search, setSearch] = useState('');
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const previewRef = useRef<HTMLDivElement>(null);
    const canvasRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());

    const currentBranch = branches.find(b => b.id === selectedBranchId);
    const branchName = currentBranch ? currentBranch.name : '';



    const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000` : 'http://localhost:4000');
    
    const imgSrc = (imageUrl?: string) => {
        if (!imageUrl) return '';
        if (imageUrl.startsWith('http')) return imageUrl;
        return `${API_URL}${imageUrl}`;
    };

    // Load products or branch inventory
    useEffect(() => {
        if (!token) return;

        // Auto-select first branch on mount if null and branches loaded
        if (!selectedBranchId && branches && branches.length > 0) {
            setSelectedBranch(branches[0].id);
            return;
        }

        if (selectedBranchId) {
            setLoading(true);
            inventoryApi.findAll(token, selectedBranchId).then(items => {
                // Group inventory items by product
                const productMap = new Map<string, any>();
                for (const item of items) {
                    const v = item.variant;
                    if (!v) continue;
                    const p = v.product;
                    if (!p) continue;
                    
                    if (!productMap.has(p.id)) {
                        productMap.set(p.id, {
                            ...p,
                            variants: []
                        });
                    }
                    productMap.get(p.id).variants.push({
                        ...v,
                        quantity: item.quantity
                    });
                }
                setProducts(Array.from(productMap.values()));
                setLoading(false);
            }).catch(err => {
                console.error(err);
                setLoading(false);
            });
        } else {
            // Do not fetch the entire catalog when selectedBranchId is null
            setProducts([]);
            setLoading(false);
        }
    }, [token, selectedBranchId, branches, setSelectedBranch]);

    // Render barcode on canvas
    const renderBarcode = useCallback((canvas: HTMLCanvasElement | null, sku: string, heightMm: number, xScale: number) => {
        if (!canvas) return;
        try {
            const JsBarcode = (window as any).JsBarcode;
            if (!JsBarcode) return;
            const heightPx = mmToPx(heightMm);
            const barcodeValue = sanitizeForBarcode(sku);
            JsBarcode(canvas, barcodeValue, {
                format: 'CODE128',
                width: Math.max(xScale, 1.5),
                height: Math.max(heightPx, 25),
                displayValue: false,
                margin: 10,  // Quiet zone — required for reliable scanning
                background: '#ffffff',
            });
        } catch (e) {
            console.warn('Barcode error for', sku, e);
            // Draw error indicator on canvas
            const ctx = canvas.getContext('2d');
            if (ctx) {
                canvas.width = 120;
                canvas.height = 20;
                ctx.fillStyle = '#ff4444';
                ctx.font = '10px monospace';
                ctx.fillText('INVALID SKU', 10, 14);
            }
        }
    }, []);

    // Load JsBarcode CDN
    useEffect(() => {
        if (typeof window !== 'undefined' && !(window as any).JsBarcode) {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js';
            script.onload = () => {
                canvasRefs.current.forEach((canvas, sku) => {
                    renderBarcode(canvas, sku, config.barcodeHeight, config.barcodeXScale);
                });
            };
            document.head.appendChild(script);
        }
    }, []);

    // Re-render barcodes when config changes
    useEffect(() => {
        if (!(window as any).JsBarcode) return;
        canvasRefs.current.forEach((canvas, sku) => {
            renderBarcode(canvas, sku, config.barcodeHeight, config.barcodeXScale);
        });
    }, [config.barcodeHeight, config.barcodeXScale, selected, renderBarcode]);

    const registerCanvas = (el: HTMLCanvasElement | null, sku: string) => {
        if (el) {
            canvasRefs.current.set(sku, el);
            renderBarcode(el, sku, config.barcodeHeight, config.barcodeXScale);
        }
    };

    // ─── Product selection ───
    const toggleProduct = (product: any, variant: any) => {
        const exists = selected.find(s => s.variantId === variant.id);
        if (exists) {
            setSelected(selected.filter(s => s.variantId !== variant.id));
        } else {
            setSelected([...selected, {
                productName: product.name,
                sku: variant.sku,
                size: variant.size || '',
                color: variant.color || '',
                salePrice: roundUp5(Number(variant.salePrice)),
                variantId: variant.id,
                copies: 1,
            }]);
        }
    };

    // ─── Select/deselect ALL variants for a product ───
    const toggleAllVariants = (product: any) => {
        const variants = product.variants || [];
        const allSelected = variants.every((v: any) => selected.some(s => s.variantId === v.id));
        if (allSelected) {
            // Deselect all variants of this product
            const variantIds = new Set(variants.map((v: any) => v.id));
            setSelected(selected.filter(s => !variantIds.has(s.variantId)));
        } else {
            // Select all variants not yet selected
            const existing = new Set(selected.map(s => s.variantId));
            const newSelections = variants
                .filter((v: any) => !existing.has(v.id))
                .map((v: any) => ({
                    productName: product.name,
                    sku: v.sku,
                    size: v.size || '',
                    color: v.color || '',
                    salePrice: roundUp5(Number(v.salePrice)),
                    variantId: v.id,
                    copies: 1,
                }));
            setSelected([...selected, ...newSelections]);
        }
    };

    const updateCopies = (variantId: string, copies: number) => {
        setSelected(selected.map(s => s.variantId === variantId ? { ...s, copies: Math.max(1, copies) } : s));
    };

    // ─── Update copies for ALL variants of a product ───
    const updateAllCopies = (product: any, copies: number) => {
        const variantIds = new Set((product.variants || []).map((v: any) => v.id));
        setSelected(selected.map(s => variantIds.has(s.variantId) ? { ...s, copies: Math.max(1, copies) } : s));
    };

    // ─── Expanded product groups ───
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const toggleGroup = (productId: string) => {
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(productId)) next.delete(productId);
            else next.add(productId);
            return next;
        });
    };

    // ─── Label Preset handling ───
    const applyLabelPreset = (idx: number) => {
        setLabelPresetIdx(idx);
        const p = LABEL_PRESETS[idx];
        if (p.w > 0) {
            setConfig(c => ({ ...c, width: p.w, height: p.h }));
        }
    };

    // ─── Template Preset handling ───
    const applyTemplatePreset = (idx: number) => {
        setTemplatePresetIdx(idx);
        const tmpl = TEMPLATE_PRESETS[idx];
        setConfig(c => ({ ...c, ...tmpl.config }));
    };

    // ─── Filter products (grouped by product) ───
    const filteredGrouped = useMemo(() => {
        const q = search.toLowerCase();
        const res: { product: any; variants: any[] }[] = [];
        for (const p of products) {
            const matchingVariants = (p.variants || []).filter((v: any) =>
                !q || p.name.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q) ||
                (v.size || '').toLowerCase().includes(q) || (p.brand || '').toLowerCase().includes(q)
            );
            if (matchingVariants.length > 0) {
                res.push({ product: p, variants: matchingVariants });
            }
        }
        return res;
    }, [products, search]);

    // ─── Select/Deselect ALL filtered products ───
    const selectAllFiltered = useCallback(() => {
        const toAdd: SelectedProduct[] = [];
        const existingIds = new Set(selected.map(s => s.variantId));
        for (const { product, variants } of filteredGrouped) {
            for (const v of variants) {
                if (!existingIds.has(v.id)) {
                    toAdd.push({
                        productName: product.name,
                        sku: v.sku,
                        size: v.size || '',
                        color: v.color || '',
                        salePrice: roundUp5(Number(v.salePrice)),
                        variantId: v.id,
                        copies: 1,
                    });
                }
            }
        }
        if (toAdd.length > 0) {
            setSelected(prev => [...prev, ...toAdd]);
        }
    }, [filteredGrouped, selected]);

    const deselectAllFiltered = useCallback(() => {
        const filteredIds = new Set(
            filteredGrouped.flatMap(({ variants }) => variants.map((v: any) => v.id))
        );
        setSelected(prev => prev.filter(s => !filteredIds.has(s.variantId)));
    }, [filteredGrouped]);

    // ─── Build labels array (with copies) ───
    const labels: SelectedProduct[] = [];
    for (const s of selected) {
        for (let i = 0; i < s.copies; i++) {
            labels.push(s);
        }
    }

    // ─── PDF Export ───
    const exportPDF = async () => {
        setExporting(true);
        try {
            const jsPDF = (await import('jspdf')).default;
            const labelW = config.width;
            const labelH = config.height;

            let pdf: InstanceType<typeof jsPDF>;

            if (config.thermalMode) {
                pdf = new jsPDF({
                    orientation: labelW > labelH ? 'landscape' : 'portrait',
                    unit: 'mm',
                    format: [labelW, labelH],
                });

                let labelIdx = 0;
                while (labelIdx < labels.length) {
                    if (labelIdx > 0) pdf.addPage([labelW, labelH]);
                    const label = labels[labelIdx];

                    const elements: { type: string; height: number; render: (y: number) => void }[] = [];

                    if (config.showStoreName && config.storeName) {
                        const textH = config.storeNameFontSize * 0.35;
                        elements.push({
                            type: 'store_name',
                            height: textH,
                            render: (y) => {
                                pdf.setFontSize(config.storeNameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                pdf.text(config.storeName, labelW / 2, y + textH * 0.8, { align: 'center', maxWidth: labelW - 4 });
                            }
                        });
                    }

                    if (config.showName && config.namePosition === 'top') {
                        const name = label.productName + (label.size ? ` ${label.size}` : '') + (label.color ? ` ${label.color}` : '');
                        const textH = config.nameFontSize * 0.35;
                        elements.push({
                            type: 'name_top',
                            height: textH,
                            render: (y) => {
                                pdf.setFontSize(config.nameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                pdf.text(name, labelW / 2, y + textH * 0.8, { align: 'center', maxWidth: labelW - 4 });
                            }
                        });
                    }

                    if (config.showBarcode) {
                        elements.push({
                            type: 'barcode',
                            height: config.barcodeHeight,
                            render: (y) => {
                                const canvas = document.createElement('canvas');
                                try {
                                    const JsBarcode = (window as any).JsBarcode;
                                    if (JsBarcode) {
                                        const barcodeValue = sanitizeForBarcode(label.sku);
                                        JsBarcode(canvas, barcodeValue, {
                                            format: 'CODE128',
                                            width: Math.max(config.barcodeXScale, 1.5),
                                            height: mmToPx(config.barcodeHeight),
                                            displayValue: false,
                                            margin: 4,
                                            background: '#ffffff',
                                        });
                                        const barcodeImg = canvas.toDataURL('image/png');
                                        const barcodeW = Math.min(labelW - 4, labelW);
                                        const barcodeX = (labelW - barcodeW) / 2;
                                        pdf.addImage(barcodeImg, 'PNG', barcodeX, y, barcodeW, config.barcodeHeight);
                                    }
                                } catch (e) { /* skip */ }
                            }
                        });
                    }

                    if (config.showSku) {
                        const textH = config.skuFontSize * 0.35;
                        elements.push({
                            type: 'sku',
                            height: textH,
                            render: (y) => {
                                pdf.setFontSize(config.skuFontSize);
                                pdf.setFont('helvetica', 'normal');
                                pdf.text(label.sku, labelW / 2, y + textH * 0.8, { align: 'center' });
                            }
                        });
                    }

                    if (config.showPrice) {
                        const textH = config.priceFontSize * 0.35;
                        elements.push({
                            type: 'price',
                            height: textH,
                            render: (y) => {
                                pdf.setFontSize(config.priceFontSize);
                                pdf.setFont('helvetica', 'bold');
                                const priceStr = `${roundUp5(label.salePrice)} LYD`;
                                pdf.text(priceStr, labelW / 2, y + textH * 0.8, { align: 'center' });
                            }
                        });
                    }

                    if (config.showName && config.namePosition === 'bottom') {
                        const name = label.productName + (label.size ? ` ${label.size}` : '');
                        const textH = config.nameFontSize * 0.35;
                        elements.push({
                            type: 'name_bottom',
                            height: textH,
                            render: (y) => {
                                pdf.setFontSize(config.nameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                pdf.text(name, labelW / 2, y + textH * 0.8, { align: 'center', maxWidth: labelW - 4 });
                            }
                        });
                    }

                    // Compute total height and gaps
                    const gapMm = 1.0;
                    const totalHeight = elements.reduce((sum, el) => sum + el.height, 0) + (elements.length - 1) * gapMm;

                    // Center elements vertically
                    let currentY = (labelH - totalHeight) / 2;
                    for (const el of elements) {
                        el.render(currentY);
                        currentY += el.height + gapMm;
                    }

                    labelIdx++;
                }
            } else {
                const cols = config.columnsPerRow;
                const gap = 2;
                const pageW = cols * labelW + (cols - 1) * gap + 4;
                const pageH = 297;
                const rowsPerPage = Math.floor((pageH - 4) / (labelH + gap));

                pdf = new jsPDF({
                    orientation: pageW > pageH ? 'landscape' : 'portrait',
                    unit: 'mm',
                    format: [pageW, pageH],
                });

                let labelIdx = 0;
                let pageNum = 0;

                while (labelIdx < labels.length) {
                    if (pageNum > 0) pdf.addPage();
                    pageNum++;

                    for (let row = 0; row < rowsPerPage && labelIdx < labels.length; row++) {
                        for (let col = 0; col < cols && labelIdx < labels.length; col++) {
                            const label = labels[labelIdx];
                            const x = 2 + col * (labelW + gap);
                            const y = 2 + row * (labelH + gap);

                            pdf.setDrawColor(200);
                            pdf.setLineWidth(0.1);
                            pdf.rect(x, y, labelW, labelH);

                            const innerX = x + config.paddingX;
                            const innerW = labelW - config.paddingX * 2;
                            let curY = y + config.paddingY + config.marginTop;

                            if (config.showStoreName && config.storeName) {
                                pdf.setFontSize(config.storeNameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                pdf.text(config.storeName, innerX + innerW / 2, curY + config.storeNameFontSize * 0.35, { align: 'center', maxWidth: innerW });
                                curY += config.storeNameFontSize * 0.4 + 1;
                            }

                            if (config.showName && config.namePosition === 'top') {
                                pdf.setFontSize(config.nameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                const name = label.productName + (label.size ? ` ${label.size}` : '') + (label.color ? ` ${label.color}` : '');
                                pdf.text(name, innerX + innerW / 2, curY + config.nameFontSize * 0.35, { align: 'center', maxWidth: innerW });
                                curY += config.nameFontSize * 0.4 + 1;
                            }

                            if (config.showBarcode) {
                                const canvas = document.createElement('canvas');
                                try {
                                    const JsBarcode = (window as any).JsBarcode;
                                    if (JsBarcode) {
                                        const barcodeValue = sanitizeForBarcode(label.sku);
                                        JsBarcode(canvas, barcodeValue, {
                                            format: 'CODE128',
                                            width: Math.max(config.barcodeXScale, 1.5),
                                            height: mmToPx(config.barcodeHeight),
                                            displayValue: false,
                                            margin: 8,
                                            background: '#ffffff',
                                        });
                                        const barcodeImg = canvas.toDataURL('image/png');
                                        const barcodeW = Math.min(innerW - 2, innerW);
                                        const barcodeX = innerX + (innerW - barcodeW) / 2;
                                        pdf.addImage(barcodeImg, 'PNG', barcodeX, curY, barcodeW, config.barcodeHeight);
                                        curY += config.barcodeHeight + 0.5;
                                    }
                                } catch (e) { /* skip barcode */ }
                            }

                            if (config.showSku) {
                                pdf.setFontSize(config.skuFontSize);
                                pdf.setFont('helvetica', 'normal');
                                pdf.text(label.sku, innerX + innerW / 2, curY + config.skuFontSize * 0.35, { align: 'center' });
                                curY += config.skuFontSize * 0.4 + 0.5;
                            }

                            if (config.showPrice) {
                                pdf.setFontSize(config.priceFontSize);
                                pdf.setFont('helvetica', 'bold');
                                const priceStr = `${roundUp5(label.salePrice)} LYD`;
                                pdf.text(priceStr, innerX + innerW / 2, curY + config.priceFontSize * 0.35, { align: 'center' });
                                curY += config.priceFontSize * 0.4 + 0.5;
                            }

                            if (config.showName && config.namePosition === 'bottom') {
                                pdf.setFontSize(config.nameFontSize);
                                pdf.setFont('helvetica', 'bold');
                                const name = label.productName + (label.size ? ` ${label.size}` : '');
                                pdf.text(name, innerX + innerW / 2, y + labelH - config.paddingY - config.marginBottom, { align: 'center', maxWidth: innerW });
                            }

                            labelIdx++;
                        }
                    }
                }
            }

            pdf.save(`barcode-labels-${new Date().toISOString().slice(0, 10)}.pdf`);
        } catch (err: any) {
            toast.error('PDF export error: ' + err.message);
        } finally {
            setExporting(false);
        }
    };
    // ─── Direct Print ───
    const printDirect = () => {
        if (labels.length === 0) return;
        const labelW = config.width;
        const labelH = config.height;
        const gap = 2;

        // Build label HTML
        let labelsHtml = '';
        for (const label of labels) {
            const barcodeValue = sanitizeForBarcode(label.sku);
            let inner = '';

            if (config.showStoreName && config.storeName) {
                inner += `<div style="font-size:${config.storeNameFontSize}pt;font-weight:800;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%;margin-bottom:1px;line-height:1.1;color:#666;">${config.storeName}</div>`;
            }

            const isTopName = config.showName && config.namePosition === 'top';
            const isBottomName = config.showName && config.namePosition === 'bottom';

            if (isTopName) {
                const name = label.productName + (label.size ? ` ${label.size}` : '') + (label.color ? ` ${label.color}` : '');
                inner += `<div style="font-size:${config.nameFontSize}pt;font-weight:700;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%;margin-bottom:1px;line-height:1.1;color:#000;">${name}</div>`;
            }
            if (config.showBarcode) {
                inner += `<svg class="barcode" data-value="${barcodeValue}" data-height="${mmToPx(config.barcodeHeight)}" data-width="${config.barcodeXScale}"></svg>`;
            }
            if (config.showSku) {
                inner += `<div style="font-size:${config.skuFontSize}pt;font-family:monospace;letter-spacing:0.5px;margin-top:1px;text-align:center;color:#000;">${label.sku}</div>`;
            }
            if (config.showPrice) {
                inner += `<div style="font-size:${config.priceFontSize}pt;font-weight:800;text-align:center;margin-top:1px;color:#000;">${fmtPrice(label.salePrice)} LYD</div>`;
            }
            if (isBottomName) {
                const name = label.productName + (label.size ? ` ${label.size}` : '');
                const marginTopStyle = config.thermalMode ? '1px' : 'auto';
                inner += `<div style="font-size:${config.nameFontSize}pt;font-weight:700;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%;margin-top:${marginTopStyle};line-height:1.1;color:#000;">${name}</div>`;
            }

            if (config.thermalMode) {
                labelsHtml += `<div class="label-page">${inner}</div>`;
            } else {
                labelsHtml += `<div style="width:${labelW}mm;height:${labelH}mm;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;padding:${config.paddingY}mm ${config.paddingX}mm;box-sizing:border-box;page-break-inside:avoid;margin-top:${config.marginTop}mm;margin-bottom:${config.marginBottom}mm;margin-left:${config.marginLeft}mm;margin-right:${config.marginRight}mm;background:#fff;border:1px dashed #bbb;">${inner}</div>`;
            }
        }

        const printWindow = window.open('', '_blank', 'width=800,height=600');
        if (!printWindow) { toast.error('Popup blocked — allow popups for this site'); return; }


        // If swapOrientation is on, swap page dimensions to fix printers that auto-rotate
        const pgW = config.swapOrientation ? labelH : labelW;
        const pgH = config.swapOrientation ? labelW : labelH;

        const styles = config.thermalMode ? `
  @page {
    size: ${pgW}mm ${pgH}mm;
    margin: 0 !important;
    padding: 0 !important;
  }
  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
    transform: none !important;
    -webkit-transform: none !important;
  }
  html, body {
    width: ${labelW}mm;
    height: auto;
    margin: 0;
    padding: 0;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    writing-mode: horizontal-tb !important;
    direction: ltr !important;
  }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #000;
  }
  .label-page {
    width: ${labelW}mm;
    height: calc(${labelH}mm - 0.8mm);
    max-height: calc(${labelH}mm - 0.8mm);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    box-sizing: border-box;
    padding: ${config.paddingY}mm ${config.paddingX}mm;
    page-break-after: always;
    break-after: page;
    page-break-inside: avoid;
    transform: none !important;
    writing-mode: horizontal-tb !important;
  }
  .label-page:last-child {
    page-break-after: avoid;
    break-after: avoid;
  }
  .barcode {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    height: auto;
    transform: none !important;
  }
  .no-print {
    display: block;
  }
  @media print {
    @page {
      size: ${pgW}mm ${pgH}mm;
      margin: 0 !important;
    }
    html, body { width: ${labelW}mm; height: auto; margin: 0; padding: 0; }
    .label-page { width: ${labelW}mm; height: calc(${labelH}mm - 0.8mm); max-height: calc(${labelH}mm - 0.8mm); transform: none !important; }
    .no-print { display: none !important; }
  }
` : `
  @page { margin: 2mm; size: auto; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .labels-grid {
    display: flex; flex-wrap: wrap; gap: ${gap}mm;
    justify-content: flex-start;
  }
  .barcode {
    display: block;
    margin: 0 auto;
    max-width: 100%;
    height: auto;
  }
  .no-print {
    display: block;
  }
  @media print {
    .no-print { display: none !important; }
  }
`;

        const bodyContent = config.thermalMode ? labelsHtml : `<div class="labels-grid">${labelsHtml}</div>`;

        printWindow.document.write(`<!DOCTYPE html>
<html><head><title>OMCS Barcode Labels</title>
<style>${styles}</style>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
</head><body>
${bodyContent}
<script>
  document.querySelectorAll('.barcode').forEach(svg => {
    try {
      JsBarcode(svg, svg.dataset.value, {
        format: 'CODE128', width: Math.max(parseFloat(svg.dataset.width), 1.5),
        height: parseInt(svg.dataset.height), displayValue: false,
        margin: ${config.thermalMode ? 4 : 8}, background: '#ffffff',
      });
    } catch(e) {}
  });
  setTimeout(function() {
    window.print();
  }, 300);
<\/script>
</body></html>`);
        printWindow.document.close();
    };


    const fmtPrice = (n: number) => roundUp5(n).toLocaleString('en-US');

    if (loading) return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>{t('common.loading')}</div>;

    return (
        <div className="barcode-page-grid">
            {/* ═══ LEFT PANEL: Config + Products ═══ */}
            <div className="barcode-config-panel">

                {/* ─── Template Presets ─── */}
                <div className="card" style={{ padding: 14 }}>
                    <div className="card-title" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>🎨 {t('barcodes.templatePresets')}</span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>{t('barcodes.quickLayouts')}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {translatedTemplatePresets.map((tmpl, i) => (
                            <button key={i}
                                className={`btn btn-sm ${templatePresetIdx === i ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => applyTemplatePreset(i)}
                                title={tmpl.desc}
                                style={{ fontSize: 11 }}>
                                {tmpl.name}
                            </button>
                        ))}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6, fontStyle: 'italic' }}>
                        {translatedTemplatePresets[templatePresetIdx]?.desc}
                    </div>
                </div>

                {/* ─── Label Size ─── */}
                <div className="card" style={{ padding: 14 }}>
                    <div className="card-title" style={{ marginBottom: 8 }}>📐 {t('barcodes.labelSize')}</div>
                    
                    {/* Thermal Printer Mode Toggle */}
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, cursor: 'pointer', marginBottom: 10, fontWeight: 'bold', color: 'var(--gold)' }}>
                        <input type="checkbox" checked={config.thermalMode}
                            onChange={e => {
                                const active = e.target.checked;
                                setConfig({
                                    ...config,
                                    thermalMode: active,
                                    columnsPerRow: active ? 1 : 4
                                });
                            }} />
                        ⚡ {t('barcodes.thermalMode')}
                    </label>
 
                    {/* Swap Orientation toggle — only visible in thermal mode */}
                    {config.thermalMode && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, cursor: 'pointer', marginBottom: 10, color: 'var(--text-secondary)' }}>
                        <input type="checkbox" checked={config.swapOrientation}
                            onChange={e => setConfig({ ...config, swapOrientation: e.target.checked })} />
                        🔄 {t('barcodes.swapOrientation')} <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>{t('barcodes.swapOrientationDesc')}</span>
                    </label>
                    )}
 
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                        {LABEL_PRESETS.map((p, i) => (
                            <button key={i}
                                className={`btn btn-sm ${labelPresetIdx === i ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => applyLabelPreset(i)}>
                                {p.name === 'Custom' ? t('barcodes.custom') : p.name.replace('mm', t('barcodes.mm'))}
                            </button>
                        ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: config.thermalMode ? '1fr 1fr' : 'repeat(auto-fit, minmax(80px, 1fr))', gap: 6 }}>
                        <div>
                            <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.widthMm')}</label>
                            <div className="qty-pill barcode-qty-pill" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', borderRadius: 8 }}>
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    onClick={() => setConfig(c => ({ ...c, width: Math.max(1, c.width - 1) }))}>−</button>
                                <input type="number" className="qty-pill-input" style={{ fontSize: 13, width: '100%', margin: '0 2px' }}
                                    value={config.width} onChange={e => setConfig({ ...config, width: Math.max(1, Number(e.target.value) || 1) })} />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    onClick={() => setConfig(c => ({ ...c, width: c.width + 1 }))}>+</button>
                            </div>
                        </div>
                        <div>
                            <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.heightMm')}</label>
                            <div className="qty-pill barcode-qty-pill" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', borderRadius: 8 }}>
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    onClick={() => setConfig(c => ({ ...c, height: Math.max(1, c.height - 1) }))}>−</button>
                                <input type="number" className="qty-pill-input" style={{ fontSize: 13, width: '100%', margin: '0 2px' }}
                                    value={config.height} onChange={e => setConfig({ ...config, height: Math.max(1, Number(e.target.value) || 1) })} />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    onClick={() => setConfig(c => ({ ...c, height: c.height + 1 }))}>+</button>
                            </div>
                        </div>
                        {!config.thermalMode && (
                            <div>
                                <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.columns')}</label>
                                <div className="qty-pill barcode-qty-pill" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', borderRadius: 8 }}>
                                    <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                        disabled={config.columnsPerRow <= 1}
                                        onClick={() => setConfig(c => ({ ...c, columnsPerRow: Math.max(1, c.columnsPerRow - 1) }))}>−</button>
                                    <input type="number" className="qty-pill-input" style={{ fontSize: 13, width: '100%', margin: '0 2px' }}
                                        value={config.columnsPerRow}
                                        onChange={e => setConfig({ ...config, columnsPerRow: Math.max(1, Number(e.target.value) || 1) })} min={1} max={10} />
                                    <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                        disabled={config.columnsPerRow >= 10}
                                        onClick={() => setConfig(c => ({ ...c, columnsPerRow: Math.min(10, c.columnsPerRow + 1) }))}>+</button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* ─── Barcode & Elements ─── */}
                <div className="card" style={{ padding: 14 }}>
                    <div className="card-title" style={{ marginBottom: 8 }}>▦ {t('barcodes.barcodeElements')}</div>

                    {/* Key barcode controls */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                        <div>
                            <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.barcodeHeight')}</label>
                            <div className="qty-pill barcode-qty-pill" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', borderRadius: 8 }}>
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    disabled={config.barcodeHeight <= 3}
                                    onClick={() => setConfig(c => ({ ...c, barcodeHeight: Math.max(3, c.barcodeHeight - 1) }))}>−</button>
                                <input type="number" className="qty-pill-input" style={{ fontSize: 13, width: '100%', margin: '0 2px' }}
                                    value={config.barcodeHeight} onChange={e => setConfig({ ...config, barcodeHeight: Math.max(3, Math.min(30, Number(e.target.value) || 3)) })} min={3} max={30} step={1} />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    disabled={config.barcodeHeight >= 30}
                                    onClick={() => setConfig(c => ({ ...c, barcodeHeight: Math.min(30, c.barcodeHeight + 1) }))}>+</button>
                            </div>
                        </div>
                        <div>
                            <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.barWidth')}</label>
                            <div className="qty-pill barcode-qty-pill" style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', borderRadius: 8 }}>
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    disabled={config.barcodeXScale <= 0.5}
                                    onClick={() => setConfig(c => ({ ...c, barcodeXScale: Math.max(0.5, Number((c.barcodeXScale - 0.1).toFixed(1))) }))}>−</button>
                                <input type="number" className="qty-pill-input" style={{ fontSize: 13, width: '100%', margin: '0 2px' }}
                                    value={config.barcodeXScale} onChange={e => setConfig({ ...config, barcodeXScale: Math.max(0.5, Math.min(3, Number(e.target.value) || 0.5)) })} min={0.5} max={3} step={0.1} />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 14 }}
                                    disabled={config.barcodeXScale >= 3}
                                    onClick={() => setConfig(c => ({ ...c, barcodeXScale: Math.min(3, Number((c.barcodeXScale + 0.1).toFixed(1))) }))}>+</button>
                            </div>
                            <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 2 }}>{t('barcodes.barWidthDesc')}</div>
                        </div>
                    </div>

                    {/* Toggle elements */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 6 }}>
                        {([
                            ['showStoreName', `🏬 ${t('barcodes.storeName') || 'اسم المحل'}`],
                            ['showName', `📛 ${t('barcodes.name')}`],
                            ['showBarcode', `▦ ${t('barcodes.barcode')}`],
                            ['showSku', `🏷️ ${t('barcodes.sku')}`],
                            ['showPrice', `💰 ${t('barcodes.price')}`],
                        ] as [keyof LabelConfig, string][]).map(([key, label]) => (
                            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
                                <input type="checkbox" checked={config[key] as boolean}
                                    onChange={e => setConfig({ ...config, [key]: e.target.checked })} />
                                {label}
                            </label>
                        ))}
                    </div>

                    {/* Store Name Input */}
                    {config.showStoreName && (
                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 6, marginBottom: 8 }}>
                            <div>
                                <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.storeNameText') || 'اسم المحل'}</label>
                                <input type="text" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                    value={config.storeName} onChange={e => setConfig({ ...config, storeName: e.target.value })} />
                            </div>
                            <div>
                                <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.storeNameFontSize') || 'حجم الخط'}</label>
                                <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                    value={config.storeNameFontSize} onChange={e => setConfig({ ...config, storeNameFontSize: Number(e.target.value) || 6 })} min={5} max={16} />
                            </div>
                        </div>
                    )}

                    {/* Name position */}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <label style={{ fontSize: 10, color: 'var(--text-muted)' }}>{t('barcodes.namePosition')}</label>
                        <select style={{ fontSize: 11, padding: '3px 8px', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text-primary)' }}
                            value={config.namePosition} onChange={e => setConfig({ ...config, namePosition: e.target.value as 'top' | 'bottom' })}>
                            <option value="top">{t('barcodes.aboveBarcode')}</option>
                            <option value="bottom">{t('barcodes.belowBarcode')}</option>
                        </select>
                    </div>

                    {/* Advanced toggle */}
                    <button className="btn btn-secondary btn-sm" style={{ marginTop: 8, width: '100%', justifyContent: 'center', fontSize: 11 }}
                        onClick={() => setShowAdvanced(!showAdvanced)}>
                        {showAdvanced ? `▲ ${t('barcodes.hideFineTuning')}` : `▼ ${t('barcodes.showFineTuning')}`}
                    </button>

                    {showAdvanced && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                            {/* Font Sizes */}
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>{t('barcodes.fontSizes')}</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 8 }}>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.name')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.nameFontSize} onChange={e => setConfig({ ...config, nameFontSize: Number(e.target.value) || 6 })} min={5} max={20} />
                                </div>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.sku')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.skuFontSize} onChange={e => setConfig({ ...config, skuFontSize: Number(e.target.value) || 6 })} min={5} max={16} />
                                </div>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.price')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.priceFontSize} onChange={e => setConfig({ ...config, priceFontSize: Number(e.target.value) || 8 })} min={6} max={24} />
                                </div>
                            </div>

                            {/* Padding & Margins */}
                            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>{t('barcodes.spacingMm')}</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 6 }}>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.padX')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.paddingX} onChange={e => setConfig({ ...config, paddingX: Number(e.target.value) })} min={0} step={0.5} />
                                </div>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.padY')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.paddingY} onChange={e => setConfig({ ...config, paddingY: Number(e.target.value) })} min={0} step={0.5} />
                                </div>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.marginTopLabel')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.marginTop} onChange={e => setConfig({ ...config, marginTop: Number(e.target.value) })} min={0} step={0.5} />
                                </div>
                                <div>
                                    <label className="form-label" style={{ fontSize: 10 }}>{t('barcodes.marginBottomLabel')}</label>
                                    <input type="number" className="form-input" style={{ padding: '4px 6px', fontSize: 12 }}
                                        value={config.marginBottom} onChange={e => setConfig({ ...config, marginBottom: Number(e.target.value) })} min={0} step={0.5} />
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ─── Product Selector ─── */}
            <div className="barcode-product-panel">
                <div className="card" style={{ padding: 16, flex: 1, minHeight: 450, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 6 }}>
                        <div className="card-title" style={{ fontSize: 16, margin: 0 }}>
                            📦 {t('barcodes.selectProducts')} {branchName ? ` - ${branchName}` : ''} ({selected.length})
                        </div>
                        {filteredGrouped.length > 0 && (
                            <div style={{ display: 'flex', gap: 6 }}>
                                <button type="button" className="btn btn-sm btn-secondary" onClick={selectAllFiltered} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6 }}>
                                    تحديد الكل ({filteredGrouped.reduce((acc, curr) => acc + curr.variants.length, 0)})
                                </button>
                                <button type="button" className="btn btn-sm btn-secondary" onClick={deselectAllFiltered} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6 }}>
                                    إلغاء التحديد
                                </button>
                            </div>
                        )}
                    </div>
                    <div className="simple-search" style={{ marginBottom: 10 }}>
                        <div className="simple-search__wrap">
                            <span className="simple-search__icon" style={{ fontSize: 18 }}>🔍</span>
                            <input className="simple-search__input" placeholder={t('barcodes.searchProducts')} value={search}
                                onChange={e => setSearch(e.target.value)}
                                style={{ fontSize: 14, padding: '10px 12px' }} />
                            {search && <button className="simple-search__clear" onClick={() => setSearch('')} type="button" style={{ fontSize: 18, padding: 8 }}>✕</button>}
                        </div>
                    </div>
                    <div style={{ flex: 1, overflow: 'auto', paddingRight: 2 }}>
                        {filteredGrouped.map(({ product, variants }) => {
                            const allSelected = variants.every((v: any) => selected.some(s => s.variantId === v.id));
                            const someSelected = variants.some((v: any) => selected.some(s => s.variantId === v.id));
                            const selectedCount = variants.filter((v: any) => selected.some(s => s.variantId === v.id)).length;
                            const isExpanded = expandedGroups.has(product.id);

                            return (
                                <div key={product.id} style={{ marginBottom: 10 }}>
                                    {/* ── Product Group Header ── */}
                                    <div style={{
                                        display: 'flex', alignItems: 'center', gap: 10,
                                        padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                                        minHeight: 64,
                                        background: allSelected ? 'rgba(212,175,55,0.14)' : someSelected ? 'rgba(212,175,55,0.06)' : 'var(--bg-tertiary)',
                                        border: allSelected ? '1.5px solid var(--gold)' : someSelected ? '1.5px solid rgba(212,175,55,0.35)' : '1.5px solid var(--border)',
                                        boxShadow: allSelected ? '0 4px 12px rgba(212,175,55,0.1)' : 'none',
                                        transition: 'all 0.2s ease',
                                    }}>
                                        <input type="checkbox"
                                            checked={allSelected}
                                            ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                                            onChange={() => toggleAllVariants(product)}
                                            style={{ width: 22, height: 22, accentColor: 'var(--gold)', flexShrink: 0 }} />
                                        
                                        {/* Product Thumbnail */}
                                        <div style={{
                                            width: 120, height: 120, borderRadius: 10, overflow: 'hidden',
                                            background: 'var(--bg-primary)', display: 'flex', alignItems: 'center',
                                            justifyContent: 'center', border: '1.5px solid var(--border)',
                                            flexShrink: 0, boxShadow: '0 4px 10px rgba(0,0,0,0.3)'
                                        }} onClick={() => toggleAllVariants(product)}>
                                            {product.imageUrl ? (
                                                <img src={imgSrc(product.imageUrl)} alt="" loading="lazy"
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                            ) : (
                                                <span style={{ fontSize: 48, opacity: 0.35 }}>📦</span>
                                            )}
                                        </div>

                                        <div style={{ flex: 1, minWidth: 0 }} onClick={() => toggleAllVariants(product)}>
                                            <div style={{
                                                fontSize: 15,
                                                fontWeight: 700,
                                                lineHeight: 1.3,
                                                display: '-webkit-box',
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: 'vertical',
                                                wordBreak: 'break-word',
                                                overflow: 'hidden',
                                                color: 'var(--text-primary)'
                                            }}>
                                                {product.name}
                                            </div>
                                            
                                            {/* Category & Brand badges */}
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4, alignItems: 'center' }}>
                                                {product.category && (
                                                    <span style={{
                                                        fontSize: 10,
                                                        color: 'var(--gold)',
                                                        background: 'rgba(212,175,55,0.08)',
                                                        border: '1px solid rgba(212,175,55,0.25)',
                                                        padding: '1px 6px',
                                                        borderRadius: 4,
                                                        fontWeight: 600
                                                    }}>
                                                        {product.category.nameAr || product.category.name}
                                                    </span>
                                                )}
                                                {product.brand && (
                                                    <span style={{
                                                        fontSize: 10,
                                                        color: 'var(--text-secondary)',
                                                        background: 'rgba(255,255,255,0.04)',
                                                        border: '1px solid rgba(255,255,255,0.08)',
                                                        padding: '1px 6px',
                                                        borderRadius: 4,
                                                        fontWeight: 500
                                                    }}>
                                                        {product.brand}
                                                    </span>
                                                )}
                                            </div>

                                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span>{variants.length} {variants.length === 1 ? 'خيارات' : 'خيارات'}</span>
                                                {someSelected && <span style={{ color: 'var(--gold)', fontWeight: 600 }}>• تم تحديد {selectedCount}</span>}
                                            </div>
                                        </div>

                                        {/* Group copies input (when some selected) */}
                                        {someSelected && (
                                            <div className="qty-pill" onClick={e => e.stopPropagation()}>
                                                <button type="button" className="qty-pill-btn"
                                                    onClick={() => {
                                                        const currentCopies = selected.find(s => variants.some((v: any) => v.id === s.variantId))?.copies || 1;
                                                        updateAllCopies(product, Math.max(1, currentCopies - 1));
                                                    }}
                                                    disabled={(selected.find(s => variants.some((v: any) => v.id === s.variantId))?.copies || 1) <= 1}>−</button>
                                                <input type="number"
                                                    className="qty-pill-input"
                                                    value={selected.find(s => variants.some((v: any) => v.id === s.variantId))?.copies || 1}
                                                    onChange={e => updateAllCopies(product, Math.max(1, Number(e.target.value) || 1))}
                                                    title="عدد النسخ لجميع الخيارات" />
                                                <button type="button" className="qty-pill-btn"
                                                    onClick={() => {
                                                        const currentCopies = selected.find(s => variants.some((v: any) => v.id === s.variantId))?.copies || 1;
                                                        updateAllCopies(product, currentCopies + 1);
                                                    }}>+</button>
                                            </div>
                                        )}
                                        <button onClick={(e) => { e.stopPropagation(); toggleGroup(product.id); }}
                                            style={{
                                                background: isExpanded ? 'var(--gold)' : 'var(--bg-secondary)',
                                                border: '1px solid var(--border)',
                                                cursor: 'pointer', fontSize: 11,
                                                color: isExpanded ? '#000' : 'var(--text-muted)',
                                                padding: '6px', borderRadius: 8, width: 30, height: 30,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                transition: 'all 0.2s',
                                                flexShrink: 0
                                            }}>
                                            {isExpanded ? '▲' : '▼'}
                                        </button>
                                    </div>

                                    {/* ── Individual Variants (expanded) ── */}
                                    {isExpanded && (
                                        <div style={{
                                            paddingInlineStart: 12,
                                            marginTop: 6,
                                            borderInlineStart: '2px dashed var(--border)',
                                            marginLeft: 8,
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 4
                                        }}>
                                            {variants.map((variant: any) => {
                                                const isSelected = selected.some(s => s.variantId === variant.id);
                                                const sel = selected.find(s => s.variantId === variant.id);
                                                return (
                                                    <div key={variant.id} style={{
                                                        display: 'flex', alignItems: 'center', gap: 10,
                                                        padding: '10px 12px', borderRadius: 8, cursor: 'pointer',
                                                        minHeight: 46,
                                                        background: isSelected ? 'rgba(212,175,55,0.08)' : 'rgba(255,255,255,0.01)',
                                                        border: isSelected ? '1.5px solid rgba(212,175,55,0.3)' : '1.5px solid transparent',
                                                        transition: 'all 0.15s',
                                                    }} onClick={() => toggleProduct(product, variant)}>
                                                        <input type="checkbox" checked={isSelected}
                                                            onChange={() => toggleProduct(product, variant)}
                                                            onClick={e => e.stopPropagation()}
                                                            style={{ width: 18, height: 18, accentColor: 'var(--gold)', flexShrink: 0 }} />
                                                        
                                                        <div style={{ flex: 1, minWidth: 0 }}>
                                                            <div style={{ fontSize: 13, color: 'var(--text-primary)', fontFamily: 'monospace', fontWeight: 600, letterSpacing: '0.3px', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                                                <span>{variant.sku}</span>
                                                                {variant.size && (
                                                                    <span style={{ fontSize: 10, background: 'rgba(139, 92, 246, 0.12)', color: 'var(--purple)', border: '1px solid rgba(139, 92, 246, 0.25)', padding: '1px 5px', borderRadius: 4, fontWeight: 700 }}>
                                                                        {variant.size}
                                                                    </span>
                                                                )}
                                                                {variant.color && (
                                                                    <span style={{ fontSize: 10, background: 'rgba(255,255,255,0.04)', color: 'var(--text-secondary)', border: '1px solid rgba(255,255,255,0.08)', padding: '1px 5px', borderRadius: 4 }}>
                                                                        {variant.color}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            
                                                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                                                <span style={{ color: 'var(--gold)', fontWeight: 600 }}>{fmtPrice(Number(variant.salePrice))} {t('common.lyd')}</span>
                                                                {variant.quantity !== undefined && (
                                                                    <span style={{
                                                                        fontSize: 11,
                                                                        background: variant.quantity > 5 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                                                                        color: variant.quantity > 5 ? 'var(--green)' : 'var(--red)',
                                                                        border: `1.5px solid ${variant.quantity > 5 ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
                                                                        padding: '1px 6px',
                                                                        borderRadius: 4,
                                                                        fontWeight: 600
                                                                    }}>
                                                                        {t('common.quantity') || 'الكمية'}: {variant.quantity}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {isSelected && sel && (
                                                            <div className="qty-pill" onClick={e => e.stopPropagation()}>
                                                                <button type="button" className="qty-pill-btn"
                                                                    onClick={() => updateCopies(variant.id, Math.max(1, (sel.copies || 1) - 1))}
                                                                    disabled={(sel.copies || 1) <= 1}>−</button>
                                                                <input type="number"
                                                                    className="qty-pill-input"
                                                                    value={sel.copies}
                                                                    onChange={e => updateCopies(variant.id, Math.max(1, Number(e.target.value) || 1))}
                                                                    title="عدد النسخ" />
                                                                <button type="button" className="qty-pill-btn"
                                                                    onClick={() => updateCopies(variant.id, (sel.copies || 1) + 1)}>+</button>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {!selectedBranchId ? (
                            <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--gold)', fontSize: 16, fontWeight: 600 }}>
                                📍 الرجاء اختيار فرع من القائمة العلوية لعرض المنتجات
                            </div>
                        ) : filteredGrouped.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)', fontSize: 13 }}>
                                {t('barcodes.noProducts')}
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>

            {/* ═══ RIGHT PANEL: Preview + Export ═══ */}
            <div className="barcode-preview-panel">
                {/* Actions bar */}
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, fontSize: 13, color: 'var(--text-secondary)', minWidth: 0 }}>
                        {labels.length} {labels.length === 1 ? t('barcodes.labelSingle') : t('barcodes.labelPlural')} • {config.width}×{config.height}{t('barcodes.mm')} • {t('barcodes.xScaleLabel')} {config.barcodeXScale}
                    </div>
                    <button className="btn btn-secondary" onClick={exportPDF}
                        disabled={labels.length === 0 || exporting}
                        style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        {exporting ? '⏳...' : '📄 PDF'}
                    </button>
                    <button className="btn btn-primary" onClick={printDirect}
                        disabled={labels.length === 0}
                        style={{ whiteSpace: 'nowrap' }}>
                        🖨️ {t('barcodes.printDirect')}
                    </button>
                </div>

                {/* Print instructions banner */}
                {labels.length > 0 && (
                    <div style={{
                        marginTop: 10,
                        padding: '10px 14px',
                        background: 'rgba(212, 175, 55, 0.12)',
                        border: '1px solid rgba(212, 175, 55, 0.3)',
                        borderRadius: 8,
                        fontSize: 12,
                        color: 'var(--gold)',
                        lineHeight: 1.5,
                        direction: 'rtl',
                        textAlign: 'right'
                    }}>
                        💡 <strong>تعليمات الهامش والطباعة للماكينة الحرارية:</strong>
                        <ul style={{ margin: '4px 0 0 0', paddingRight: 18, listStyleType: 'disc' }}>
                            <li>في شاشة الطباعة، تأكد من ضبط <strong>الهوامش (Margins)</strong> على <strong>بلا (None)</strong> لكي يطبع على الحجم بالملي وبدون فراغ.</li>
                            <li>تأكد من إيقاف خيار <strong>الرؤوس والتذييلات (Headers and Footers)</strong>.</li>
                            <li>تأكد من اختيار <strong>حجم الورق الصحيح</strong> المقارب لحجم الملصق الخاص بك (مثال: 50x30mm).</li>
                            <li>إذا خرجت الطباعة بشكل مقلوب أو جانبي، قم بتفعيل خيار <strong>🔄 Swap Page Orientation</strong> من القائمة الجانبية.</li>
                        </ul>
                    </div>
                )}

                {/* 1:1 Preview */}
                <div className="card" style={{ padding: 20, flex: 1, overflow: 'auto' }}>
                    <div className="card-title" style={{ marginBottom: 12 }}>👁️ {t('barcodes.previewActualSize')}</div>
                    {labels.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                            <div style={{ fontSize: 32, marginBottom: 8 }}>🏷️</div>
                            {t('barcodes.noProducts')}
                        </div>
                    ) : (
                        <div ref={previewRef} style={{
                            display: 'flex',
                            flexDirection: config.thermalMode ? 'column' : 'row',
                            flexWrap: config.thermalMode ? 'nowrap' : 'wrap',
                            alignItems: config.thermalMode ? 'center' : 'flex-start',
                            gap: 6,
                            background: '#ffffff', padding: 12, borderRadius: 8,
                        }}>
                            {labels.map((label, idx) => (
                                <div key={`${label.variantId}-${idx}`} style={{
                                    width: mmToPx(config.width),
                                    height: mmToPx(config.height),
                                    border: '1px dashed #bbb',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    overflow: 'hidden',
                                    padding: `${mmToPx(config.paddingY)}px ${mmToPx(config.paddingX)}px`,
                                    marginTop: config.thermalMode ? 0 : mmToPx(config.marginTop),
                                    marginBottom: config.thermalMode ? 12 : mmToPx(config.marginBottom),
                                    marginLeft: config.thermalMode ? 0 : mmToPx(config.marginLeft),
                                    marginRight: config.thermalMode ? 0 : mmToPx(config.marginRight),
                                    background: '#fff',
                                    boxSizing: 'border-box',
                                }}>
                                    {/* Store name */}
                                    {config.showStoreName && config.storeName && (
                                        <div style={{
                                            fontSize: config.storeNameFontSize,
                                            fontWeight: 800,
                                            color: '#666',
                                            textAlign: 'center',
                                            lineHeight: 1.1,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                            width: '100%',
                                            marginBottom: 1,
                                        }}>
                                            {config.storeName}
                                        </div>
                                    )}

                                    {/* Name top */}
                                    {config.showName && config.namePosition === 'top' && (
                                        <div style={{
                                            fontSize: config.nameFontSize,
                                            fontWeight: 700,
                                            color: '#000',
                                            textAlign: 'center',
                                            lineHeight: 1.1,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                            width: '100%',
                                            marginBottom: 1,
                                        }}>
                                            {label.productName}{label.size ? ` ${label.size}` : ''}{label.color ? ` ${label.color}` : ''}
                                        </div>
                                    )}

                                    {/* Barcode */}
                                    {config.showBarcode && (
                                        <>
                                            <canvas
                                                ref={el => registerCanvas(el, label.sku)}
                                                style={{
                                                    maxWidth: '100%',
                                                    height: mmToPx(config.barcodeHeight),
                                                    objectFit: 'contain',
                                                }}
                                            />
                                            {!isBarcodeCompatible(label.sku) && (
                                                <div style={{ fontSize: 6, color: '#cc0000', marginTop: -1 }}>{t('barcodes.nonAsciiSku')}</div>
                                            )}
                                        </>
                                    )}

                                    {/* SKU text */}
                                    {config.showSku && (
                                        <div style={{
                                            fontSize: config.skuFontSize,
                                            color: !isBarcodeCompatible(label.sku) ? '#cc0000' : '#333',
                                            fontFamily: 'monospace',
                                            letterSpacing: 0.5,
                                            marginTop: 1,
                                        }}>
                                            {label.sku}
                                        </div>
                                    )}

                                    {/* Price (rounded UP to 5) */}
                                    {config.showPrice && (
                                        <div style={{
                                            fontSize: config.priceFontSize,
                                            fontWeight: 800,
                                            color: '#000',
                                            marginTop: 1,
                                        }}>
                                            {fmtPrice(label.salePrice)} {t('common.lyd')}
                                        </div>
                                    )}

                                    {/* Name bottom */}
                                    {config.showName && config.namePosition === 'bottom' && (
                                        <div style={{
                                            fontSize: config.nameFontSize,
                                            fontWeight: 700,
                                            color: '#000',
                                            textAlign: 'center',
                                            lineHeight: 1.1,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                            width: '100%',
                                            marginTop: 1,
                                        }}>
                                            {label.productName}{label.size ? ` ${label.size}` : ''}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
