import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher';
import {
    LayoutDashboard, Bot, FileText, HelpCircle,
    GraduationCap, Settings, LogOut, Sun, Moon, Search,
    ChevronRight, ChevronDown, TrendingUp,
    Upload, Receipt, List, AlertTriangle, ClipboardList,
    Shield, Database, Workflow, BarChart3
} from 'lucide-react';
import './Sidebar.css';

const Sidebar = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchOpen, setIsSearchOpen] = useState(false);

    // Section expansion state
    const [analyticsOpen, setAnalyticsOpen] = useState(true);
    const [configOpen, setConfigOpen] = useState(false);

    const [theme, setTheme] = useState(() => {
        return localStorage.getItem('theme') || 'dark';
    });

    // User data - initialized from localStorage
    const [userData] = useState(() => {
        const userStr = localStorage.getItem('user');
        if (userStr) {
            try {
                const user = JSON.parse(userStr);
                return {
                    name: user.displayName || user.name || 'User',
                    role: user.role || 'Admin'
                };
            } catch (error) {
                console.error('Failed to load user data:', error);
            }
        }
        return {
            name: 'User',
            role: 'Admin'
        };
    });

    // Apply theme
    useEffect(() => {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
    }, [theme]);

    // Keyboard shortcut for search (Cmd/Ctrl+K)
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                setIsSearchOpen(true);
                document.getElementById('sidebar-search')?.focus();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const toggleTheme = () => {
        setTheme(prev => prev === 'dark' ? 'light' : 'dark');
    };

    const handleLogout = () => {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        navigate('/login');
    };

    const isActive = (path) => {
        return location.pathname.startsWith(path);
    };

    // All searchable items (flattened for search)
    const allSearchableItems = [
        { id: 'dashboard', label: t('nav.dashboard', 'Dashboard'), path: '/', icon: LayoutDashboard, keywords: ['dashboard', 'home', 'summary'] },
        { id: 'submit', label: t('nav.submitExpense', 'Submit Expense'), path: '/submit', icon: Upload, keywords: ['submit', 'upload', 'receipt', 'expense'] },
        { id: 'pipeline', label: t('nav.expensePipeline', 'Pipeline Viewer'), path: '/pipeline', icon: Workflow, keywords: ['pipeline', 'process', 'viewer'] },
        { id: 'my-expenses', label: t('nav.myExpenses', 'My Expenses'), path: '/expenses', icon: Receipt, keywords: ['my', 'expenses', 'history'] },
        { id: 'submissions', label: t('nav.allSubmissions', 'All Submissions'), path: '/submissions', icon: List, keywords: ['all', 'submissions', 'list'] },
        { id: 'exceptions', label: t('nav.exceptionQueue', 'Exception Queue'), path: '/exceptions', icon: AlertTriangle, keywords: ['exception', 'queue', 'review', 'manual'] },
        { id: 'audit', label: t('nav.auditTrail', 'Audit Trail'), path: '/audit', icon: ClipboardList, keywords: ['audit', 'trail', 'log', 'pipeline'] },
        { id: 'insights', label: t('nav.expenseInsights', 'Expense Insights'), path: '/', icon: BarChart3, keywords: ['insights', 'analytics', 'trends'] },
        { id: 'oracle', label: t('nav.oracleConnection', 'Oracle Connection'), path: '/oracle-config', icon: Database, keywords: ['oracle', 'connection', 'ebs', 'database'] },
        { id: 'policies', label: t('nav.expensePolicies', 'Expense Policies'), path: '/policies', icon: Shield, keywords: ['spending', 'policies', 'rules', 'limits'] },
        { id: 'settings', label: t('nav.settings', 'Settings'), path: '/settings', icon: Settings, keywords: ['settings', 'preferences', 'config'] },
    ];

    // Search filtering
    const filteredItems = searchQuery.length > 0
        ? allSearchableItems.filter(item => {
            const searchLower = searchQuery.toLowerCase();
            const labelMatch = item.label.toLowerCase().includes(searchLower);
            const keywordMatch = item.keywords.some(kw => kw.includes(searchLower));
            return labelMatch || keywordMatch;
        })
        : [];

    const handleNavigation = (path) => {
        navigate(path);
        setSearchQuery('');
        setIsSearchOpen(false);
    };

    return (
        <aside className="sidebar">
            {/* Header */}
            <div className="sidebar-header">
                <div className="sidebar-logo">
                    <img src="/assets/logo.png" alt="MicroMind Logo" style={{ width: '40px', height: '40px', objectFit: 'contain' }} />
                </div>
                <div className="sidebar-branding">
                    <div className="brand-name">MicroMind</div>
                    <div className="product-name">Base Template</div>
                </div>
            </div>

            {/* Command Bar Search */}
            <div className="sidebar-search-container">
                <div className="sidebar-search-wrapper">
                    <Search className="search-icon" size={16} />
                    <input
                        id="sidebar-search"
                        type="text"
                        className="sidebar-search-input"
                        placeholder="Jump to... (Ctrl+K)"
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setIsSearchOpen(e.target.value.length > 0);
                        }}
                        onFocus={() => searchQuery.length > 0 && setIsSearchOpen(true)}
                    />
                </div>

                {/* Search Dropdown */}
                {isSearchOpen && filteredItems.length > 0 && (
                    <div className="search-dropdown">
                        {filteredItems.map(item => (
                            <button
                                key={item.id}
                                className="search-result-item"
                                onClick={() => handleNavigation(item.path)}
                            >
                                <item.icon size={16} />
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Navigation */}
            <nav className="sidebar-nav">
                {/* EXPENSE PROCESSING SECTION */}
                <div className="nav-section">
                    <div className="section-label">{t('nav.expenseProcessing', 'Expense Processing')}</div>

                    <button
                        className={`nav-item ${location.pathname === '/' ? 'active' : ''}`}
                        onClick={() => handleNavigation('/')}
                    >
                        <LayoutDashboard size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.dashboard', 'Dashboard')}</span>
                    </button>

                    <button
                        className={`nav-item ${isActive('/submit') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/submit')}
                    >
                        <Upload size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.submitExpense', 'Submit Expense')}</span>
                    </button>

                    <button
                        className={`nav-item ${isActive('/pipeline') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/pipeline')}
                    >
                        <Workflow size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.pipelineViewer', 'Pipeline Viewer')}</span>
                    </button>

                    <button
                        className={`nav-item ${isActive('/expenses') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/expenses')}
                    >
                        <Receipt size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.myExpenses', 'My Expenses')}</span>
                    </button>
                </div>

                {/* REVIEW & COMPLIANCE SECTION */}
                <div className="nav-section">
                    <div className="section-label">{t('nav.reviewCompliance', 'Review & Compliance')}</div>

                    <button
                        className={`nav-item ${isActive('/exceptions') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/exceptions')}
                    >
                        <AlertTriangle size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.exceptionQueue', 'Exception Queue')}</span>
                    </button>

                    <button
                        className={`nav-item ${isActive('/submissions') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/submissions')}
                    >
                        <List size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.allSubmissions', 'All Submissions')}</span>
                    </button>
                </div>

                {/* ANALYTICS SECTION */}
                <div className="nav-section">
                    <div className="section-label">{t('nav.analytics', 'Analytics')}</div>

                    <button
                        className={`nav-item ${isActive('/analytics') ? 'active' : ''}`}
                        onClick={() => handleNavigation('/')}
                    >
                        <BarChart3 size={18} className="nav-icon" />
                        <span className="nav-label">{t('nav.expenseInsights', 'Expense Insights')}</span>
                    </button>
                </div>

                {/* CONFIGURATION SECTION (Admin only) */}
                {userData.role === 'Admin' && (
                    <div className="nav-section">
                        <div className="section-label">{t('nav.configuration', 'Configuration')}</div>

                        <button
                            className={`nav-item ${isActive('/policies') ? 'active' : ''}`}
                            onClick={() => handleNavigation('/policies')}
                        >
                            <Shield size={18} className="nav-icon" />
                            <span className="nav-label">{t('nav.expensePolicies', 'Expense Policies')}</span>
                        </button>

                        <button
                            className={`nav-item ${isActive('/oracle-config') ? 'active' : ''}`}
                            onClick={() => handleNavigation('/oracle-config')}
                        >
                            <Database size={18} className="nav-icon" />
                            <span className="nav-label">{t('nav.oracleConnection', 'Oracle Connection')}</span>
                        </button>
                    </div>
                )}
            </nav>

            {/* Footer */}
            <div className="sidebar-footer">
                <div className="footer-links" style={{ padding: '8px 12px', borderBottom: 'none' }}>
                    <LanguageSwitcher />
                </div>
                {/* System Links */}
                <div className="footer-links" />

                {/* User Plate */}
                <div className="user-plate">
                    <div className="user-info">
                        <div className="user-avatar">
                            {userData.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="user-details">
                            <div className="user-name">{userData.name}</div>
                            <div className="user-role">{userData.role}</div>
                        </div>
                    </div>

                    {/* Control Cluster */}
                    <div className="control-cluster">
                        <button
                            className="control-btn"
                            onClick={toggleTheme}
                            title="Toggle theme"
                        >
                            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                        </button>
                        <button
                            className="control-btn"
                            onClick={() => navigate('/settings')}
                            title="Settings"
                        >
                            <Settings size={16} />
                        </button>
                        <button
                            className="control-btn"
                            onClick={handleLogout}
                            title="Logout"
                        >
                            <LogOut size={16} />
                        </button>
                    </div>
                </div>
            </div>
        </aside>
    );
};

export default Sidebar;
