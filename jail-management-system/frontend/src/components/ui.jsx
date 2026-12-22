// Shared building blocks for pages. Styles are in styles/ui.css.
import { useEffect, useId, useRef, useState } from 'react';
import { downloadCsv } from '../lib/csv';
import { fetchAllPages, rangeText } from '../lib/paging';

// Page title, a line under it, and buttons on the right.
export const PageHeader = ({ title, subtitle, children }) => (
  <header className="ui-page-header">
    <div>
      <h1 className="ui-page-title">{title}</h1>
      {subtitle && <p className="ui-page-subtitle">{subtitle}</p>}
    </div>
    {children && <div className="ui-header-actions">{children}</div>}
  </header>
);

// A label, its control, and an optional hint under it.
// `id` must match the control's id. `wide` spans both columns of a ui-form-grid.
export const Field = ({ id, label, hint, wide, children }) => (
  <div className={`ui-field${wide ? ' ui-field--wide' : ''}`}>
    <label className="ui-label" htmlFor={id}>{label}</label>
    {children}
    {hint && <p className="ui-hint">{hint}</p>}
  </div>
);

// Status words used across the app, coloured by what they mean.
const BADGE_TONE = {
  Pending: 'attention',
  Approved: 'good',
  Denied: 'danger',
  Cancelled: 'neutral',
  Rejected: 'danger',
  High: 'danger',
  Medium: 'attention',
  Low: 'neutral',
  Full: 'danger',
  Active: 'good',
  Deactivated: 'neutral',
};

export const Badge = ({ children, tone }) => (
  <span className={`badge badge--${tone ?? BADGE_TONE[children] ?? 'neutral'}`}>{children}</span>
);

// Placeholder lines while a list loads.
export const LoadingRows = ({ rows = 4 }) => (
  <div className="ui-loading" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <span key={i} className="skeleton skeleton-line" style={{ width: `${90 - (i % 3) * 15}%` }} />
    ))}
  </div>
);

// A modal window over the page, for add/edit forms. Escape or the close
// button calls onClose; clicking outside does not, so typed input is not lost.
// Built on <dialog>, which keeps keyboard focus inside while open.
export const Dialog = ({ open, title, onClose, children }) => {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) {
      dialog.showModal();
      // Start in the first field rather than on the close button.
      dialog.querySelector('.ui-dialog-body input, .ui-dialog-body select, .ui-dialog-body textarea')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault(); // the parent closes it, by changing `open`
        onClose();
      }}
    >
      {open && (
        <>
          <header className="ui-dialog-header">
            <h2 id={titleId} className="ui-dialog-title">{title}</h2>
            <button type="button" className="ui-dialog-close" onClick={onClose} aria-label="Close">×</button>
          </header>
          <div className="ui-dialog-body">{children}</div>
        </>
      )}
    </dialog>
  );
};

// A count shown as a bar, for report tables. `max` is the largest value in the table.
export const BarCell = ({ value, max }) => (
  <div className="ui-bar-cell">
    <span className="ui-bar" aria-hidden="true">
      <span className="ui-bar-fill" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
    <span className="ui-bar-value">{value}</span>
  </div>
);

// A button that saves rows as a CSV file. See lib/csv.js for `columns`.
export const DownloadCsv = ({ name, rows, columns, label = 'Download CSV' }) => (
  <button type="button" className="ui-button" disabled={rows.length === 0} onClick={() => downloadCsv(name, rows, columns)}>
    {label}
  </button>
);

// "11–20 of 45" and Previous / Next under a paged list. Hidden when the list
// fits on one page. `pagination` is the API's block; onPage(n) changes page.
export const Pager = ({ pagination, shown, onPage, disabled }) => {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, hasPrevPage, hasNextPage } = pagination;
  return (
    <nav className="ui-pager" aria-label="Pages">
      <span className="ui-cell-muted">{rangeText(pagination, shown)}</span>
      <div className="ui-pager-buttons">
        <button type="button" className="ui-button" disabled={disabled || !hasPrevPage} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span className="ui-cell-muted" style={{ alignSelf: 'center' }}>Page {page} of {totalPages}</span>
        <button type="button" className="ui-button" disabled={disabled || !hasNextPage} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
};

// A button that saves a whole paged list as a CSV file, not only the page
// shown: `fetchPage({ page, limit })` is the list's API call. onError(message)
// is called if it can't be loaded.
export const DownloadAllCsv = ({ name, fetchPage, columns, label = 'Download CSV', disabled, onError }) => {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      downloadCsv(name, await fetchAllPages(fetchPage), columns);
    } catch {
      onError?.("Couldn't download the list. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="ui-button" disabled={disabled || busy} onClick={download}>
      {busy ? 'Preparing…' : label}
    </button>
  );
};
