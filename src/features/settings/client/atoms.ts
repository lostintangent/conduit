import { createAtom } from "@/createAtom";

export type SettingsTab = "general" | "keybindings" | "paneActions" | "agents";

/** The settings dialog's tab, or null when it's closed */
export const settingsTabAtom = createAtom<SettingsTab | null>(null);
