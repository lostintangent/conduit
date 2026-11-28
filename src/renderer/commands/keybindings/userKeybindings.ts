import { keybindingsAtom } from "@features/workbench/client/atoms";
import type { KeybindingRegistry } from "./KeybindingRegistry";
import type { CommandRegistry } from "../core/CommandRegistryImpl";
import { USER_KEYBINDING_WEIGHT, type UserKeybinding } from "./types";

/**
 * Get the path to the user keybindings file
 */
export function getUserKeybindingsPath(homeDirectory: string): string {
  return `${homeDirectory}/.conduit/keybindings.json`;
}

/**
 * Get the parent directory of a file path.
 * Used to determine the cwd for fs operations.
 */
function getParentDirectory(filePath: string): string {
  const lastSlash = filePath.lastIndexOf("/");
  return lastSlash > 0 ? filePath.substring(0, lastSlash) : "/";
}

/**
 * Read user keybindings from file
 * Returns empty array if the file doesn't exist or doesn't parse
 */
async function readUserKeybindingsFile(
  filePath: string,
): Promise<UserKeybinding[]> {
  if (!window.conduit?.files?.readTextFile) {
    console.warn("window.conduit.files.readTextFile is not available");
    return [];
  }

  let content: string;
  try {
    content = await window.conduit.files.readTextFile(filePath);
  } catch (error: any) {
    // File doesn't exist yet, that's ok - start with empty array
    if (error?.message?.includes("ENOENT")) {
      return [];
    }
    throw error;
  }
  if (!content) return [];

  try {
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) {
      throw new Error("Keybindings file must be an array");
    }
    return parsed;
  } catch (error) {
    console.error("Failed to parse keybindings file:", error);
    return [];
  }
}

/**
 * Write user keybindings to file
 */
async function writeUserKeybindingsFile(
  filePath: string,
  bindings: UserKeybinding[],
): Promise<void> {
  if (!window.conduit?.files?.writeFile) {
    throw new Error("window.conduit.files.writeFile is not available");
  }

  const json = JSON.stringify(bindings, null, 2);
  const cwd = getParentDirectory(filePath);
  const encoder = new TextEncoder();
  await window.conduit.files.writeFile(cwd, filePath, encoder.encode(json));
}

/**
 * Apply the user keybindings file to the registry, then publish the
 * registry to the global atom for reactive components
 */
export async function loadUserKeybindings(
  keybindingRegistry: KeybindingRegistry,
  filePath: string,
): Promise<void> {
  try {
    for (const binding of await readUserKeybindingsFile(filePath)) {
      // A command prefixed with "-" removes that command's keybindings
      if (binding.command.startsWith("-")) {
        keybindingRegistry.unregister(binding.command.substring(1));
      } else {
        // Unregister all existing keybindings for this command first
        // (removes defaults so only the user's binding is active)
        keybindingRegistry.unregister(binding.command);

        // Add keybinding with high weight (user bindings override defaults)
        keybindingRegistry.register(
          binding.command,
          { key: binding.key },
          USER_KEYBINDING_WEIGHT,
        );
      }
    }
  } catch (error) {
    console.error("Failed to load user keybindings:", error);
  }

  keybindingsAtom.set(keybindingRegistry.getAllKeybindings());
}

/**
 * Save a user keybinding to file and update the registry
 *
 * This will:
 * 1. Read existing user keybindings
 * 2. Remove any existing binding for this command
 * 3. Add the new binding
 * 4. Write back to file
 * 5. Update the keybinding registry
 * 6. Update the global atom for reactive components
 */
export async function saveUserKeybinding(
  commandId: string,
  keybinding: string,
  filePath: string,
  keybindingRegistry: KeybindingRegistry,
): Promise<void> {
  // Read existing user keybindings
  let userBindings = await readUserKeybindingsFile(filePath);

  // Remove existing binding for this command
  userBindings = userBindings.filter((kb) => kb.command !== commandId);

  // Add new binding
  userBindings.push({
    key: keybinding,
    command: commandId,
  });

  // Save to file
  await writeUserKeybindingsFile(filePath, userBindings);

  // Unregister all existing keybindings for this command first
  keybindingRegistry.unregister(commandId);

  // Register new keybinding in registry with high weight
  keybindingRegistry.register(
    commandId,
    {
      key: keybinding,
    },
    USER_KEYBINDING_WEIGHT,
  );

  keybindingsAtom.set(keybindingRegistry.getAllKeybindings());
}

/**
 * Remove a user keybinding and restore defaults
 *
 * This will:
 * 1. Read existing user keybindings
 * 2. Remove the binding for this command
 * 3. Write back to file
 * 4. Unregister all keybindings for the command
 * 5. Re-register default keybindings (if any)
 * 6. Update the global atom for reactive components
 */
export async function removeUserKeybinding(
  commandId: string,
  filePath: string,
  commandRegistry: CommandRegistry,
  keybindingRegistry: KeybindingRegistry,
): Promise<void> {
  // Read existing user keybindings
  let userBindings = await readUserKeybindingsFile(filePath);

  // Remove binding for this command
  userBindings = userBindings.filter((kb) => kb.command !== commandId);

  // Save to file
  await writeUserKeybindingsFile(filePath, userBindings);

  // Restore defaults
  restoreDefaultKeybindings(commandId, commandRegistry, keybindingRegistry);

  keybindingsAtom.set(keybindingRegistry.getAllKeybindings());
}

/**
 * Restore default keybindings for a command
 *
 * This unregisters all keybindings for the command and re-registers
 * the defaults from the command descriptor.
 */
export function restoreDefaultKeybindings(
  commandId: string,
  commandRegistry: CommandRegistry,
  keybindingRegistry: KeybindingRegistry,
): void {
  // Unregister all keybindings for this command
  keybindingRegistry.unregister(commandId);

  // Get the command to find its default keybinding
  const command = commandRegistry.getCommand(commandId);
  if (command?.keybinding) {
    // Re-register the default keybinding
    const keybindings = Array.isArray(command.keybinding)
      ? command.keybinding
      : [command.keybinding];

    for (const binding of keybindings) {
      keybindingRegistry.register(commandId, binding, 0); // Default weight
    }
  }
}

/**
 * Watch the keybindings file for changes using fs subscription API
 */
export function watchKeybindingsFile(
  filePath: string,
  onChanged: () => void,
): () => void {
  if (!window.conduit?.files?.subscribe) {
    console.warn("window.conduit.files.subscribe is not available");
    return () => {};
  }

  let subscriptionId: string | null = null;
  let ipcCleanup: (() => void) | null = null;

  const cwd = getParentDirectory(filePath);

  window.conduit.files
    .subscribe(cwd, filePath)
    .then((subId) => {
      subscriptionId = subId;
      ipcCleanup = window.conduit.files.on("fileContentChanged", (payload) => {
        if (payload.subscriptionId !== subscriptionId) return;
        console.log("Keybindings file changed, reloading...");
        onChanged();
      });
    })
    .catch((error) => {
      console.error("Failed to watch keybindings file:", error);
    });

  return () => {
    ipcCleanup?.();
    if (subscriptionId) {
      window.conduit?.files?.unsubscribe?.(subscriptionId);
    }
  };
}
