#!/usr/bin/env python3
"""Replace the create product modal with a 3-step wizard."""
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

WIZARD_HTML = r"""            {/* ═══════════ CREATE PRODUCT WIZARD ═══════════ */}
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
                                            <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="image/*" multiple onChange={handleFileSelect} />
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
"""

with open(r'frontend\src\app\products\page.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Find the create modal section
start_marker = '{showCreate && ('
end_marker = 'EDIT PRODUCT MODAL'

s = content.find(start_marker)
# back to line start
ls = content.rfind('\n', 0, s) + 1

e = content.find(end_marker)
# back to line start including the comment that starts {/* ═══
le = content.rfind('{/*', 0, e)

old_block = content[ls:le]
print(f'Replacing {len(old_block)} chars starting at {ls}')

new_content = content[:ls] + WIZARD_HTML + '\n' + content[le:]

with open(r'frontend\src\app\products\page.tsx', 'w', encoding='utf-8') as f:
    f.write(new_content)

print('Done. New file size:', len(new_content))
