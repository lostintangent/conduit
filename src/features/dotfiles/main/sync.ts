/**
 * Keeps the clone and the remote in step: a watcher links new files into the
 * home directory and pushes edits a minute after the last one, and a poll
 * pulls the remote's every hour.
 */

import { ParcelFileWatcher } from "@features/files/main/ParcelFileWatcher";
import { syncSymlink } from "./symlinks";

let watcher: ParcelFileWatcher | null = null;
let pollingInterval: NodeJS.Timeout | null = null;
let debounceTimer: NodeJS.Timeout | null = null;

const POLLING_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
const DEBOUNCE_MS = 60000; // 1 minute

export async function startSync(
  repoPath: string,
  homeDirectory: string,
  pull: () => void,
  push: () => void,
): Promise<void> {
  await stopSync();

  watcher = new ParcelFileWatcher(repoPath, {
    ignored: ["**/.git/**"],
  });

  const schedulePush = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      push();
    }, DEBOUNCE_MS);
  };

  watcher.onCreated((e) => {
    syncSymlink(repoPath, homeDirectory, e.path);
    schedulePush();
  });

  watcher.onDeleted((e) => {
    syncSymlink(repoPath, homeDirectory, e.path, true);
    schedulePush();
  });

  watcher.onRenamed((e) => {
    syncSymlink(repoPath, homeDirectory, e.oldPath, true);
    syncSymlink(repoPath, homeDirectory, e.newPath);
    schedulePush();
  });

  watcher.onModified(() => schedulePush());

  await watcher.watch();

  pollingInterval = setInterval(pull, POLLING_INTERVAL_MS);
}

export async function stopSync(): Promise<void> {
  if (pollingInterval) {
    clearInterval(pollingInterval);
    pollingInterval = null;
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (watcher) {
    await watcher.dispose();
    watcher = null;
  }
}
