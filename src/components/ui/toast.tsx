import React, { createContext, useCallback, useContext, useState } from 'react';

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastContextValue {
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={`pointer-events-auto px-4 py-3 rounded-xl border text-sm font-medium bg-white dark:bg-slate-900 shadow-lg dark:shadow-black/40 leading-relaxed ${
              item.type === 'error'
                ? 'border-red-300 dark:border-red-800 text-red-800 dark:text-red-200'
                : item.type === 'success'
                  ? 'border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
            }`}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
