import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MMCard } from '../sdk';
import { Shield, Plus, Edit2, Trash2, AlertTriangle, DollarSign, X } from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import './CardSync.css';

const SpendingPoliciesPage = () => {
    const { t } = useTranslation();
    const [policies, setPolicies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ name: '', merchantCategory: '', maxAmount: '', currency: 'USD', requiresApproval: false });

    const fetchPolicies = async () => {
        setLoading(true);
        try {
            const data = await cardsyncService.getPolicies();
            setPolicies(data || []);
        } catch (err) {
            setError(err.response?.data?.error || t('common.error'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchPolicies(); }, []);

    const handleSave = async () => {
        if (!form.name) return;
        setSaving(true);
        try {
            if (editing) {
                await cardsyncService.updatePolicy(editing, form);
            } else {
                await cardsyncService.createPolicy(form);
            }
            setShowForm(false);
            setEditing(null);
            setForm({ name: '', merchantCategory: '', maxAmount: '', currency: 'USD', requiresApproval: false });
            fetchPolicies();
        } catch (err) {
            setError(err.response?.data?.error || t('common.error'));
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (p) => {
        setForm({ name: p.name, merchantCategory: p.merchantCategory || '', maxAmount: p.maxAmount || '', currency: p.currency || 'USD', requiresApproval: p.requiresApproval });
        setEditing(p.id);
        setShowForm(true);
    };

    const handleDelete = async (id) => {
        try {
            await cardsyncService.deletePolicy(id);
            fetchPolicies();
        } catch (err) {
            setError(err.response?.data?.error || t('common.error'));
        }
    };

    const handleToggle = async (p) => {
        try {
            await cardsyncService.updatePolicy(p.id, { isActive: !p.isActive });
            fetchPolicies();
        } catch (err) {
            setError(err.response?.data?.error || t('common.error'));
        }
    };

    return (
        <div className="cs-page" style={{ maxWidth: 960 }}>
            <div className="cs-section-header">
                <div>
                    <h1>{t('cardsync.policies.title', 'Spending Policies')}</h1>
                    <p className="cs-subtitle">{t('cardsync.policies.subtitle', 'Configure spending rules and category limits')}</p>
                </div>
                <button className="cs-btn cs-btn-gold" onClick={() => { setShowForm(true); setEditing(null); setForm({ name: '', merchantCategory: '', maxAmount: '', currency: 'USD', requiresApproval: false }); }}>
                    <Plus size={14} /> {t('cardsync.policies.add', 'Add Policy')}
                </button>
            </div>

            {error && (
                <MMCard style={{ borderColor: 'var(--danger-color)', marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger-color)' }}>
                        <AlertTriangle size={18} /> {error}
                        <button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={14} /></button>
                    </div>
                </MMCard>
            )}

            {/* Form Modal */}
            {showForm && (
                <div className="cs-form-section" style={{ marginBottom: '1.5rem', borderColor: 'var(--primary)' }}>
                    <h2>{editing ? t('cardsync.policies.edit', 'Edit Policy') : t('cardsync.policies.new', 'New Policy')}</h2>
                    <div className="cs-form-row">
                        <div className="cs-form-field">
                            <label className="cs-form-label">{t('cardsync.policies.nameLabel', 'Policy Name')}</label>
                            <input className="cs-form-input" value={form.name} onChange={(e) => setForm(p => ({ ...p, name: e.target.value }))} placeholder={t('cardsync.policies.namePlaceholder', 'e.g. Travel Meals Limit')} />
                        </div>
                        <div className="cs-form-field">
                            <label className="cs-form-label">{t('cardsync.policies.category', 'Merchant Category')}</label>
                            <input className="cs-form-input" value={form.merchantCategory} onChange={(e) => setForm(p => ({ ...p, merchantCategory: e.target.value }))} placeholder={t('cardsync.policies.categoryPlaceholder', 'e.g. Restaurants')} />
                        </div>
                    </div>
                    <div className="cs-form-row">
                        <div className="cs-form-field">
                            <label className="cs-form-label">{t('cardsync.policies.maxAmount', 'Max Amount')}</label>
                            <input className="cs-form-input" type="number" step="0.01" value={form.maxAmount} onChange={(e) => setForm(p => ({ ...p, maxAmount: e.target.value }))} placeholder="0.00" />
                        </div>
                        <div className="cs-form-field">
                            <label className="cs-form-label">{t('cardsync.policies.currencyLabel', 'Currency')}</label>
                            <select className="cs-filter-select" style={{ width: '100%' }} value={form.currency} onChange={(e) => setForm(p => ({ ...p, currency: e.target.value }))}>
                                {['USD','EUR','GBP','EGP','SAR','AED'].map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </div>
                    </div>
                    <div className="cs-form-field" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <input type="checkbox" checked={form.requiresApproval} onChange={(e) => setForm(p => ({ ...p, requiresApproval: e.target.checked }))} style={{ accentColor: 'var(--primary)' }} />
                        <label style={{ color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 500 }}>{t('cardsync.policies.requiresApproval', 'Requires manager approval')}</label>
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                        <button className="cs-btn cs-btn-outline" onClick={() => { setShowForm(false); setEditing(null); }}>{t('common.cancel', 'Cancel')}</button>
                        <button className="cs-btn cs-btn-gold" onClick={handleSave} disabled={saving || !form.name}>
                            {saving ? t('common.saving', 'Saving...') : t('common.save', 'Save')}
                        </button>
                    </div>
                </div>
            )}

            {loading && <MMCard>{[1,2,3].map(i => <div key={i} className="cs-skeleton cs-skeleton-row" />)}</MMCard>}

            {!loading && policies.length === 0 && !showForm && (
                <MMCard>
                    <div className="cs-empty">
                        <div className="cs-empty-icon"><Shield size={28} style={{ color: 'var(--primary)' }} /></div>
                        <div className="cs-empty-title">{t('cardsync.policies.empty', 'No policies configured')}</div>
                        <div className="cs-empty-desc">{t('cardsync.policies.emptyDesc', 'Create spending policies to enforce limits and require approvals.')}</div>
                        <button className="cs-btn cs-btn-gold" onClick={() => setShowForm(true)}><Plus size={14} /> {t('cardsync.policies.add', 'Add Policy')}</button>
                    </div>
                </MMCard>
            )}

            {/* Policy List */}
            {!loading && policies.map(p => (
                <MMCard key={p.id} style={{ marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.name}</span>
                                {!p.isActive && <span className="cs-badge cs-badge-pending" style={{ fontSize: '0.625rem' }}>{t('cardsync.policies.inactive', 'INACTIVE')}</span>}
                                {p.requiresApproval && <span className="cs-badge cs-badge-review" style={{ fontSize: '0.625rem' }}>{t('cardsync.policies.approvalRequired', 'APPROVAL')}</span>}
                            </div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                                {p.merchantCategory && <span>{p.merchantCategory} · </span>}
                                {p.maxAmount ? <span>{p.currency || 'USD'} {parseFloat(p.maxAmount).toFixed(2)} {t('cardsync.policies.max', 'max')}</span> : t('cardsync.policies.noLimit', 'No limit')}
                            </div>
                        </div>
                        <div className="cs-actions">
                            <button className="cs-btn cs-btn-outline" onClick={() => handleToggle(p)} style={{ fontSize: '0.75rem' }}>
                                {p.isActive ? t('cardsync.policies.disable', 'Disable') : t('cardsync.policies.enable', 'Enable')}
                            </button>
                            <button className="cs-btn cs-btn-outline" onClick={() => handleEdit(p)}><Edit2 size={14} /></button>
                            <button className="cs-btn cs-btn-danger" onClick={() => handleDelete(p.id)}><Trash2 size={14} /></button>
                        </div>
                    </div>
                </MMCard>
            ))}
        </div>
    );
};

export default SpendingPoliciesPage;
