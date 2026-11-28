import { createAtom } from "@/createAtom";

/** A workspace dialog. Save and Duplicate share one, titled for each. */
export type WorkspaceDialog = "open" | "save" | "duplicate" | "rename";

/** The workspace dialog that's open, or null */
export const workspaceDialogAtom = createAtom<WorkspaceDialog | null>(null);
