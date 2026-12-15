// A message above a form or list: tone is 'error', 'success' or 'info'.
// With onDismiss it gets a close button. Renders nothing without children.
const Alert = ({ tone = 'info', onDismiss, children }) => {
  if (!children) return null;
  return (
    <div className={`ui-alert ui-alert--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{children}</span>
      {onDismiss && (
        <button type="button" className="ui-alert-close" onClick={onDismiss} aria-label="Dismiss">
          ×
        </button>
      )}
    </div>
  );
};

export default Alert;
