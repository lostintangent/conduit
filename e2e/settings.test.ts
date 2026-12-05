import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Conduit, launch, until } from "./app";

describe("settings", () => {
  let app: Conduit;
  let file: string;
  const onDisk = () => JSON.parse(fs.readFileSync(file, "utf-8"));

  beforeAll(async () => {
    app = await launch({
      name: "settings",
      settings: { terminalFontSize: 14 },
    });
    file = path.join(app.home, ".conduit", "settings.json");
  });

  afterAll(() => app?.close());

  it("applies an edit made to settings.json while it runs", async () => {
    await app.page
      .locator("html[data-theme=dark]")
      .waitFor({ state: "attached" });

    fs.writeFileSync(file, JSON.stringify({ ...onDisk(), theme: "light" }));

    await app.page
      .locator("html[data-theme=light]")
      .waitFor({ state: "attached" });
  });

  it("keeps that edit when it next saves a setting", async () => {
    await app.page.getByRole("button", { name: "Settings" }).click();
    // The box turns on a moment after the click, so check() would race it.
    // This waits for the saved file instead.
    await app.page
      .getByRole("checkbox", {
        name: "Show launch button when in a repository",
      })
      .click();
    await app.page.keyboard.press("Escape");

    await until(() => onDisk().showLaunchButton, "the launch button's save");
    expect(onDisk()).toEqual({
      terminalFontSize: 14,
      theme: "light",
      showLaunchButton: true,
    });
  });

  it("shows pane actions from settings.json, and saves edits to them there", async () => {
    const deploy = {
      name: "Deploy",
      icon: "package",
      enabled: true,
      paneType: "terminal",
      config: { command: "make deploy" },
    };
    fs.writeFileSync(
      file,
      JSON.stringify({ ...onDisk(), paneActions: [deploy] }),
    );

    await app.page.getByRole("button", { name: "Settings" }).click();
    await app.page.getByRole("button", { name: "Pane Actions" }).click();
    await app.page.getByText("make deploy").waitFor();
    await app.page.getByTitle("Edit action").click();
    await app.page.getByPlaceholder("e.g., git status").fill("make ship");
    await app.page.getByTitle("Save changes").click();

    await until(
      () => onDisk().paneActions[0].config.command === "make ship",
      "the pane action's save",
    );
    expect(onDisk().paneActions).toEqual([
      { ...deploy, config: { command: "make ship" } },
    ]);
    await app.page.keyboard.press("Escape");
  });

  it("shows a failed save instead of replacing a file that doesn't parse", async () => {
    fs.writeFileSync(file, "{ not json");

    await app.page.getByRole("button", { name: "Settings" }).click();
    const launchButton = app.page.getByRole("checkbox", {
      name: "Show launch button when in a repository",
    });
    expect(await launchButton.isChecked()).toBe(true);
    await launchButton.click();

    await app.page.getByText("Couldn't update settings").waitFor();
    await app.page.getByText("settings.json doesn't parse").waitFor();
    // Turning the launch button off didn't save, so once the app re-reads its
    // settings, the box shows it still on.
    await until(
      () => launchButton.isChecked(),
      "the launch button's box to turn back on",
    );
    expect(fs.readFileSync(file, "utf-8")).toBe("{ not json");
  });

  it("had no uncaught errors or failed loads", () => {
    expect(app.pageErrors).toEqual([]);
    expect(app.failedRequests).toEqual([]);
  });
});
