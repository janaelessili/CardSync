import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MMCard } from '../sdk';
import { Database, Wifi, WifiOff, RefreshCw, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import cardsyncService from '../services/cardsyncService';
import './CardSync.css';

const OracleConnectionPage = () => {
    const { t } = useTranslation();
    const [status, setStatus] = useState(null);
    const [loading, setLoading] = useState(true);
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    const [form, setForm] = useState({
        host: '', port: '1521', serviceName: '', username: '',
    });

    useEffect(() => {
        const fetchStatus = async () => {
            setLoading(true);
            try {
                const data = await cardsyncService.getOracleStatus();
                setStatus(data);
                if (data.savedConfig) {
                    setForm({
                        host: data.savedConfig.host || '',
                        port: data.savedConfig.port?.toString() || '1521',
                        serviceName: data.savedConfig.serviceName || '',
                        username: data.savedConfig.username || '',
                    });
                }
            } catch (err) {
                setError(err.response?.data?.error || t('common.error'));
            } finally {
                setLoading(false);
            }
        };
        fetchStatus();
    }, []);

    const handleTest = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const result = await cardsyncService.testOracleConnection();
            setTestResult(result);
        } catch (err) {
            setTestResult({ connected: false, error: err.response?.data?.error || t('common.error') });
        } finally {
            setTesting(false);
        }
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            await cardsyncService.updateOracleConfig(form);
            setError(null);
            // Refresh status
            const data = await cardsyncService.getOracleStatus();
            setStatus(data);
        } catch (err) {
            setError(err.response?.data?.error || t('common.error'));
        } finally {
            setSaving(false);
        }
    };

    const getConnectionStatus = () => {
        if (!status?.savedConfig) return 'untested';
        return status.savedConfig.status === 'CONNECTED' ? 'connected' : status.savedConfig.status === 'FAILED' ? 'failed' : 'untested';
    };

    return (
        <div className="cs-page" style={{ maxWidth: 800 }}>
            <h1>{t('cardsync.oracle.title', 'Oracle Connection')}</h1>
            <p className="cs-subtitle">{t('cardsync.oracle.subtitle', 'Configure and test Oracle EBS connection settings')}</p>

            {loading && <MMCard>{[1,2,3].map(i => <div key={i} className="cs-skeleton cs-skeleton-row" />)}</MMCard>}

            {!loading && (
                <>
                    {/* Connection Status Card */}
                    <MMCard style={{ marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <div style={{
                                    width: 48, height: 48, borderRadius: 12,
                                    background: getConnectionStatus() === 'connected' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}>
                                    {getConnectionStatus() === 'connected'
                                        ? <Wifi size={22} style={{ color: 'var(--success-color)' }} />
                                        : <WifiOff size={22} style={{ color: getConnectionStatus() === 'failed' ? 'var(--danger-color)' : 'var(--text-muted)' }} />
                                    }
                                </div>
                                <div>
                                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '1rem' }}>
                                        {t('cardsync.oracle.connectionStatus', 'Connection Status')}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                                        <span className={`cs-status-dot ${getConnectionStatus()}`} />
                                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                                            {t(`cardsync.oracle.status.${getConnectionStatus()}`, getConnectionStatus().charAt(0).toUpperCase() + getConnectionStatus().slice(1))}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <div className="cs-actions">
                                <span className={`cs-badge ${status?.thickModeEnabled ? 'cs-badge-approved' : 'cs-badge-pending'}`}>
                                    {status?.thickModeEnabled ? t('cardsync.oracle.thickMode', 'Thick Mode') : t('cardsync.oracle.thinMode', 'Thin Mode')}
                                </span>
                                <button className="cs-btn cs-btn-gold" onClick={handleTest} disabled={testing}>
                                    {testing ? <><Loader2 size={14} style={{ animation: 'cs-pulse 1s infinite' }} /> {t('cardsync.oracle.testing', 'Testing...')}</> : <><RefreshCw size={14} /> {t('cardsync.oracle.testBtn', 'Test Connection')}</>}
                                </button>
                            </div>
                        </div>
                    </MMCard>

                    {/* Test Result */}
                    {testResult && (
                        <MMCard style={{
                            marginBottom: '1.5rem',
                            borderColor: testResult.connected ? 'var(--success-color)' : 'var(--danger-color)',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                {testResult.connected
                                    ? <CheckCircle size={18} style={{ color: 'var(--success-color)' }} />
                                    : <AlertTriangle size={18} style={{ color: 'var(--danger-color)' }} />
                                }
                                <span style={{ fontWeight: 600, color: testResult.connected ? 'var(--success-color)' : 'var(--danger-color)' }}>
                                    {testResult.connected ? t('cardsync.oracle.testSuccess', 'Connection successful!') : t('cardsync.oracle.testFailed', 'Connection failed')}
                                </span>
                            </div>
                            {testResult.error && (
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.8125rem', marginTop: '0.5rem', fontFamily: 'var(--font-mono, monospace)', background: 'var(--bg-input)', padding: '0.75rem', borderRadius: 6 }}>
                                    {testResult.error}
                                </div>
                            )}
                            {testResult.serverVersion && (
                                <div style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem', marginTop: '0.5rem' }}>
                                    {t('cardsync.oracle.serverVersion', 'Server')}: {testResult.serverVersion}
                                </div>
                            )}
                        </MMCard>
                    )}

                    {/* Configuration Form */}
                    <div className="cs-form-section">
                        <h2><Database size={18} style={{ color: 'var(--primary)' }} /> {t('cardsync.oracle.configTitle', 'Connection Configuration')}</h2>
                        <div className="cs-form-row">
                            <div className="cs-form-field">
                                <label className="cs-form-label">{t('cardsync.oracle.host', 'Host / IP Address')}</label>
                                <input className="cs-form-input" value={form.host} onChange={(e) => setForm(p => ({ ...p, host: e.target.value }))} placeholder="129.151.128.1" />
                            </div>
                            <div className="cs-form-field">
                                <label className="cs-form-label">{t('cardsync.oracle.port', 'Port')}</label>
                                <input className="cs-form-input" type="number" value={form.port} onChange={(e) => setForm(p => ({ ...p, port: e.target.value }))} placeholder="1521" />
                            </div>
                        </div>
                        <div className="cs-form-row">
                            <div className="cs-form-field">
                                <label className="cs-form-label">{t('cardsync.oracle.serviceName', 'Service Name')}</label>
                                <input className="cs-form-input" value={form.serviceName} onChange={(e) => setForm(p => ({ ...p, serviceName: e.target.value }))} placeholder="ebsdb" />
                            </div>
                            <div className="cs-form-field">
                                <label className="cs-form-label">{t('cardsync.oracle.username', 'Username')}</label>
                                <input className="cs-form-input" value={form.username} onChange={(e) => setForm(p => ({ ...p, username: e.target.value }))} placeholder="apps" />
                            </div>
                        </div>

                        <div style={{ padding: '0.75rem 1rem', background: 'rgba(224,170,62,0.06)', border: '1px solid rgba(224,170,62,0.15)', borderRadius: 8, marginTop: '1rem', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                            🔒 {t('cardsync.oracle.securityNote', 'Password is injected from ORACLE_PASSWORD environment variable. Never stored in the database.')}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                            <button className="cs-btn cs-btn-gold" onClick={handleSave} disabled={saving}>
                                {saving ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                            </button>
                        </div>
                    </div>

                    {/* Thick Mode Warning */}
                    {!status?.thickModeEnabled && (
                        <MMCard style={{ borderColor: 'var(--warning-color)', marginTop: '1.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                                <AlertTriangle size={18} style={{ color: 'var(--warning-color)', flexShrink: 0, marginTop: 2 }} />
                                <div>
                                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.375rem' }}>
                                        {t('cardsync.oracle.thickModeRequired', 'Oracle Instant Client Required')}
                                    </div>
                                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem', lineHeight: 1.6 }}>
                                        {t('cardsync.oracle.thickModeDesc', 'This Oracle EBS instance uses Native Network Encryption (NNE), which requires Thick mode. Install Oracle Instant Client and set the ORACLE_CLIENT_PATH environment variable.')}
                                    </div>
                                </div>
                            </div>
                        </MMCard>
                    )}
                </>
            )}
        </div>
    );
};

export default OracleConnectionPage;
