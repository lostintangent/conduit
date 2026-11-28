import { Command, Option } from "commander";
import { parseInteger } from "../../../cli/options";

export default function (program: Command): Command {
  program
    .cliCommand("browser-capture", async (request, options) => {
      const filePath = await request({ paneId: options.pane });
      process.stdout.write(`Screenshot saved to: ${filePath}\n`);
    })
    .alias("capture")
    .description("Capture a screenshot of a browser pane")
    .paneOption("The ID of the pane to capture");

  program
    .cliCommand("browser-navigate", (request, url, options) =>
      request({ paneId: options.pane, url }),
    )
    .alias("navigate")
    .description("Navigate a browser pane to a specific URL")
    .argument("<url>", "The URL to navigate to")
    .paneOption("The ID of the pane to navigate");

  program
    .cliCommand("browser-back", (request, options) =>
      request({ paneId: options.pane }),
    )
    .alias("back")
    .description("Navigate a browser pane back in its history")
    .paneOption("The ID of the pane to navigate");

  program
    .cliCommand("browser-forward", (request, options) =>
      request({ paneId: options.pane }),
    )
    .alias("forward")
    .description("Navigate a browser pane forward in its history")
    .paneOption("The ID of the pane to navigate");

  program
    .cliCommand("browser-refresh", (request, options) =>
      request({ paneId: options.pane }),
    )
    .alias("refresh")
    .description("Refresh a browser pane")
    .paneOption("The ID of the pane to refresh");

  // Element descriptors print as JSON, and the rest succeed or fail by exit
  // code.
  const print = (result: unknown) => {
    if (result && typeof result !== "boolean") {
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    }
  };

  program
    .cliCommand("browser-query", async (request, selector, options) =>
      print(
        await request({
          paneId: options.pane,
          selector,
          contextHandle: options.context,
          text: options.text,
          role: options.role,
          maxResults: options.maxResults,
          timeout: options.timeout,
          dumpTree: options.dumpTree,
        }),
      ),
    )
    .description("Query for elements inside a browser pane")
    .argument("[selector]", "CSS selector to match")
    .paneOption("The ID of the pane to query")
    .option("-c, --context <handle>", "Parent element handle")
    .option(
      "-t, --text <text>",
      "Filter elements whose text includes the value",
    )
    .option(
      "-r, --role <role>",
      "ARIA role to filter by, explicit or implicit (an <input> is a textbox)",
    )
    .option(
      "-m, --max-results <count>",
      "Maximum number of results",
      parseInteger,
    )
    .option(
      "--timeout <ms>",
      "Wait up to this long for a match before returning",
      parseInteger,
    )
    .option("--dump-tree", "Return a compact accessibility tree snapshot");

  program
    .cliCommand("browser-click", async (request, handle, options) =>
      print(
        await request({
          paneId: options.pane,
          handle,
          button: options.button,
          clicks: options.clicks ?? 1,
          offset: { x: options.offsetX, y: options.offsetY },
        }),
      ),
    )
    .description("Click an element in a browser pane")
    .argument("<handle>", "Handle of the element to click")
    .paneOption("The ID of the pane to click in")
    .addOption(
      new Option("-b, --button <button>", "Mouse button")
        .choices(["left", "middle", "right"])
        .default("left"),
    )
    .option("-c, --clicks <count>", "Number of clicks", parseInteger)
    .option("--offset-x <x>", "X offset from element top-left", parseInteger)
    .option("--offset-y <y>", "Y offset from element top-left", parseInteger);

  program
    .cliCommand("browser-hover", async (request, handle, options) =>
      print(
        await request({
          paneId: options.pane,
          handle,
          offset: { x: options.offsetX, y: options.offsetY },
        }),
      ),
    )
    .description("Hover over an element in a browser pane")
    .argument("<handle>", "Handle of the element to hover")
    .paneOption("The ID of the pane to hover in")
    .option("--offset-x <x>", "X offset from element top-left", parseInteger)
    .option("--offset-y <y>", "Y offset from element top-left", parseInteger);

  program
    .cliCommand("browser-focus", async (request, handle, options) =>
      print(
        await request({ paneId: options.pane, handle, scroll: options.scroll }),
      ),
    )
    .description("Focus an element in a browser pane")
    .argument("<handle>", "Handle of the element to focus")
    .paneOption("The ID of the pane to focus in")
    .option(
      "--no-scroll",
      "Do not scroll the element into view before focusing",
    );

  program
    .cliCommand("browser-type", async (request, handle, text, options) =>
      print(
        await request({
          paneId: options.pane,
          handle,
          text,
          submit: options.submit,
          delay: options.delay,
          replace: options.replace,
        }),
      ),
    )
    .description("Type text into an element")
    .argument("<handle>", "Handle of the element to type into")
    .argument("<text>", "Text to type")
    .paneOption("The ID of the pane to type in")
    .option("-s, --submit", "Submit with Enter after typing")
    .option("-d, --delay <ms>", "Delay between keystrokes", parseInteger)
    .option("-r, --replace", "Replace existing value instead of appending");

  program
    .cliCommand("browser-keys", async (request, keys, options) =>
      print(await request({ paneId: options.pane, keys })),
    )
    .description("Send raw key presses to the active element")
    .argument("<keys...>", "Keys or chords to send (e.g. Enter, Meta+R)")
    .paneOption("The ID of the pane to send keys to");

  program
    .cliCommand("browser-scroll", async (request, handle, options) =>
      print(
        await request({
          paneId: options.pane,
          handle,
          x: options.x,
          y: options.y,
          direction: options.direction,
          smooth: options.smooth,
        }),
      ),
    )
    .description("Scroll the page or a specific element")
    .argument("[handle]", "Handle of the element to scroll")
    .paneOption("The ID of the pane to scroll")
    .option("-x, --x <pixels>", "Horizontal scroll delta", parseInteger)
    .option("-y, --y <pixels>", "Vertical scroll delta", parseInteger)
    .addOption(
      new Option("-d, --direction <direction>", "Direction to scroll").choices([
        "up",
        "down",
        "left",
        "right",
      ]),
    )
    .option("-s, --smooth", "Use smooth scrolling where supported");

  program
    .cliCommand("browser-wait", async (request, selector, options) =>
      print(
        await request({
          paneId: options.pane,
          selector,
          state: options.state,
          timeout: options.timeout,
        }),
      ),
    )
    .description("Wait for a selector or page state")
    .argument("[selector]", "Optional selector to wait for")
    .paneOption("The ID of the pane to wait on")
    .addOption(
      new Option("-s, --state <state>", "Load state to wait for").choices([
        "domcontentloaded",
        "networkidle",
      ]),
    )
    .option("--timeout <ms>", "Timeout before failing", parseInteger);

  return program;
}
