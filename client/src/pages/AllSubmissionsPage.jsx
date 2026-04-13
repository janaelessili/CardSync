import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../components/Toast';
import { MMCard } from '../sdk';
import { List, RefreshCw, AlertTriangle, Download, XCircle } from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import './CardSync.css';

const STATUS_BADGE = {
    PENDING: 'cs-badge-pending', PROCESSING: 'cs-badge-processing', OCR_REVIEW: 'cs-badge-review',
    MATCHED: 'cs-badge-matched', MULTI_MATCH: 'cs-badge-multi', VALIDATED: 'cs-badge-validated',
    SUBMITTED: 'cs-badge-processing', APPROVED: 'cs-badge-approved', REJECTED: 'cs-badge-rejected',
    MANUAL_REVIEW: 'cs-badge-review', FAILED: 'cs-badge-failed',
};

const AllSubmissionsPage = () => {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const [submissions, setSubmissions] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [statusFilter, setStatusFilter] = useState('');
    const [page, setPage] = useState(1);

    const fetchData = async () => {
        setLoading(true);
        try {
            const data = await cardsyncService.getUnifiedExpenses();
            const expenses = data.expenses || [];
            
            // Map unified data fields to UI fields
            const mapped = expenses.map(s => ({
                id: s.id,
                createdAt: s.createdAt,
                merchant: s.merchant || '—',
                amount: s.amount,
                currency: s.currency || 'USD',
                status: s.status,
                matchStatus: s.matchStatus || '—',
                submitter: s.submitter
            }));

            // Filter by status if needed
            const filtered = statusFilter 
                ? mapped.filter(e => e.status === statusFilter)
                : mapped;

            setSubmissions(filtered);
            setTotal(filtered.length);
        } catch (err) {
            console.error('AllSubmissions Fetch error:', err);
            setError(err.response?.data?.error || t('common.error'));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, [statusFilter, page]);

    const formatDate = (d) => d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
    const formatAmount = (a, c) => a ? `${c || ''} ${parseFloat(a).toFixed(2)}` : '—';

    const exportCSV = () => {
        const headers = ['Date', 'Merchant', 'Amount', 'Currency', 'Status', 'Employee', 'Match Status'];
        const rows = submissions.map(s => [
            formatDate(s.createdAt), s.merchant || '', s.amount || '', s.currency || '',
            s.status, s.submitter?.displayName || '', s.matchStatus || ''
        ]);
        const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'submissions.csv'; a.click();
    };

    const handleClearAll = async () => {
        if (!window.confirm(t('cardsync.clearAllConfirm', 'Are you sure you want to delete all records? This cannot be undone.'))) {
            return;
        }

        try {
            await cardsyncService.clearAllSubmissions();
            
            // Clear any potential local caches
            localStorage.removeItem('submissions');
            localStorage.removeItem('expense_submissions');
            localStorage.removeItem('cardsync_submissions');
            
            // Reset state
            setSubmissions([]);
            setTotal(0);
            
            showToast('All records cleared', 'success');
            fetchData(); // Confirm with refresh
        } catch (err) {
            console.error('[AllSubmissions] Clear error:', err);
            const errMsg = err.response?.data?.error || err.message || 'Failed to clear data';
            showToast(errMsg, 'error');
            setError(errMsg);
        }
    };

    return (
        <div className="cs-page">
            <div className="cs-section-header">
                <div>
                    <h1>{t('cardsync.submissions.title', 'All Submissions')}</h1>
                    <p className="cs-subtitle">{t('cardsync.submissions.subtitle', 'View all expense submissions across your organization')}</p>
                </div>
                <div className="cs-actions" style={{ display: 'flex', gap: '0.75rem' }}>
                    <button className="cs-btn cs-btn-outline cs-btn-danger" onClick={handleClearAll} disabled={submissions.length === 0 && total === 0}>
                        <XCircle size={14} /> {t('common.clearAll', 'Clear All Data')}
                    </button>
                    <button className="cs-btn cs-btn-outline" onClick={exportCSV} disabled={submissions.length === 0}>
                        <Download size={14} /> {t('cardsync.submissions.export', 'Export CSV')}
                    </button>
                </div>
            </div>

            <div className="cs-filters">
                <select className="cs-filter-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                    <option value="">{t('cardsync.filters.allStatuses', 'All Statuses')}</option>
                    {['PENDING','PROCESSING','MATCHED','VALIDATED','SUBMITTED','APPROVED','REJECTED','MANUAL_REVIEW','FAILED'].map(s => (
                        <option key={s} value={s}>{t(`cardsync.status.${s.toLowerCase()}`, s)}</option>
                    ))}
                </select>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                    {t('cardsync.submissions.total', '{{count}} records', { count: total })}
                </span>
                <button className="cs-btn cs-btn-outline" onClick={fetchData} style={{ marginLeft: 'auto' }}>
                    <RefreshCw size={14} /> {t('common.refresh', 'Refresh')}
                </button>
            </div>

            {loading && <MMCard>{[1,2,3,4].map(i => <div key={i} className="cs-skeleton cs-skeleton-row" />)}</MMCard>}

            {error && !loading && (
                <MMCard style={{ borderColor: 'var(--danger-color)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger-color)' }}>
                        <AlertTriangle size={18} /> {error}
                    </div>
                </MMCard>
            )}

            {!loading && !error && submissions.length === 0 && (
                <MMCard>
                    <div className="cs-empty">
                        <div className="cs-empty-icon"><List size={28} style={{ color: 'var(--primary)' }} /></div>
                        <div className="cs-empty-title">{t('cardsync.submissions.empty', 'No submissions found')}</div>
                        <div className="cs-empty-desc">{t('cardsync.submissions.emptyDesc', 'No expense submissions match your filters.')}</div>
                    </div>
                </MMCard>
            )}

            {!loading && submissions.length > 0 && (
                <>
                    <div className="cs-table-wrapper">
                        <table className="cs-table">
                            <thead>
                                <tr>
                                    <th>{t('cardsync.table.date', 'Date')}</th>
                                    <th>{t('cardsync.table.employee', 'Employee')}</th>
                                    <th>{t('cardsync.table.merchant', 'Merchant')}</th>
                                    <th>{t('cardsync.table.amount', 'Amount')}</th>
                                    <th>{t('cardsync.table.status', 'Status')}</th>
                                    <th>{t('cardsync.table.exception', 'Exception')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {submissions.map((s) => (
                                    <tr key={s.id}>
                                        <td>{formatDate(s.createdAt)}</td>
                                        <td>{s.submitter?.displayName || s.submitter?.email || '—'}</td>
                                        <td style={{ fontWeight: 600 }}>{s.merchant || '—'}</td>
                                        <td>{formatAmount(s.amount, s.currency)}</td>
                                        <td><span className={`cs-badge ${STATUS_BADGE[s.status] || 'cs-badge-pending'}`}>{t(`cardsync.status.${s.status?.toLowerCase()}`, s.status)}</span></td>
                                        <td style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>{s.exceptionType ? t(`cardsync.exception.${s.exceptionType?.toLowerCase()}`, s.exceptionType) : '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {total > 20 && (
                        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginTop: '1rem' }}>
                            <button className="cs-btn cs-btn-outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>←</button>
                            <span style={{ padding: '0.5rem 1rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                                {t('cardsync.pagination.page', 'Page {{page}}', { page })}
                            </span>
                            <button className="cs-btn cs-btn-outline" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>→</button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default AllSubmissionsPage;
