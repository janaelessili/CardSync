import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MMCard } from '../sdk';
import { ClipboardList, ChevronDown, ChevronRight, RefreshCw, AlertTriangle } from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import './CardSync.css';

const AGENT_NAMES = [
    'OCR_EXTRACTION', 'TRANSACTION_MATCHING', 'TAX_PROCESSING',
    'VALIDATION', 'AGGREGATION', 'EBS_CREATION', 'EXCEPTION_HANDLING'
];

const AuditTrailPage = () => {
    const { t } = useTranslation();
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [expanded, setExpanded] = useState(null);
    const [pipelineLog, setPipelineLog] = useState([]);
    const [logLoading, setLogLoading] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                const data = await cardsyncService.getSubmissions({ limit: 50 });
                setSubmissions(data.submissions || []);
            } catch (err) {
                setError(err.response?.data?.error || t('common.error'));
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, []);

    const toggleExpand = async (id) => {
        if (expanded === id) {
            setExpanded(null);
            setPipelineLog([]);
            return;
        }
        setExpanded(id);
        setLogLoading(true);
        try {
            const log = await cardsyncService.getPipelineLog(id);
            setPipelineLog(log || []);
        } catch {
            setPipelineLog([]);
        } finally {
            setLogLoading(false);
        }
    };

    const formatDate = (d) => d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
    const getDotClass = (status) => {
        if (status === 'COMPLETED') return 'completed';
        if (status === 'RUNNING') return 'running';
        if (status === 'FAILED') return 'failed';
        return '';
    };

    return (
        <div className="cs-page">
            <h1>{t('cardsync.audit.title', 'Audit Trail')}</h1>
            <p className="cs-subtitle">{t('cardsync.audit.subtitle', 'Full pipeline execution logs for compliance')}</p>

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
                        <div className="cs-empty-icon">
                            <ClipboardList size={28} style={{ color: 'var(--primary)' }} />
                        </div>
                        <div className="cs-empty-title">{t('cardsync.audit.empty', 'No audit records')}</div>
                        <div className="cs-empty-desc">{t('cardsync.audit.emptyDesc', 'Pipeline execution logs will appear here.')}</div>
                    </div>
                </MMCard>
            )}

            {!loading && submissions.map(sub => (
                <MMCard key={sub.id} style={{ marginBottom: '0.75rem', cursor: 'pointer' }} onClick={() => toggleExpand(sub.id)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{sub.merchant || t('cardsync.audit.untitled', 'Untitled')}</span>
                                <span className={`cs-badge ${sub.status === 'APPROVED' ? 'cs-badge-approved' : sub.status === 'FAILED' ? 'cs-badge-failed' : 'cs-badge-pending'}`}>
                                    {t(`cardsync.status.${sub.status?.toLowerCase()}`, sub.status)}
                                </span>
                            </div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                                {sub.submitter?.displayName} · {formatDate(sub.createdAt)} · {sub.amount ? `${sub.currency || ''} ${parseFloat(sub.amount).toFixed(2)}` : ''}
                            </div>
                        </div>
                        {expanded === sub.id ? <ChevronDown size={18} style={{ color: 'var(--text-muted)' }} /> : <ChevronRight size={18} style={{ color: 'var(--text-muted)' }} />}
                    </div>

                    {expanded === sub.id && (
                        <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                            {logLoading ? (
                                <div>{[1,2,3].map(i => <div key={i} className="cs-skeleton cs-skeleton-row" />)}</div>
                            ) : pipelineLog.length === 0 ? (
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: '1rem' }}>
                                    {t('cardsync.audit.noPipeline', 'No pipeline execution data yet')}
                                </div>
                            ) : (
                                <div className="cs-timeline">
                                    {pipelineLog.map((step, idx) => (
                                        <div key={idx} className="cs-timeline-item">
                                            <div className={`cs-timeline-dot ${getDotClass(step.status)}`} />
                                            <div className="cs-timeline-title">
                                                {t(`cardsync.agent.${step.agentName?.toLowerCase()}`, step.agentName?.replace(/_/g, ' '))}
                                            </div>
                                            <div className="cs-timeline-meta">
                                                {step.status} · {step.durationMs ? `${step.durationMs}ms` : '—'} · {formatDate(step.startedAt)}
                                            </div>
                                            {step.errorMessage && (
                                                <div style={{ color: 'var(--danger-color)', fontSize: '0.8125rem', marginTop: '0.25rem' }}>
                                                    {step.errorMessage}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </MMCard>
            ))}
        </div>
    );
};

export default AuditTrailPage;
