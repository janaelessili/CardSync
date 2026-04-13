import React from 'react';
import AppLayout from './AppLayout';
import { ToastProvider } from './Toast';

/**
 * ManagerLayout - Desktop-optimized layout for managers and admins
 */
const ManagerLayout = () => {
    return (
        <ToastProvider>
            <AppLayout />
        </ToastProvider>
    );
};

export default ManagerLayout;
