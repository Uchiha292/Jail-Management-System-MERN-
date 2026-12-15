// Short messages in the corner of the screen, and actions that can be undone.
//
// toast.show(message, { tone }) shows a message for a few seconds.
//
// toast.later({ message, run, undo, failed }) is for an action people may
// regret, in place of "Are you sure?": the page shows the change at once, the
// toast offers Undo, and run() is sent to the server only when the toast
// closes. Undo calls undo() and nothing is sent. If run() fails, failed(error)
// puts the page back and returns the message to show (false: show nothing).
//
// Waiting actions are sent straight away when the user moves to another page,
// and the browser asks before the tab is closed with one still waiting.
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

const ToastContext = createContext(null);

const SHOW_MS = 4000;
const UNDO_MS = 6000;

let nextId = 1;

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  // Actions waiting to be sent, by toast id: { run, failed, timer }
  const waiting = useRef(new Map());
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message, { tone = 'success' } = {}) => {
      const id = nextId++;
      setToasts((current) => [...current, { id, message, tone }]);
      timers.current.set(id, setTimeout(() => dismiss(id), tone === 'error' ? SHOW_MS * 2 : SHOW_MS));
      return id;
    },
    [dismiss]
  );

  // Sends one waiting action. Resolves once the server has answered.
  const commit = useCallback(
    (id) => {
      const action = waiting.current.get(id);
      if (!action) return Promise.resolve();
      waiting.current.delete(id);
      dismiss(id);
      return Promise.resolve()
        .then(action.run)
        .catch((error) => {
          const message = action.failed?.(error);
          if (message === false) return;
          show(message || error.response?.data?.message || "That didn't work. Please try again.", { tone: 'error' });
        });
    },
    [dismiss, show]
  );

  const later = useCallback(
    ({ message, run, undo, failed }) => {
      const id = nextId++;
      waiting.current.set(id, { run, undo, failed });
      setToasts((current) => [...current, { id, message, tone: 'neutral', undoable: true }]);
      timers.current.set(id, setTimeout(() => commit(id), UNDO_MS));
      return id;
    },
    [commit]
  );

  const undo = useCallback(
    (id) => {
      const action = waiting.current.get(id);
      if (!action) return;
      waiting.current.delete(id);
      dismiss(id);
      action.undo?.();
    },
    [dismiss]
  );

  // Sends every waiting action now, e.g. before logging out.
  const flush = useCallback(() => Promise.all([...waiting.current.keys()].map(commit)), [commit]);

  // Moving to another page sends what is waiting, so that page loads the
  // data as it will be.
  const { pathname } = useLocation();
  useEffect(() => {
    flush();
  }, [pathname, flush]);

  useEffect(() => {
    const warn = (e) => {
      if (waiting.current.size === 0) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const api = useMemo(() => ({ show, later, flush }), [show, later, flush]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="region" aria-label="Notifications">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            <span className="toast-message">{t.message}</span>
            {t.undoable && (
              <button type="button" className="toast-action" onClick={() => undo(t.id)}>
                Undo
              </button>
            )}
            <button
              type="button"
              className="toast-close"
              aria-label={t.undoable ? 'Do it now' : 'Dismiss'}
              title={t.undoable ? 'Do it now' : 'Dismiss'}
              onClick={() => (t.undoable ? commit(t.id) : dismiss(t.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
