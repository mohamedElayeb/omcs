'use client';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '../../lib/store';
import { productsApi, salesApi, authApi, inventoryApi, categoriesApi, closingsApi, auditsApi } from '../../lib/api';
import { useSocket } from '../../lib/useSocket';
import { addToOutbox, generateIdempotencyKey } from '../../lib/outbox';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';

// Sanitize SKU for barcode encoding — must match barcodes page logic
const sanitizeForBarcode = (sku: string): string => {
    const ascii = sku.replace(/[^\x20-\x7E]/g, '').trim();
    if (ascii.length >= 3) return ascii;
    let h = 0;
    for (let i = 0; i < sku.length; i++) h = ((h << 5) - h + sku.charCodeAt(i)) | 0;
    return 'OM' + Math.abs(h % 100000000).toString().padStart(8, '0');
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000` : 'http://localhost:4000');

interface CartItem {
    variantId: string;
    sku: string;
    productName: string;
    imageUrl: string;
    size: string;
    color: string;
    salePrice: number;
    costPrice: number;
    quantity: number;
    discount: number;
    stock: number;
}

export default function POSPage() {
    const router = useRouter();
    const { token, user, selectedBranchId, branches, setSelectedBranch } = useAuthStore();
    const { on } = useSocket();
    const toast = useToast();
    const { t } = useTranslation();
    const [products, setProducts] = useState<any[]>([]);
    const [categories, setCategories] = useState<any[]>([]);
    const [inventory, setInventory] = useState<any[]>([]);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [search, setSearch] = useState('');
    const [discountValue, setDiscountValue] = useState(0);
    const [loading, setLoading] = useState(false);
    const [showPinModal, setShowPinModal] = useState(false);
    const [pin, setPin] = useState('');
    const [pinError, setPinError] = useState('');
    const [managerOverrideBy, setManagerOverrideBy] = useState<string | null>(null);
    const [saleResult, setSaleResult] = useState<any>(null);
    const [isOnline, setIsOnline] = useState(true);
    const [paymentMethod, setPaymentMethod] = useState('CASH');
    const [saleNotes, setSaleNotes] = useState('');
    // Bank transfer fields
    const [transferRef, setTransferRef] = useState('');
    const [transferBank, setTransferBank] = useState('');
    // Delivery fields
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [deliveryAddress, setDeliveryAddress] = useState('');
    const [deliveryCity, setDeliveryCity] = useState('');
    const [deliveryCompany, setDeliveryCompany] = useState('');
    const [deliveryFee, setDeliveryFee] = useState(0);
    // Split payment
    const [splitPayment, setSplitPayment] = useState(false);
    const [splitMethod, setSplitMethod] = useState('CARD');
    const [splitAmount, setSplitAmount] = useState(0);
    // New: category filter & variant picker
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [selectedProduct, setSelectedProduct] = useState<any>(null);

    // Closings State
    const [showClosingModal, setShowClosingModal] = useState(false);
    const [showConfirmCloseModal, setShowConfirmCloseModal] = useState(false);
    const [declaredCash, setDeclaredCash] = useState('');
    const [closingNotes, setClosingNotes] = useState('');
    const [closingData, setClosingData] = useState<any>(null);
    const [closingLoading, setClosingLoading] = useState(false);
    const [closedReport, setClosedReport] = useState<any>(null);

    // Audit Lock State
    const [isAuditLocked, setIsAuditLocked] = useState(false);
    const [activeAuditSession, setActiveAuditSession] = useState<any>(null);

    const getLocalDateString = () => {
        const d = new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const handleOpenClosingModal = async () => {
        if (!branchId) {
            toast.error('يجب اختيار فرع أولاً');
            return;
        }
        setClosingLoading(true);
        try {
            const todayStr = getLocalDateString();
            const data = await closingsApi.getCurrent(token!, branchId, todayStr);
            setClosingData(data);
            setDeclaredCash('');
            setClosingNotes('');
            setShowClosingModal(true);
        } catch (err: any) {
            toast.error(err.message || 'Failed to load daily closing data');
        } finally {
            setClosingLoading(false);
        }
    };

    const handleClosingSubmit = () => {
        if (!declaredCash || isNaN(Number(declaredCash))) {
            toast.error(t('pos.declareCash') || 'يرجى إدخال مبلغ النقدية المصرح بها');
            return;
        }
        setShowConfirmCloseModal(true);
    };

    const executeClosingSubmit = async () => {
        setClosingLoading(true);
        try {
            const todayStr = getLocalDateString();
            const payload = {
                branchId: branchId!,
                date: todayStr,
                cashDeclared: Number(declaredCash),
                notes: closingNotes
            };
            const result = await closingsApi.create(token!, payload);
            
            setClosedReport({
                ...result,
                _branchName: user?.branch?.name || branches.find((b: any) => b.id === branchId)?.name || 'Branch',
                _closerName: user?.fullName || 'Cashier',
                _dateStr: todayStr,
            });
            
            setShowClosingModal(false);
            toast.success(t('pos.closeSessionSuccess') || 'تم إغلاق الوردية وحفظ التقرير بنجاح');
        } catch (err: any) {
            toast.error(err.message || 'Failed to close session');
        } finally {
            setClosingLoading(false);
        }
    };

    // ─── Barcode Scanner ───
    const [scannerActive, setScannerActive] = useState(false);
    const scannerTimeout = useRef<NodeJS.Timeout | null>(null);
    const lastKeyTime = useRef<number>(0);

    const branchId = selectedBranchId || user?.branch?.id;

    // Load products, categories, and inventory
    useEffect(() => {
        if (!token) return;
        productsApi.findAll(token).then(setProducts).catch(console.error);
        categoriesApi.findAll(token).then(setCategories).catch(console.error);
        if (branchId) {
            inventoryApi.findAll(token, branchId).then(setInventory).catch(console.error);
        }
    }, [token, branchId]);

    // Auto-select first branch on POS if none selected (Owner/Manager)
    useEffect(() => {
        if (!branchId && branches.length > 0) {
            setSelectedBranch(branches[0].id);
        }
    }, [branchId, branches]);

    // Network status
    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        setIsOnline(navigator.onLine);
        return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
    }, []);

    // WebSocket live inventory
    useEffect(() => {
        const unsub = on('inventory.updated', (data: any) => {
            setInventory(prev => prev.map(i =>
                i.variantId === data.variantId && i.branchId === data.branchId
                    ? { ...i, quantity: data.quantity }
                    : i
            ));
        });
        return () => unsub();
    }, [on]);

    // Check active audit session for POS Lock
    useEffect(() => {
        if (!token || !branchId) {
            setIsAuditLocked(false);
            setActiveAuditSession(null);
            return;
        }
        auditsApi.getActive(token, branchId)
            .then(session => {
                if (session && session.status === 'ACTIVE') {
                    setIsAuditLocked(true);
                    setActiveAuditSession(session);
                } else {
                    setIsAuditLocked(false);
                    setActiveAuditSession(null);
                }
            })
            .catch(err => {
                console.error('Error fetching active audit session:', err);
                setIsAuditLocked(false);
                setActiveAuditSession(null);
            });
    }, [token, branchId]);

    // WebSocket audit lock updates
    useEffect(() => {
        const unsub = on('audit.status.changed', (data: any) => {
            if (data.branchId === branchId) {
                if (data.status === 'ACTIVE') {
                    setIsAuditLocked(true);
                    setActiveAuditSession({ id: data.sessionId, name: 'Active Audit' });
                } else {
                    setIsAuditLocked(false);
                    setActiveAuditSession(null);
                }
            }
        });
        return () => unsub();
    }, [on, branchId]);

    // Load JsBarcode dynamically for receipt modal barcode rendering
    useEffect(() => {
        if (typeof window !== 'undefined' && !(window as any).JsBarcode) {
            const script = document.createElement('script');
            script.src = 'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js';
            script.async = true;
            document.body.appendChild(script);
        }
    }, []);

    // Render barcode in POS receipt modal when saleResult is updated
    useEffect(() => {
        if (saleResult) {
            const timer = setTimeout(() => {
                const JsBarcode = (window as any).JsBarcode;
                const el = document.getElementById('receipt-barcode');
                const numericCode = saleResult.invoiceNumber || '';
                if (el && JsBarcode && numericCode) {
                    try {
                        JsBarcode(el, numericCode, {
                            format: 'CODE128',
                            width: 2,
                            height: 50,
                            displayValue: false,
                            margin: 10,
                            background: '#ffffff'
                        });
                    } catch (e) {
                        console.error('JsBarcode error in modal:', e);
                    }
                }
            }, 100);
            return () => clearTimeout(timer);
        }
    }, [saleResult]);

    // Process a scanned barcode value
    const processScan = useCallback((scannedValue: string) => {
        const code = scannedValue.trim();
        if (code.length < 3) return;

        // Find the variant matching the scanned barcode
        // Check both: raw SKU match and sanitized barcode match
        let matchedProduct: any = null;
        let matchedVariant: any = null;

        for (const product of products) {
            for (const variant of (product.variants || [])) {
                const sku = variant.sku || '';
                const barcodeValue = sanitizeForBarcode(sku);
                if (sku === code || sku.toUpperCase() === code.toUpperCase() ||
                    barcodeValue === code || barcodeValue.toUpperCase() === code.toUpperCase()) {
                    matchedProduct = product;
                    matchedVariant = variant;
                    break;
                }
            }
            if (matchedVariant) break;
        }

        if (matchedVariant && matchedProduct) {
            const stock = getStock(matchedVariant.id);
            if (stock <= 0) {
                toast.error(`⚠️ ${matchedProduct.name} (${matchedVariant.size || matchedVariant.sku}) — ${t('pos.outOfStock')}`);
                return;
            }
            addToCart(matchedProduct, matchedVariant);
            toast.success(`✅ ${matchedProduct.name} ${matchedVariant.size || ''} — ${t('pos.scannedAdded')}`);
        } else {
            toast.error(`❌ ${t('pos.barcodeNotFound')}: ${code}`);
        }
    }, [products, inventory, cart, toast, t]);

    // ─── Barcode Scanner Listener ───
    // Scanner acts as keyboard wedge: types chars very fast then Enter
    // Uses refs to avoid stale closure issues
    const scannerBufferRef = useRef('');

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // NEVER intercept if user is typing in an input/textarea/select
            const tag = (e.target as HTMLElement)?.tagName;
            const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            if (isInput) return;

            const now = Date.now();
            const timeDiff = now - lastKeyTime.current;
            lastKeyTime.current = now;

            if (e.key === 'Enter' && scannerBufferRef.current.length >= 3) {
                e.preventDefault();
                e.stopPropagation();
                processScan(scannerBufferRef.current);
                scannerBufferRef.current = '';
                setScannerActive(false);
                if (scannerTimeout.current) clearTimeout(scannerTimeout.current);
                return;
            }

            if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (timeDiff < 80 || scannerBufferRef.current.length > 0) {
                    if (scannerBufferRef.current.length === 0 && timeDiff > 80) return;
                    scannerBufferRef.current += e.key;
                    setScannerActive(true);
                    if (scannerTimeout.current) clearTimeout(scannerTimeout.current);
                    scannerTimeout.current = setTimeout(() => {
                        scannerBufferRef.current = '';
                        setScannerActive(false);
                    }, 200);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        return () => {
            window.removeEventListener('keydown', handleKeyDown, true);
            if (scannerTimeout.current) clearTimeout(scannerTimeout.current);
        };
    }, [processScan]);

    const getStock = (variantId: string) => {
        const inv = inventory.find(i => i.variantId === variantId);
        return inv?.quantity || 0;
    };

    // Get total stock for a product (all variants)
    const getProductTotalStock = useCallback((product: any) => {
        return (product.variants || []).reduce((sum: number, v: any) => sum + getStock(v.id), 0);
    }, [inventory]);

    // Get price range for product
    const getPriceRange = useCallback((product: any) => {
        const prices = (product.variants || []).map((v: any) => Number(v.salePrice)).filter((p: number) => p > 0);
        if (prices.length === 0) return { min: 0, max: 0 };
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        return { min, max };
    }, []);

    const addToCart = (product: any, variant: any) => {
        const existing = cart.find(c => c.variantId === variant.id);
        const stock = getStock(variant.id);
        if (existing) {
            if (existing.quantity >= stock) return;
            setCart(cart.map(c => c.variantId === variant.id ? { ...c, quantity: c.quantity + 1 } : c));
        } else {
            if (stock <= 0) return;
            setCart([...cart, {
                variantId: variant.id, sku: variant.sku, productName: product.name,
                imageUrl: product.imageUrl || '',
                size: variant.size || '', color: variant.color || '',
                salePrice: Number(variant.salePrice), costPrice: Number(variant.costPrice),
                quantity: 1, discount: 0, stock,
            }]);
        }
        setSelectedProduct(null);
    };

    const updateQuantity = (variantId: string, qty: number) => {
        if (qty <= 0) setCart(cart.filter(c => c.variantId !== variantId));
        else setCart(cart.map(c => c.variantId === variantId ? { ...c, quantity: Math.min(qty, c.stock) } : c));
    };

    const updateItemDiscount = (variantId: string, discount: number) => {
        setCart(cart.map(c => c.variantId === variantId ? { ...c, discount } : c));
    };

    // Totals
    const subtotal = cart.reduce((s, c) => s + (c.salePrice * c.quantity), 0);
    const itemDiscounts = cart.reduce((s, c) => s + c.discount, 0);
    const saleDiscount = discountValue;
    const total = Math.max(0, subtotal - itemDiscounts - saleDiscount);

    const maxSaleDiscount = 50;
    const maxDiscountValue = Number(user?.maxDiscountValue || 50);
    const discountExceeded = saleDiscount > maxSaleDiscount ||
        cart.some(c => c.discount > maxDiscountValue);

    // Checkout
    const handleCheckout = async () => {
        if (cart.length === 0) { toast.error(t('pos.cartEmpty') || 'السلة فارغة'); return; }
        if (!branchId) { toast.error('يجب اختيار فرع أولاً'); return; }
        if (discountExceeded && !managerOverrideBy) { setShowPinModal(true); return; }

        const computedDiscountPercent = subtotal > 0 ? (saleDiscount / subtotal) * 100 : 0;

        const payload: any = {
            branchId,
            items: cart.map(c => ({ variantId: c.variantId, quantity: c.quantity, discount: c.discount })),
            discountPercent: computedDiscountPercent,
            idempotencyKey: generateIdempotencyKey(),
            managerOverrideBy: managerOverrideBy || undefined,
            paymentMethod,
            notes: saleNotes || undefined,
            paidAmount: (paymentMethod === 'DELIVERY' || paymentMethod === 'BANK_TRANSFER') ? 0 : total,
        };
        if (paymentMethod === 'BANK_TRANSFER') {
            payload.transferReference = transferRef || undefined;
            payload.transferBankName = transferBank || undefined;
            payload.transferAmount = total;
        }
        if (paymentMethod === 'DELIVERY') {
            payload.customerName = customerName || undefined;
            payload.customerPhone = customerPhone || undefined;
            payload.deliveryAddress = deliveryAddress || undefined;
            payload.deliveryCity = deliveryCity || undefined;
            payload.deliveryCompany = deliveryCompany || undefined;
            payload.deliveryFee = deliveryFee || undefined;
        }
        // Split payment
        if (splitPayment && splitAmount > 0 && splitMethod !== paymentMethod) {
            payload.splitPaymentMethod = splitMethod;
            payload.splitPaymentAmount = splitAmount;
        }

        setLoading(true);
        // Save cart snapshot for receipt before clearing
        const cartSnapshot = [...cart];
        const receiptDiscount = computedDiscountPercent;
        const receiptPayment = paymentMethod;
        try {
            if (isOnline) {
                const result = await salesApi.create(token!, payload);
                setSaleResult({
                    ...result,
                    _cartItems: cartSnapshot,
                    _discountPercent: receiptDiscount,
                    _paymentMethod: receiptPayment,
                    customerName: result.customerName || payload.customerName,
                    customerPhone: result.customerPhone || payload.customerPhone,
                    deliveryAddress: result.deliveryAddress || payload.deliveryAddress,
                    deliveryCity: result.deliveryCity || payload.deliveryCity,
                    splitPaymentMethod: result.splitPaymentMethod || payload.splitPaymentMethod,
                    splitPaymentAmount: result.splitPaymentAmount || payload.splitPaymentAmount
                });
            } else {
                await addToOutbox('sale', payload);
                setSaleResult({
                    offline: true,
                    total,
                    _cartItems: cartSnapshot,
                    _discountPercent: receiptDiscount,
                    _paymentMethod: receiptPayment,
                    customerName: payload.customerName,
                    customerPhone: payload.customerPhone,
                    deliveryAddress: payload.deliveryAddress,
                    deliveryCity: payload.deliveryCity,
                    splitPaymentMethod: payload.splitPaymentMethod,
                    splitPaymentAmount: payload.splitPaymentAmount
                });
            }
            setCart([]); setDiscountValue(0); setManagerOverrideBy(null);
            setPaymentMethod('CASH'); setSaleNotes('');
            setTransferRef(''); setTransferBank('');
            setCustomerName(''); setCustomerPhone(''); setDeliveryAddress(''); setDeliveryCity(''); setDeliveryCompany(''); setDeliveryFee(0);
            setSplitPayment(false); setSplitMethod('CARD'); setSplitAmount(0);
        } catch (err: any) {
            console.error('Sale error:', err);
            toast.error(t('common.error') + ': ' + err.message);
        }
        finally { setLoading(false); }
    };

    // Manager PIN verification
    const verifyPin = async () => {
        if (!token || !branchId) return;
        setPinError('');
        try {
            const result = await authApi.verifyPin(token, branchId, pin);
            setManagerOverrideBy(result.managerId);
            setShowPinModal(false); setPin('');
            setTimeout(handleCheckout, 100);
        } catch (err: any) { setPinError(err.message || t('common.error')); }
    };

    // Product image helper
    const imgSrc = (imageUrl?: string) => {
        if (!imageUrl) return '';
        if (imageUrl.startsWith('http')) return imageUrl;
        return `${API_URL}${imageUrl}`;
    };

    const fmt = (n: number) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // Group products by category (deduplicated — one per product)
    const groupedProducts = useMemo(() => {
        const q = search.toLowerCase();
        // Filter products
        const filtered = products.filter(p => {
            if (!q) return true;
            if (p.name.toLowerCase().includes(q)) return true;
            if ((p.nameAr || '').toLowerCase().includes(q)) return true;
            if ((p.brand || '').toLowerCase().includes(q)) return true;
            if ((p.variants || []).some((v: any) => {
                if (v.sku.toLowerCase().includes(q)) return true;
                if ((v.size || '').toLowerCase().includes(q)) return true;
                if ((v.color || '').toLowerCase().includes(q)) return true;
                // Also match against barcode-encoded value
                const barcodeVal = sanitizeForBarcode(v.sku || '').toLowerCase();
                if (barcodeVal.includes(q)) return true;
                return false;
            })) return true;
            return false;
        });

        // Filter by category
        const catFiltered = selectedCategory === 'all'
            ? filtered
            : filtered.filter(p => p.categoryId === selectedCategory);

        // Filter out products with 0 stock in the selected branch
        const stockFiltered = catFiltered.filter(p => {
            const totalStock = (p.variants || []).reduce((sum: number, v: any) => sum + getStock(v.id), 0);
            return totalStock > 0;
        });

        // Group by category
        const groups: { categoryName: string; categoryId: string; products: any[] }[] = [];
        const catMap = new Map<string, any[]>();

        for (const p of stockFiltered) {
            const catId = p.categoryId || 'uncategorized';
            if (!catMap.has(catId)) catMap.set(catId, []);
            catMap.get(catId)!.push(p);
        }

        for (const [catId, prods] of catMap) {
            const cat = categories.find((c: any) => c.id === catId);
            groups.push({
                categoryId: catId,
                categoryName: cat?.name || t('common.all'),
                products: prods,
            });
        }

        groups.sort((a, b) => {
            if (a.categoryName === t('common.all')) return 1;
            if (b.categoryName === t('common.all')) return -1;
            return a.categoryName.localeCompare(b.categoryName);
        });

        return groups;
    }, [products, categories, search, selectedCategory, inventory, t]);

    // Available categories for filter tabs
    const availableCategories = useMemo(() => {
        const catIds = new Set(products.map(p => p.categoryId).filter(Boolean));
        return categories.filter((c: any) => catIds.has(c.id));
    }, [products, categories]);

    return (
        <div className="pos-layout">
            {/* Audit Locked Overlay */}
            {isAuditLocked && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    zIndex: 99999, background: 'rgba(15, 23, 42, 0.9)',
                    backdropFilter: 'blur(12px)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    padding: 24, direction: 'rtl',
                }}>
                    <div style={{
                        background: 'var(--card-bg, #1e293b)',
                        border: '1px solid var(--border-color, #334155)',
                        borderRadius: 16, padding: 40, maxWidth: 500, width: '100%',
                        textAlign: 'center', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
                    }}>
                        <div style={{ fontSize: 64, marginBottom: 20 }}>🔒</div>
                        <h2 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-main, #f8fafc)', marginBottom: 16 }}>
                            {t('audit.posBlockedTitle')}
                        </h2>
                        <p style={{ fontSize: 16, color: 'var(--text-muted, #94a3b8)', lineHeight: 1.6, marginBottom: 24 }}>
                            {t('audit.posBlockedDesc')}
                        </p>
                        <div style={{
                            display: 'flex', flexDirection: 'column', gap: 12,
                            background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)',
                            borderRadius: 8, padding: 16, marginBottom: 24, color: '#ef4444', fontSize: 14, fontWeight: 600
                        }}>
                            <div>📍 {t('common.branch') || 'الفرع'}: {user?.branch?.name || branches.find((b: any) => b.id === branchId)?.name || 'Branch'}</div>
                            {activeAuditSession && (
                                <div>📝 {t('audit.sessionName')}: {activeAuditSession.name}</div>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 12, width: '100%', marginTop: 8 }}>
                            <button
                                onClick={() => {
                                    if (user?.role === 'CASHIER') {
                                        router.push('/audits');
                                    } else {
                                        router.push('/dashboard');
                                    }
                                }}
                                className="btn btn-primary"
                                style={{ flex: 1, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 8 }}
                            >
                                🏠 {user?.role === 'CASHIER' ? (t('nav.audits') || 'الجرد والتسوية') : (t('nav.dashboard') || 'لوحة التحكم')}
                            </button>
                            <button
                                onClick={() => window.location.reload()}
                                className="btn btn-secondary"
                                style={{ flex: 1, justifyContent: 'center', display: 'flex', alignItems: 'center', gap: 8 }}
                            >
                                🔄 {t('common.refresh')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Barcode Scanner Indicator */}
            {scannerActive && (
                <div style={{
                    position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
                    zIndex: 9999, background: 'rgba(34, 197, 94, 0.95)', color: '#fff',
                    padding: '8px 24px', borderRadius: 30, fontSize: 14, fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 10,
                    boxShadow: '0 8px 32px rgba(0,0,0,0.3)', backdropFilter: 'blur(8px)',
                    animation: 'pulse 0.5s ease-in-out infinite',
                }}>
                    <span style={{ fontSize: 20 }}>📡</span>
                    {t('pos.scanning')}... <span style={{ fontFamily: 'monospace', letterSpacing: 2 }}>{scannerBufferRef.current}</span>
                </div>
            )}

            {/* Left: Products */}
            <div className="pos-products">
                {/* Search bar */}
                <div style={{ marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div className="simple-search__wrap" style={{ flex: 1 }}>
                        <span className="simple-search__icon">🔍</span>
                        <input
                            type="text"
                            className="simple-search__input"
                            placeholder={t('pos.searchPlaceholder')}
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            onKeyDown={e => {
                                if (e.key === 'Enter' && search.trim().length >= 2) {
                                    e.preventDefault();
                                    const q = search.trim();
                                    // Try exact SKU match first
                                    let found = false;
                                    for (const p of products) {
                                        for (const v of (p.variants || [])) {
                                            const sku = v.sku || '';
                                            const barcodeVal = sanitizeForBarcode(sku);
                                            if (sku === q || sku.toUpperCase() === q.toUpperCase() ||
                                                barcodeVal === q || barcodeVal.toUpperCase() === q.toUpperCase()) {
                                                const stock = getStock(v.id);
                                                if (stock > 0) {
                                                    addToCart(p, v);
                                                    toast.success(`✅ ${p.name} ${v.size || ''} — ${t('pos.scannedAdded')}`);
                                                    found = true;
                                                } else {
                                                    toast.error(`⚠️ ${p.name} (${v.size || v.sku}) — ${t('pos.outOfStock')}`);
                                                    found = true;
                                                }
                                                break;
                                            }
                                        }
                                        if (found) break;
                                    }
                                    if (found) {
                                        setSearch('');
                                    }
                                    // If not found, keep the search text — user will see filtered results
                                }
                            }}
                            autoFocus
                            autoComplete="off"
                            spellCheck={false}
                        />
                        {search && (
                            <button
                                className="simple-search__clear"
                                onClick={() => setSearch('')}
                                type="button"
                            >✕</button>
                        )}
                    </div>
                    {/* Scanner status indicator */}
                    <div title={t('pos.scannerReady')} style={{
                        width: 36, height: 36, borderRadius: 10,
                        background: 'var(--bg-secondary)', border: '1px solid var(--border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 18, cursor: 'default',
                    }}>
                        📡
                    </div>
                </div>

                {/* Category tabs */}
                <div style={{
                    display: 'flex', gap: 6, marginBottom: 16, overflowX: 'auto',
                    paddingBottom: 4, scrollbarWidth: 'thin',
                }}>
                    <button
                        onClick={() => setSelectedCategory('all')}
                        style={{
                            padding: '8px 16px', borderRadius: 20, border: 'none', cursor: 'pointer',
                            background: selectedCategory === 'all' ? 'var(--gold)' : 'var(--bg-secondary)',
                            color: selectedCategory === 'all' ? '#000' : 'var(--text-secondary)',
                            fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap',
                            transition: 'all 0.2s',
                            borderBottom: selectedCategory === 'all' ? '2px solid var(--gold)' : '2px solid transparent',
                        }}
                    >
                        {t('common.all')}
                    </button>
                    {availableCategories.map((cat: any) => (
                        <button
                            key={cat.id}
                            onClick={() => setSelectedCategory(cat.id)}
                            style={{
                                padding: '8px 16px', borderRadius: 20, border: 'none', cursor: 'pointer',
                                background: selectedCategory === cat.id ? 'var(--gold)' : 'var(--bg-secondary)',
                                color: selectedCategory === cat.id ? '#000' : 'var(--text-secondary)',
                                fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap',
                                transition: 'all 0.2s',
                                borderBottom: selectedCategory === cat.id ? '2px solid var(--gold)' : '2px solid transparent',
                            }}
                        >
                            {cat.name}
                        </button>
                    ))}
                </div>

                {!branchId && (
                    <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                        {t('pos.selectBranchMsg')}
                    </div>
                )}

                {/* Products grouped by category */}
                {groupedProducts.map(group => (
                    <div key={group.categoryId} style={{ marginBottom: 24 }}>
                        {/* Category header */}
                        {selectedCategory === 'all' && (
                            <div style={{
                                fontSize: 14, fontWeight: 700, color: 'var(--gold)',
                                marginBottom: 10, paddingBottom: 6,
                                borderBottom: '1px solid var(--border)',
                                display: 'flex', alignItems: 'center', gap: 8,
                                textTransform: 'uppercase', letterSpacing: 1,
                            }}>
                                <span style={{ opacity: 0.6 }}>⬥</span>
                                {group.categoryName}
                                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400, letterSpacing: 0, textTransform: 'none' }}>
                                    ({group.products.length})
                                </span>
                            </div>
                        )}

                        {/* Product cards (one per product) */}
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                            gap: 10,
                        }}>
                            {group.products.map((product: any) => {
                                const totalStock = getProductTotalStock(product);
                                const priceRange = getPriceRange(product);
                                const hasImage = !!product.imageUrl;
                                const variantCount = (product.variants || []).length;
                                const sizes = (product.variants || [])
                                    .map((v: any) => v.size).filter(Boolean);
                                const uniqueSizes = [...new Set(sizes)];
                                const inCart = cart.some(c =>
                                    (product.variants || []).some((v: any) => v.id === c.variantId)
                                );

                                return (
                                    <div key={product.id}
                                        onClick={() => {
                                            if (variantCount === 1) {
                                                addToCart(product, product.variants[0]);
                                            } else {
                                                setSelectedProduct(product);
                                            }
                                        }}
                                        style={{
                                            opacity: totalStock <= 0 ? 0.35 : 1,
                                            pointerEvents: totalStock <= 0 ? 'none' : 'auto',
                                            background: inCart ? 'rgba(212, 175, 55, 0.08)' : 'var(--bg-secondary)',
                                            borderRadius: 12,
                                            border: inCart ? '2px solid var(--gold)' : '1px solid var(--border)',
                                            overflow: 'hidden',
                                            cursor: 'pointer',
                                            transition: 'transform 0.15s, box-shadow 0.15s, border-color 0.2s',
                                            position: 'relative',
                                        }}
                                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)'; (e.currentTarget as HTMLElement).style.boxShadow = '0 8px 24px rgba(0,0,0,0.3)'; }}
                                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = ''; (e.currentTarget as HTMLElement).style.boxShadow = ''; }}
                                    >
                                        {/* In-cart indicator */}
                                        {inCart && (
                                            <div style={{
                                                position: 'absolute', top: 6, insetInlineEnd: 6, zIndex: 2,
                                                background: 'var(--gold)', color: '#000',
                                                borderRadius: '50%', width: 22, height: 22,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                fontSize: 11, fontWeight: 700,
                                                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                                            }}>
                                                ✓
                                            </div>
                                        )}

                                        {/* Variant count badge */}
                                        {variantCount > 1 && (
                                            <div style={{
                                                position: 'absolute', top: 6, left: 6, zIndex: 2,
                                                background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
                                                color: '#fff', borderRadius: 10, padding: '2px 7px',
                                                fontSize: 10, fontWeight: 600,
                                            }}>
                                                {uniqueSizes.length > 0 ? t('pos.sizesCount', { count: uniqueSizes.length }) : t('pos.variantsCount', { count: variantCount })}
                                            </div>
                                        )}

                                        {/* Product Image */}
                                        <div style={{
                                            width: '100%', aspectRatio: '1', overflow: 'hidden',
                                            background: 'var(--bg-tertiary)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        }}>
                                            {hasImage ? (
                                                <img src={imgSrc(product.imageUrl)} alt="" loading="lazy"
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                            ) : (
                                                <span style={{ fontSize: 36, opacity: 0.15 }}>👕</span>
                                            )}
                                        </div>

                                        {/* Info */}
                                        <div style={{ padding: '8px 10px' }}>
                                            <div style={{
                                                fontWeight: 600, fontSize: 13,
                                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                            }}>
                                                {product.name}
                                            </div>
                                            {product.brand && (
                                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                                                    {product.brand}
                                                </div>
                                            )}
                                            <div style={{
                                                display: 'flex', justifyContent: 'space-between',
                                                alignItems: 'center', marginTop: 5,
                                            }}>
                                                <span style={{ fontWeight: 700, color: 'var(--gold)', fontSize: 13 }}>
                                                    {priceRange.min === priceRange.max
                                                        ? fmt(priceRange.min)
                                                        : `${fmt(priceRange.min)}–${fmt(priceRange.max)}`
                                                    }
                                                </span>
                                                <span style={{
                                                    fontSize: 10,
                                                    color: totalStock <= 5 ? 'var(--red)' : 'var(--text-muted)',
                                                    fontWeight: totalStock <= 5 ? 600 : 400,
                                                }}>
                                                    {t('pos.left', { count: totalStock })}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}

                {groupedProducts.length === 0 && branchId && (
                    <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
                        {search ? t('pos.noProductsMatch') : t('pos.noProductsAvailable')}
                    </div>
                )}
            </div>

            {/* Right: Cart */}
            <div className="pos-cart">
                <div className="pos-cart-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{t('pos.cart')} ({cart.reduce((s, c) => s + c.quantity, 0)} {t('pos.items')})</span>
                    {!isOnline && <span className="badge badge-red" style={{ marginInlineStart: 8 }}>{t('common.offline')}</span>}
                    <button
                        onClick={handleOpenClosingModal}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11, background: 'var(--bg-tertiary)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                        disabled={closingLoading}
                    >
                        🔒 {t('pos.endSession')}
                    </button>
                </div>

                <div className="pos-cart-items">
                    {cart.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>{t('pos.cartEmpty')}</div>
                    ) : (
                        cart.map(item => (
                            <div key={item.variantId} className="pos-cart-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                                    {/* Cart Thumbnail */}
                                    <div style={{
                                        width: 40, height: 40, minWidth: 40, borderRadius: 6,
                                        overflow: 'hidden', background: 'var(--bg-tertiary)',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        border: '1px solid var(--border)',
                                    }}>
                                        {item.imageUrl ? (
                                            <img src={imgSrc(item.imageUrl)} alt="" loading="lazy"
                                                style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        ) : (
                                            <span style={{ fontSize: 16, opacity: 0.3 }}>📦</span>
                                        )}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 600, fontSize: 13 }}>{item.productName}</div>
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                            {item.size && <span style={{
                                                background: 'var(--bg-tertiary)', padding: '1px 6px',
                                                borderRadius: 4, marginInlineEnd: 4, fontWeight: 600,
                                            }}>{item.size}</span>}
                                            {item.sku}
                                        </div>
                                    </div>
                                    <div style={{ textAlign: 'end' }}>
                                        <div style={{ fontWeight: 600, color: 'var(--gold)' }}>
                                            {fmt(item.salePrice * item.quantity - item.discount)} {t('common.lyd')}
                                        </div>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                                    <div className="qty-pill">
                                        <button type="button" className="qty-pill-btn" onClick={() => updateQuantity(item.variantId, item.quantity - 1)}>−</button>
                                        <input
                                            type="number"
                                            className="qty-pill-input"
                                            value={item.quantity}
                                            onChange={e => updateQuantity(item.variantId, Math.max(1, Math.min(item.stock, parseInt(e.target.value) || 1)))}
                                        />
                                        <button type="button" className="qty-pill-btn" onClick={() => updateQuantity(item.variantId, item.quantity + 1)} disabled={item.quantity >= item.stock}>+</button>
                                    </div>
                                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>@ {fmt(item.salePrice)}</span>
                                    <div style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
                                        <input type="number" min={0} step="0.5"
                                            value={item.discount || ''} onChange={e => updateItemDiscount(item.variantId, Number(e.target.value) || 0)}
                                            placeholder={t('pos.disc')}
                                            style={{ width: 60, padding: '4px 6px', background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text-primary)', fontSize: 11, textAlign: 'end' }}
                                        />
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                <div className="pos-cart-total">
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13 }}>
                        <span>{t('pos.subtotal')}</span><span>{fmt(subtotal)} {t('common.lyd')}</span>
                    </div>
                    {itemDiscounts > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 13, color: 'var(--red)' }}>
                            <span>{t('pos.itemDiscounts')}</span><span>-{fmt(itemDiscounts)} {t('common.lyd')}</span>
                        </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <span style={{ fontSize: 13 }}>{t('pos.saleDiscount')}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {saleDiscount > 0 && <span style={{ fontSize: 12, color: 'var(--red)' }}>-{fmt(saleDiscount)} {t('common.lyd')}</span>}
                            <div className="qty-pill" style={{ border: `1px solid ${discountExceeded ? 'var(--red)' : 'var(--border)'}` }}>
                                <button type="button" className="qty-pill-btn"
                                    onClick={() => setDiscountValue(prev => Math.max(0, prev - 1))}
                                    disabled={discountValue <= 0}>−</button>
                                <input type="number" className="qty-pill-input"
                                    value={discountValue || ''}
                                    onChange={e => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                                />
                                <button type="button" className="qty-pill-btn"
                                    onClick={() => setDiscountValue(prev => prev + 1)}>+</button>
                            </div>
                        </div>
                    </div>
                    {discountExceeded && !managerOverrideBy && (
                        <div style={{ fontSize: 11, color: 'var(--red)', marginBottom: 8 }}>
                            {t('pos.discountExceeded', { maxValue: fmt(maxSaleDiscount) })}
                        </div>
                    )}
                    {managerOverrideBy && (
                        <div style={{ fontSize: 11, color: 'var(--green)', marginBottom: 8 }}>{t('pos.managerApproved')}</div>
                    )}
                    {/* Payment Method */}
                    <div style={{ marginBottom: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('pos.paymentMethod')}</span>
                            <button
                                type="button"
                                onClick={() => { setSplitPayment(!splitPayment); setSplitAmount(0); }}
                                style={{
                                    fontSize: 10, padding: '2px 8px', borderRadius: 4, cursor: 'pointer',
                                    background: splitPayment ? 'var(--gold)' : 'var(--bg-tertiary)',
                                    color: splitPayment ? '#000' : 'var(--text-muted)',
                                    border: `1px solid ${splitPayment ? 'var(--gold)' : 'var(--border)'}`,
                                    fontWeight: splitPayment ? 700 : 400,
                                }}
                            >
                                ✂️ {t('pos.splitPayment')}
                            </button>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {[{ k: 'CASH', icon: '💵', label: t('pos.cashLabel') }, { k: 'CARD', icon: '💳', label: t('pos.cardLabel') }, { k: 'BANK_TRANSFER', icon: '🏦', label: t('pos.bankLabel') }, { k: 'DELIVERY', icon: '🚚', label: t('pos.deliveryLabel') }].map(m => (
                                <button key={m.k}
                                    className={`btn btn-sm ${paymentMethod === m.k ? 'btn-primary' : 'btn-secondary'}`}
                                    style={{ flex: 1, minWidth: 'calc(50% - 4px)', fontSize: 11 }}
                                    onClick={() => setPaymentMethod(m.k)}>
                                    {m.icon} {m.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    {/* Split Payment UI */}
                    {splitPayment && (
                        <div style={{
                            marginBottom: 10, padding: 10, borderRadius: 8,
                            background: 'rgba(212, 175, 55, 0.08)', border: '1px solid rgba(212, 175, 55, 0.25)',
                        }}>
                            <div style={{ fontSize: 12, color: 'var(--gold)', fontWeight: 600, marginBottom: 6 }}>
                                ✂️ {t('pos.splitPaymentTitle')}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
                                {t('pos.splitPaymentHint')}
                            </div>
                            <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                                {[{ k: 'CASH', icon: '💵', label: t('pos.cashLabel') }, { k: 'CARD', icon: '💳', label: t('pos.cardLabel') }, { k: 'BANK_TRANSFER', icon: '🏦', label: t('pos.bankLabel') }]
                                    .filter(m => m.k !== paymentMethod)
                                    .map(m => (
                                        <button key={m.k}
                                            className={`btn btn-sm ${splitMethod === m.k ? 'btn-primary' : 'btn-secondary'}`}
                                            style={{ flex: 1, fontSize: 11 }}
                                            onClick={() => setSplitMethod(m.k)}>
                                            {m.icon} {m.label}
                                        </button>
                                    ))}
                            </div>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <span style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                    {t('pos.splitAmount')}:
                                </span>
                                <input type="number" min={0} max={total} step={1}
                                    value={splitAmount || ''}
                                    onChange={e => setSplitAmount(Math.min(Number(e.target.value) || 0, total))}
                                    style={{
                                        flex: 1, padding: '6px 10px', fontSize: 14, fontWeight: 700,
                                        background: 'var(--bg-tertiary)', border: '1px solid var(--border)',
                                        borderRadius: 6, color: 'var(--text-primary)', textAlign: 'end',
                                    }}
                                />
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('common.lyd')}</span>
                            </div>
                            {splitAmount > 0 && (
                                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{paymentMethod === 'CASH' ? '💵' : paymentMethod === 'CARD' ? '💳' : '🏦'} {t(`pos.${paymentMethod === 'CASH' ? 'cashLabel' : paymentMethod === 'CARD' ? 'cardLabel' : 'bankLabel'}`)}</span>
                                        <span style={{ fontWeight: 600 }}>{fmt(total - splitAmount)} {t('common.lyd')}</span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span>{splitMethod === 'CASH' ? '💵' : splitMethod === 'CARD' ? '💳' : '🏦'} {t(`pos.${splitMethod === 'CASH' ? 'cashLabel' : splitMethod === 'CARD' ? 'cardLabel' : 'bankLabel'}`)}</span>
                                        <span style={{ fontWeight: 600 }}>{fmt(splitAmount)} {t('common.lyd')}</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    {/* Bank Transfer Fields */}
                    {paymentMethod === 'BANK_TRANSFER' && (
                        <div style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input className="form-input" placeholder={t('pos.bankName')}
                                    value={transferBank} onChange={e => setTransferBank(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }} />
                                <input className="form-input" placeholder={t('pos.transferRef')}
                                    value={transferRef} onChange={e => setTransferRef(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }} />
                            </div>
                            <span style={{ fontSize: 11, color: 'var(--gold)' }}>{t('pos.bankPending')}</span>
                        </div>
                    )}
                    {/* Delivery Fields */}
                    {paymentMethod === 'DELIVERY' && (
                        <div style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input className="form-input" placeholder={t('pos.customerName')}
                                    value={customerName} onChange={e => setCustomerName(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }} />
                                <input className="form-input" placeholder={t('pos.phoneNumber')}
                                    value={customerPhone} onChange={e => setCustomerPhone(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }} />
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input className="form-input" placeholder={t('pos.cityLabel')}
                                    value={deliveryCity} onChange={e => setDeliveryCity(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: '0 0 120px' }} />
                                <input className="form-input" placeholder={t('pos.fullAddress')}
                                    value={deliveryAddress} onChange={e => setDeliveryAddress(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }} />
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <select className="form-input" value={deliveryCompany} onChange={e => setDeliveryCompany(e.target.value)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: 1 }}>
                                    <option value="">{t('pos.deliveryCompany')}</option>
                                    <option value="DARB_AL_SABIL">درب السبيل</option>
                                    <option value="SELF_PICKUP">{t('pos.selfPickup')}</option>
                                </select>
                                <input className="form-input" type="number" min={0} step={1} placeholder={t('pos.deliveryFee')}
                                    value={deliveryFee || ''} onChange={e => setDeliveryFee(Number(e.target.value) || 0)}
                                    style={{ fontSize: 12, padding: '6px 10px', flex: '0 0 100px' }} />
                            </div>
                            <input className="form-input" placeholder={t('pos.deliveryNotes')}
                                value={saleNotes} onChange={e => setSaleNotes(e.target.value)}
                                style={{ fontSize: 12, padding: '6px 10px' }} />
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('pos.deliveryUnpaid')}</span>
                        </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 20, fontWeight: 700, marginBottom: 12 }}>
                        <span>{t('pos.total')}</span><span style={{ color: 'var(--gold)' }}>{fmt(total)} {t('common.lyd')}</span>
                    </div>
                    <button className="btn btn-primary btn-lg" style={{ width: '100%', justifyContent: 'center' }}
                        onClick={handleCheckout} disabled={loading || cart.length === 0 || !branchId}>
                        {loading ? t('pos.processing') : isOnline ? (
                            paymentMethod === 'DELIVERY' ? t('pos.createDeliverySale') :
                                paymentMethod === 'BANK_TRANSFER' ? t('pos.submitBankTransfer') :
                                    t('pos.completeSale')
                        ) : t('pos.queueOffline')}
                    </button>
                </div>
            </div>

            {/* ─── SIZE / VARIANT PICKER MODAL ─── */}
            {selectedProduct && (
                <div className="modal-overlay" onClick={() => setSelectedProduct(null)} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{
                        maxWidth: 500, width: '90vw', maxHeight: '80vh', overflow: 'auto',
                    }}>
                        {/* Product header */}
                        <div style={{ display: 'flex', gap: 16, marginBottom: 20 }}>
                            <div style={{
                                width: 100, height: 100, borderRadius: 12, overflow: 'hidden',
                                background: 'var(--bg-tertiary)', flexShrink: 0,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}>
                                {selectedProduct.imageUrl ? (
                                    <img src={imgSrc(selectedProduct.imageUrl)} alt=""
                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                    <span style={{ fontSize: 40, opacity: 0.15 }}>👕</span>
                                )}
                            </div>
                            <div>
                                <h2 style={{ margin: 0, fontSize: 20 }}>{selectedProduct.name}</h2>
                                {selectedProduct.brand && (
                                    <div style={{ color: 'var(--text-muted)', fontSize: 14, marginTop: 4 }}>
                                        {selectedProduct.brand}
                                    </div>
                                )}
                                <div style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 4 }}>
                                    {t('pos.pickSize')}
                                </div>
                            </div>
                        </div>

                        {/* Variant grid */}
                        {(() => {
                            // Sort: in-stock first, then by size
                            const sorted = [...(selectedProduct.variants || [])].sort((a: any, b: any) => {
                                const sA = getStock(a.id), sB = getStock(b.id);
                                if (sA > 0 && sB <= 0) return -1;
                                if (sA <= 0 && sB > 0) return 1;
                                return Number(b.salePrice) - Number(a.salePrice);
                            });
                            return (
                                <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                                    gap: 8,
                                }}>
                                    {sorted.map((variant: any) => {
                                        const stock = getStock(variant.id);
                                        const inCart = cart.some(c => c.variantId === variant.id);
                                        const cartItem = cart.find(c => c.variantId === variant.id);
                                        const currentPrice = Number(variant.salePrice);
                                        // Use originalPrice from DB (the base/crossed-out price)
                                        const origPrice = Number(variant.originalPrice || 0);
                                        const isDiscounted = origPrice > 0 && origPrice > currentPrice;
                                        const discountPct = isDiscounted ? Math.round((1 - currentPrice / origPrice) * 100) : 0;
                                        // Hide auto-generated SKUs (format: digits_LETTERS or LETTERS_digits)
                                        const skuRaw = variant.sku || '';
                                        const isAutoSku = /^\d+_[A-Z0-9]+$/.test(skuRaw) || /^[A-Z]+_\d+$/.test(skuRaw);
                                        const displaySku = isAutoSku ? '' : skuRaw;
                                        return (
                                            <button
                                                key={variant.id}
                                                onClick={() => addToCart(selectedProduct, variant)}
                                                disabled={stock <= 0}
                                                style={{
                                                    padding: '14px 10px',
                                                    borderRadius: 10,
                                                    border: inCart
                                                        ? '2px solid var(--gold)'
                                                        : isDiscounted
                                                            ? '1px solid rgba(34,197,94,0.4)'
                                                            : '1px solid var(--border)',
                                                    background: inCart
                                                        ? 'rgba(212,175,55,0.1)'
                                                        : isDiscounted
                                                            ? 'rgba(34,197,94,0.06)'
                                                            : 'var(--bg-secondary)',
                                                    cursor: stock <= 0 ? 'not-allowed' : 'pointer',
                                                    opacity: stock <= 0 ? 0.35 : 1,
                                                    textAlign: 'center',
                                                    transition: 'all 0.15s',
                                                    position: 'relative',
                                                    paddingTop: isDiscounted && stock > 0 ? 20 : 14,
                                                }}
                                            >
                                                {/* Discount % badge */}
                                                {isDiscounted && stock > 0 && (
                                                    <div style={{
                                                        position: 'absolute', top: -1, left: 0, right: 0,
                                                        display: 'flex', justifyContent: 'center',
                                                    }}>
                                                        <span style={{
                                                            background: '#22c55e', color: '#fff',
                                                            fontSize: 9, fontWeight: 800,
                                                            padding: '2px 7px', borderRadius: '0 0 8px 8px',
                                                        }}>
                                                            -{discountPct}%
                                                        </span>
                                                    </div>
                                                )}

                                                {/* Size */}
                                                <div style={{
                                                    fontSize: 18, fontWeight: 700,
                                                    color: inCart ? 'var(--gold)' : 'var(--text-primary)',
                                                    marginBottom: 1,
                                                }}>
                                                    {variant.size || variant.color || t('pos.default')}
                                                </div>

                                                {/* SKU — only show if it's a real (non-generated) SKU */}
                                                {displaySku ? (
                                                    <div style={{
                                                        fontSize: 10, color: 'var(--text-muted)',
                                                        marginBottom: 3, fontFamily: 'monospace',
                                                    }}>
                                                        {displaySku}
                                                    </div>
                                                ) : <div style={{ marginBottom: 3, height: 14 }} />}

                                                {/* Original price crossed out (from DB originalPrice) */}
                                                {isDiscounted && (
                                                    <div style={{
                                                        fontSize: 11, color: 'var(--text-muted)',
                                                        textDecoration: 'line-through', marginBottom: 1,
                                                    }}>
                                                        {fmt(origPrice)} {t('common.lyd')}
                                                    </div>
                                                )}

                                                {/* Current price */}
                                                <div style={{
                                                    fontSize: isDiscounted ? 15 : 13,
                                                    fontWeight: 700,
                                                    color: inCart ? 'var(--gold)' : isDiscounted ? '#22c55e' : 'var(--gold)',
                                                }}>
                                                    {fmt(currentPrice)} {t('common.lyd')}
                                                </div>

                                                {/* Stock */}
                                                <div style={{
                                                    fontSize: 11, marginTop: 3,
                                                    color: stock <= 5 ? 'var(--red)' : 'var(--text-muted)',
                                                    fontWeight: stock <= 5 ? 600 : 400,
                                                }}>
                                                    {stock <= 0 ? t('pos.outOfStock') : t('pos.inStock', { count: stock })}
                                                </div>

                                                {/* Cart qty badge */}
                                                {inCart && cartItem && (
                                                    <div style={{
                                                        position: 'absolute', top: -6, right: -6,
                                                        background: 'var(--gold)', color: '#000',
                                                        borderRadius: '50%', width: 22, height: 22,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                        fontSize: 11, fontWeight: 700,
                                                        boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                                                    }}>
                                                        {cartItem.quantity}
                                                    </div>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })()}


                        <button className="btn btn-secondary" style={{
                            width: '100%', justifyContent: 'center', marginTop: 16,
                        }} onClick={() => setSelectedProduct(null)}>
                            {t('pos.done')}
                        </button>
                    </div>
                </div>
            )}

            {/* Manager PIN Modal */}
            {showPinModal && (
                <div className="modal-overlay" onClick={() => setShowPinModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <h2>{t('pos.managerOverride')}</h2>
                        <p style={{ color: 'var(--text-secondary)', marginBottom: 20, fontSize: 14 }}>
                            {t('pos.discountExceedsLimit')}
                        </p>
                        {pinError && (
                            <div style={{ background: 'var(--red-bg)', color: 'var(--red)', padding: 10, borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
                                {pinError}
                            </div>
                        )}
                        <div className="form-group">
                            <label className="form-label">{t('pos.managerPin')}</label>
                            <input type="password" className="form-input" maxLength={10}
                                value={pin} onChange={e => setPin(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && verifyPin()}
                                autoFocus placeholder={t('pos.enterPin')} />
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                            <button className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}
                                onClick={() => { setShowPinModal(false); setPin(''); setPinError(''); }}>{t('common.cancel')}</button>
                            <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}
                                onClick={verifyPin}>{t('pos.verifyAndContinue')}</button>
                        </div>
                    </div>
                </div>
            )}


            {/* Sale Receipt Modal */}
            {saleResult && (() => {
                const rcptFmt = (n: number) => Math.round(Number(n)).toLocaleString('en-US');
                const rcptItems = saleResult._cartItems || [];
                const rcptSub = rcptItems.reduce((s: number, c: any) => s + (c.salePrice * c.quantity), 0);
                const rcptItemDisc = rcptItems.reduce((s: number, c: any) => s + (c.discount || 0), 0);
                const rcptPctDisc = rcptSub * ((saleResult._discountPercent || 0) / 100);
                const rcptTotalDisc = rcptItemDisc + rcptPctDisc;
                const rcptDate = (() => { const d = new Date(); return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; })();
                const computedTotal = saleResult.total || (rcptSub - rcptTotalDisc);
                let rcptPayment = saleResult._paymentMethod === 'CASH' ? 'Cash' : saleResult._paymentMethod === 'CARD' ? 'Card' : saleResult._paymentMethod === 'DELIVERY' ? 'Delivery' : saleResult._paymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer' : saleResult._paymentMethod;
                if (saleResult.splitPaymentMethod && Number(saleResult.splitPaymentAmount) > 0) {
                    const splitLabel = saleResult.splitPaymentMethod === 'CASH' ? 'Cash' : saleResult.splitPaymentMethod === 'CARD' ? 'Card' : saleResult.splitPaymentMethod === 'DELIVERY' ? 'Delivery' : saleResult.splitPaymentMethod === 'BANK_TRANSFER' ? 'Bank Transfer' : saleResult.splitPaymentMethod;
                    const mainAmt = computedTotal - Number(saleResult.splitPaymentAmount);
                    rcptPayment = `${rcptPayment} (${rcptFmt(mainAmt)}) + ${splitLabel} (${rcptFmt(saleResult.splitPaymentAmount)})`;
                }
                const barcodeText = saleResult.invoiceNumber || '';

                const receiptHTML = `
<div class="receipt-container" style="direction:ltr;text-align:left;background:#fff;color:#000;padding:20px;font-family:Arial,sans-serif;font-size:13px;max-width:340px;margin:0 auto;box-sizing:border-box;">
  <style>
    .receipt-container * {
      box-sizing: border-box !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .receipt-container {
      background: #fff !important;
      color: #000 !important;
    }
    .receipt-container .logo-title {
      font-family: Arial, Helvetica, sans-serif !important;
      font-weight: 800 !important;
      font-style: italic !important;
      font-size: 32px !important;
      line-height: 0.9 !important;
      letter-spacing: -1px !important;
      text-transform: none !important;
      text-align: center !important;
      color: #000 !important;
      margin-bottom: 6px !important;
    }
    .receipt-container .logo-sub {
      font-size: 11px !important;
      font-family: Arial, sans-serif !important;
      font-weight: normal !important;
      text-align: center !important;
      color: #000 !important;
      margin-top: 4px !important;
    }
    .receipt-container .info-section {
      font-size: 11px !important;
      line-height: 1.5 !important;
      font-family: Arial, sans-serif !important;
      text-align: center !important;
      color: #000 !important;
      margin: 6px 0 !important;
    }
    .receipt-container .dotted-line {
      border-top: 1px dotted #000 !important;
      margin: 8px 0 !important;
      height: 0 !important;
      display: block !important;
    }
    .receipt-container table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin-top: 8px !important;
      border-bottom: 1px dotted #000 !important;
    }
    .receipt-container th {
      background: transparent !important;
      color: #000 !important;
      font-weight: bold !important;
      font-size: 12px !important;
      padding: 4px 0 !important;
      border: none !important;
      text-transform: none !important;
      letter-spacing: normal !important;
      white-space: nowrap !important;
    }
    .receipt-container td {
      background: transparent !important;
      color: #000 !important;
      font-size: 12px !important;
      padding: 4px 0 !important;
      border: none !important;
      text-transform: none !important;
    }
    .receipt-container .totals-section {
      text-align: right !important;
      font-size: 12px !important;
      line-height: 1.6 !important;
      color: #000 !important;
      margin-top: 6px !important;
      font-family: Arial, sans-serif !important;
    }
    .receipt-container svg {
      max-width: 100% !important;
      height: auto !important;
    }
  </style>
  
  <div class="logo-title">
    <span>Outlet</span>
    <span style="display:block;">master</span>
  </div>
  <p class="logo-sub">Thank you for choosing us!</p>
  
  <div class="info-section" style="margin-top: 10px !important;">
    <div>Date: ${rcptDate}</div>
    <div>Branch: ${user?.branch?.name || ''}</div>
    <div>Served by: ${user?.fullName || 'Cashier'}</div>
  </div>
  
  <table style="width:100%;">
    <thead>
      <tr style="border-bottom: 1px dotted #000 !important;">
        <th style="text-align:left !important;">Item x Qnty</th>
        <th style="text-align:right !important; width:60px !important;">Price</th>
        <th style="text-align:right !important; width:60px !important;">Total</th>
      </tr>
    </thead>
    <tbody>
      ${rcptItems.map((item: any) => `
        <tr>
          <td style="text-align:left !important;">${item.productName}${item.size ? ' ' + item.size : ''}${item.color ? ' ' + item.color : ''} x${item.quantity}</td>
          <td style="text-align:right !important;">${rcptFmt(item.salePrice)}</td>
          <td style="text-align:right !important; font-weight:bold !important;">${rcptFmt(item.salePrice * item.quantity)}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>
  
  <div class="totals-section">
    <div>Subtotal : ${rcptFmt(rcptSub)} LYD</div>
    <div>Discount : ${rcptTotalDisc > 0 ? rcptFmt(rcptTotalDisc) : '0'} LYD</div>
    <div style="font-weight:bold !important;">Total : ${rcptFmt(computedTotal)} LYD</div>
    <div>Paid by: ${rcptPayment}</div>
  </div>
  
  ${saleResult.customerName ? `
    <div class="dotted-line"></div>
    <div style="margin-top:8px !important; font-size:11px !important; color:#000 !important; line-height:1.4 !important; font-family:Arial,sans-serif !important;">
      <div>Customer: ${saleResult.customerName}${saleResult.customerPhone ? ' (' + saleResult.customerPhone + ')' : ''}</div>
      ${saleResult.deliveryAddress ? '<div>Address: ' + (saleResult.deliveryCity ? saleResult.deliveryCity + ', ' : '') + saleResult.deliveryAddress + '</div>' : ''}
    </div>
  ` : ''}
  
  ${barcodeText ? `
    <div style="text-align:center !important; margin-top:15px !important;">
      <svg id="receipt-barcode" style="margin: 0 auto !important; display: block !important;"></svg>
      <div style="font-size:11px !important; font-family:Arial, sans-serif !important; font-weight:normal !important; margin-top:4px !important; letter-spacing:1px !important; color:#000 !important; text-align:center !important;">${barcodeText}</div>
    </div>
  ` : ''}
</div>`;

                return (
                <div className="modal-overlay" onClick={() => setSaleResult(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 380, width: '100%', padding: 0, overflow: 'hidden' }}>
                        <div id="receipt-content" dangerouslySetInnerHTML={{ __html: receiptHTML }} style={{ background: '#fff', borderRadius: 8 }} />
                        <div style={{ display: 'flex', gap: 8, padding: '16px 20px', justifyContent: 'center' }} className="receipt-actions">
                            <button className="btn btn-primary" style={{ flex: 1 }}
                                onClick={() => {
                                    const printWin = window.open('', '_blank', 'width=400,height=600');
                                    if (!printWin) return;
                                    printWin.document.write(`<!DOCTYPE html>
<html dir="ltr"><head><title>Receipt</title>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; direction: ltr; text-align: left; color: #000; background: #fff; }
  svg { max-width: 100% !important; height: auto !important; }
  @media print { body { width: 80mm; margin: 0; } }
</style></head><body>\n${receiptHTML}\n<script>
  try {
    var el = document.getElementById('receipt-barcode');
    if (el && '${barcodeText}') {
      JsBarcode(el, '${barcodeText}', {
        format: 'CODE128', width: 1.5, height: 40,
        displayValue: false, margin: 0, background: '#ffffff',
      });
    }
  } catch(e) {}
  setTimeout(function() { window.print(); }, 600);
<\/script></body></html>`);
                                    printWin.document.close();
                                }}
                            >🖨️ طباعة الفاتورة</button>
                            <button className="btn btn-secondary" style={{ flex: 1 }}
                                onClick={() => setSaleResult(null)}>✓ تم</button>
                        </div>
                    </div>
                </div>
                );
            })()}

            {showClosingModal && closingData && (
                <div className="modal-overlay" onClick={() => setShowClosingModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 500, width: '90vw' }}>
                        <h2>🔒 {t('pos.endSession')}</h2>
                        <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 16 }}>
                            {t('common.date')}: {closingData.date} | {t('common.appName')}: {user?.branch?.name || branches.find((b: any) => b.id === branchId)?.name}
                        </p>

                        <div className="grid-2" style={{ marginBottom: 16 }}>
                            <div className="form-group">
                                <label className="form-label">{t('pos.expectedCash')} (💵 {t('pos.cashLabel')})</label>
                                <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)' }}>
                                    {fmt(closingData.cashExpected)} {t('common.lyd')}
                                </div>
                            </div>
                            <div className="form-group">
                                <label className="form-label">{t('pos.declaredCash')}</label>
                                <input
                                    type="number"
                                    step="0.001"
                                    className="form-input"
                                    style={{ fontSize: 18, fontWeight: 700 }}
                                    value={declaredCash}
                                    onChange={e => setDeclaredCash(e.target.value)}
                                    placeholder="0.00"
                                    autoFocus
                                />
                            </div>
                        </div>

                        {/* Reconciled difference display */}
                        {declaredCash !== '' && !isNaN(Number(declaredCash)) && (() => {
                            const diff = Number(declaredCash) - Number(closingData.cashExpected);
                            return (
                                <div style={{
                                    padding: '12px 16px',
                                    borderRadius: 8,
                                    marginBottom: 16,
                                    background: diff === 0 ? 'var(--bg-tertiary)' : diff > 0 ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                    border: `1px solid ${diff === 0 ? 'var(--border)' : diff > 0 ? 'var(--green)' : 'var(--red)'}`,
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span style={{ fontWeight: 600 }}>{t('pos.difference')}:</span>
                                        <span style={{
                                            fontSize: 18,
                                            fontWeight: 700,
                                            color: diff === 0 ? 'var(--text-primary)' : diff > 0 ? 'var(--green)' : 'var(--red)'
                                        }}>
                                            {diff > 0 ? '+' : ''}{fmt(diff)} {t('common.lyd')}
                                        </span>
                                    </div>
                                    {diff !== 0 && (
                                        <div style={{
                                            fontSize: 12,
                                            color: diff > 0 ? 'var(--green)' : 'var(--red)',
                                            marginTop: 4,
                                            textAlign: 'end',
                                            fontWeight: 600
                                        }}>
                                            {diff > 0 ? `⚠️ ${t('pos.surplus')} (زيادة)` : `⚠️ ${t('pos.shortage')} (عجز)`}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Summary of other payment modes */}
                        <div className="card" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', padding: 12, marginBottom: 16, borderRadius: 8 }}>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', paddingBottom: 6, marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
                                <span>{t('pos.transactionCount')}</span>
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{closingData.transactionCount}</span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>💵 {t('pos.cashSales')}</span>
                                    <span>{fmt(closingData.cashSales)} {t('common.lyd')}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>💳 {t('pos.cardSales')}</span>
                                    <span>{fmt(closingData.cardSales)} {t('common.lyd')}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>🏦 {t('pos.bankSales')}</span>
                                    <span>{fmt(closingData.bankSales)} {t('common.lyd')}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span>🚚 {t('pos.deliverySales')}</span>
                                    <span>{fmt(closingData.deliverySales)} {t('common.lyd')}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--red)', borderBottom: '1px solid var(--border)', paddingBottom: 6, marginBottom: 4 }}>
                                    <span>↩️ {t('pos.cashReturns')}</span>
                                    <span>-{fmt(closingData.cashReturns)} {t('common.lyd')}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 14 }}>
                                    <span>{t('pos.netSales')}</span>
                                    <span style={{ color: 'var(--gold)' }}>{fmt(closingData.netSales)} {t('common.lyd')}</span>
                                </div>
                            </div>
                        </div>

                        <div className="form-group" style={{ marginBottom: 16 }}>
                            <label className="form-label">{t('common.notes')}</label>
                            <textarea
                                className="form-input"
                                rows={2}
                                value={closingNotes}
                                onChange={e => setClosingNotes(e.target.value)}
                                placeholder={t('pos.notesPlaceholder')}
                                style={{ resize: 'none', color: 'var(--text-primary)' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: 12 }}>
                            <button
                                className="btn btn-secondary"
                                style={{ flex: 1, justifyContent: 'center' }}
                                disabled={closingLoading}
                                onClick={() => setShowClosingModal(false)}
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary"
                                style={{ flex: 1, justifyContent: 'center' }}
                                disabled={closingLoading || declaredCash === ''}
                                onClick={handleClosingSubmit}
                            >
                                {closingLoading ? t('pos.processing') : t('pos.submitClosing')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showConfirmCloseModal && (
                <div className="modal-overlay" onClick={() => setShowConfirmCloseModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420, width: '90vw', textAlign: 'center', padding: '24px 20px', borderRadius: 12 }}>
                        <div style={{ fontSize: 42, marginBottom: 12 }}>⚠️</div>
                        <h2 style={{ marginBottom: 12, color: 'var(--text-primary)', fontSize: 18 }}>{t('pos.endSession') || 'إغلاق الوردية'}</h2>
                        <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 24, lineHeight: 1.5 }}>
                            {t('pos.confirmClosing') || 'هل أنت متأكد من رغبتك في إغلاق الوردية؟ سيتم قفل المعاملات لهذا اليوم.'}
                        </p>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button
                                className="btn btn-secondary"
                                style={{ flex: 1, justifyContent: 'center' }}
                                onClick={() => setShowConfirmCloseModal(false)}
                            >
                                {t('common.cancel') || 'إلغاء'}
                            </button>
                            <button
                                className="btn btn-primary"
                                style={{ flex: 1, justifyContent: 'center', background: 'var(--red)', borderColor: 'var(--red)', color: 'white' }}
                                onClick={() => {
                                    setShowConfirmCloseModal(false);
                                    executeClosingSubmit();
                                }}
                            >
                                {t('common.confirm') || 'تأكيد الإغلاق'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {closedReport && (() => {
                const zFmt = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const zDate = (() => { const d = new Date(); return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; })();
                const diff = Number(closedReport.difference) || 0;
                const diffText = diff === 0 ? 'BALANCED' : diff > 0 ? `SURPLUS (+${zFmt(diff)})` : `SHORTAGE (${zFmt(diff)})`;
                
                const zReportHTML = `
<div class="receipt-container" style="direction:ltr;text-align:left;background:#fff;color:#000;padding:20px;font-family:Arial,sans-serif;font-size:13px;max-width:340px;margin:0 auto;box-sizing:border-box;">
  <style>
    .receipt-container * {
      box-sizing: border-box !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .receipt-container {
      background: #fff !important;
      color: #000 !important;
    }
    .receipt-container .logo-title {
      font-family: Arial, Helvetica, sans-serif !important;
      font-weight: 800 !important;
      font-style: italic !important;
      font-size: 32px !important;
      line-height: 0.9 !important;
      letter-spacing: -1px !important;
      text-transform: none !important;
      text-align: center !important;
      color: #000 !important;
      margin-bottom: 6px !important;
    }
    .receipt-container .logo-sub {
      font-size: 11px !important;
      font-family: Arial, sans-serif !important;
      font-weight: normal !important;
      text-align: center !important;
      color: #000 !important;
      margin-top: 4px !important;
    }
    .receipt-container .info-section {
      font-size: 11px !important;
      line-height: 1.5 !important;
      font-family: Arial, sans-serif !important;
      text-align: center !important;
      color: #000 !important;
      margin: 6px 0 !important;
    }
    .receipt-container .dotted-line {
      border-top: 1px dotted #000 !important;
      margin: 8px 0 !important;
      height: 0 !important;
      display: block !important;
    }
    .receipt-container table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin-top: 8px !important;
      border-bottom: 1px dotted #000 !important;
    }
    .receipt-container th {
      background: transparent !important;
      color: #000 !important;
      font-weight: bold !important;
      font-size: 12px !important;
      padding: 4px 0 !important;
      border: none !important;
      white-space: nowrap !important;
    }
    .receipt-container td {
      background: transparent !important;
      color: #000 !important;
      font-size: 12px !important;
      padding: 5px 0 !important;
      border: none !important;
    }
  </style>
  
  <div class="logo-title">
    <span>Outlet</span>
    <span style="display:block;">master</span>
  </div>
  <p class="logo-sub">Daily Z-Report / إغلاق يومي</p>
  
  <div class="info-section" style="margin-top: 10px !important;">
    <div>Date: ${zDate}</div>
    <div>Branch: ${closedReport._branchName}</div>
    <div>Date Closed: ${closedReport._dateStr}</div>
    <div>Closed By: ${closedReport._closerName}</div>
  </div>
  
  <div class="dotted-line"></div>
  
  <table style="width:100%;">
    <thead>
      <tr style="border-bottom: 1px dotted #000 !important;">
        <th style="text-align:left !important;">Metric</th>
        <th style="text-align:right !important;">Value</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="text-align:left !important;">Transaction Count</td>
        <td style="text-align:right !important; font-weight:bold !important;">${closedReport.transactionCount}</td>
      </tr>
      <tr>
        <td style="text-align:left !important;">Total Sales</td>
        <td style="text-align:right !important;">${zFmt(closedReport.totalSales)} LYD</td>
      </tr>
      <tr>
        <td style="text-align:left !important;">Total Returns</td>
        <td style="text-align:right !important;">${zFmt(closedReport.totalReturns)} LYD</td>
      </tr>
      <tr style="border-bottom: 1px dotted #000 !important; font-weight:bold !important;">
        <td style="text-align:left !important;">Net Sales</td>
        <td style="text-align:right !important;">${zFmt(closedReport.netSales)} LYD</td>
      </tr>
      <tr>
        <td style="text-align:left !important;">Expected Cash</td>
        <td style="text-align:right !important;">${zFmt(closedReport.cashExpected)} LYD</td>
      </tr>
      <tr>
        <td style="text-align:left !important;">Declared Cash</td>
        <td style="text-align:right !important; font-weight:bold !important;">${zFmt(closedReport.cashDeclared)} LYD</td>
      </tr>
      <tr style="font-weight:bold !important;">
        <td style="text-align:left !important;">Difference</td>
        <td style="text-align:right !important;">${diff > 0 ? '+' : ''}${zFmt(diff)} LYD</td>
      </tr>
      <tr>
        <td style="text-align:left !important; font-size:11px !important; color:#555 !important;">Status</td>
        <td style="text-align:right !important; font-weight:bold !important; font-size:11px !important;">${diffText}</td>
      </tr>
    </tbody>
  </table>
  
  ${closedReport.notes ? `
    <div style="margin-top:10px !important; font-size:11px !important; color:#000 !important; line-height:1.4 !important; font-family:Arial,sans-serif !important;">
      <div style="font-weight:bold !important;">Notes:</div>
      <div>${closedReport.notes}</div>
    </div>
    <div class="dotted-line"></div>
  ` : '<div class="dotted-line"></div>'}
  
  <div style="margin-top:20px !important; font-size:11px !important; text-align:center !important;">
    <div style="margin-bottom:30px !important;">Signature / التوقيع</div>
    <div style="border-top:1px solid #000 !important; width:150px !important; margin:0 auto !important;"></div>
  </div>
</div>`;

                return (
                <div className="modal-overlay" onClick={() => setClosedReport(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 380, width: '100%', padding: 0, overflow: 'hidden' }}>
                        <div id="zreport-content" dangerouslySetInnerHTML={{ __html: zReportHTML }} style={{ background: '#fff', borderRadius: 8 }} />
                        <div style={{ display: 'flex', gap: 8, padding: '16px 20px', justifyContent: 'center' }} className="receipt-actions">
                            <button className="btn btn-primary" style={{ flex: 1 }}
                                onClick={() => {
                                    const printWin = window.open('', '_blank', 'width=400,height=600');
                                    if (!printWin) return;
                                    printWin.document.write(`<!DOCTYPE html>
<html dir="ltr"><head><title>Z-Report</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, sans-serif; direction: ltr; text-align: left; color: #000; background: #fff; }
  @media print { body { width: 80mm; margin: 0; } }
</style></head><body>\n${zReportHTML}\n<script>
  setTimeout(function() { window.print(); }, 500);
<\/script></body></html>`);
                                    printWin.document.close();
                                }}
                            >🖨️ طباعة التقرير</button>
                            <button className="btn btn-secondary" style={{ flex: 1 }}
                                onClick={() => setClosedReport(null)}>✓ إغلاق</button>
                        </div>
                    </div>
                </div>
                );
            })()}
        </div>
    );
}
