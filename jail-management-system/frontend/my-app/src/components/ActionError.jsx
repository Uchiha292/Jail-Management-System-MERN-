// An error from one action (saving, deleting, assigning...) shown above the
// page or form it came from. The page stays usable: the user can dismiss the
// message or simply try again. Renders nothing when there is no message.
const ActionError = ({ message, onDismiss }) => {
  if (!message) return null;

  return (
    <div
      role="alert"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "10px 14px",
        margin: "10px 0",
        backgroundColor: "#f8d7da",
        color: "#721c24",
        border: "1px solid #f5c6cb",
        borderRadius: "5px",
      }}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        style={{ background: "none", border: "none", color: "inherit", fontSize: "18px", cursor: "pointer" }}
      >
        ×
      </button>
    </div>
  );
};

export default ActionError;
