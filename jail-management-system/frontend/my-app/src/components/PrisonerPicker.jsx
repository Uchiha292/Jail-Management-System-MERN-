import { useId, useState } from 'react';

// Pick a prisoner by typing part of their name or cell, for staff pages that
// already have the prisoner list. Keyboard: arrows move, Enter picks, Escape closes.
// `value` is the picked prisoner's _id ('' for none); onChange receives the new one.
// Typing only searches: the pick changes when another prisoner is chosen, and
// leaving the field shows the current pick again.
const PrisonerPicker = ({ prisoners, value, onChange, id, placeholder = 'Type a name or cell…', required, disabled }) => {
  const listId = useId();
  const selected = prisoners.find((p) => p._id === value);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(0);

  const text = query.trim().toLowerCase();
  const matches = prisoners
    .filter((p) => !text || p.name.toLowerCase().includes(text) || (p.cellNumber ?? '').toLowerCase().includes(text))
    .slice(0, 8);

  const open = editing && !disabled;
  const shown = editing ? query : selected?.name ?? '';

  const pick = (prisoner) => {
    onChange(prisoner._id);
    setQuery('');
    setEditing(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setEditing(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault(); // pick, don't submit the form
      if (matches[active]) pick(matches[active]);
    } else if (e.key === 'Escape') {
      setEditing(false);
      setQuery('');
    }
  };

  return (
    <div className="ui-combobox">
      <input
        id={id}
        type="text"
        className="ui-input"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={shown}
        required={required && !value}
        disabled={disabled}
        onFocus={() => {
          setEditing(true);
          setActive(0);
        }}
        // Options cancel their mousedown, so clicking one doesn't blur the input first.
        onBlur={() => {
          setEditing(false);
          setQuery('');
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setEditing(true); // reopen after a pick, while the input still has focus
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <ul id={listId} role="listbox" className="ui-combobox-list">
          {matches.length === 0 ? (
            <li className="ui-combobox-empty">No prisoner matches “{query}”.</li>
          ) : (
            matches.map((p, i) => (
              <li
                key={p._id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="ui-combobox-option"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
              >
                <span>{p.name}</span>
                <span className="ui-combobox-option-meta">{p.cellNumber ? `Cell ${p.cellNumber}` : 'No cell'}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};

export default PrisonerPicker;
