import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: { getAllWindows: () => [] } }));

import { GitProviderService } from "../../git/main/GitProviderService";
import { FileSystemProviderService } from "./FileSystemProviderService";
import service from "./service";

describe("quickOpenFiles", () => {
  let root = "";

  afterEach(() => {
    FileSystemProviderService.resetInstance();
    GitProviderService.resetInstance();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("still finds nested files after a file is created beside them", async () => {
    root = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "conduit-quick-open-")),
    );
    fs.mkdirSync(path.join(root, "src", "deep"), { recursive: true });
    fs.writeFileSync(path.join(root, "src", "deep", "nested.ts"), "");
    expect(await service.quickOpenFiles(root)).toContain(
      path.join(root, "src", "deep", "nested.ts"),
    );

    // The watcher reporting the root's new listing is the signal that
    // anything following it has heard about the new file
    const provider =
      await FileSystemProviderService.getInstance().getProvider(root);
    const rootChanged = new Promise<void>((resolve) =>
      provider.onDirectoryListingChanged((event) => {
        if (event.path === root) resolve();
      }),
    );
    fs.writeFileSync(path.join(root, "created.ts"), "");
    await rootChanged;

    const files = await service.quickOpenFiles(root);
    expect(files).toContain(path.join(root, "created.ts"));
    expect(files).toContain(path.join(root, "src", "deep", "nested.ts"));
  }, 20_000);
});
