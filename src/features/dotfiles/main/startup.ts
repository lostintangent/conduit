import { settings } from "@features/settings/main/settings";
import { initializeRepo, stop } from ".";

/**
 * Syncs the dotfiles repo from settings, or finds one on the user's GitHub
 * account and saves it to settings. That waits on the network, so the window
 * doesn't wait for it. Returns the disposer that stops the sync at quit.
 */
export default function syncDotfiles() {
  const starting = start().catch((error) =>
    console.error("Couldn't sync dotfiles:", error),
  );
  return () => stop(starting);
}

async function start() {
  const suggestedRepo = await initializeRepo(settings.get().dotfilesRepo);
  if (suggestedRepo) {
    // A settings.json that doesn't parse can't be saved to, and that
    // shouldn't stop the sync. The next launch finds it again.
    await settings
      .update(() => ({ dotfilesRepo: suggestedRepo }))
      .catch((error) =>
        console.error("Couldn't save the dotfiles repo to settings:", error),
      );
  }
}
