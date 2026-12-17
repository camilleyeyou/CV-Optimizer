import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

/**
 * A search button that widens into a field when pressed, and folds back into
 * a button when it is empty and loses focus or Escape is pressed. Typing "/"
 * anywhere on the page opens it.
 */
const ExpandingSearch = ({ value, onChange, label = 'Search', placeholder = 'Search', className = '' }) => {
  const [open, setOpen] = useState(Boolean(value));
  const inputRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openAndFocus = () => {
    setOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const closeIfEmpty = () => {
    if (!value) setOpen(false);
  };

  return (
    <div className={`search-expand ${open ? 'is-open' : ''} ${className}`} role="search">
      <button
        type="button"
        className="search-expand-toggle"
        onClick={open ? () => inputRef.current?.focus() : openAndFocus}
        aria-label={label}
        aria-expanded={open}
        tabIndex={open ? -1 : 0}
      >
        <Search size={17} aria-hidden="true" />
      </button>
      <input
        ref={inputRef}
        type="search"
        className="search-expand-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={closeIfEmpty}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            onChange('');
            setOpen(false);
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        tabIndex={open ? 0 : -1}
      />
      {open && value && (
        <button
          type="button"
          className="search-expand-clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { onChange(''); inputRef.current?.focus(); }}
          aria-label="Clear search"
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default ExpandingSearch;
