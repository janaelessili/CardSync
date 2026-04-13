import React, { useState, useEffect, createContext, useContext } from 'react';
import { CheckCircle, XCircle, Info, AlertTriangle, X } from 'lucide-react';

const ToastContext = createContext(null);

export const useToast = () => useContext(ToastContext);

export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);

    const showToast = (message, type = 'success', duration = 4000) => {
        const id = Date.now();
        setToasts(prev => {
            const next = [...prev, { id, message, type }];
            return next.slice(-2);
        });
        setTimeout(() => removeToast(id), 3000);
    };

    const removeToast = (id) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    };

    return (
        <ToastContext.Provider value={{ showToast }}>
            {children}
            <div className="toast-container">
                {toasts.map(toast => (
                    <div key={toast.id} className={`toast-item ${toast.type}`}>
                        {toast.type === 'success' && <CheckCircle size={18} />}
                        {toast.type === 'error' && <XCircle size={18} />}
                        {toast.type === 'warning' && <AlertTriangle size={18} />}
                        {toast.type === 'info' && <Info size={18} />}
                        <span className="toast-message">{toast.message}</span>
                        <button className="toast-close" onClick={() => removeToast(toast.id)}>
                            <X size={14} />
                        </button>
                    </div>
                ))}
            </div>
            <style>{`
                .toast-container {
                    position: fixed;
                    top: 24px;
                    right: 24px;
                    z-index: 9999;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                    pointer-events: none;
                }
                .toast-item {
                    pointer-events: auto;
                    min-width: 280px;
                    max-width: 400px;
                    background: var(--bg-surface);
                    border: 1px solid var(--border);
                    border-radius: 12px;
                    padding: 12px 16px;
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
                    animation: toast-slide-in 0.3s cubic-bezier(0.19, 1, 0.22, 1);
                    color: var(--text-primary);
                }
                .toast-item.success { border-left: 4px solid var(--success-color); }
                .toast-item.success svg { color: var(--success-color); }
                .toast-item.error { border-left: 4px solid var(--danger-color); }
                .toast-item.error svg { color: var(--danger-color); }
                .toast-item.warning { border-left: 4px solid var(--warning-color); }
                .toast-item.warning svg { color: var(--warning-color); }
                .toast-item.info { border-left: 4px solid var(--primary); }
                .toast-item.info svg { color: var(--primary); }
                
                .toast-message { font-size: 0.875rem; font-weight: 500; flex: 1; }
                .toast-close { background: none; border: none; color: var(--text-muted); cursor: pointer; padding: 4px; border-radius: 4px; }
                .toast-close:hover { background: rgba(255,255,255,0.05); color: var(--text-primary); }
                
                @keyframes toast-slide-in {
                    from { opacity: 0; transform: translateX(32px); }
                    to { opacity: 1; transform: translateX(0); }
                }
            `}</style>
        </ToastContext.Provider>
    );
};
