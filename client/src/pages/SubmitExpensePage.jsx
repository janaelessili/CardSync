import React, { useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MMCard } from '../sdk';
import {
    Upload, FileImage, X, ChevronRight, CheckCircle, AlertCircle,
    Loader2, ScanSearch, Sparkles, AlertTriangle, Eye, FileText,
    HelpCircle, Waypoints, ArrowRight
} from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import { extractReceiptData } from '../utils/receiptOcr';
import './CardSync.css';

/* ─── Confidence helpers ─── */
const confidenceLevel = (score) => {
    if (score >= 0.85) return 'high';
    if (score >= 0.60) return 'medium';
    return 'low';
};

const confidenceLabel = (score, t) => {
    const level = confidenceLevel(score);
    return level === 'high'
        ? t('submit.confidence.high', 'High')
        : level === 'medium'
        ? t('submit.confidence.medium', 'Medium')
        : t('submit.confidence.low', 'Low');
};

const confidenceColor = (score) => {
    const level = confidenceLevel(score);
    return level === 'high' ? 'var(--success-color)' : level === 'medium' ? 'var(--warning-color)' : 'var(--danger-color)';
};

/* ─── OcrField component ─── */
const OcrField = ({ label, value, onChange, confidence, type = 'text', placeholder, t, children }) => {
    const isLow = confidence !== undefined && confidence < 0.60;
    const isMedium = confidence !== undefined && confidence >= 0.60 && confidence < 0.85;

    return (
        <div className="cs-form-field" style={{ position: 'relative' }}>
            <label className="cs-form-label" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {label}
                {confidence !== undefined && (
                    <span style={{
                        fontSize: '0.5625rem',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: `${confidenceColor(confidence)}20`,
                        color: confidenceColor(confidence),
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                    }}>
                        {confidenceLabel(confidence, t)} ({Math.round(confidence * 100)}%)
                    </span>
                )}
            </label>
            {children ? children : (
                <input
                    className="cs-form-input"
                    type={type}
                    step={type === 'number' ? '0.01' : undefined}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                />
            )}
            {confidence !== undefined && (
                <>
                    <div style={{ height: 3, background: 'var(--border)', borderRadius: 2, marginTop: 4, overflow: 'hidden' }}>
                        <div style={{
                            height: '100%',
                            width: `${confidence * 100}%`,
                            borderRadius: 2,
                            background: confidenceColor(confidence),
                            transition: 'width 600ms cubic-bezier(0.22,1,0.36,1)',
                        }} />
                    </div>
                    <div style={{ fontSize: '0.625rem', color: 'var(--text-muted)', marginTop: 2, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Sparkles size={10} style={{ color: 'var(--primary)' }} />
                        {t('submit.autoExtracted', 'Auto-extracted from receipt')}
                    </div>
                </>
            )}
        </div>
    );
};

/* ─── Main Component ─── */
const SubmitExpensePage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const fileRef = useRef(null);

    // Phase: 'upload' → 'extracting' → 'review' → 'submitting' → 'success'
    const [phase, setPhase] = useState('upload');

    const [dragging, setDragging] = useState(false);
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState(null);
    const [error, setError] = useState(null);
    const [ocrProgress, setOcrProgress] = useState(0);
    const [rawOcrText, setRawOcrText] = useState('');
    const [showRawText, setShowRawText] = useState(false);

    // Extracted data with confidence scores
    const [form, setForm] = useState({
        merchant: '', transactionDate: '', amount: '', taxAmount: '',
        currency: 'USD', cardSuffix: '', category: '',
    });
    const [confidence, setConfidence] = useState({});
    const [overallConfidence, setOverallConfidence] = useState(null);

    const handleFileSelect = useCallback(async (f) => {
        if (!f || (!f.type.startsWith('image/') && f.type !== 'application/pdf')) return;

        setFile(f);
        setError(null);
        setOcrProgress(0);

        // Preview for images
        if (f.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = (e) => setPreview(e.target.result);
            reader.readAsDataURL(f);
        } else {
            setPreview(null);
        }

        // Immediately start REAL OCR extraction
        setPhase('extracting');

        try {
            const result = await extractReceiptData(f, (progress) => {
                setOcrProgress(progress);
            });

            // Store raw OCR text for debugging
            setRawOcrText(result.rawText || '');

            // Populate form and confidence from real OCR results
            const formData = {};
            const confidenceData = {};
            let totalConf = 0;
            let count = 0;

            for (const [key, fieldResult] of Object.entries(result.fields)) {
                formData[key] = fieldResult.value;
                confidenceData[key] = fieldResult.confidence;
                totalConf += fieldResult.confidence;
                count++;
            }

            setForm(prev => ({ ...prev, ...formData }));
            setConfidence(confidenceData);
            setOverallConfidence(count > 0 ? totalConf / count : 0);
            setPhase('review');

        } catch (err) {
            console.error('OCR extraction error:', err);
            setError(t('submit.ocrFailed', 'OCR extraction failed. Please fill in the fields manually.') + ' ' + (err.message || ''));
            setPhase('review');
        }
    }, [t]);

    const onDrop = useCallback((e) => {
        e.preventDefault();
        setDragging(false);
        handleFileSelect(e.dataTransfer.files[0]);
    }, [handleFileSelect]);

    const handleChange = (field, value) => {
        setForm(prev => ({ ...prev, [field]: value }));
        // Clear confidence for manually edited fields
        setConfidence(prev => {
            const next = { ...prev };
            delete next[field];
            return next;
        });
    };

    const removeFile = () => {
        setFile(null);
        setPreview(null);
        setPhase('upload');
        setForm({ merchant: '', transactionDate: '', amount: '', taxAmount: '', currency: 'USD', cardSuffix: '', category: '' });
        setConfidence({});
        setOverallConfidence(null);
        setError(null);
        setRawOcrText('');
        setShowRawText(false);
        setOcrProgress(0);
    };

    const handleSubmit = async () => {
        // Clean form: empty strings to null for the pipeline
        const submittedData = Object.keys(form).reduce((acc, key) => {
            acc[key] = form[key] === '' ? null : form[key];
            return acc;
        }, {});

        // Success! We navigate to pipeline with the data
        navigate('/pipeline', { 
            state: { 
                expenseData: submittedData, 
                file: file,
                autoStart: true 
            } 
        });
    };

    const lowConfidenceCount = Object.values(confidence).filter(c => c < 0.60).length;

    /* ═══ SUCCESS STATE ═══ */
    if (phase === 'success') {
        return (
            <div className="cs-page">
                <div className="cs-empty">
                    <div className="cs-empty-icon" style={{ background: 'rgba(16,185,129,0.1)' }}>
                        <CheckCircle size={28} style={{ color: 'var(--success-color)' }} />
                    </div>
                    <div className="cs-empty-title">{t('submit.success', 'Expense Submitted!')}</div>
                    <div className="cs-empty-desc">{t('submit.successDesc', 'Your receipt has been submitted. The CardSync pipeline will process it shortly.')}</div>
                </div>
            </div>
        );
    }

    return (
        <div className="cs-page">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                    <h1>{t('submit.title', 'Submit Expense')}</h1>
                    <p className="cs-subtitle">{t('submit.subtitle', 'Upload a receipt — fields are auto-extracted using Document AI')}</p>
                </div>
                {phase === 'upload' && (
                    <div className="onboarding-tooltip">
                        <HelpCircle size={16} />
                        <span>Start by uploading a receipt</span>
                    </div>
                )}
            </div>

            {/* Error Banner removed as per requirement */}

            {/* ═══ UPLOAD ZONE ═══ */}
            <div
                className={`cs-upload-zone ${dragging ? 'dragging' : ''} ${file ? 'has-file' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                onClick={!file ? () => fileRef.current?.click() : undefined}
                style={{
                    minHeight: file ? 'auto' : 200,
                    cursor: file ? 'default' : 'pointer',
                    borderColor: file ? 'var(--success-color)' : undefined,
                    borderStyle: file ? 'solid' : undefined,
                }}
            >
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*,application/pdf"
                    style={{ display: 'none' }}
                    onChange={(e) => handleFileSelect(e.target.files[0])}
                />
                {file ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', width: '100%', flexWrap: 'wrap' }}>
                        {preview && (
                            <img src={preview} alt="Receipt" style={{ height: 80, borderRadius: 8, border: '1px solid var(--border)' }} />
                        )}
                        <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <FileImage size={16} style={{ color: 'var(--success-color)' }} />
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9375rem' }}>{file.name}</span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.125rem' }}>
                                {(file.size / 1024).toFixed(1)} KB
                            </div>
                        </div>
                        <button
                            onClick={(e) => { e.stopPropagation(); removeFile(); }}
                            className="cs-btn cs-btn-outline"
                            style={{ fontSize: '0.75rem' }}
                        >
                            <X size={14} /> {t('submit.changeFile', 'Change')}
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="cs-upload-icon">
                            <Upload size={24} style={{ color: 'var(--primary)' }} />
                        </div>
                        <div className="cs-upload-title">{t('submit.uploadTitle', 'Drop your receipt here')}</div>
                        <div className="cs-upload-hint">{t('submit.uploadHint', 'PNG, JPG, or PDF — Max 10MB')}</div>
                    </>
                )}
            </div>

            {/* ═══ EXTRACTING STATE ═══ */}
            {phase === 'extracting' && (
                <MMCard style={{ marginTop: '1.5rem', textAlign: 'center', padding: '3rem 2rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                        <div style={{
                            width: 64, height: 64, borderRadius: '50%',
                            background: 'rgba(224,170,62,0.08)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            position: 'relative',
                        }}>
                            <ScanSearch size={28} style={{ color: 'var(--primary)' }} />
                            <div style={{
                                position: 'absolute', inset: -4,
                                borderRadius: '50%',
                                border: '3px solid transparent',
                                borderTopColor: 'var(--primary)',
                                animation: 'mm-spin 1s linear infinite',
                            }} />
                        </div>
                        <div>
                            <div style={{ fontWeight: 700, fontSize: '1.0625rem', color: 'var(--text-primary)', marginBottom: '0.375rem' }}>
                                {t('submit.extracting', 'Extracting receipt data…')}
                            </div>
                            <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                                {t('submit.extractingDesc', 'Document AI is analyzing your receipt and extracting merchant, amount, date, and tax information.')}
                            </div>
                            {/* Progress bar */}
                            <div style={{ width: '240px', height: 6, background: 'var(--border)', borderRadius: 3, margin: '0 auto', overflow: 'hidden' }}>
                                <div style={{
                                    height: '100%',
                                    width: `${Math.max(ocrProgress * 100, 5)}%`,
                                    background: 'var(--primary)',
                                    borderRadius: 3,
                                    transition: 'width 300ms ease-out',
                                }} />
                            </div>
                            <div style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', marginTop: '0.375rem' }}>
                                {Math.round(ocrProgress * 100)}% {t('submit.ocrProgress', 'recognized')}
                            </div>
                        </div>
                    </div>
                    <style>{`@keyframes mm-spin { to { transform: rotate(360deg); } }`}</style>
                </MMCard>
            )}

            {/* ═══ REVIEW FORM ═══ */}
            {(phase === 'review' || phase === 'submitting') && (
                <>
                    {/* Confidence Summary Banner */}
                    {overallConfidence !== null && (
                        <MMCard style={{
                            marginTop: '1.5rem',
                            borderColor: lowConfidenceCount > 0 ? 'var(--warning-color)' : 'var(--success-color)',
                            padding: '0.75rem 1.25rem',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                                {lowConfidenceCount > 0 ? (
                                    <AlertTriangle size={18} style={{ color: 'var(--warning-color)' }} />
                                ) : (
                                    <CheckCircle size={18} style={{ color: 'var(--success-color)' }} />
                                )}
                                <div style={{ flex: 1 }}>
                                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.875rem' }}>
                                        {lowConfidenceCount > 0
                                            ? t('submit.reviewWarning', '{{count}} field(s) need your attention', { count: lowConfidenceCount })
                                            : t('submit.reviewGood', 'All fields extracted with high confidence')}
                                    </div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.125rem' }}>
                                        {t('submit.reviewHint', 'Overall confidence: {{score}}% — Review and correct any highlighted fields before submitting.', { score: Math.round(overallConfidence * 100) })}
                                    </div>
                                </div>
                                <span style={{
                                    fontSize: '0.6875rem',
                                    fontWeight: 700,
                                    padding: '2px 10px',
                                    borderRadius: 12,
                                    background: `${confidenceColor(overallConfidence)}15`,
                                    color: confidenceColor(overallConfidence),
                                }}>
                                    {Math.round(overallConfidence * 100)}%
                                </span>
                            </div>
                        </MMCard>
                    )}

                    {/* Low Confidence Alert removed as per requirement */}

                    {/* Raw OCR Text Toggle */}
                    {rawOcrText && (
                        <div style={{ marginTop: '0.75rem' }}>
                            <button
                                onClick={() => setShowRawText(!showRawText)}
                                style={{
                                    background: 'none', border: 'none', cursor: 'pointer',
                                    color: 'var(--text-muted)', fontSize: '0.75rem',
                                    display: 'flex', alignItems: 'center', gap: '0.375rem',
                                }}
                            >
                                <FileText size={12} />
                                {showRawText ? t('submit.hideRawText', 'Hide raw OCR text') : t('submit.showRawText', 'Show raw OCR text')}
                            </button>
                            {showRawText && (
                                <pre style={{
                                    marginTop: '0.5rem',
                                    padding: '0.75rem 1rem',
                                    borderRadius: 8,
                                    background: 'var(--bg-surface)',
                                    border: '1px solid var(--border)',
                                    fontSize: '0.75rem',
                                    color: 'var(--text-secondary)',
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    maxHeight: 200,
                                    overflow: 'auto',
                                    fontFamily: 'var(--font-mono, monospace)',
                                }}>
                                    {rawOcrText}
                                </pre>
                            )}
                        </div>
                    )}

                    {/* Form Fields */}
                    <div className="cs-form-section" style={{ marginTop: '1.25rem' }}>
                        <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Sparkles size={18} style={{ color: 'var(--primary)' }} />
                            {t('submit.receiptDetails', 'Extracted Receipt Details')}
                        </h2>
                        <div className="cs-form-row">
                            <OcrField
                                label={t('submit.merchant', 'Merchant')}
                                value={form.merchant}
                                onChange={(v) => handleChange('merchant', v)}
                                confidence={confidence.merchant}
                                placeholder={t('submit.merchantPlaceholder', 'e.g. Hilton Hotels')}
                                t={t}
                            />
                            <OcrField
                                label={t('submit.transDate', 'Transaction Date')}
                                value={form.transactionDate}
                                onChange={(v) => handleChange('transactionDate', v)}
                                confidence={confidence.transactionDate}
                                type="date"
                                t={t}
                            />
                        </div>
                        <div className="cs-form-row">
                            <OcrField
                                label={t('submit.amount', 'Amount')}
                                value={form.amount}
                                onChange={(v) => handleChange('amount', v)}
                                confidence={confidence.amount}
                                type="number"
                                placeholder="0.00"
                                t={t}
                            />
                            <OcrField
                                label={t('submit.taxAmount', 'Tax Amount')}
                                value={form.taxAmount}
                                onChange={(v) => handleChange('taxAmount', v)}
                                confidence={confidence.taxAmount}
                                type="number"
                                placeholder="0.00"
                                t={t}
                            />
                        </div>
                        <div className="cs-form-row">
                            <OcrField
                                label={t('submit.currency', 'Currency')}
                                confidence={confidence.currency}
                                t={t}
                            >
                                <select
                                    className="cs-filter-select"
                                    style={{ width: '100%' }}
                                    value={form.currency}
                                    onChange={(e) => handleChange('currency', e.target.value)}
                                >
                                    {['USD','EUR','GBP','EGP','SAR','AED','JPY','CHF','CAD','AUD'].map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </OcrField>
                            <OcrField
                                label={t('submit.category', 'Category')}
                                confidence={confidence.category}
                                t={t}
                            >
                                <select
                                    className="cs-filter-select"
                                    style={{ width: '100%' }}
                                    value={form.category}
                                    onChange={(e) => handleChange('category', e.target.value)}
                                >
                                    <option value="">Select Category</option>
                                    {['Lodging','Meals','Transport','Airfare','Fuel','Office Supplies','Software','Services','Other'].map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            </OcrField>
                        </div>
                        <div className="cs-form-row">
                            <OcrField
                                label={t('submit.cardSuffix', 'Card Last 4 Digits')}
                                value={form.cardSuffix}
                                onChange={(v) => handleChange('cardSuffix', v)}
                                confidence={confidence.cardSuffix}
                                placeholder="1234"
                                t={t}
                            />
                            <div className="cs-form-field" />
                        </div>
                    </div>

                    {/* Submit Buttons */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.25rem' }}>
                        <button className="cs-btn cs-btn-outline" onClick={() => navigate('/')}>
                            {t('common.cancel', 'Cancel')}
                        </button>
                        <button className="cs-btn cs-btn-gold" onClick={handleSubmit}>
                            <Waypoints size={16} /> 
                            <span>{t('submit.toPipeline', 'Submit to Pipeline')}</span>
                            <ArrowRight size={16} />
                        </button>
                    </div>
                </>
            )}

            {/* ═══ IDLE STATE (no file yet) ═══ */}
            {phase === 'upload' && (
                <MMCard style={{ marginTop: '1.5rem' }}>
                    <div className="cs-empty" style={{ padding: '2rem 1rem' }}>
                        <div className="cs-empty-icon">
                            <ScanSearch size={28} style={{ color: 'var(--primary)' }} />
                        </div>
                        <div className="cs-empty-title">{t('submit.idleTitle', 'Upload a receipt to get started')}</div>
                        <div className="cs-empty-desc">{t('submit.idleDesc', 'Our Document AI will automatically extract merchant, date, amount, tax, and category from your receipt. You can review and edit before submitting.')}</div>
                    </div>
                </MMCard>
            )}
        </div>
    );
};

export default SubmitExpensePage;
