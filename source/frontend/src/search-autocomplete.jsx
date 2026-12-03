import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { money, queryString, useData } from "./api";
import "./search-autocomplete.css";

const suggestionLimit = 6;
const minimumTermLength = 2;

export function SearchAutocomplete({
  label, placeholder, className, inputRef, value, resultTerm = value, results, resetKey, navigationKey,
  onSearch, onSuggestion,
}) {
  const live = value !== undefined;
  const [draft, setDraft] = useState(value ?? "");
  const [lookup, setLookup] = useState(value ?? "");
  const [composing, setComposing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const composingInput = useRef(false);
  const imeSubmitGuard = useRef(null);
  const lastApplied = useRef(null);
  const form = useRef(null);
  const id = useId();
  const term = live && draft === value ? value : draft.trim();
  const eligible = (term.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= minimumTermLength;
  const show = expanded && eligible;
  const current = lookup === term && (!live || resultTerm === term);
  const needsSearch = live && (resultTerm !== term || (!composing && value !== term));
  const path = !live && eligible && current
    ? "/products?" + queryString({ q: lookup, pageSize: suggestionLimit })
    : null;
  const remote = useData(path, {
    enabled: Boolean(path && show),
  });
  const query = live ? results : remote;
  const rows = (current && !query.isError && !query.isPlaceholderData
    ? query.data?.data ?? []
    : []).slice(0, suggestionLimit);
  const selected = rows.findIndex((product) => product.id === selectedId);
  const active = show ? rows[selected] : undefined;
  const searchCallback = useRef(onSearch);

  useLayoutEffect(() => { searchCallback.current = onSearch; }, [onSearch]);
  useLayoutEffect(() => {
    if (!live) return;
    const submitted = lastApplied.current;
    lastApplied.current = null;
    if (submitted === value) return;
    setDraft(value);
    setLookup(value);
    setExpanded(false);
    composingInput.current = false;
    setComposing(false);
    setSelectedId(null);
  }, [live, value, navigationKey]);

  useEffect(() => {
    if ((composing && !eligible) || (lookup === term && !needsSearch)) return;
    const locationBeforeSearch = window.location.href;
    const timer = setTimeout(() => {
      // The browser can move to a new entry before the router renders it.
      if (window.location.href !== locationBeforeSearch || composingInput.current !== composing) return;
      setLookup(term);
      if (needsSearch) {
        if (!composing && term !== value) lastApplied.current = term;
        searchCallback.current(term, composing);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [composing, eligible, lookup, needsSearch, resetKey, term, value]);

  useLayoutEffect(() => {
    setExpanded(false);
    setSelectedId(null);
    if (live) {
      lastApplied.current = null;
      setDraft(value);
      setLookup(value);
      composingInput.current = false;
      setComposing(false);
    }
  }, [resetKey]);
  useEffect(() => {
    if (!show) return;
    function outside(event) {
      if (!form.current?.contains(event.target)) {
        setExpanded(false);
        setSelectedId(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [show]);
  useEffect(() => () => clearTimeout(imeSubmitGuard.current), []);

  function startComposition() {
    if (composingInput.current) return;
    composingInput.current = true;
    setComposing(true);
    setSelectedId(null);
  }

  function guardImeSubmit() {
    // Block an implicit submit from this gesture while letting the IME commit.
    clearTimeout(imeSubmitGuard.current);
    imeSubmitGuard.current = setTimeout(() => {
      imeSubmitGuard.current = null;
    }, 0);
  }

  function update(input) {
    setDraft(input.value);
    setExpanded(input === document.activeElement);
    setSelectedId(null);
  }

  function close() {
    setExpanded(false);
    setSelectedId(null);
  }

  function submit() {
    if (composingInput.current || imeSubmitGuard.current !== null) return;
    close();
    setLookup(term);
    if (!live || term !== value || term !== resultTerm) {
      if (live && term !== value) lastApplied.current = term;
      onSearch(term);
    }
  }

  function openProduct(product) {
    close();
    onSuggestion(product);
  }

  function keyDown(event) {
    if (composingInput.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      if (event.key === "Enter") guardImeSubmit();
      event.stopPropagation();
      return;
    }
    if (event.key === "Enter" && imeSubmitGuard.current !== null) {
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && show) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Enter" && show && active) {
      event.preventDefault();
      openProduct(active);
    } else if (["ArrowDown", "ArrowUp"].includes(event.key) && eligible) {
      event.preventDefault();
      setExpanded(true);
      if (!rows.length) return;
      const index = event.key === "ArrowDown"
        ? (selected + 1) % rows.length
        : (selected <= 0 ? rows.length - 1 : selected - 1);
      setSelectedId(rows[index].id);
      form.current?.querySelectorAll('[role="option"]')[index]?.scrollIntoView({ block: "nearest" });
    }
  }

  const waiting = !current || query.isPending || query.isPlaceholderData;
  const message = waiting
    ? "Searching…"
    : query.isError
      ? "Suggestions are temporarily unavailable."
      : !rows.length ? "No suggestions." : null;

  return (
    <form
      ref={form}
      role="search"
      aria-label={live ? "Catalog search" : "Storefront search"}
      className={className + " search-autocomplete"}
      onSubmit={(event) => { event.preventDefault(); submit(); }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={show ? id : undefined}
        aria-activedescendant={active ? id + "-" + selected : undefined}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        value={draft}
        onInput={(event) => {
          if (event.nativeEvent.isComposing) startComposition();
          update(event.currentTarget);
        }}
        onFocus={() => setExpanded(true)}
        onCompositionStart={startComposition}
        onCompositionUpdate={startComposition}
        onCompositionEnd={(event) => {
          composingInput.current = false;
          setComposing(false);
          guardImeSubmit();
          update(event.currentTarget);
        }}
        onKeyDown={keyDown}
      />
      {!live && <button type="submit" className="search-submit" aria-label="Search"><Search size={18} /></button>}
      {show && (
        <div className="search-suggestions">
          {message && <p role="status">{message}</p>}
          <ul role="listbox" id={id} aria-label="Product suggestions" aria-busy={waiting}>
            {rows.map((product, index) => (
              <li
                key={product.id}
                id={id + "-" + index}
                role="option"
                aria-selected={selected === index}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openProduct(product)}
              >
                {product.thumbnailUrl && <img src={product.thumbnailUrl} alt="" />}
                <span>{product.name}</span>
                {product.minPriceVnd != null && <small>From {money(product.minPriceVnd)}</small>}
              </li>
            ))}
          </ul>
          <button type="submit" className="search-all">View all results</button>
        </div>
      )}
    </form>
  );
}
