/**
 * Keybinding Recorder Component
 *
 * Records keyboard shortcuts as the user presses keys.
 * Similar to VS Code's keybinding editor.
 */

import {
  clearPressedKeys,
  isModifierKey,
  parseChord,
} from "@/commands/keybindings/parser";
import { formatKeybindingForDisplay } from "@/commands/keybindings/utils";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface KeybindingRecorderProps {
  onKeybindingRecorded: (keybinding: string) => void;
  onCancel: () => void;
}

export function KeybindingRecorder({
  onKeybindingRecorded,
  onCancel,
}: KeybindingRecorderProps) {
  const [recordedKeys, setRecordedKeys] = useState<string[]>([]);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      // Escape to cancel
      if (event.key === "Escape") {
        clearPressedKeys();
        onCancel();
        return;
      }

      // A modifier waits for the key it's held with
      if (isModifierKey(event.key)) return;

      const parts: string[] = [];
      if (event.ctrlKey) parts.push("Ctrl");
      if (event.altKey) parts.push("Alt");
      if (event.shiftKey) parts.push("Shift");
      if (event.metaKey) parts.push("Cmd");
      parts.push(keyName(event.code, event.key));
      const chord = parts.join("+");

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }

      setRecordedKeys((prev) => {
        const newRecordedKeys = [...prev, chord];

        // Wait 500ms to see if user wants to add another chord
        timeoutRef.current = setTimeout(() => {
          onKeybindingRecorded(newRecordedKeys.join(" "));
        }, 500);

        return newRecordedKeys;
      });
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [onKeybindingRecorded, onCancel]);

  return (
    <div className="flex items-center gap-2 px-4 py-3 bg-gray-800 border border-blue-500/50 rounded-lg shadow-2xl text-sm whitespace-nowrap">
      <div className="flex items-center gap-1">
        {recordedKeys.length > 0 ? (
          recordedKeys.map((chord, i) => (
            <span key={`${chord}-${i}`} className="flex items-center gap-1">
              {i > 0 && <span className="text-gray-400 mx-1">then</span>}
              <kbd className="px-2 py-1 bg-gray-700 rounded font-sans text-xs text-gray-200 tracking-wider">
                {formatKeybindingForDisplay([parseChord(chord)])}
              </kbd>
            </span>
          ))
        ) : (
          <span className="text-gray-400">
            Press desired key combination...
          </span>
        )}
      </div>

      <button
        onClick={onCancel}
        className="ml-auto p-1 hover:bg-white/10 rounded transition-colors"
        title="Cancel (Esc)"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * The name of the physical key, from its code, so Option+A records A rather
 * than the å it types
 */
function keyName(code: string, key: string): string {
  const codeMap: Record<string, string> = {
    Space: "Space",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    ArrowUp: "Up",
    ArrowDown: "Down",
    Enter: "Enter",
    Backspace: "Backspace",
    Delete: "Delete",
    Tab: "Tab",
  };
  if (codeMap[code]) return codeMap[code];
  if (code.startsWith("Key")) return code.substring(3);
  if (code.startsWith("Digit")) return code.substring(5);
  if (/^F\d+$/.test(code)) return code;
  if (code.startsWith("Numpad")) return "Num" + code.substring(6);
  return key.length === 1 ? key.toUpperCase() : key;
}
