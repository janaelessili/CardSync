import { useState, useEffect, useCallback } from 'react';
import {
    getOrganization as fetchOrg,
    updateOrganization,
    getOrganizationMembers,
    inviteMember,
    getInvitations as fetchInvitations,
    revokeInvitation,
    updateMemberRole,
    removeMember as removeOrgMember,
    getSubscription as fetchSubscription
} from '../services/organizationService';
import {
    User, Mail, Globe, Moon, Sun, Bell, Shield, Key,
    Building2, Users, CreditCard, Crown, Copy, Check,
    UserPlus, Trash2, ChevronDown, Zap
} from 'lucide-react';
import './SettingsPage.css';

const TABS = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'appearance', label: 'Appearance', icon: Globe },
    { id: 'organization', label: 'Organization', icon: Building2 },
    { id: 'team', label: 'Team', icon: Users },
    { id: 'subscription', label: 'Subscription', icon: CreditCard }
];

const ROLE_LABELS = { OWNER: 'Owner', ADMIN: 'Admin', MEMBER: 'Member', VIEWER: 'Viewer' };

function SettingsPage() {
    const [activeTab, setActiveTab] = useState('profile');

    // ─── Profile State ───
    const [settings, setSettings] = useState({
        displayName: '',
        email: '',
        language: 'en',
        theme: 'dark',
        notifications: true,
        twoFactor: false
    });

    // ─── Organization State ───
    const [org, setOrg] = useState(null);
    const [orgForm, setOrgForm] = useState({ name: '' });
    const [orgLoading, setOrgLoading] = useState(false);
    const [userRole, setUserRole] = useState(null);

    // ─── Team State ───
    const [members, setMembers] = useState([]);
    const [invitations, setInvitations] = useState([]);
    const [inviteForm, setInviteForm] = useState({ email: '', role: 'MEMBER' });
    const [inviteLink, setInviteLink] = useState(null);
    const [linkCopied, setLinkCopied] = useState(false);
    const [teamLoading, setTeamLoading] = useState(false);

    // ─── Subscription State ───
    const [subscription, setSubscription] = useState(null);
    const [usage, setUsage] = useState(null);

    // ─── Load Profile ───
    useEffect(() => {
        const user = localStorage.getItem('user');
        const theme = localStorage.getItem('theme') || 'dark';
        const language = localStorage.getItem('language') || 'en';
        if (user) {
            const userData = JSON.parse(user);
            setSettings(prev => ({
                ...prev,
                displayName: userData.displayName || userData.name || '',
                email: userData.email || '',
                theme,
                language
            }));
        }
    }, []);

    // ─── Load Organization Data ───
    const loadOrganization = useCallback(async () => {
        try {
            const res = await fetchOrg();
            setOrg(res.data);
            setOrgForm({ name: res.data.name });
            setUserRole(res.data.userRole);
        } catch (err) {
            console.error('Failed to load organization:', err);
        }
    }, []);

    const loadMembers = useCallback(async () => {
        try {
            const res = await getOrganizationMembers();
            setMembers(res.data);
        } catch (err) {
            console.error('Failed to load members:', err);
        }
    }, []);

    const loadInvitations = useCallback(async () => {
        try {
            const res = await fetchInvitations();
            setInvitations(res.data);
        } catch (err) {
            console.error('Failed to load invitations:', err);
        }
    }, []);

    const loadSubscription = useCallback(async () => {
        try {
            const res = await fetchSubscription();
            setSubscription(res.data.subscription);
            setUsage(res.data.usage);
        } catch (err) {
            console.error('Failed to load subscription:', err);
        }
    }, []);

    // Load data when tab changes
    useEffect(() => {
        if (activeTab === 'organization') loadOrganization();
        if (activeTab === 'team') { loadMembers(); loadInvitations(); }
        if (activeTab === 'subscription') loadSubscription();
    }, [activeTab, loadOrganization, loadMembers, loadInvitations, loadSubscription]);

    // ─── Handlers ───
    const isAdmin = userRole === 'OWNER' || userRole === 'ADMIN';
    const isOwner = userRole === 'OWNER';

    const handleSaveProfile = () => {
        localStorage.setItem('theme', settings.theme);
        localStorage.setItem('language', settings.language);
        document.documentElement.setAttribute('data-theme', settings.theme);
        alert('Settings saved successfully!');
    };

    const handleThemeToggle = () => {
        const newTheme = settings.theme === 'dark' ? 'light' : 'dark';
        setSettings(prev => ({ ...prev, theme: newTheme }));
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
    };

    const handleSaveOrg = async () => {
        setOrgLoading(true);
        try {
            await updateOrganization({ name: orgForm.name });
            await loadOrganization();
            alert('Organization updated!');
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to update');
        } finally {
            setOrgLoading(false);
        }
    };

    const handleInvite = async () => {
        if (!inviteForm.email) return;
        setTeamLoading(true);
        try {
            const res = await inviteMember(inviteForm.email, inviteForm.role);
            setInviteLink(res.data.inviteLink);
            setInviteForm({ email: '', role: 'MEMBER' });
            loadInvitations();
        } catch (err) {
            alert(err.response?.data?.error || err.response?.data?.message || 'Failed to invite');
        } finally {
            setTeamLoading(false);
        }
    };

    const handleCopyLink = () => {
        if (inviteLink) {
            navigator.clipboard.writeText(inviteLink);
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        }
    };

    const handleChangeRole = async (memberId, newRole) => {
        try {
            await updateMemberRole(memberId, newRole);
            loadMembers();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to change role');
        }
    };

    const handleRemoveMember = async (memberId, name) => {
        if (!confirm(`Remove ${name} from the organization?`)) return;
        try {
            await removeOrgMember(memberId);
            loadMembers();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to remove member');
        }
    };

    const handleRevokeInvite = async (inviteId) => {
        try {
            await revokeInvitation(inviteId);
            loadInvitations();
        } catch (err) {
            alert(err.response?.data?.error || 'Failed to revoke');
        }
    };

    const getInitials = (name) => {
        if (!name) return '?';
        return name.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
    };

    const formatStorage = (bytes) => {
        if (bytes < 0) return 'Unlimited';
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
        return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    };

    const getUsageBarClass = (pct) => {
        if (pct >= 90) return 'usage-bar-fill danger';
        if (pct >= 70) return 'usage-bar-fill warning';
        return 'usage-bar-fill';
    };

    // ─── Toggle Component ───
    const Toggle = ({ checked, onChange }) => (
        <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '24px' }}>
            <input type="checkbox" checked={checked} onChange={onChange} style={{ opacity: 0, width: 0, height: 0 }} />
            <span style={{
                position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                backgroundColor: checked ? '#E0AA3E' : 'var(--border)',
                transition: '0.3s', borderRadius: '24px'
            }}>
                <span style={{
                    position: 'absolute', height: '18px', width: '18px',
                    left: checked ? '26px' : '3px', bottom: '3px',
                    backgroundColor: 'white', transition: '0.3s', borderRadius: '50%'
                }} />
            </span>
        </label>
    );

    // ─── RENDER ───
    return (
        <div className="settings-page">
            <h1>Settings</h1>
            <p className="settings-subtitle">Manage your account, organization, and subscription</p>

            {/* Tab Bar */}
            <div className="settings-tabs">
                {TABS.map(tab => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.id}
                            className={`settings-tab ${activeTab === tab.id ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab.id)}
                        >
                            <Icon size={16} />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* ═══════════════ PROFILE TAB ═══════════════ */}
            {activeTab === 'profile' && (
                <>
                    <div className="settings-section">
                        <h2><User size={20} /> Profile Information</h2>
                        <div className="settings-field">
                            <label className="settings-label">Display Name</label>
                            <input
                                className="settings-input"
                                type="text"
                                value={settings.displayName}
                                onChange={(e) => setSettings(prev => ({ ...prev, displayName: e.target.value }))}
                            />
                        </div>
                        <div className="settings-field">
                            <label className="settings-label"><Mail size={14} style={{ marginRight: 4 }} />Email</label>
                            <input
                                className="settings-input"
                                type="email"
                                value={settings.email}
                                onChange={(e) => setSettings(prev => ({ ...prev, email: e.target.value }))}
                            />
                        </div>
                    </div>

                    <div className="settings-section">
                        <h2><Bell size={20} /> Notifications</h2>
                        <div className="settings-toggle-row">
                            <div className="settings-toggle-info">
                                <h3>Push Notifications</h3>
                                <p>Receive notifications about important updates</p>
                            </div>
                            <Toggle
                                checked={settings.notifications}
                                onChange={(e) => setSettings(prev => ({ ...prev, notifications: e.target.checked }))}
                            />
                        </div>
                    </div>

                    <div className="settings-section">
                        <h2><Shield size={20} /> Security</h2>
                        <div className="settings-toggle-row">
                            <div className="settings-toggle-info">
                                <h3>Two-Factor Authentication</h3>
                                <p>Add an extra layer of security to your account</p>
                            </div>
                            <Toggle
                                checked={settings.twoFactor}
                                onChange={(e) => setSettings(prev => ({ ...prev, twoFactor: e.target.checked }))}
                            />
                        </div>
                        <button className="settings-btn-outline" style={{ marginTop: '1rem' }}>
                            <Key size={16} /> Change Password
                        </button>
                    </div>

                    <div className="settings-footer">
                        <button className="settings-btn-outline">Cancel</button>
                        <button className="settings-btn-gold" onClick={handleSaveProfile}>Save Changes</button>
                    </div>
                </>
            )}

            {/* ═══════════════ APPEARANCE TAB ═══════════════ */}
            {activeTab === 'appearance' && (
                <div className="settings-section">
                    <h2>{settings.theme === 'dark' ? <Moon size={20} /> : <Sun size={20} />} Appearance</h2>

                    <div className="settings-toggle-row">
                        <div className="settings-toggle-info">
                            <h3>Theme</h3>
                            <p>Choose your preferred color scheme</p>
                        </div>
                        <button className="settings-btn-outline" onClick={handleThemeToggle}>
                            {settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                            {settings.theme === 'dark' ? 'Light' : 'Dark'}
                        </button>
                    </div>

                    <div className="settings-field" style={{ marginTop: '1rem' }}>
                        <label className="settings-label"><Globe size={14} style={{ marginRight: 4 }} />Language</label>
                        <select
                            className="settings-input"
                            value={settings.language}
                            onChange={(e) => setSettings(prev => ({ ...prev, language: e.target.value }))}
                        >
                            <option value="en">English</option>
                            <option value="ar">العربية (Arabic)</option>
                            <option value="fr">Français (French)</option>
                            <option value="de">Deutsch (German)</option>
                            <option value="sw">Kiswahili (Swahili)</option>
                        </select>
                    </div>
                </div>
            )}

            {/* ═══════════════ ORGANIZATION TAB ═══════════════ */}
            {activeTab === 'organization' && (
                <div className="settings-section">
                    <h2><Building2 size={20} /> Organization Details</h2>

                    {org ? (
                        <>
                            <div className="settings-field">
                                <label className="settings-label">Organization Name</label>
                                <input
                                    className="settings-input"
                                    type="text"
                                    value={orgForm.name}
                                    onChange={(e) => setOrgForm({ name: e.target.value })}
                                    disabled={!isAdmin}
                                />
                            </div>
                            <div className="settings-field">
                                <label className="settings-label">Slug (URL identifier)</label>
                                <input className="settings-input" type="text" value={org.slug || ''} disabled />
                            </div>
                            <div className="settings-field">
                                <label className="settings-label">Your Role</label>
                                <span className={`role-badge ${(userRole || '').toLowerCase()}`}>
                                    {ROLE_LABELS[userRole] || userRole}
                                </span>
                            </div>
                            <div className="settings-field">
                                <label className="settings-label">Members</label>
                                <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{org.memberCount}</span>
                            </div>

                            {isAdmin && (
                                <div className="settings-footer" style={{ marginTop: '1rem' }}>
                                    <button
                                        className="settings-btn-gold"
                                        onClick={handleSaveOrg}
                                        disabled={orgLoading}
                                    >
                                        {orgLoading ? 'Saving...' : 'Save Organization'}
                                    </button>
                                </div>
                            )}
                        </>
                    ) : (
                        <p style={{ color: 'var(--text-muted)' }}>Loading organization...</p>
                    )}
                </div>
            )}

            {/* ═══════════════ TEAM TAB ═══════════════ */}
            {activeTab === 'team' && (
                <>
                    {/* Invite Section */}
                    {isAdmin && (
                        <div className="settings-section">
                            <h2><UserPlus size={20} /> Invite Member</h2>
                            <div className="invite-row">
                                <div className="settings-field">
                                    <label className="settings-label">Email Address</label>
                                    <input
                                        className="settings-input"
                                        type="email"
                                        value={inviteForm.email}
                                        onChange={(e) => setInviteForm(prev => ({ ...prev, email: e.target.value }))}
                                        placeholder="colleague@example.com"
                                    />
                                </div>
                                <select
                                    value={inviteForm.role}
                                    onChange={(e) => setInviteForm(prev => ({ ...prev, role: e.target.value }))}
                                >
                                    <option value="ADMIN">Admin</option>
                                    <option value="MEMBER">Member</option>
                                    <option value="VIEWER">Viewer</option>
                                </select>
                                <button
                                    className="settings-btn-gold"
                                    onClick={handleInvite}
                                    disabled={teamLoading || !inviteForm.email}
                                >
                                    {teamLoading ? 'Sending...' : 'Send Invite'}
                                </button>
                            </div>

                            {inviteLink && (
                                <div className="invite-link-banner">
                                    <Check size={16} color="#22C55E" />
                                    <code>{inviteLink}</code>
                                    <button className="settings-btn-outline" onClick={handleCopyLink} style={{ padding: '0.375rem 0.75rem' }}>
                                        {linkCopied ? <Check size={14} /> : <Copy size={14} />}
                                        {linkCopied ? 'Copied!' : 'Copy'}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Members List */}
                    <div className="settings-section">
                        <h2><Users size={20} /> Team Members ({members.length})</h2>
                        {members.map(m => (
                            <div key={m.id} className="member-card">
                                <div className="member-info">
                                    <div className="member-avatar">
                                        {getInitials(m.user.displayName)}
                                    </div>
                                    <div className="member-details">
                                        <div className="name">{m.user.displayName}</div>
                                        <div className="email">{m.user.email}</div>
                                    </div>
                                </div>
                                <div className="member-actions">
                                    {isOwner && m.role !== 'OWNER' ? (
                                        <div style={{ position: 'relative', display: 'inline-block' }}>
                                            <select
                                                value={m.role}
                                                onChange={(e) => handleChangeRole(m.id, e.target.value)}
                                                style={{
                                                    appearance: 'none',
                                                    padding: '0.25rem 1.5rem 0.25rem 0.5rem',
                                                    border: '1px solid var(--border)',
                                                    borderRadius: '6px',
                                                    background: 'var(--bg-surface)',
                                                    color: 'var(--text-primary)',
                                                    fontSize: '0.8rem',
                                                    fontWeight: 600,
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                <option value="ADMIN">Admin</option>
                                                <option value="MEMBER">Member</option>
                                                <option value="VIEWER">Viewer</option>
                                            </select>
                                            <ChevronDown size={12} style={{
                                                position: 'absolute', right: 6, top: '50%',
                                                transform: 'translateY(-50%)', pointerEvents: 'none',
                                                color: 'var(--text-muted)'
                                            }} />
                                        </div>
                                    ) : (
                                        <span className={`role-badge ${m.role.toLowerCase()}`}>
                                            {m.role === 'OWNER' && <Crown size={10} style={{ marginRight: 3 }} />}
                                            {ROLE_LABELS[m.role]}
                                        </span>
                                    )}
                                    {isAdmin && m.role !== 'OWNER' && (
                                        <button
                                            className="settings-btn-danger"
                                            onClick={() => handleRemoveMember(m.id, m.user.displayName)}
                                            title="Remove member"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                        {members.length === 0 && (
                            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>
                                No team members found
                            </p>
                        )}
                    </div>

                    {/* Pending Invitations */}
                    {isAdmin && invitations.length > 0 && (
                        <div className="settings-section">
                            <h2><Mail size={20} /> Pending Invitations ({invitations.length})</h2>
                            {invitations.map(inv => (
                                <div key={inv.id} className="member-card">
                                    <div className="member-info">
                                        <div className="member-avatar" style={{ opacity: 0.5 }}>
                                            {getInitials(inv.email)}
                                        </div>
                                        <div className="member-details">
                                            <div className="name">{inv.email}</div>
                                            <div className="email">
                                                {inv.expired
                                                    ? '⚠️ Expired'
                                                    : `Expires ${new Date(inv.expiresAt).toLocaleDateString()}`}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="member-actions">
                                        <span className={`role-badge ${inv.role.toLowerCase()}`}>
                                            {ROLE_LABELS[inv.role]}
                                        </span>
                                        <button
                                            className="settings-btn-danger"
                                            onClick={() => handleRevokeInvite(inv.id)}
                                            title="Revoke invitation"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            {/* ═══════════════ SUBSCRIPTION TAB ═══════════════ */}
            {activeTab === 'subscription' && (
                <>
                    {usage ? (
                        <>
                            {/* Plan Card */}
                            <div className="plan-card">
                                <div className="plan-header">
                                    <div>
                                        <div className="plan-name">{usage.planName} Plan</div>
                                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                            {subscription?.status === 'ACTIVE' ? '✓ Active' : subscription?.status || 'Active'}
                                        </div>
                                    </div>
                                    <div className="plan-price">
                                        {usage.price === null ? 'Custom' : usage.price === 0 ? 'Free' : (
                                            <>${usage.price}<span>/mo</span></>
                                        )}
                                    </div>
                                </div>
                                <ul className="features-list">
                                    {(usage.features || []).map((f, i) => <li key={i}>{f}</li>)}
                                </ul>
                            </div>

                            {/* Usage Stats */}
                            <div className="settings-section">
                                <h2><Zap size={20} /> Resource Usage</h2>
                                {Object.entries(usage.stats || {}).map(([key, stat]) => {
                                    const labels = {
                                        members: 'Team Members',
                                        dashboards: 'Dashboards',
                                        reports: 'Reports',
                                        storage: 'Storage',
                                        chatMessages: 'AI Messages'
                                    };
                                    const displayValue = key === 'storage'
                                        ? `${formatStorage(stat.current)} / ${stat.unlimited ? '∞' : formatStorage(stat.limit)}`
                                        : `${stat.current} / ${stat.unlimited ? '∞' : stat.limit}`;

                                    return (
                                        <div key={key} className="usage-item">
                                            <div className="usage-label">
                                                <span className="label">{labels[key] || key}</span>
                                                <span className="value">{displayValue}</span>
                                            </div>
                                            <div className="usage-bar">
                                                <div
                                                    className={getUsageBarClass(stat.percentage)}
                                                    style={{ width: stat.unlimited ? '0%' : `${Math.min(stat.percentage, 100)}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Upgrade CTA */}
                            {usage.plan !== 'ENTERPRISE' && (
                                <div className="settings-section" style={{ textAlign: 'center' }}>
                                    <h2 style={{ justifyContent: 'center' }}>
                                        <Zap size={20} /> Upgrade Your Plan
                                    </h2>
                                    <p style={{ color: 'var(--text-muted)', marginBottom: '1rem', fontSize: '0.9rem' }}>
                                        Need more resources? Upgrade to unlock higher limits and premium features.
                                    </p>
                                    <button
                                        className="settings-btn-gold"
                                        onClick={() => alert('Stripe integration coming soon! Contact support to upgrade.')}
                                    >
                                        <Zap size={16} />
                                        Upgrade Plan
                                    </button>
                                </div>
                            )}
                        </>
                    ) : (
                        <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                            Loading subscription info...
                        </p>
                    )}
                </>
            )}
        </div>
    );
}

export default SettingsPage;
