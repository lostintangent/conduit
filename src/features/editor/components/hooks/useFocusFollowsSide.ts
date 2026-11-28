import { useCallback, useEffect, useRef, type RefObject } from "react";
import { findEditorInput, findTreeTabStop } from "../utils/focusTargets";

export type PaneSide = "tree" | "editor";

// Panes on the same repo can lose their files to one commit, so only the one
// that last had focus takes it back
let lastFocusedPane: object | null = null;

/** How long a side can take to settle, like an opened file's editor showing */
const SETTLE_MS = 1000;

/**
 * A single layout shows the tree or the editor, not both, and a split layout
 * can collapse its tree. When a side hides, focus on it would fall to the
 * body, so it moves to the side that's showing: back to where it last was in
 * the tree, or into the editor's text once the file has loaded. Focus on the
 * editor side follows what it shows the same way: into the new editor's text,
 * like when a commit turns a diff into the file's editor, or to the tree when
 * it empties, like when the commit takes the file. The side itself holds
 * focus until then, or when it has nothing else to focus (e.g. a Markdown
 * preview).
 *
 * Focus elsewhere is left alone, like in a terminal where a commit clears the
 * open file, or in another editor pane.
 *
 * Something outside the pane that opens a file in it, like Quick Open, moves
 * focus into it the same way with the function this returns.
 *
 * @param side The only side showing, or null while both are
 * @param editorContent What the editor side shows, or null while it's empty
 */
export function useFocusFollowsSide(
  side: PaneSide | null,
  editorContent: string | null,
  treeRef: RefObject<HTMLElement | null>,
  editorRef: RefObject<HTMLElement | null>,
) {
  const pane = useRef({});
  const shown = useRef({ side, editorContent });
  const lastFocus = useRef<{
    side: PaneSide | null;
    inTree: HTMLElement | null;
  }>({ side: null, inTree: null });

  useEffect(() => {
    const tree = treeRef.current;
    const editor = editorRef.current;
    if (!tree || !editor) return;

    const onTreeFocus = (event: FocusEvent) => {
      lastFocusedPane = pane.current;
      lastFocus.current = { side: "tree", inTree: event.target as HTMLElement };
    };
    const onEditorFocus = () => {
      lastFocusedPane = pane.current;
      lastFocus.current = { ...lastFocus.current, side: "editor" };
    };
    tree.addEventListener("focusin", onTreeFocus);
    editor.addEventListener("focusin", onEditorFocus);
    return () => {
      tree.removeEventListener("focusin", onTreeFocus);
      editor.removeEventListener("focusin", onEditorFocus);
    };
  }, [treeRef, editorRef]);

  useEffect(() => {
    const previous = shown.current;
    shown.current = { side, editorContent };
    const focusedSide = lastFocus.current.side;
    if (!focusedSide || lastFocusedPane !== pane.current) return;
    const didSideHide =
      side !== previous.side && side !== null && side !== focusedSide;
    const didEditorChange =
      focusedSide === "editor" && editorContent !== previous.editorContent;
    if (!didSideHide && !didEditorChange) return;

    // The editor side while it has something to show, otherwise the tree
    const targetSide = side ?? (editorContent === null ? "tree" : "editor");
    const left = (focusedSide === "tree" ? treeRef : editorRef).current;
    const showing = (targetSide === "tree" ? treeRef : editorRef).current;
    if (!left || !showing) return;

    return holdFocus(
      showing,
      () =>
        targetSide === "tree"
          ? findTreeReturn(showing, lastFocus.current.inTree)
          : findEditorInput(showing),
      // Or in what the side it left no longer shows
      (current) =>
        current === left ||
        (left.contains(current) && (didSideHide || !current.checkVisibility())),
    );
  }, [side, editorContent, treeRef, editorRef]);

  const stopFocusingEditor = useRef<() => void>(undefined);
  useEffect(() => () => stopFocusingEditor.current?.(), []);
  return useCallback(() => {
    const editor = editorRef.current;
    if (!editor?.checkVisibility()) return;
    stopFocusingEditor.current?.();
    // Focus that's still where it was when this was asked is on its way in,
    // like on the body once Quick Open has closed
    const from = document.activeElement;
    stopFocusingEditor.current = holdFocus(
      editor,
      () => findEditorInput(editor),
      (current) =>
        current === from ||
        (editor.contains(current) && !current.checkVisibility()),
    );
  }, [editorRef]);
}

/**
 * Puts focus on a side, into its target once it has one, and holds it there
 * until the side settles, since what it lands on can still go, like the
 * editor of a diff that's closing. It stops once focus is anywhere other than
 * where it was put, lost, held by the side, or where `isPending` says it's
 * still on its way from.
 *
 * @returns A function that stops holding it
 */
function holdFocus(
  side: HTMLElement,
  findTarget: () => HTMLElement | null,
  isPending: (focused: Element) => boolean,
) {
  const start = performance.now();
  let frame = 0;
  let placed: HTMLElement | null = null;
  const hold = () => {
    const current = document.activeElement;
    const isLost =
      !current ||
      current === document.body ||
      current === side ||
      isPending(current);
    if (!isLost && current !== placed) return;

    if (isLost) {
      placed = findTarget() ?? side;
      placed.focus({ preventScroll: true });
    }
    if (performance.now() - start < SETTLE_MS) {
      frame = requestAnimationFrame(hold);
    }
  };

  hold();
  return () => cancelAnimationFrame(frame);
}

// Where focus last was in the tree, or the nearest control around it that's
// showing, like a commit's row for the hover-only button that opened it
function findTreeReturn(tree: HTMLElement, lastFocused: HTMLElement | null) {
  for (
    let element = lastFocused;
    element && element !== tree && tree.contains(element);
    element = element.parentElement
  ) {
    const isFocusable = element === lastFocused || element.tabIndex >= 0;
    if (isFocusable && element.checkVisibility()) return element;
  }
  return findTreeTabStop(tree);
}
