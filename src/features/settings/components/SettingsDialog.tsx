/**
 * Unified Settings Dialog Component
 *
 * Tabbed settings interface combining:
 * - General Preferences
 * - Keyboard Shortcuts
 * - Pane Actions
 * - Agents & Teams
 */

import { Dialog, DialogContent, DialogHeader } from "@/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";
import { DialogTitle } from "@radix-ui/react-dialog";
import { useSelector } from "@tanstack/react-store";
import { X } from "lucide-react";
import { getCommandRegistry, getKeybindingRegistry } from "@/commands";
import {
  type SettingsTab,
  settingsTabAtom,
} from "@features/settings/client/atoms";
import { AgentsTab } from "./tabs/agents/AgentsTab";
import { GeneralTab } from "./tabs/general/GeneralTab";
import { KeybindingsTab } from "./tabs/keybindings/KeybindingsTab";
import { PaneActionsTab } from "./tabs/paneActions/PaneActionsTab";

/** The settings dialog, open on `settingsTabAtom`'s tab */
export function SettingsDialog() {
  const activeTab = useSelector(settingsTabAtom);
  if (!activeTab) return null;

  const onClose = () => settingsTabAtom.set(null);

  return (
    <Dialog open={true} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="w-[900px] h-[80vh] max-w-none p-0 gap-0 bg-tinted flex flex-col"
        showClose={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        {/* Tabs - Flex container */}
        <Tabs
          value={activeTab}
          onValueChange={(tab) => settingsTabAtom.set(tab as SettingsTab)}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="flex items-center justify-between px-4 py-2 border-b border-tinted-border">
            <TabsList className="flex-shrink-0 border-b-0 w-auto">
              <TabsTrigger value="general">General</TabsTrigger>
              <TabsTrigger value="keybindings">Keybindings</TabsTrigger>
              <TabsTrigger value="paneActions">Pane Actions</TabsTrigger>
              <TabsTrigger value="agents">Agents</TabsTrigger>
            </TabsList>
            <button
              onClick={onClose}
              className="p-1 hover:bg-tinted-foreground/10 rounded transition-colors"
              title="Close (Esc)"
            >
              <X className="w-4 h-4 text-tinted-foreground/60" />
            </button>
          </div>

          {/* General Tab */}
          <TabsContent value="general" className="flex flex-col min-h-0 flex-1">
            <GeneralTab />
          </TabsContent>

          {/* Keyboard Shortcuts Tab */}
          <TabsContent
            value="keybindings"
            className="flex flex-col min-h-0 flex-1"
          >
            <KeybindingsTab
              commandRegistry={getCommandRegistry()}
              keybindingRegistry={getKeybindingRegistry()}
            />
          </TabsContent>

          {/* Pane Actions Tab */}
          <TabsContent
            value="paneActions"
            className="flex flex-col min-h-0 flex-1"
          >
            <PaneActionsTab />
          </TabsContent>

          {/* Agents Tab */}
          <TabsContent value="agents" className="flex flex-col min-h-0 flex-1">
            <AgentsTab />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
