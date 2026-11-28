'use client';
import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuthStore } from '../../lib/store';
import { auditsApi } from '../../lib/api';
import { useToast } from '../../components/Toast';
import { useTranslation } from '../../lib/i18n';
import { useSocket } from '../../lib/useSocket';

import React from 'react';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
    constructor(props: any) {
        super(props);
        this.state = { hasError: false, error: null };
    }

    static getDerivedStateFromError(error: any) {
        return { hasError: true, error };
    }

    componentDidCatch(error: any, errorInfo: any) {
        console.error("ErrorBoundary caught an error", error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div style={{ padding: 40, background: '#1e293b', border: '1px solid #ef4444', borderRadius: 8, color: '#f87171', direction: 'rtl' }}>
                    <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>⚠️ حدث خطأ في النظام الداخلي للواجهة</h3>
                    <p style={{ fontSize: 14, color: '#e2e8f0', marginBottom: 16 }}>الرجاء إرسال رسالة الخطأ التالية للمطور لإصلاحها:</p>
                    <pre style={{ background: '#0f172a', padding: 16, borderRadius: 6, overflowX: 'auto', fontSize: 13, color: '#f1f5f9', fontFamily: 'monospace' }}>
                        {this.state.error?.stack || this.state.error?.toString() || 'خطأ غير معروف'}
                    </pre>
                </div>
            );
        }
        return this.props.children;
    }
}

export default function AuditsPage() {
    return (
        <ErrorBoundary>
            <AuditsPageContent />
        </ErrorBoundary>
    );
}

function AuditsPageContent() {
    const { token, user, branches } = useAuthStore();
    const toast = useToast();
    const { t } = useTranslation();
    const { on } = useSocket();

    const [sessions, setSessions] = useState<any[]>([]);
    const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
    const [sessionData, setSessionData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [detailsLoading, setDetailsLoading] = useState(false);

    const sessionDataRef = useRef<any>(null);
    useEffect(() => {
        sessionDataRef.current = sessionData;
    }, [sessionData]);

    // Create session modal state
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [sessionName, setSessionName] = useState('');
    const [selectedBranchId, setSelectedBranchId] = useState('');

    // Scanning & Editing state
    const [barcode, setBarcode] = useState('');
    const [scanQty, setScanQty] = useState(1);
    const [searchQuery, setSearchQuery] = useState('');
    const [showOnlyDiscrepancies, setShowOnlyDiscrepancies] = useState(false);
    const [scanFlash, setScanFlash] = useState(false);

    // Advanced features states
    const [sortBy, setSortBy] = useState<string>('uncountedFirst'); // Default: uncounted first
    const [showScannerModal, setShowScannerModal] = useState(false);
    const [Html5QrcodeClass, setHtml5QrcodeClass] = useState<any>(null);
    const [previewModal, setPreviewModal] = useState<string | null>(null);

    // Custom confirm popup state
    const [confirmConfig, setConfirmConfig] = useState<{
        title: string;
        message: string;
        isDanger?: boolean;
        onConfirm: () => void;
    } | null>(null);

    const scanInputRef = useRef<HTMLInputElement>(null);
    const html5QrCodeRef = useRef<any>(null);
    const lastScannedRef = useRef<{ code: string; time: number } | null>(null);

    const API_URL = process.env.NEXT_PUBLIC_API_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:4000` : 'http://localhost:4000');
    
    const imgSrc = (imageUrl?: string) => {
        if (!imageUrl) return '';
        if (imageUrl.startsWith('http')) return imageUrl;
        return `${API_URL}${imageUrl}`;
    };

    // Dynamically import html5-qrcode on client side only
    useEffect(() => {
        import('html5-qrcode').then((module) => {
            setHtml5QrcodeClass(() => module.Html5Qrcode);
        }).catch(err => {
            console.error("Failed to load html5-qrcode dynamically:", err);
        });
    }, []);

    // Play beep sound for barcode scanning success
    const playBeep = () => {
        try {
            const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
            const oscillator = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); // A5 note
            gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
            
            oscillator.start();
            oscillator.stop(audioCtx.currentTime + 0.12); // play for 120ms
        } catch (err) {
            console.error('Failed to play beep sound:', err);
        }
    };

    // Camera scanner start/stop logic
    useEffect(() => {
        if (showScannerModal && Html5QrcodeClass) {
            const html5QrCode = new Html5QrcodeClass("reader");
            html5QrCodeRef.current = html5QrCode;
            
            const config = { fps: 10, qrbox: { width: 250, height: 250 } };
            
            html5QrCode.start(
                { facingMode: "environment" },
                config,
                (decodedText: string) => {
                    const now = Date.now();
                    if (lastScannedRef.current && lastScannedRef.current.code === decodedText && (now - lastScannedRef.current.time) < 1500) {
                        return; // Prevent duplicate scanning in 1.5s window
                    }
                    lastScannedRef.current = { code: decodedText, time: now };
                    handleCameraScanSuccess(decodedText);
                },
                () => {}
            ).catch((err: any) => {
                console.error("Failed to start scanner:", err);
                let errMsg = 'خطأ غير معروف';
                if (err) {
                    if (typeof err === 'string') errMsg = err;
                    else if (err.message) errMsg = err.message;
                    else errMsg = String(err);
                }
                if (typeof window !== 'undefined' && window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
                    errMsg += ' (ملاحظة: تشغيل الكاميرا يتطلب اتصالاً آمناً HTTPS)';
                }
                toast.error("خطأ في تشغيل الكاميرا: " + errMsg);
                setShowScannerModal(false);
            });
        } else {
            if (html5QrCodeRef.current) {
                try {
                    html5QrCodeRef.current.stop().then(() => {
                        html5QrCodeRef.current = null;
                    }).catch((err: any) => {
                        console.error("Failed to stop scanner async:", err);
                        html5QrCodeRef.current = null;
                    });
                } catch (e) {
                    console.error("Failed to stop scanner sync:", e);
                    html5QrCodeRef.current = null;
                }
            }
        }
        return () => {
            if (html5QrCodeRef.current) {
                try {
                    html5QrCodeRef.current.stop().catch((err: any) => {
                        console.error("Cleanup stop async failed:", err);
                    });
                } catch (e) {
                    console.error("Cleanup stop sync failed:", e);
                }
            }
        };
    }, [showScannerModal, Html5QrcodeClass]);

    // Handle barcode camera scan success
    const handleCameraScanSuccess = async (scannedBarcode: string) => {
        if (!token || !sessionData) return;
        playBeep();
        
        // Scan feedback flash effect
        setScanFlash(true);
        setTimeout(() => setScanFlash(false), 200);

        try {
            await auditsApi.scan(token, sessionData.id, { barcode: scannedBarcode.trim(), quantity: scanQty });
            toast.success(`تم تسجيل القطعة: ${scannedBarcode}`);
        } catch (err: any) {
            toast.error(err.message || 'خطأ أثناء تسجيل المسح');
        }
    };

    // Load all sessions
    const loadSessions = async () => {
        if (!token) return;
        try {
            const data = await auditsApi.findAll(token);
            setSessions(data);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadSessions();
    }, [token]);

    // Load selected session details
    const loadSessionDetails = async (id: string) => {
        if (!token) return;
        setDetailsLoading(true);
        try {
            const data = await auditsApi.findOne(token, id);
            setSessionData(data);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setDetailsLoading(false);
        }
    };

    useEffect(() => {
        if (selectedSessionId) {
            loadSessionDetails(selectedSessionId);
        } else {
            setSessionData(null);
        }
    }, [selectedSessionId]);

    // WebSocket real-time count updates
    useEffect(() => {
        const unsub = on('audit.item.updated', (data: any) => {
            const currentSession = sessionDataRef.current;
            if (currentSession && data.sessionId === currentSession.id) {
                setSessionData((prev: any) => {
                    if (!prev) return prev;
                    const items = (prev.items || []).map((item: any) => {
                        if (item && item.variantId === data.variantId) {
                            return {
                                ...item,
                                countedQty: data.countedQty,
                                discrepancy: data.discrepancy,
                                isCounted: data.isCounted !== undefined ? data.isCounted : true,
                            };
                        }
                        return item;
                    });
                    return { ...prev, items };
                });
            }
        });
        return () => unsub();
    }, [on]);

    // WebSocket session status updates
    useEffect(() => {
        const unsub = on('audit.status.changed', (data: any) => {
            setSessions(prev => prev.map(s => s.id === data.sessionId ? { ...s, status: data.status } : s));
            const currentSession = sessionDataRef.current;
            if (currentSession && data.sessionId === currentSession.id) {
                loadSessionDetails(data.sessionId);
            }
        });
        return () => unsub();
    }, [on]);

    // Handle Create Session
    const handleCreateSession = async () => {
        if (!token) return;
        if (!sessionName.trim()) {
            toast.warning('يرجى إدخال اسم عملية الجرد');
            return;
        }
        const branchId = selectedBranchId || user?.branch?.id || (branches.length > 0 ? branches[0].id : '');
        if (!branchId) {
            toast.warning('يجب اختيار فرع أولاً');
            return;
        }

        setActionLoading(true);
        try {
            const newSession = await auditsApi.create(token, { branchId, name: sessionName.trim() });
            toast.success('تم إنشاء مسودة الجرد بنجاح');
            setShowCreateModal(false);
            setSessionName('');
            loadSessions();
            setSelectedSessionId(newSession.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    // Session status changes
    const handleStartSession = async () => {
        if (!token || !sessionData) return;
        setActionLoading(true);
        try {
            await auditsApi.start(token, sessionData.id);
            toast.success('تم تفعيل الجرد بنجاح. تم قفل البيع بالفرع');
            loadSessionDetails(sessionData.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handleSubmitSession = async () => {
        if (!token || !sessionData) return;
        setActionLoading(true);
        try {
            await auditsApi.submit(token, sessionData.id);
            toast.success('تم تقديم الجرد للمراجعة');
            loadSessionDetails(sessionData.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handlePauseSession = async () => {
        if (!token || !sessionData) return;
        setActionLoading(true);
        try {
            await auditsApi.pause(token, sessionData.id);
            toast.success(t('audit.sessionPaused') || 'تم إيقاف الجلسة مؤقتاً وإلغاء قفل الـ POS');
            loadSessionDetails(sessionData.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handleResumeSession = async () => {
        if (!token || !sessionData) return;
        setActionLoading(true);
        try {
            await auditsApi.resume(token, sessionData.id);
            toast.success(t('audit.sessionResumed') || 'تم استئناف الجلسة وتجميد الـ POS');
            loadSessionDetails(sessionData.id);
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setActionLoading(false);
        }
    };

    const handleApproveSession = () => {
        if (!token || !sessionData) return;
        setConfirmConfig({
            title: 'اعتماد الجرد والتسوية',
            message: 'هل أنت متأكد من اعتماد الجرد والتسوية؟ سيتم تحديث المخازن وإعادة فتح البيع بالفرع.',
            onConfirm: async () => {
                setActionLoading(true);
                try {
                    await auditsApi.approve(token, sessionData.id);
                    toast.success('تمت تسوية المخزون وإعادة فتح البيع بنجاح');
                    loadSessionDetails(sessionData.id);
                    loadSessions();
                } catch (err: any) {
                    toast.error(err.message);
                } finally {
                    setActionLoading(false);
                }
            }
        });
    };

    const handleCancelSession = () => {
        if (!token || !sessionData) return;
        setConfirmConfig({
            title: 'إلغاء عملية الجرد',
            message: 'هل أنت متأكد من إلغاء عملية الجرد؟ سيتم فتح البيع بالفرع دون أي تغيير.',
            isDanger: true,
            onConfirm: async () => {
                setActionLoading(true);
                try {
                    await auditsApi.cancel(token, sessionData.id);
                    toast.success('تم إلغاء الجرد وإعادة فتح البيع');
                    loadSessionDetails(sessionData.id);
                    loadSessions();
                } catch (err: any) {
                    toast.error(err.message);
                } finally {
                    setActionLoading(false);
                }
            }
        });
    };

    // Quick Actions
    const handleZeroUncounted = () => {
        if (!token || !sessionData) return;
        setConfirmConfig({
            title: 'تصفير المنتجات غير المجرودة',
            message: 'تحذير: هل أنت متأكد من تصفير جميع المنتجات التي لم يتم جردها بعد؟ سيتم اعتبارها مفقودة (الكمية الفعلية = 0).',
            isDanger: true,
            onConfirm: async () => {
                setActionLoading(true);
                try {
                    await auditsApi.zeroUncounted(token, sessionData.id);
                    toast.success('تم تصفير جميع المنتجات غير المجرودة بنجاح');
                    loadSessionDetails(sessionData.id);
                } catch (err: any) {
                    toast.error(err.message);
                } finally {
                    setActionLoading(false);
                }
            }
        });
    };

    const handleMatchRemaining = () => {
        if (!token || !sessionData) return;
        setConfirmConfig({
            title: 'مطابقة جميع المنتجات المتبقية',
            message: 'تحذير: هل أنت متأكد من مطابقة جميع المنتجات المتبقية؟ سيتم اعتبار كميتها الفعلية مساوية للكمية المتوقعة بالنظام (فروقات = 0).',
            isDanger: true,
            onConfirm: async () => {
                setActionLoading(true);
                try {
                    await auditsApi.matchRemaining(token, sessionData.id);
                    toast.success('تمت مطابقة جميع المنتجات المتبقية بنجاح');
                    loadSessionDetails(sessionData.id);
                } catch (err: any) {
                    toast.error(err.message);
                } finally {
                    setActionLoading(false);
                }
            }
        });
    };

    // Barcode scanning submit handler (manual input)
    const handleBarcodeSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token || !sessionData || !barcode.trim()) return;

        const barcodeVal = barcode.trim();
        setBarcode('');
        
        setScanFlash(true);
        setTimeout(() => setScanFlash(false), 200);

        try {
            await auditsApi.scan(token, sessionData.id, { barcode: barcodeVal, quantity: scanQty });
            toast.success(`تم تسجيل القطعة: ${barcodeVal}`);
        } catch (err: any) {
            toast.error(err.message || 'خطأ أثناء تسجيل المسح');
        }

        if (scanInputRef.current) {
            scanInputRef.current.focus();
        }
    };

    // In-table quantity edit (with optimistic updates)
    const handleUpdateQty = async (variantId: string, count: number, currentNote: string) => {
        if (!token || !sessionData) return;

        // Keep track of original values for rollback
        const originalItems = [...(sessionData.items || [])];
        const originalItem = originalItems.find(item => item?.variantId === variantId);
        const originalCountedQty = originalItem ? originalItem.countedQty : 0;
        const originalIsCounted = originalItem ? originalItem.isCounted : false;
        const originalNotes = originalItem ? originalItem.notes : '';
        const originalDiscrepancy = originalItem ? originalItem.discrepancy : 0;

        // Optimistically update UI state
        setSessionData((prev: any) => {
            if (!prev) return prev;
            const updatedItems = (prev.items || []).map((item: any) => {
                if (item && item.variantId === variantId) {
                    const expected = item.expectedQty || 0;
                    return {
                        ...item,
                        countedQty: count,
                        discrepancy: count - expected,
                        isCounted: true,
                        notes: currentNote,
                    };
                }
                return item;
            });
            return { ...prev, items: updatedItems };
        });

        try {
            await auditsApi.updateItemCount(token, sessionData.id, variantId, { countedQty: count, notes: currentNote });
        } catch (err: any) {
            toast.error(err.message || 'فشل تحديث الكمية');
            // Rollback state on error
            setSessionData((prev: any) => {
                if (!prev) return prev;
                const revertedItems = (prev.items || []).map((item: any) => {
                    if (item && item.variantId === variantId) {
                        return {
                            ...item,
                            countedQty: originalCountedQty,
                            discrepancy: originalDiscrepancy,
                            isCounted: originalIsCounted,
                            notes: originalNotes,
                        };
                    }
                    return item;
                });
                return { ...prev, items: revertedItems };
            });
        }
    };

    // Update notes locally on keystroke to keep input responsive
    const handleUpdateNotesLocally = (variantId: string, notes: string) => {
        setSessionData((prev: any) => {
            if (!prev) return prev;
            const updatedItems = (prev.items || []).map((item: any) => {
                if (item && item.variantId === variantId) {
                    return {
                        ...item,
                        notes: notes,
                    };
                }
                return item;
            });
            return { ...prev, items: updatedItems };
        });
    };

    // Persist note to API only on blur or Enter key press
    const handleSaveNotes = async (variantId: string, countedQty: number, notes: string) => {
        if (!token || !sessionData) return;
        try {
            await auditsApi.updateItemCount(token, sessionData.id, variantId, { countedQty, notes });
        } catch (err: any) {
            toast.error(err.message || 'فشل حفظ الملاحظة');
        }
    };

    // Filter items to show only those belonging to the selected branch/store (having expectedQty > 0 OR already counted/scanned)
    const visibleItems = useMemo(() => {
        if (!sessionData || !sessionData.items) return [];
        return (sessionData.items || []).filter((item: any) => {
            if (!item) return false;
            return item.expectedQty > 0 || item.isCounted || (item.countedQty > 0);
        });
    }, [sessionData]);

    // Discrepancy & financial calculations
    const financialStats = useMemo(() => {
        let shortageValue = 0;
        let surplusValue = 0;
        let shortageCount = 0;
        let surplusCount = 0;

        for (const item of visibleItems) {
            if (!item) continue;
            const disc = item.discrepancy || 0;
            const cost = Number(item.costPrice) || Number(item.variant?.costPrice) || 0;
            if (disc < 0) {
                shortageValue += Math.abs(disc) * cost;
                shortageCount += Math.abs(disc);
            } else if (disc > 0) {
                surplusValue += disc * cost;
                surplusCount += disc;
            }
        }
        return {
            shortageValue,
            surplusValue,
            netValue: surplusValue - shortageValue,
            shortageCount,
            surplusCount
        };
    }, [visibleItems]);

    // Progress bar stats
    const progressStats = useMemo(() => {
        const totalCount = visibleItems.length;
        const countedCount = visibleItems.filter((item: any) => item?.isCounted).length;
        const percentage = totalCount > 0 ? Math.round((countedCount / totalCount) * 100) : 0;
        return { countedCount, totalCount, percentage };
    }, [visibleItems]);

    // Group items by style/product (Seria)
    const groupedItems = useMemo(() => {
        const groups: Record<string, { id: string; product: any; items: any[]; totalExpected: number; totalCounted: number; isFullyCounted: boolean }> = {};
        
        for (const item of visibleItems) {
            if (!item) continue;
            const name = item.variant?.product?.name || '';
            const sku = item.variant?.sku || '';
            const notes = item.notes || '';
            const matchesSearch = name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
                notes.toLowerCase().includes(searchQuery.toLowerCase());
            
            if (!matchesSearch) continue;
            
            if (showOnlyDiscrepancies && item.discrepancy === 0) continue;

            const prodId = item.variant?.productId || 'no-product';
            
            if (!groups[prodId]) {
                groups[prodId] = {
                    id: prodId,
                    product: item.variant?.product || { id: prodId, name: 'منتج غير محدد', imageUrl: '' },
                    items: [],
                    totalExpected: 0,
                    totalCounted: 0,
                    isFullyCounted: true,
                };
            }
            
            groups[prodId].items.push(item);
            groups[prodId].totalExpected += item.expectedQty || 0;
            groups[prodId].totalCounted += item.countedQty || 0;
            if (!item.isCounted) {
                groups[prodId].isFullyCounted = false;
            }
        }

        let result = Object.values(groups);

        // Sorting Options
        if (sortBy === 'uncountedFirst') {
            result.sort((a, b) => {
                if (a.isFullyCounted !== b.isFullyCounted) {
                    return a.isFullyCounted ? 1 : -1;
                }
                return (a.product?.name || '').localeCompare(b.product?.name || '');
            });
        } else if (sortBy === 'lossFocus') {
            result.sort((a, b) => {
                const getLoss = (g: any) => {
                    return g.items.reduce((acc: number, item: any) => {
                        if (item.discrepancy < 0) {
                            const cost = Number(item.costPrice) || Number(item.variant?.costPrice) || 0;
                            return acc + (Math.abs(item.discrepancy) * cost);
                        }
                        return acc;
                    }, 0);
                };
                return getLoss(b) - getLoss(a);
            });
        } else if (sortBy === 'alphabetical') {
            result.sort((a, b) => (a.product?.name || '').localeCompare(b.product?.name || ''));
        }

        return result;
    }, [visibleItems, searchQuery, showOnlyDiscrepancies, sortBy]);

    const formatLyd = (n: number) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' د.ل';

    const getStatusBadgeClass = (status: string) => {
        switch (status) {
            case 'DRAFT': return 'badge badge-secondary';
            case 'ACTIVE': return 'badge badge-danger';
            case 'PAUSED': return 'badge badge-warning';
            case 'SUBMITTED': return 'badge badge-warning';
            case 'APPROVED': return 'badge badge-success';
            case 'CANCELLED': return 'badge badge-secondary';
            default: return 'badge';
        }
    };

    const getStatusText = (status: string) => {
        switch (status) {
            case 'DRAFT': return t('audit.statusDraft') || 'مسودة';
            case 'ACTIVE': return t('audit.statusActive') || 'نشط (مجمّد)';
            case 'PAUSED': return t('audit.statusPaused') || 'متوقف مؤقتاً';
            case 'SUBMITTED': return t('audit.statusSubmitted') || 'قيد المراجعة';
            case 'APPROVED': return t('audit.statusApproved') || 'معتمد ومسوّى';
            case 'CANCELLED': return t('audit.statusCancelled') || 'ملغي';
            default: return status;
        }
    };

    const isOwnerOrManager = user?.role === 'OWNER' || user?.role === 'MANAGER';

    if (loading) {
        return <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>{t('common.loading')}</div>;
    }

    return (
        <div style={{ direction: 'rtl' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-main, #f8fafc)' }}>
                    📋 {t('audit.title') || 'جرد المخزون المطور'}
                </h1>
                {isOwnerOrManager && !selectedSessionId && (
                    <button onClick={() => {
                        setShowCreateModal(true);
                        setSelectedBranchId(user?.branch?.id || '');
                    }} className="btn btn-primary">
                        ➕ {t('audit.newSession') || 'جلسة جرد جديدة'}
                    </button>
                )}
                {selectedSessionId && (
                    <button onClick={() => setSelectedSessionId(null)} className="btn btn-secondary">
                        ⬅️ {t('common.back') || 'رجوع القائمة'}
                    </button>
                )}
            </div>

            {/* Main Area */}
            {!selectedSessionId ? (
                /* Session List */
                <div className="card">
                    <div className="table-container">
                        <table>
                            <thead>
                                <tr>
                                    <th>{t('audit.sessionName') || 'اسم الجلسة'}</th>
                                    <th>{t('common.branch') || 'الفرع'}</th>
                                    <th>{t('common.status') || 'الحالة'}</th>
                                    <th>{t('common.date') || 'تاريخ الإنشاء'}</th>
                                    <th>{t('common.actions') || 'إجراءات'}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sessions.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                                            {t('common.noData')}
                                        </td>
                                    </tr>
                                ) : (
                                    (sessions || []).map(s => {
                                        if (!s || !s.id) return null;
                                        return (
                                            <tr key={s.id}>
                                                <td style={{ fontWeight: 600 }}>{s.name || '—'}</td>
                                                <td>{s.branch?.name || '—'}</td>
                                                <td><span className={getStatusBadgeClass(s.status)}>{getStatusText(s.status)}</span></td>
                                                <td>{s.createdAt ? new Date(s.createdAt).toLocaleString() : '—'}</td>
                                                <td>
                                                    <button onClick={() => setSelectedSessionId(s.id)} className="btn btn-sm btn-secondary">
                                                        👁️ {t('common.details')}
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                /* Session Details & Action View */
                selectedSessionId && detailsLoading && !sessionData ? (
                    <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
                        ⏳ {t('common.loading') || 'جاري تحميل تفاصيل الجلسة...'}
                    </div>
                ) : selectedSessionId && sessionData ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                        
                        {/* Interactive Progress Dashboard */}
                        {sessionData.status !== 'DRAFT' && (
                            <div className="card" style={{ padding: 20 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                    <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-main)' }}>📊 تقدم الجرد الإجمالي</h3>
                                    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--badge-gold-text, #fbbf24)' }}>
                                        {progressStats.countedCount} من أصل {progressStats.totalCount} خيارات مجرودة ({progressStats.percentage}%)
                                    </span>
                                </div>
                                <div style={{ width: '100%', height: 10, background: 'rgba(255,255,255,0.05)', borderRadius: 5, overflow: 'hidden' }}>
                                    <div style={{
                                        width: `${progressStats.percentage}%`,
                                        height: '100%',
                                        background: 'linear-gradient(90deg, #3b82f6, #10b981)',
                                        borderRadius: 5,
                                        transition: 'width 0.4s ease'
                                    }}></div>
                                </div>
                            </div>
                        )}

                        {/* Session Header Card */}
                        <div className="card" style={{ padding: 20 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                                <div>
                                    <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>{sessionData.name}</h2>
                                    <div style={{ display: 'flex', gap: 16, fontSize: 13, color: 'var(--text-muted)' }}>
                                        <span>📍 {t('common.branch') || 'الفرع'}: <strong>{sessionData.branch?.name}</strong></span>
                                        <span>👤 {t('common.createdBy') || 'أنشئ بواسطة'}: <strong>{sessionData.creator?.fullName}</strong></span>
                                        {sessionData.startedAt && <span>📅 {t('common.startedAt') || 'تاريخ البدء'}: <strong>{new Date(sessionData.startedAt).toLocaleString()}</strong></span>}
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                                    <span className={getStatusBadgeClass(sessionData.status)} style={{ fontSize: 14, padding: '6px 12px' }}>
                                        {getStatusText(sessionData.status)}
                                    </span>
                                    
                                    {/* Actions based on role and status */}
                                    {sessionData.status === 'DRAFT' && isOwnerOrManager && (
                                        <button onClick={handleStartSession} className="btn btn-primary" disabled={actionLoading}>
                                            🚀 {t('audit.startCounting') || 'بدء الجرد الفعلي'}
                                        </button>
                                    )}
                                    {sessionData.status === 'ACTIVE' && (
                                        <>
                                            <button onClick={handleSubmitSession} className="btn btn-warning" disabled={actionLoading}>
                                                ✅ {t('audit.submitForReview') || 'تقديم الجرد للمراجعة'}
                                            </button>
                                            <button onClick={handlePauseSession} className="btn btn-secondary" disabled={actionLoading} style={{ background: '#3b82f6', borderColor: '#3b82f6', color: '#fff' }}>
                                                ⏸️ {t('audit.pauseSession') || 'توقف مؤقتاً'}
                                            </button>
                                        </>
                                    )}
                                    {sessionData.status === 'PAUSED' && (
                                        <button onClick={handleResumeSession} className="btn btn-success" disabled={actionLoading}>
                                            ▶️ {t('audit.resumeSession') || 'استئناف الجرد'}
                                        </button>
                                    )}
                                    {sessionData.status === 'SUBMITTED' && isOwnerOrManager && (
                                        <>
                                            <button onClick={handleApproveSession} className="btn btn-success" disabled={actionLoading}>
                                                ⚖️ {t('audit.approveReconciliation') || 'اعتماد الجرد والتسوية'}
                                            </button>
                                            <button onClick={handleCancelSession} className="btn btn-danger" disabled={actionLoading}>
                                                ❌ {t('audit.cancelSession') || 'إلغاء الجلسة'}
                                            </button>
                                        </>
                                    )}
                                    {(sessionData.status === 'ACTIVE' || sessionData.status === 'PAUSED') && isOwnerOrManager && (
                                        <button onClick={handleCancelSession} className="btn btn-secondary btn-outline" disabled={actionLoading}>
                                            ❌ {t('audit.cancelSession') || 'إلغاء الجلسة'}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {sessionData.status === 'ACTIVE' && (
                                <div style={{
                                    marginTop: 16, padding: '12px 16px', background: 'rgba(239, 68, 68, 0.1)',
                                    border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 8, color: '#f87171',
                                    fontSize: 13, fontWeight: 500
                                }}>
                                    ⚠️ {t('audit.activeAuditAlert') || 'الجرد نشط ومفتوح حالياً. المبيعات والتعديلات على هذا الفرع مجمدة حتى إتمام التسوية.'}
                                </div>
                            )}
                            {sessionData.status === 'PAUSED' && (
                                <div style={{
                                    marginTop: 16, padding: '12px 16px', background: 'rgba(59, 130, 246, 0.1)',
                                    border: '1px solid rgba(59, 130, 246, 0.2)', borderRadius: 8, color: '#60a5fa',
                                    fontSize: 13, fontWeight: 500
                                }}>
                                    ⏸️ {t('audit.pausedAuditAlert') || 'الجرد موقوف مؤقتاً حالياً. تم إلغاء قفل المبيعات في نقطة البيع (POS) لهذا الفرع لتسهيل البيع، وسيتوقف تجميد المبيعات مؤقتاً حتى تقوم باستئناف الجرد.'}
                                </div>
                            )}
                        </div>

                        {/* Quick Actions Panel for ACTIVE session */}
                        {sessionData.status === 'ACTIVE' && isOwnerOrManager && (
                            <div className="card" style={{ padding: 16, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', background: 'rgba(59, 130, 246, 0.03)', border: '1px solid rgba(59, 130, 246, 0.15)' }}>
                                <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-main)' }}>⚡ إجراءات الجرد السريعة للقطع غير المجرودة:</span>
                                <button onClick={handleMatchRemaining} className="btn btn-sm btn-secondary btn-outline" style={{ borderStyle: 'dashed' }}>
                                    ✅ مطابقة المتبقي بالنظام
                                </button>
                                <button onClick={handleZeroUncounted} className="btn btn-sm btn-danger btn-outline" style={{ borderStyle: 'dashed' }}>
                                    ❌ تصفير المتبقي (اعتباره عجز ومفقود)
                                </button>
                            </div>
                        )}

                        {/* Input scanning panel */}
                        {sessionData.status === 'ACTIVE' && (
                            <div className="card" style={{ padding: 20, border: scanFlash ? '2px solid #22c55e' : '1px solid var(--border-color)', transition: 'all 0.15s ease' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                                    <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-main)' }}>⌨️ مسح الباركود</h3>
                                    
                                    <button onClick={() => setShowScannerModal(true)} className="btn btn-primary" style={{ background: '#10b981', borderColor: '#10b981', display: 'flex', alignItems: 'center', gap: 8 }}>
                                        📷 استخدام كاميرا الهاتف
                                    </button>
                                </div>

                                <form onSubmit={handleBarcodeSubmit} style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                    <div style={{ flex: 1, minWidth: 260 }}>
                                        <label className="form-label" style={{ fontWeight: 600 }}>🔍 {t('audit.scanBarcodePlaceholder') || 'امسح الباركود (SKU)'}</label>
                                        <input
                                            ref={scanInputRef}
                                            type="text"
                                            className="form-input"
                                            placeholder="امسح الرمز أو أدخله يدوياً ثم اضغط Enter..."
                                            value={barcode}
                                            onChange={e => setBarcode(e.target.value)}
                                            autoFocus
                                            style={{ fontSize: 16, padding: 12 }}
                                        />
                                    </div>
                                    <div style={{ width: 120 }}>
                                        <label className="form-label" style={{ fontWeight: 600 }}>{t('common.quantity') || 'الكمية المنفذة'}</label>
                                        <input
                                            type="number"
                                            className="form-input"
                                            value={scanQty}
                                            onChange={e => setScanQty(Math.max(1, parseInt(e.target.value) || 1))}
                                            min="1"
                                            style={{ fontSize: 16, padding: 12, textAlign: 'center' }}
                                        />
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ padding: '12px 24px' }}>
                                        ➕ {t('common.add') || 'إضافة'}
                                    </button>
                                </form>
                            </div>
                        )}

                        {/* Discrepancy & Valuation Summary (For SUBMITTED / APPROVED sessions) */}
                        {['SUBMITTED', 'APPROVED'].includes(sessionData.status) && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                                <div className="card stat-card" style={{ borderTop: '3px solid #ef4444' }}>
                                    <div className="stat-label">{t('audit.shortage') || 'العجز المكتشف (القطع المفقودة)'}</div>
                                    <div className="stat-value" style={{ color: '#f87171' }}>{financialStats.shortageCount} قطع</div>
                                    <div className="stat-desc" style={{ fontSize: 14, marginTop: 4 }}>قيمة العجز (تكلفة): <strong>{formatLyd(financialStats.shortageValue)}</strong></div>
                                </div>
                                <div className="card stat-card" style={{ borderTop: '3px solid #22c55e' }}>
                                    <div className="stat-label">{t('audit.surplus') || 'الزيادة المكتشفة (القطع الزائدة)'}</div>
                                    <div className="stat-value" style={{ color: '#4ade80' }}>{financialStats.surplusCount} قطع</div>
                                    <div className="stat-desc" style={{ fontSize: 14, marginTop: 4 }}>قيمة الزيادة (تكلفة): <strong>{formatLyd(financialStats.surplusValue)}</strong></div>
                                </div>
                                <div className="card stat-card" style={{ borderTop: `3px solid ${financialStats.netValue >= 0 ? '#22c55e' : '#ef4444'}` }}>
                                    <div className="stat-label">{t('audit.discrepancyReport') || 'صافي التسوية المالية'}</div>
                                    <div className="stat-value" style={{ color: financialStats.netValue >= 0 ? '#4ade80' : '#f87171' }}>
                                        {financialStats.netValue >= 0 ? '+' : ''}{formatLyd(financialStats.netValue)}
                                    </div>
                                    <div className="stat-desc" style={{ fontSize: 14, marginTop: 4 }}>
                                        {financialStats.netValue >= 0 ? 'ربح تسوية (زيادة)' : 'خسارة تسوية (تالف/مفقود)'}
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Items count list grouped by Seria */}
                        {sessionData.status !== 'DRAFT' && (
                            <div>
                                <div className="card" style={{ padding: 20, marginBottom: 16 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                                        {/* Search Input */}
                                        <div className="simple-search__wrap" style={{ maxWidth: 320, width: '100%' }}>
                                            <span className="simple-search__icon">🔍</span>
                                            <input
                                                type="text"
                                                className="simple-search__input"
                                                placeholder="بحث في المنتجات أو الباركود..."
                                                value={searchQuery}
                                                onChange={e => setSearchQuery(e.target.value)}
                                            />
                                        </div>

                                        {/* Sort & Filter Controls */}
                                        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>ترتيب حسب:</span>
                                                <select
                                                    className="form-input"
                                                    value={sortBy}
                                                    onChange={e => setSortBy(e.target.value)}
                                                    style={{ padding: '6px 12px', fontSize: 13, width: 170 }}
                                                >
                                                    <option value="uncountedFirst">⚠️ غير المجرود أولاً</option>
                                                    <option value="lossFocus">🔻 الأعلى عجزاً مالياً</option>
                                                    <option value="alphabetical">🔠 الترتيب الأبجدي</option>
                                                </select>
                                            </div>

                                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, userSelect: 'none' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={showOnlyDiscrepancies}
                                                    onChange={e => setShowOnlyDiscrepancies(e.target.checked)}
                                                    style={{ width: 16, height: 16 }}
                                                />
                                                <span>عرض الفروقات فقط</span>
                                            </label>
                                        </div>
                                    </div>
                                </div>

                                {/* Product Seria Cards Container */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                    {groupedItems.length === 0 ? (
                                        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                                            {t('common.noData') || 'لا توجد بيانات تطابق الفلترة الحالية'}
                                        </div>
                                    ) : (
                                        groupedItems.map((group: any) => {
                                            return (
                                                <div key={group.id} className="card" style={{ overflow: 'hidden', border: group.isFullyCounted ? '1px solid rgba(16, 185, 129, 0.15)' : '1px solid var(--border-color)' }}>
                                                    {/* Group Header */}
                                                    <div style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        padding: '16px 20px',
                                                        background: 'rgba(255, 255, 255, 0.015)',
                                                        borderBottom: '1px solid var(--border-color)',
                                                        flexWrap: 'wrap',
                                                        gap: 16
                                                    }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                                            {/* Image with zoom preview */}
                                                            {group.product.imageUrl ? (
                                                                <img
                                                                    src={imgSrc(group.product.imageUrl)}
                                                                    alt=""
                                                                    style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border-color)', cursor: 'pointer' }}
                                                                    onClick={() => setPreviewModal(imgSrc(group.product.imageUrl))}
                                                                />
                                                            ) : (
                                                                <div style={{ width: 64, height: 64, borderRadius: 8, background: 'var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>
                                                                    📦
                                                                </div>
                                                            )}
                                                            <div>
                                                                <h4 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-main)' }}>
                                                                    {group.product.name}
                                                                </h4>
                                                                <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 12, marginTop: 4 }}>
                                                                    {group.product.brand && <span>الماركة: <strong>{group.product.brand}</strong></span>}
                                                                    {group.product.category?.name && <span>التصنيف: <strong>{group.product.category.name}</strong></span>}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        
                                                        {/* Progress tag */}
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                            <span className={`badge ${group.isFullyCounted ? 'badge-success' : 'badge-secondary'}`}>
                                                                {group.isFullyCounted ? 'تم الجرد بالكامل' : 'جاري الجرد'}
                                                            </span>
                                                            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                                                                ({group.items.filter((i: any) => i.isCounted).length} من {group.items.length}) خيارات مجرودة
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Variant Table under this Seria */}
                                                    <div className="table-container" style={{ margin: 0, border: 'none', boxShadow: 'none' }}>
                                                        <table style={{ width: '100%' }}>
                                                            <thead>
                                                                <tr>
                                                                    <th style={{ paddingRight: 20 }}>اللون والمقاس</th>
                                                                    <th>الباركود (SKU)</th>
                                                                    <th>المتوقع بالنظام</th>
                                                                    <th>العدد الفعلي</th>
                                                                    <th>الفارق</th>
                                                                    <th>ملاحظات</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {(group.items || []).map((item: any) => {
                                                                    if (!item) return null;
                                                                    const disc = item.discrepancy || 0;
                                                                    let discText = '0';
                                                                    let discStyle: React.CSSProperties = { fontWeight: 600 };
                                                                    if (disc > 0) {
                                                                        discText = `+${disc} (زيادة)`;
                                                                        discStyle = { color: '#4ade80', fontWeight: 700 };
                                                                    } else if (disc < 0) {
                                                                        discText = `${disc} (عجز)`;
                                                                        discStyle = { color: '#f87171', fontWeight: 700 };
                                                                    }

                                                                    return (
                                                                        <tr key={item.id} style={{
                                                                            background: item.isCounted ? 'rgba(16, 185, 129, 0.02)' : 'transparent',
                                                                            opacity: item.isCounted ? 1 : 0.65,
                                                                            transition: 'all 0.2s'
                                                                        }}>
                                                                            <td style={{ fontWeight: 600, paddingRight: 20 }}>
                                                                                <span style={{ color: 'var(--text-main)' }}>{item.variant?.color || '—'}</span>
                                                                                <span style={{ margin: '0 8px', color: 'var(--text-muted)' }}>/</span>
                                                                                <span style={{ color: 'var(--badge-gold-text, #fbbf24)' }}>{item.variant?.size || '—'}</span>
                                                                                {!item.isCounted && (
                                                                                    <span style={{ marginRight: 8, fontSize: 10, color: '#f87171', background: 'rgba(239, 68, 68, 0.08)', padding: '2px 6px', borderRadius: 4 }}>لم يُجرد</span>
                                                                                )}
                                                                            </td>
                                                                            <td><span className="badge badge-gold">{item.variant?.sku}</span></td>
                                                                            <td style={{ fontWeight: 600 }}>{item.expectedQty}</td>
                                                                            <td>
                                                                                {sessionData.status === 'ACTIVE' ? (
                                                                                    <div className="qty-pill" style={{
                                                                                        background: item.isCounted ? 'rgba(16, 185, 129, 0.08)' : '#13151a',
                                                                                        borderColor: item.isCounted ? '#10b981' : 'var(--border-color)'
                                                                                    }}>
                                                                                        <button type="button" className="qty-pill-btn" onClick={() => handleUpdateQty(item.variantId, Math.max(0, item.countedQty - 1), item.notes || '')} disabled={item.countedQty <= 0}>−</button>
                                                                                        <input
                                                                                            type="number"
                                                                                            className="qty-pill-input"
                                                                                            value={item.countedQty}
                                                                                            onChange={e => {
                                                                                                const val = Math.max(0, parseInt(e.target.value) || 0);
                                                                                                handleUpdateQty(item.variantId, val, item.notes || '');
                                                                                            }}
                                                                                        />
                                                                                        <button type="button" className="qty-pill-btn" onClick={() => handleUpdateQty(item.variantId, item.countedQty + 1, item.notes || '')}>+</button>
                                                                                    </div>
                                                                                ) : (
                                                                                    <strong>{item.countedQty}</strong>
                                                                                )}
                                                                            </td>
                                                                            <td style={discStyle}>{discText}</td>
                                                                            <td>
                                                                                {sessionData.status === 'ACTIVE' ? (
                                                                                    <input
                                                                                        type="text"
                                                                                        className="form-input"
                                                                                        value={item.notes || ''}
                                                                                        onChange={e => handleUpdateNotesLocally(item.variantId, e.target.value)}
                                                                                        onBlur={e => handleSaveNotes(item.variantId, item.countedQty, e.target.value)}
                                                                                        onKeyDown={e => {
                                                                                            if (e.key === 'Enter') {
                                                                                                handleSaveNotes(item.variantId, item.countedQty, (e.target as HTMLInputElement).value);
                                                                                                (e.target as HTMLInputElement).blur();
                                                                                            }
                                                                                        }}
                                                                                        placeholder="ملاحظات..."
                                                                                        style={{ padding: 4, minWidth: 150 }}
                                                                                    />
                                                                                ) : (
                                                                                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{item.notes || '—'}</span>
                                                                                )}
                                                                            </td>
                                                                        </tr>
                                                                    );
                                                                })}
                             </tbody>
                                                        </table>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                ) : null
            )}

            {/* Camera Barcode Scanner Modal */}
            {showScannerModal && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    zIndex: 9999, background: 'rgba(15, 23, 42, 0.85)',
                    backdropFilter: 'blur(8px)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    padding: 20
                }}>
                    <div style={{
                        background: 'var(--card-bg, #1e293b)',
                        border: '1px solid var(--border-color, #334155)',
                        borderRadius: 12, padding: 24, maxWidth: 500, width: '100%',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
                        textAlign: 'center'
                    }}>
                        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-main)', marginBottom: 16 }}>
                            📷 قارئ الكاميرا المباشر
                        </h3>
                        
                        {/* Scanner view port */}
                        <div style={{ overflow: 'hidden', borderRadius: 8, background: '#000', marginBottom: 20 }}>
                            <div id="reader" style={{ width: '100%' }}></div>
                        </div>

                        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
                            وجه الكاميرا نحو باركود المنتج لتقوم بمسحه تلقائياً.
                        </div>

                        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                            <button
                                onClick={() => setShowScannerModal(false)}
                                className="btn btn-secondary"
                                style={{ padding: '10px 24px' }}
                            >
                                إغلاق القارئ
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Image Preview Modal */}
            {previewModal && (
                <div 
                    style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                        zIndex: 9999, background: 'rgba(15, 23, 42, 0.9)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        cursor: 'zoom-out'
                    }}
                    onClick={() => setPreviewModal(null)}
                >
                    <img 
                        src={previewModal} 
                        alt="Preview" 
                        style={{ maxWidth: '90%', maxHeight: '90%', borderRadius: 12, boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)', border: '1px solid var(--border-color)' }}
                    />
                </div>
            )}

            {/* Create Session Modal Dialog */}
            {showCreateModal && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    zIndex: 9999, background: 'rgba(15, 23, 42, 0.7)',
                    backdropFilter: 'blur(8px)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    padding: 20
                }}>
                    <div style={{
                        background: 'var(--card-bg, #1e293b)',
                        border: '1px solid var(--border-color, #334155)',
                        borderRadius: 12, padding: 24, maxWidth: 500, width: '100%',
                        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)'
                    }}>
                        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-main)', marginBottom: 16 }}>
                            ➕ {t('audit.newSession') || 'إنشاء جلسة جرد جديدة'}
                        </h3>
                        
                        <div className="form-group" style={{ marginBottom: 16 }}>
                            <label className="form-label">{t('audit.sessionName') || 'اسم الجلسة'}</label>
                            <input
                                type="text"
                                className="form-input"
                                placeholder={t('audit.sessionNamePlaceholder') || 'مثال: جرد نهاية العام 2026'}
                                value={sessionName}
                                onChange={e => setSessionName(e.target.value)}
                            />
                        </div>

                        {isOwnerOrManager && (
                            <div className="form-group" style={{ marginBottom: 24 }}>
                                <label className="form-label">{t('common.branch') || 'الفرع المستهدف'}</label>
                                <select
                                    className="form-input"
                                    value={selectedBranchId}
                                    onChange={e => setSelectedBranchId(e.target.value)}
                                >
                                    <option value="">{t('common.selectBranch') || 'اختر فرعاً...'}</option>
                                    {branches.map(b => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
                            <button
                                onClick={() => setShowCreateModal(false)}
                                className="btn btn-secondary"
                                disabled={actionLoading}
                            >
                                {t('common.cancel') || 'إلغاء'}
                            </button>
                            <button
                                onClick={handleCreateSession}
                                className="btn btn-primary"
                                disabled={actionLoading}
                            >
                                {actionLoading ? '⏳ جاري الحفظ...' : t('audit.createSession') || 'إنشاء الجلسة'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Custom confirmation dialog pop-up */}
            {confirmConfig && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    zIndex: 10000, background: 'rgba(15, 23, 42, 0.75)',
                    backdropFilter: 'blur(8px)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    padding: 20
                }}>
                    <div style={{
                        background: 'var(--card-bg, #1e293b)',
                        border: '1px solid var(--border-color, #334155)',
                        borderRadius: 16, padding: 28, maxWidth: 450, width: '100%',
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                        direction: 'rtl',
                        textAlign: 'center'
                    }}>
                        <div style={{
                            width: 64, height: 64, borderRadius: '50%',
                            background: confirmConfig.isDanger ? 'rgba(239, 68, 68, 0.1)' : 'rgba(212, 175, 55, 0.1)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            margin: '0 auto 20px auto',
                            fontSize: 28,
                            color: confirmConfig.isDanger ? '#ef4444' : '#d4af37'
                        }}>
                            {confirmConfig.isDanger ? '⚠️' : '❓'}
                        </div>

                        <h3 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-main, #fff)', marginBottom: 12 }}>
                            {confirmConfig.title}
                        </h3>

                        <p style={{ fontSize: 15, color: 'var(--text-muted, #94a3b8)', lineHeight: 1.6, marginBottom: 28 }}>
                            {confirmConfig.message}
                        </p>

                        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                            <button
                                onClick={() => {
                                    confirmConfig.onConfirm();
                                    setConfirmConfig(null);
                                }}
                                style={{
                                    padding: '12px 24px', borderRadius: 10, border: 'none',
                                    background: confirmConfig.isDanger ? '#ef4444' : 'var(--primary-color, #d4af37)',
                                    color: '#fff', fontWeight: 600, cursor: 'pointer',
                                    fontSize: 14, minWidth: 100,
                                    transition: 'opacity 0.2s',
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.opacity = '0.9'}
                                onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                            >
                                {t('common.confirm') || 'تأكيد'}
                            </button>
                            <button
                                onClick={() => setConfirmConfig(null)}
                                style={{
                                    padding: '12px 24px', borderRadius: 10,
                                    border: '1px solid var(--border-color, #334155)',
                                    background: 'transparent',
                                    color: 'var(--text-main, #fff)', fontWeight: 600, cursor: 'pointer',
                                    fontSize: 14, minWidth: 100,
                                    transition: 'background 0.2s',
                                }}
                                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
                                onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                            >
                                {t('common.cancel') || 'إلغاء'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
