'use client';
import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '../../lib/store';
import { inventoryApi, branchesApi } from '../../lib/api';
import { useSocket } from '../../lib/useSocket';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';

const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000` : 'http://localhost:4000');
interface GroupedProduct {
    productId: string;
    productName: string;
    brand: string;
    imageUrl?: string;
    branchId: string;
    branchName: string;
    totalQuantity: number;
    lowStockCount: number;
    inventoryValue: number;  // = sum of (batch.costLydAtPurchase × batch.quantity)
    costPrice: number;
    salePrice: number;
    variants: {
        variantId: string;
        sku: string;
        size: string;
        color: string;
        quantity: number;
        lowStockThreshold: number;
        costPrice: number;
        salePrice: number;
    }[];
}

type ViewMode = 'grouped' | 'detailed';

export default function InventoryPage() {
    const { token, selectedBranchId, user } = useAuthStore();
    const { on } = useSocket();
    const toast = useToast();
    const { t } = useTranslation();
    const searchParams = useSearchParams();
    const initialSearch = searchParams.get('search') || '';
    const [groups, setGroups] = useState<GroupedProduct[]>([]);
    const [flatInventory, setFlatInventory] = useState<any[]>([]);
    const [alerts, setAlerts] = useState<any[]>([]);
    const [lowStockAlerts, setLowStockAlerts] = useState<any[]>([]);
    const [branches, setBranches] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState(initialSearch);
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [viewMode, setViewMode] = useState<ViewMode>('grouped');
    const [stockFilter, setStockFilter] = useState<'all' | 'inStock' | 'lowStock' | 'outOfStock'>('all');
    const [expanded, setExpanded] = useState<string | null>(null);
    const [showRestock, setShowRestock] = useState<{ variantId: string; branchId: string; sku: string } | null>(null);
    const [restockQty, setRestockQty] = useState(0);
    const [previewModal, setPreviewModal] = useState<string | null>(null);
    const [stockToast, setStockToast] = useState<string | null>(null);
    const [alertsOpen, setAlertsOpen] = useState(false);
    const [writeOff, setWriteOff] = useState<{ variantId: string; branchId: string; sku: string; label: string; max: number } | null>(null);
    const [woQty, setWoQty] = useState(1);
    const [woReason, setWoReason] = useState('');
    const [woNote, setWoNote] = useState('');
    const [woSaving, setWoSaving] = useState(false);
    const WO_REASONS = [
        { key: 'DAMAGED', label: 'تالف', icon: '💔' },
        { key: 'DEFECT', label: 'عيب تصنيع', icon: '🧵' },
        { key: 'LOST', label: 'مفقود', icon: '🔍' },
        { key: 'THEFT', label: 'سرقة', icon: '🚨' },
        { key: 'SAMPLE', label: 'عينة / هدية', icon: '🎁' },
        { key: 'COUNT_FIX', label: 'تصحيح جرد', icon: '📋' },
        { key: 'OTHER', label: 'أخرى', icon: '✏️' },
    ];
    const openWriteOff = (d: { variantId: string; branchId: string; sku: string; label: string; max: number }) => {
        setWriteOff(d); setWoQty(1); setWoReason(''); setWoNote('');
    };
    const handleWriteOff = async () => {
        if (!token || !writeOff || !woReason || woQty < 1) return;
        if (woReason === 'OTHER' && !woNote.trim()) { toast.error('اكتب السبب'); return; }
        setWoSaving(true);
        try {
            const r = WO_REASONS.find(x => x.key === woReason)?.label || woReason;
            await inventoryApi.writeOff(token, { variantId: writeOff.variantId, branchId: writeOff.branchId, quantity: woQty, reason: r, note: woNote.trim() || undefined });
            toast.success(`تم تنقيص ${woQty} — ${r}`);
            setWriteOff(null);
            loadData();
        } catch (err: any) { toast.error(err.message); }
        finally { setWoSaving(false); }
    };

    const branchId = selectedBranchId || user?.branch?.id;
    const canManage = ['OWNER', 'MANAGER'].includes(user?.role || '');

    const imgSrc = (imageUrl?: string) => {
        if (!imageUrl) return '';
        if (imageUrl.startsWith('http')) return imageUrl;
        return `${API_URL}${imageUrl}`;
    };

    // Debounce search
    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 280);
        return () => clearTimeout(timer);
    }, [search]);

    // Reset restock quantity to 1 when modal opens
    useEffect(() => {
        if (showRestock) {
            setRestockQty(1);
        }
    }, [showRestock]);

    const loadData = async () => {
        if (!token) return;
        try {
            // Build backend search filters
            const backendFilters: Record<string, string | boolean | undefined> = {};
            if (debouncedSearch) backendFilters.search = debouncedSearch;
            if (stockFilter === 'lowStock') backendFilters.lowStock = true;

            const [grouped, flat, al, ls, br] = await Promise.all([
                inventoryApi.grouped(token, branchId || undefined, backendFilters),
                inventoryApi.findAll(token, branchId || undefined),
                inventoryApi.alerts(token).catch(() => []),
                inventoryApi.lowStock(token, branchId || undefined).catch(() => []),
                branchesApi.findAll(token).catch(() => []),
            ]);
            setGroups(grouped);
            setFlatInventory(flat);
            setAlerts(al);
            setLowStockAlerts(ls);
            setBranches(br);
        } catch (err) { console.error(err); }
        finally { setLoading(false); }
    };

    useEffect(() => { loadData(); }, [token, branchId, debouncedSearch, stockFilter]);
    useEffect(() => {
        const unsub1 = on('inventory.updated', () => loadData());
        const unsub2 = on('stock.alert', (data: any) => {
            setStockToast(`⚠️ Low stock: ${data.message || 'Item below threshold'}`);
            setTimeout(() => setStockToast(null), 5000);
            loadData();
        });
        return () => { unsub1(); unsub2(); };
    }, [on]);

    const handleRestock = async () => {
        if (!token || !showRestock) return;
        try {
            await inventoryApi.restock(token, {
                variantId: showRestock.variantId,
                branchId: showRestock.branchId,
                quantity: restockQty,
            });
            setShowRestock(null);
            setRestockQty(0);
            loadData();
        } catch (err: any) { toast.error(err.message); }
    };

    const fmt = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // ─── FILTERING ───
    const q = debouncedSearch.toLowerCase();

    // Groups — apply client-side stock filter on top of backend results
    const filteredGroups = useMemo(() => {
        return groups.filter(g => {
            // Default view hides 0-stock products (they go to Archive)
            if (stockFilter === 'all' && g.totalQuantity <= 0) return false;
            if (stockFilter === 'inStock' && g.totalQuantity <= 0) return false;
            if (stockFilter === 'outOfStock' && g.totalQuantity > 0) return false;
            if (stockFilter === 'lowStock' && !(g.totalQuantity > 0 && g.totalQuantity <= 1)) return false;
            return true;
        });
    }, [groups, stockFilter]);

    const filteredFlat = useMemo(() => {
        return flatInventory.filter(item => {
            const v = item.variant || {};
            // Text search across all fields
            if (q) {
                const matchSearch =
                    (v.product?.name || '').toLowerCase().includes(q) ||
                    (v.sku || '').toLowerCase().includes(q) ||
                    (v.size || '').toLowerCase().includes(q) ||
                    (v.color || '').toLowerCase().includes(q) ||
                    (v.product?.brand || '').toLowerCase().includes(q);
                if (!matchSearch) return false;
            }
            // Stock filter — default hides 0-stock (archive)
            if (stockFilter === 'all' && item.quantity <= 0) return false;
            if (stockFilter === 'inStock' && item.quantity <= 0) return false;
            if (stockFilter === 'outOfStock' && item.quantity > 0) return false;
            if (stockFilter === 'lowStock' && item.quantity > (item.lowStockThreshold || 5)) return false;
            return true;
        });
    }, [flatInventory, q, stockFilter]);

    // ─── STATS ───
    const totalProducts = filteredGroups.length;
    const totalStock = filteredGroups.reduce((s, g) => s + g.totalQuantity, 0);
    const lowStockProducts = filteredGroups.filter(g => g.totalQuantity > 0 && g.totalQuantity <= 1).length;
    const totalValue = filteredGroups.reduce((s, g) => s + (g.inventoryValue || 0), 0);
    const totalSaleValue = filteredGroups.reduce((s, g) => s + ((g as any).saleValue || 0), 0);

    if (loading) return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>{t('common.loading')}</div>;

    return (
        <div>
            {/* KPI Summary */}
            <div className="kpi-grid" style={{ marginBottom: 20 }}>
                <div className="kpi-card">
                    <div className="kpi-label">{t('inventory.products')}</div>
                    <div className="kpi-value">{totalProducts}</div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-label">{t('inventory.totalStock')}</div>
                    <div className="kpi-value">{totalStock.toLocaleString()}</div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-label">{t('inventory.lowStock')}</div>
                    <div className="kpi-value" style={{ color: lowStockProducts > 0 ? 'var(--red)' : 'var(--green)' }}>
                        {lowStockProducts}
                    </div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-label">{t('inventory.inventoryValue')}</div>
                    <div className="kpi-value" style={{ fontSize: 18 }}>{fmt(totalValue)} {t('common.lyd')}</div>
                </div>
                <div className="kpi-card">
                    <div className="kpi-label">{t('inventory.saleValue') || 'قيمة المبيعات'}</div>
                    <div className="kpi-value" style={{ fontSize: 18, color: 'var(--green)' }}>{fmt(totalSaleValue)} {t('common.lyd')}</div>
                </div>
            </div>

            {/* ─── TOOLBAR (Sales-page style) ─── */}
            <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                {/* Search Input */}
                <div className="simple-search" style={{ minWidth: 200, maxWidth: 320, flex: 1 }}>
                    <div className="simple-search__wrap">
                        <span className="simple-search__icon">🔍</span>
                        <input
                            type="text"
                            className="simple-search__input"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder={t('inventory.searchPlaceholder')}
                            autoComplete="off"
                            spellCheck={false}
                            autoFocus
                        />
                        {search && (
                            <button
                                className="simple-search__clear"
                                onClick={() => setSearch('')}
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

                {/* Right side: count + view toggle + refresh */}
                <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                        {viewMode === 'grouped' ? filteredGroups.length : filteredFlat.length} {t('inventory.title')}
                    </span>
                    {/* View toggle */}
                    <div className="view-switcher">
                        <button
                            className={`view-switcher__btn ${viewMode === 'grouped' ? 'view-switcher__btn--active' : ''}`}
                            onClick={() => setViewMode('grouped')}
                        >{t('inventory.grouped')}</button>
                        <button
                            className={`view-switcher__btn ${viewMode === 'detailed' ? 'view-switcher__btn--active' : ''}`}
                            onClick={() => setViewMode('detailed')}
                        >{t('inventory.detailed')}</button>
                    </div>
                    <button className="btn btn-secondary btn-sm" onClick={loadData}>🔄</button>
                </div>
            </div>

            {/* Real-time stock toast */}
            {stockToast && (
                <div style={{
                    position: 'fixed', top: 20, insetInlineEnd: 20, zIndex: 9999,
                    background: 'rgba(239,68,68,0.95)', color: 'white',
                    padding: '12px 20px', borderRadius: 10, fontSize: 14, fontWeight: 600,
                    boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
                    animation: 'fadeIn 0.3s ease',
                }}>
                    {stockToast}
                </div>
            )}

            {/* Low Stock Alerts Panel */}
            {lowStockAlerts.length > 0 && stockFilter === 'all' && (
                <div className="card" style={{ marginBottom: 16, padding: alertsOpen ? undefined : '10px 16px', borderInlineStart: '3px solid var(--gold)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => setAlertsOpen(o => !o)}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>⚠️ {t('dashboard.lowStockAlerts')}</span>
                        <span className="badge badge-gold">{lowStockAlerts.length}</span>
                        <span style={{ flex: 1 }} />
                        <button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); setStockFilter('lowStock'); }}>عرض المنخفض فقط</button>
                        <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{alertsOpen ? '▲ إخفاء' : '▼ عرض'}</span>
                    </div>
                    {alertsOpen && (<>
                    <div className="table-container" style={{ marginTop: 10, maxHeight: 280, overflowY: 'auto' }}>
                        <table>
                            <thead>
                                <tr style={{ fontSize: 11 }}>
                                    <th>{t('inventory.th.product')}</th><th>{t('inventory.th.branch')}</th><th>{t('inventory.th.qty')}</th><th>{t('inventory.th.status')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lowStockAlerts.slice(0, 15).map((a: any) => (
                                    <tr key={`${a.productId}-${a.branchId}`}
                                        style={{ cursor: 'pointer' }}
                                        onClick={() => setExpanded(`${a.productId}__${a.branchId}`)}>
                                        <td style={{ fontSize: 12, fontWeight: 600 }}>
                                            {a.productName || '—'}
                                            {a.brand && <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginInlineStart: 6 }}>{a.brand}</span>}
                                        </td>
                                        <td style={{ fontSize: 12 }}>{a.branchName || '—'}</td>
                                        <td style={{ fontWeight: 700, color: Number(a.totalQuantity) === 0 ? 'var(--red)' : 'var(--gold)' }}>{a.totalQuantity}</td>
                                        <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>≤ {a.threshold}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {lowStockAlerts.length > 15 && (
                        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                            +{lowStockAlerts.length - 15} {t('common.more')}
                        </div>
                    )}
                    </>)}
                </div>
            )}

            {/* ═══ GROUPED VIEW ═══ */}
            {viewMode === 'grouped' && (
                <div className="card">
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th style={{ width: 28 }}></th>
                                    <th style={{ width: 48 }}></th>
                                    <th>{t('inventory.th.product')}</th>
                                    {!branchId && <th>{t('inventory.th.branch')}</th>}
                                    <th>{t('inventory.th.qty')}</th>
                                    <th>{t('common.total')}</th>
                                    <th>{t('inventory.th.value')}</th>
                                    <th>{t('inventory.th.status')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredGroups.map(group => {
                                    const key = `${group.productId}__${group.branchId}`;
                                    const isExpanded = expanded === key;
                                    const groupValue = group.inventoryValue || 0; // historical cost from backend, NEVER uses salePrice
                                    // Product-level status: based on TOTAL quantity, not individual sizes
                                    const isOut = group.totalQuantity === 0;
                                    const isLow = group.totalQuantity > 0 && group.totalQuantity <= 1;
                                    return (
                                        <React.Fragment key={key}>
                                            <tr style={{ cursor: 'pointer' }}
                                                onClick={() => setExpanded(isExpanded ? null : key)}>
                                                <td style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>
                                                    {isExpanded ? '▼' : '▶'}
                                                </td>
                                                 {/* Thumbnail */}
                                                 <td>
                                                     <div style={{
                                                         width: 140, height: 140, borderRadius: 12, overflow: 'hidden',
                                                         background: 'var(--bg-tertiary)', display: 'flex', alignItems: 'center',
                                                         justifyContent: 'center', border: '1px solid var(--border)',
                                                         cursor: group.imageUrl ? 'pointer' : 'default',
                                                     }} onClick={(e) => { e.stopPropagation(); group.imageUrl && setPreviewModal(imgSrc(group.imageUrl)); }}>
                                                         {group.imageUrl ? (
                                                             <img src={imgSrc(group.imageUrl)} alt="" loading="lazy"
                                                                 style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                         ) : (
                                                             <span style={{ fontSize: 32, opacity: 0.3 }}>📦</span>
                                                         )}
                                                     </div>
                                                 </td>
                                                <td>
                                                    <div style={{ fontWeight: 600 }}>{group.productName}</div>
                                                    {group.brand && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{group.brand}</div>}
                                                </td>
                                                {!branchId && <td style={{ fontSize: 13 }}>{group.branchName}</td>}
                                                {/* ─── SIZE CHIPS ─── */}
                                                <td>
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                                        {group.variants.map((v, vi) => {
                                                            const isVarOut = v.quantity === 0;
                                                            // Only show red if the PRODUCT total is <= 1
                                                            const showRed = isLow || isOut;
                                                            return (
                                                                <span key={v.variantId} style={{ display: 'inline-flex', alignItems: 'center' }}>
                                                                    <span style={{
                                                                        fontSize: 12, fontWeight: 600,
                                                                        padding: '1px 7px', borderRadius: 5,
                                                                        background: isVarOut ? 'rgba(239,68,68,0.18)' : showRed ? 'rgba(239,68,68,0.10)' : 'rgba(255,255,255,0.05)',
                                                                        color: isVarOut ? '#ef4444' : showRed ? '#ef4444' : 'var(--text-primary)',
                                                                        border: `1px solid ${isVarOut || showRed ? 'rgba(239,68,68,0.35)' : 'var(--border)'}`,
                                                                    }}>
                                                                        {v.size || v.color || 'STD'}{' '}
                                                                        <span style={{ fontWeight: 800, opacity: isVarOut ? 0.6 : 1 }}>({v.quantity})</span>
                                                                    </span>
                                                                    {vi < group.variants.length - 1 && (
                                                                        <span style={{ margin: '0 2px', color: 'var(--text-muted)', fontSize: 10 }}>•</span>
                                                                    )}
                                                                </span>
                                                            );
                                                        })}
                                                    </div>
                                                </td>
                                                <td style={{
                                                    fontWeight: 700, fontSize: 15,
                                                    color: isOut ? '#ef4444' : isLow ? 'var(--gold)' : 'var(--text-primary)',
                                                }}>
                                                    {group.totalQuantity}
                                                </td>
                                                <td style={{ color: 'var(--gold)', fontWeight: 500, whiteSpace: 'nowrap' }}>{fmt(groupValue)}</td>
                                                <td>
                                                    {isOut ? <span className="badge badge-red">{t('inventory.hasOut')}</span>
                                                        : isLow ? <span className="badge badge-gold">{t('inventory.statusLow')}</span>
                                                            : <span className="badge badge-green">{t('inventory.statusOk')}</span>}
                                                </td>
                                            </tr>

                                            {/* Expanded detail */}
                                            {isExpanded && (
                                                <tr key={`${key}-exp`}>
                                                    <td colSpan={branchId ? 7 : 8} style={{ padding: 0, background: 'var(--bg-tertiary)' }}>
                                                        <div style={{ padding: 14 }}>
                                                            <table>
                                                                <thead>
                                                                    <tr>
                                                                        <th>SKU</th><th>Size</th><th>Color</th><th>Qty</th>
                                                                        <th>Cost</th><th>Sale</th><th>Value</th><th>Status</th>
                                                                        {canManage && <th></th>}
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    {group.variants.map(v => {
                                                                        const isLow = v.quantity <= v.lowStockThreshold;
                                                                        const isOut = v.quantity === 0;
                                                                        return (
                                                                            <tr key={v.variantId}>
                                                                                <td><span className="badge badge-gold">{v.sku}</span></td>
                                                                                <td style={{ fontWeight: 600 }}>{v.size || '—'}</td>
                                                                                <td>{v.color || '—'}</td>
                                                                                <td style={{ fontWeight: 700, color: isOut ? '#ef4444' : isLow ? 'var(--gold)' : 'var(--text-primary)' }}>{v.quantity}</td>
                                                                                <td>{fmt(v.costPrice)}</td>
                                                                                <td>{fmt(v.salePrice)}</td>
                                                                                <td style={{ color: 'var(--gold)' }}>{fmt(v.quantity * v.salePrice)}</td>
                                                                                <td>{isOut ? <span className="badge badge-red">OUT</span> : isLow ? <span className="badge badge-red">LOW</span> : <span className="badge badge-green">OK</span>}</td>
                                                                                {canManage && (
                                                                                    <td style={{ whiteSpace: 'nowrap' }}>
                                                                                        <button className="btn btn-primary btn-sm"
                                                                                            onClick={() => setShowRestock({ variantId: v.variantId, branchId: group.branchId, sku: v.sku })}>
                                                                                            📦 Restock
                                                                                        </button>
                                                                                        <button className="btn btn-secondary btn-sm" style={{ marginInlineStart: 6, color: '#ef4444' }}
                                                                                            disabled={v.quantity <= 0}
                                                                                            onClick={() => openWriteOff({ variantId: v.variantId, branchId: group.branchId, sku: v.sku, label: `${group.productName} — ${v.size || v.color || 'STD'}`, max: v.quantity })}>
                                                                                            ➖ تنقيص
                                                                                        </button>
                                                                                    </td>
                                                                                )}
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                                {filteredGroups.length === 0 && (
                                    <tr><td colSpan={branchId ? 7 : 8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                                        {search || stockFilter !== 'all' ? t('inventory.noMatch') : t('inventory.noData')}
                                    </td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* ═══ DETAILED VIEW ═══ */}
            {viewMode === 'detailed' && (
                <div className="card">
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th>{t('inventory.sku')}</th><th>{t('inventory.th.product')}</th><th>{t('inventory.size')}</th><th>{t('inventory.color')}</th>
                                    {!branchId && <th>{t('inventory.th.branch')}</th>}
                                    <th>{t('inventory.th.qty')}</th><th>{t('inventory.th.cost')}</th><th>{t('inventory.th.sale')}</th><th>{t('inventory.th.value')}</th><th>{t('inventory.th.status')}</th>
                                    {canManage && <th></th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredFlat.map((item, i) => {
                                    const v = item.variant || {};
                                    const qty = item.quantity || 0;
                                    const threshold = item.lowStockThreshold || 5;
                                    const isOut = qty === 0;
                                    const isLow = qty <= threshold;
                                    return (
                                        <tr key={i}>
                                            <td><span className="badge badge-gold">{v.sku || '—'}</span></td>
                                            <td style={{ fontWeight: 600 }}>{v.product?.name || '—'}</td>
                                            <td>{v.size || '—'}</td>
                                            <td>{v.color || '—'}</td>
                                            {!branchId && <td>{item.branch?.name || '—'}</td>}
                                            <td style={{ fontWeight: 700, color: isOut ? '#ef4444' : isLow ? 'var(--gold)' : 'var(--text-primary)' }}>{qty}</td>
                                            <td>{fmt(v.costPrice)}</td>
                                            <td>{fmt(v.salePrice)}</td>
                                            <td style={{ color: 'var(--gold)' }}>{fmt(qty * Number(v.salePrice || 0))}</td>
                                            <td>{isOut ? <span className="badge badge-red">OUT</span> : isLow ? <span className="badge badge-red">LOW</span> : <span className="badge badge-green">OK</span>}</td>
                                            {canManage && (
                                                <td style={{ whiteSpace: 'nowrap' }}>
                                                    <button className="btn btn-primary btn-sm"
                                                        onClick={() => setShowRestock({ variantId: item.variantId, branchId: item.branchId, sku: v.sku })}>
                                                        📦
                                                    </button>
                                                    <button className="btn btn-secondary btn-sm" style={{ marginInlineStart: 6, color: '#ef4444' }} title="تنقيص"
                                                        disabled={qty <= 0}
                                                        onClick={() => openWriteOff({ variantId: item.variantId, branchId: item.branchId, sku: v.sku, label: `${v.product?.name || ''} — ${v.size || v.color || 'STD'}`, max: qty })}>
                                                        ➖
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                                {filteredFlat.length === 0 && (
                                    <tr><td colSpan={branchId ? 10 : 11} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                                        {t('inventory.noData')}
                                    </td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Restock Modal */}
            {showRestock && (
                <div className="modal-overlay" onClick={() => setShowRestock(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <h2>📦 {t('inventory.totalStock')}</h2>
                        <div style={{ marginBottom: 16 }}>
                            <span className="badge badge-gold">{showRestock.sku}</span>
                            <span style={{ marginInlineStart: 8, color: 'var(--text-muted)', fontSize: 13 }}>
                                Branch: {branches.find(b => b.id === showRestock.branchId)?.name || showRestock.branchId}
                            </span>
                        </div>
                        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            <label className="form-label">{t('common.quantity')}</label>
                            <div className="qty-pill-lg">
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 20 }}
                                    onClick={() => setRestockQty(prev => Math.max(1, prev - 1))}
                                    disabled={restockQty <= 1}>−</button>
                                <input type="number" className="qty-pill-input-lg" min={1} value={restockQty || ''}
                                    onChange={e => setRestockQty(Number(e.target.value) || 0)}
                                    autoFocus placeholder="Enter quantity" />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 20 }}
                                    onClick={() => setRestockQty(prev => prev + 1)}>+</button>
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                            <button className="btn btn-secondary" style={{ flex: 1 }}
                                onClick={() => setShowRestock(null)}>{t('common.cancel')}</button>
                            <button className="btn btn-primary" style={{ flex: 1 }}
                                onClick={handleRestock} disabled={restockQty <= 0}>📦 Restock</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Write-off Modal */}
            {writeOff && (
                <div className="modal-overlay" onClick={() => !woSaving && setWriteOff(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
                        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>➖ تنقيص من المخزون</h2>
                        <div style={{ padding: 12, borderRadius: 10, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', marginBottom: 16 }}>
                            <div style={{ fontWeight: 600 }}>{writeOff.label}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <span className="badge badge-gold">{writeOff.sku}</span>
                                <span>{branches.find(b => b.id === writeOff.branchId)?.name}</span>
                                <span>المتوفر: <b style={{ color: 'var(--text-primary)' }}>{writeOff.max}</b></span>
                            </div>
                        </div>
                        <label className="form-label">السبب *</label>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8, marginBottom: 16 }}>
                            {WO_REASONS.map(r => (
                                <button key={r.key} type="button" onClick={() => setWoReason(r.key)}
                                    style={{
                                        padding: '10px 8px', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                                        border: `1.5px solid ${woReason === r.key ? 'var(--gold)' : 'var(--border)'}`,
                                        background: woReason === r.key ? 'rgba(212,175,55,0.12)' : 'transparent',
                                        color: woReason === r.key ? 'var(--gold)' : 'var(--text-primary)', transition: 'all .15s',
                                    }}>
                                    <span style={{ marginInlineEnd: 6 }}>{r.icon}</span>{r.label}
                                </button>
                            ))}
                        </div>
                        <div className="form-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                            <label className="form-label">الكمية</label>
                            <div className="qty-pill-lg">
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 20 }} onClick={() => setWoQty(q => Math.max(1, q - 1))} disabled={woQty <= 1}>−</button>
                                <input type="number" className="qty-pill-input-lg" min={1} max={writeOff.max} value={woQty || ''}
                                    onChange={e => setWoQty(Math.min(writeOff.max, Math.max(0, Number(e.target.value) || 0)))} />
                                <button type="button" className="qty-pill-btn" style={{ fontSize: 20 }} onClick={() => setWoQty(q => Math.min(writeOff.max, q + 1))} disabled={woQty >= writeOff.max}>+</button>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>بعد التنقيص: <b style={{ color: writeOff.max - woQty === 0 ? '#ef4444' : 'var(--gold)' }}>{writeOff.max - woQty}</b></div>
                        </div>
                        <div className="form-group">
                            <label className="form-label">ملاحظة {woReason === 'OTHER' ? '*' : '(اختياري)'}</label>
                            <textarea className="form-input" rows={2} value={woNote} onChange={e => setWoNote(e.target.value)} placeholder="مثال: تمزق في الخياطة" />
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
                            <button className="btn btn-secondary" style={{ flex: 1 }} disabled={woSaving} onClick={() => setWriteOff(null)}>{t('common.cancel')}</button>
                            <button className="btn btn-primary" style={{ flex: 1, background: '#dc2626', borderColor: '#dc2626' }}
                                disabled={!woReason || woQty < 1 || woQty > writeOff.max || woSaving} onClick={handleWriteOff}>
                                {woSaving ? '...' : `تأكيد تنقيص ${woQty}`}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Image Preview Modal */}
            {previewModal && (
                <div className="modal-overlay" onClick={() => setPreviewModal(null)}>
                    <div onClick={e => e.stopPropagation()} style={{
                        maxWidth: 400, maxHeight: '70vh', borderRadius: 12, overflow: 'hidden',
                        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
                    }}>
                        <img src={previewModal} alt="Product" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    </div>
                </div>
            )}
        </div>
    );
}
