import { clearPressedKeys } from "@/commands/keybindings/parser";
import { ArrowDown, ArrowUp, CaseSensitive, X } from "lucide-react";
import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { TerminalEntry } from "../../client/terminalViews";

export type SearchWidgetHandle = {
  show: (terminal: TerminalEntry, selection: string) => void;
};

type SearchWidgetProps = {
  onClosed?: () => void;
  ref?: React.Ref<SearchWidgetHandle>;
};

// Find's matches, where current counts from the newest at 1, or 0 for none
type Matches = { count: number; current: number };

/**
 * Finds in a terminal's history and screen. As in VS Code's terminal, Enter
 * and the up arrow go to the next older match, up the screen, and Shift+Enter
 * and the down arrow to the next newer one.
 */
export function SearchWidget({ onClosed, ref }: SearchWidgetProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  // The terminal it searches, from when it was last shown.
  const terminalRef = useRef<TerminalEntry | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [matches, setMatches] = useState<Matches>({ count: 0, current: 0 });

  const hasSearchTerm = searchTerm.trim().length > 0;

  useEffect(
    () => () => {
      if (terminalRef.current) terminalRef.current.onMatches = undefined;
    },
    [],
  );

  const find = (
    term: string,
    direction: "older" | "newer",
    caseSensitive = matchCase,
  ) => {
    // An empty query finds nothing, which clears the highlights
    const query = term.trim();
    const options = { matchCase: caseSensitive };
    const view = terminalRef.current?.view;
    if (direction === "older") view?.findNext(query, options);
    else view?.findPrevious(query, options);
  };

  const updateSearchTerm = (value: string) => {
    setSearchTerm(value);
    // Thrush takes the same query again as Return, so a space at either end,
    // which find trims, mustn't move on to the next match
    if (value.trim() !== searchTerm.trim()) find(value, "older");
  };

  const toggleMatchCase = () => {
    const next = !matchCase;
    setMatchCase(next);
    find(searchTerm, "older", next);
  };

  const show = (entry: TerminalEntry, selection: string) => {
    terminalRef.current = entry;
    entry.onMatches = (count, current) => setMatches({ count, current });
    setIsVisible(true);
    requestAnimationFrame(() => inputRef.current?.focus());

    const term = selection.trim();
    setSearchTerm(term);
    if (term) find(term, "older");
  };

  const handleClose = () => {
    setIsVisible(false);
    // The current match becomes the selection, as a browser's find leaves it
    terminalRef.current?.view.endFind();
    // Clear any stale pressed keys to ensure global keybindings work after closing
    clearPressedKeys();
    onClosed?.();
  };

  const handleSearchKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      find(searchTerm, event.shiftKey ? "newer" : "older");
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      if (hasSearchTerm) updateSearchTerm("");
      else handleClose();
    }
  };

  useImperativeHandle(ref, () => ({ show }), [show]);

  const searchStatusLabel =
    matches.count === 0
      ? "No results"
      : matches.current > 0
        ? `${matches.current} of ${matches.count}`
        : `${matches.count} results`;

  const searchStatusClass =
    hasSearchTerm && matches.count === 0 ? "text-red-400" : "text-white";

  const searchNavigationDisabled = !hasSearchTerm || matches.count === 0;

  return (
    <div
      className={`absolute top-2 right-7 z-30 flex items-center gap-2 rounded-lg border border-white/10 bg-black/80 px-3 py-2 shadow-lg transition-all duration-200 ease-out ${
        isVisible
          ? "translate-y-0 opacity-100"
          : "-translate-y-3 opacity-0 pointer-events-none"
      }`}
      onMouseDown={(e) => e.stopPropagation()}
      aria-hidden={!isVisible}
    >
      <div className="relative">
        <input
          ref={inputRef}
          value={searchTerm}
          onChange={(event) => updateSearchTerm(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder="Find..."
          aria-label="Find in terminal"
          className="w-60 rounded border border-white/20 bg-transparent px-2 py-1.5 pr-9 text-sm text-white placeholder:text-white/40 focus:border-white/40 focus:outline-none"
        />
        <div className="absolute right-1 top-1 flex items-center gap-1">
          <button
            type="button"
            onClick={toggleMatchCase}
            className={`cursor-pointer rounded-sm p-1 text-white/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
              matchCase
                ? "bg-blue-500 text-white hover:bg-blue-500"
                : "hover:bg-gray-700 hover:text-white"
            }`}
            aria-pressed={matchCase}
            title="Match case"
          >
            <CaseSensitive className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-xs font-medium ${searchStatusClass}`}>
          {searchStatusLabel}
        </span>
        <button
          type="button"
          onClick={() => find(searchTerm, "older")}
          className="cursor-pointer rounded border border-transparent p-1 text-white/80 hover:bg-gray-700 hover:text-white focus:outline-none focus-visible:border-white/30 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-white/80"
          aria-label="Previous match"
          title="Previous match"
          disabled={searchNavigationDisabled}
        >
          <ArrowUp size={14} />
        </button>
        <button
          type="button"
          onClick={() => find(searchTerm, "newer")}
          className="cursor-pointer rounded border border-transparent p-1 text-white/80 hover:bg-gray-700 hover:text-white focus:outline-none focus-visible:border-white/30 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-white/80"
          aria-label="Next match"
          title="Next match"
          disabled={searchNavigationDisabled}
        >
          <ArrowDown size={14} />
        </button>
      </div>
      <button
        type="button"
        onClick={handleClose}
        className="cursor-pointer rounded border border-transparent p-1 text-white/60 hover:bg-gray-700 hover:text-white focus:outline-none focus-visible:border-white/30"
        aria-label="Close find"
      >
        <X size={14} />
      </button>
    </div>
  );
}
