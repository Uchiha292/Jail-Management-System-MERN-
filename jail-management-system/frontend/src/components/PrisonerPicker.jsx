import { useEffect, useId, useState } from 'react';
import { getPrisoners } from '../api/prisoners';

const SHOWN = 8;

// Pick a prisoner by typing part of their name, crime or cell, for staff
// pages. The server is searched as you type (the first 8 matches by name), so
// the page never needs the whole prisoner list. Keyboard: arrows move, Enter
// picks, Escape closes.
// `value` is the picked prisoner's _id ('' for none); onChange(id, prisoner)
// receives the new one. `initial` is the prisoner already picked when the
// page opens (e.g. when editing), so its name shows. `exclude(prisoner)`
// leaves matches out (still counted against the 8).
// Typing only searches: the pick changes when another prisoner is chosen, and
// leaving the field shows the current pick again.
const PrisonerPicker = ({ value, onChange, initial, exclude, id, placeholder = 'Type a name or cell…', required, disabled }) => {
  const listId = useId();
  const [picked, setPicked] = useState(initial ?? null);
  const selected = [picked, initial].find((p) => p && p._id === value);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(0);
  // { text, prisoners } for the latest search answered, or failed: true.
  const [results, setResults] = useState(null);

  const open = editing && !disabled;
  const text = query.trim();

  // Search after a short pause in typing; only the latest answer is kept.
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      getPrisoners({ q: text || undefined, limit: SHOWN })
        .then(({ data }) => !cancelled && setResults({ text, prisoners: data }))
        .catch(() => !cancelled && setResults({ text, prisoners: [], failed: true }));
    }, text ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, text]);

  const searching = open && results?.text !== text;
  const matches = (results?.prisoners ?? []).filter((p) => !exclude?.(p));
  const shown = editing ? query : selected?.name ?? '';

  const pick = (prisoner) => {
    setPicked(prisoner);
    onChange(prisoner._id, prisoner);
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
          {searching && matches.length === 0 ? (
            <li className="ui-combobox-empty">Searching…</li>
          ) : results?.failed ? (
            <li className="ui-combobox-empty">Couldn&apos;t search. Try again.</li>
          ) : matches.length === 0 ? (
            <li className="ui-combobox-empty">{text ? `No prisoner matches “${query}”.` : 'No prisoners to choose from.'}</li>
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
