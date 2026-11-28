# Workspace Architecture

This document provides a comprehensive overview of how Conduit workspaces are structured, persisted, and converted between different formats.

## Table of Contents

- [Overview](#overview)
- [Data Flow](#data-flow)
- [Workspace Formats](#workspace-formats)
  - [Renderer State](#renderer-state)
  - [Workspace State](#workspace-state)
  - [Workspace Templates](#workspace-templates)
- [Workspace Template Reference](#workspace-template-reference)
  - [Tab Layout Syntax](#layout-syntax)
  - [Pane Type Inference](#pane-type-inference)
  - [String Shorthand](#string-shorthand)
  - [Pane References](#pane-references)
  - [CWD Inheritance](#cwd-inheritance)
  - [Active State](#active-state)
- [Type Relationships](#type-relationships)
- [Conversion Process](#conversion-process)
- [File Structure](#file-structure)

## Overview

Conduit workspaces represent the complete state of a user's tab layout, including terminal sessions, browser panes, and editor configurations. The workspace system supports:

1. **Autosave** - The open workspace, named or not, saves 2 seconds after its tabs or sidebar page change, before another workspace replaces it, and as the window closes
2. **Launch restore** - Conduit reopens the workspace that was open when it quit, and shows its window once those tabs have painted, or 2 seconds after its first paint at most. If a terminal can't start, or the page crashed again within a minute of reloading, the window starts over with a new tab outside any named workspace. The unnamed tabs it couldn't reopen move into the list as "Recovered <date, time>", so the new tab can't save over them
3. **Named workspaces** - User-saved workspace configurations for quick access
4. **Import/Export** - YAML-based workspace templates for sharing and version control

The workspace system uses three distinct representations optimized for different purposes:

| Format         | Purpose     | Storage              | Optimized For                     |
| -------------- | ----------- | -------------------- | --------------------------------- |
| Renderer State | Runtime UI  | Memory (Store atoms) | Fast access, reactive updates     |
| Workspace      | Persistence | JSON file            | Complete serialization            |
| Template       | Sharing     | YAML file            | Human readability, minimal syntax |

## Data Flow

```
                    ┌─────────────────┐
                    │  Renderer Tab[] │
                    └────────┬────────┘
                             │ serializeTabs (main/service.ts)
                             ▼
┌──────────────┐    ┌─────────────────┐    ┌──────────────────┐
│   Template   │◄──►│    Workspace    │◄──►│   JSON Storage   │
│    (YAML)    │    │   (shared type) │    │                  │
└──────────────┘    └─────────────────┘    └──────────────────┘
        ▲                                           ▲
        │ convertTemplateToWorkspace                │
        │ convertWorkspaceToTemplate                │
        │ (template/converter.ts)                   │
        │                                           │
   Import/Export                              Save/Load
   (user-facing)                            (auto-persist)
```

### Flow Descriptions

- **Renderer → Workspace**: When saving, the renderer's `Tab[]` is serialized to `Workspace` format, capturing terminal commands from live sessions and pages' back/forward history. The sidebar's page saves alongside, as just its URL and whether the sidebar shows it
- **Workspace → JSON**: The serialized workspace is persisted to `~/.conduit/workspaces.json`. It keeps the window's tab and pane IDs, and any other saved workspace that shares one, like the one a duplicate was made from, gets new ones, since the window tells panes apart by ID
- **Workspace ↔ Template**: Bidirectional conversion for import/export functionality

## Workspace Formats

### Renderer State

The renderer maintains workspace state in TanStack Store atoms for reactive UI updates. This format is optimized for fast pane lookups and real-time state management.

**Source:** `src/features/workbench/model.ts`

```typescript
type Tab = TabMetadata & {
  id: string;
  panes: Record<string, Pane>; // Keyed by pane ID for O(1) lookup
  layout: LayoutNode;
  activePaneId: string;
};

type Pane = TerminalPane | BrowserPane | EditorPane | CanvasPane;
```

**Key characteristics:**

- Panes stored as `Record<string, Pane>` for fast access by ID
- Layout tree references panes by `paneId`
- Includes runtime-only fields like `sessionId`, `webContentsId` and `title`
- Terminal panes track agent session metadata

**Example renderer terminal pane:**

```typescript
{
  id: "pane-abc123",
  type: "terminal",
  sessionId: "sess-xyz789",      // Runtime PTY session
  cwd: "/Users/dev/project",
  title: "zsh",           // Current process name
  command: null                  // Captured on save
}
```

### Workspace State

The workspace format is used for JSON persistence. It's a complete serialization of the workspace suitable for storage and restoration.

**Source:** `src/features/workspaces/model.ts`

```typescript
type Workspace = {
  name: string;
  lastModified: number;
  tabs: WorkspaceTab[];
  activeTabId: string;
  sidebarPage?: SidebarPage; // The sidebar browser's page, from browser/model.ts
};

type SidebarPage = {
  url: string;
  isOpen: boolean; // Whether the sidebar shows it
};

type WorkspaceTab = TabMetadata & {
  id: string;
  panes: Pane[]; // Array format for JSON serialization
  activePaneId: string;
  layout: LayoutNode;
};

type WorkspaceState = {
  workspaces: Workspace[];
  untitled?: Omit<Workspace, "name">; // The window's tabs when no named workspace is open
  current?: string; // The named workspace that's open
};
```

**Key characteristics:**

- Panes stored as `Pane[]` array (converted from Record on save)
- Includes `lastModified` timestamp for sorting
- Stored in `~/.conduit/workspaces.json`
- Terminal commands captured from live sessions during save
- The sidebar's page saves without its back/forward history, and isn't part of a template

**Example workspace structure:**

```json
{
  "name": "My Project",
  "lastModified": 1701619200000,
  "activeTabId": "tab-1",
  "tabs": [
    {
      "id": "tab-1",
      "name": "Development",
      "panes": [
        {
          "id": "pane-1",
          "type": "terminal",
          "cwd": "/Users/dev/project",
          "command": "npm run dev"
        },
        {
          "id": "pane-2",
          "type": "editor",
          "cwd": "/Users/dev/project",
          "treeMode": "all"
        }
      ],
      "layout": {
        "type": "split",
        "direction": "row",
        "id": "layout-1",
        "children": [
          { "type": "pane", "paneId": "pane-1", "id": "layout-2" },
          { "type": "pane", "paneId": "pane-2", "id": "layout-3" }
        ]
      },
      "activePaneId": "pane-1"
    }
  ]
}
```

### Workspace Templates

Templates are the YAML format designed for human authoring and sharing. They use a minimal syntax with smart defaults and type inference.

**Source:** `src/features/workspaces/main/template/types.ts`

```typescript
type WorkspaceTemplate = {
  name: string;
  cwd?: string; // Default CWD for all panes
  tabs: TemplateTab[];
};

type TemplateTab = TabMetadata & {
  cwd?: string; // Tab-level CWD override
  active?: boolean;
} & (TemplateSplit | TemplatePane);

type TemplatePane = Partial<TerminalPane & BrowserPane & EditorPane> & {
  type?: PaneType; // Inferred if not specified
  active?: boolean;
  collapsed?: boolean;
};

type TemplateSplit = {
  row?: TemplateLayoutNode[]; // Horizontal split
  column?: TemplateLayoutNode[]; // Vertical split
  panes?: TemplateLayoutNode[]; // Alias for row (preferred at tab level)
};

// Pane inputs can be objects, strings (commands/URLs), or null (empty terminal)
type TemplateLayoutNode = TemplatePane | TemplateSplit | string | null;
```

## Workspace Template Reference

A workspace template has three top-level properties:

| Property | Required | Description                                  |
| -------- | -------- | -------------------------------------------- |
| `name`   | Yes      | Display name for the workspace               |
| `cwd`    | No       | Default working directory for all tabs/panes |
| `tabs`   | Yes      | Array of tab definitions                     |

```yaml
name: My Workspace
cwd: ~/projects/my-app
tabs:
  - name: Development
    panes:
      - npm start
      - file://
```

### Tab Layout Syntax

Tab layouts are defined using `row:`, `column:`, or `panes:` properties:

| Property  | Direction  | Description                               |
| --------- | ---------- | ----------------------------------------- |
| `row:`    | Horizontal | Panes arranged left to right              |
| `column:` | Vertical   | Panes arranged top to bottom              |
| `panes:`  | Horizontal | Alias for `row:` (preferred at tab level) |

```yaml
# Horizontal split (side by side)
panes:
  - npm start
  - npm test

# Vertical split (stacked)
column:
  - npm start
  - npm test

# Nested layouts
panes:
  - column:
      - npm start
      - npm test
  - file://
```

**Inline Array Syntax:** For simple layouts, use inline arrays:

```yaml
panes:
  - row: [npm start, npm test] # Nested horizontal split
  - column: [copilot, lazygit] # Nested vertical split
```

### Pane Type Inference

Panes can be one of three types: `terminal`, `browser`, or `editor`. The type is automatically inferred from properties, or can be set explicitly:

| Priority | Condition                            | Inferred Type |
| -------- | ------------------------------------ | ------------- |
| 1        | Explicit `type:` property            | As specified  |
| 2        | `url:` or `devToolsFor:`             | `browser`     |
| 3        | `file:` or `treeMode:`               | `editor`      |
| 4        | Default (including string shorthand) | `terminal`    |

```yaml
# Explicit type (rarely needed)
- type: terminal

# Inferred as browser (has url)
- url: https://example.com

# Inferred as editor (has file)
- file: src/main.ts

# Inferred as terminal (default)
- command: npm start
```

### String Shorthand

Instead of full pane objects, you can use strings and null values:

| Input                         | Result                           |
| ----------------------------- | -------------------------------- |
| `http://...` or `https://...` | Browser pane with that URL       |
| `file://`                     | Editor pane (no file opened)     |
| `file://path/to/file`         | Editor pane with specified file  |
| Any other string              | Terminal pane with that command  |
| `null` or `~`                 | Empty terminal pane (no command) |

```yaml
panes:
  - npm start # Terminal with command
  - https://localhost:3000 # Browser pane
  - file://src/main.ts # Editor with file open
  - file:// # Editor (no file)
  - ~ # Empty terminal (YAML null)
```

### Pane References

Use `cloneOf` and `devToolsFor` to reference other panes:

**cloneOf (Terminals):** Creates a terminal that shares the PTY session with another terminal.

```yaml
panes:
  - npm run dev # Source terminal
  - cloneOf: npm run dev # References by command string
    collapsed: true
```

**devToolsFor (Browsers):** Opens Chrome DevTools for another browser pane.

```yaml
panes:
  - https://localhost:3000
  - devToolsFor: https://localhost:3000 # References by URL
```

**Explicit IDs:** When command/URL references aren't available or unique, use explicit IDs:

```yaml
panes:
  - id: main-terminal
    type: terminal
  - cloneOf: main-terminal # References by explicit ID
```

### CWD Inheritance

Working directories cascade down: workspace → tab → pane.

```yaml
name: My Project
cwd: ~/projects/app # Workspace-level default

tabs:
  - name: Frontend
    cwd: ~/projects/app/frontend # Tab-level override
    panes:
      - npm start # Uses tab CWD
      - cwd: ./packages/ui # Pane-level override (relative to tab)
        command: npm test
```

### Active State

The first tab and first pane in each tab are active by default. Use `active: true` only when needed:

```yaml
tabs:
  - name: First Tab        # Active by default
    panes:
      - npm start          # Active by default in this tab

  - name: Second Tab
    active: true           # Override: make this the active tab
    panes:
      - npm build
      - npm test
        active: true       # Override: make this the active pane
```

## Type Relationships

The shared type system provides common definitions used across all three formats:

| Type                                                      | Location                     | Used By                  |
| --------------------------------------------------------- | ---------------------------- | ------------------------ |
| `PaneType`                                                | `@shared/types/panes`        | All formats              |
| `TerminalPane`, `BrowserPane`, `EditorPane`, `CanvasPane` | `@shared/types/panes`        | Workspace, Template base |
| `LayoutNode`, `LayoutPaneNode`, `LayoutSplitNode`         | `@features/workbench/model`  | Workspace, Renderer      |
| `SplitDirection`                                          | `@features/workbench/model`  | All formats              |
| `TabMetadata`                                             | `@shared/types/panes`        | All formats              |
| `Workspace`, `WorkspaceTab`                               | `@features/workspaces/model` | Persistence              |
| `SidebarPage`                                             | `@features/browser/model`    | Persistence              |

### Pane Type Extensions

The renderer extends shared pane types with runtime-specific fields:

```typescript
// Shared (serializable)
type TerminalPane = {
  id: string;
  type: "terminal";
  cwd?: string | null;
  command?: string | null;
  cloneOf?: string;
  cols?: number; // The PTY's size when it saved
  rows?: number;
};

// Renderer (runtime)
type TerminalPane = SharedTerminalPane & {
  sessionId: string; // PTY session reference
  title: string; // Current process name
  // Agent session metadata...
};
```

## Conversion Process

### Template → Workspace (`convertTemplateToWorkspace`)

Converts a minimal YAML template into a fully-expanded workspace:

1. **Normalize inputs** - Convert string shorthand and null values to pane objects
2. **Generate IDs** - Create unique IDs for all panes and layout nodes
3. **Infer types** - Determine pane types from properties
4. **Flatten layout** - Convert nested structure to separate panes array + layout tree
5. **Resolve references** - Map template IDs/commands/URLs to generated IDs for `cloneOf`/`devToolsFor`
6. **Apply defaults** - Set default values (`treeMode: "all"`, etc.)

```typescript
const workspace = convertTemplateToWorkspace(template, "/path/to/yaml");
```

### Workspace → Template (`convertWorkspaceToTemplate`)

Converts a workspace to a minimal, human-readable template:

1. **Scan references** - Identify panes that need IDs (referenced by others)
2. **Hoist CWD** - Extract common CWD to tab level
3. **Use string shorthand** - Convert simple panes to strings (`npm start`, `https://...`, `file://...`, `null`)
4. **Prefer command/URL refs** - Use command strings for `cloneOf`, URLs for `devToolsFor`
5. **Use `panes:` at tab level** - Prefer `panes:` over `row:` for top-level layouts
6. **Omit defaults** - Skip `active: true` for first tab/pane, omit inferable `type:`

```typescript
const template = convertWorkspaceToTemplate(workspace);
const yaml = YAML.stringify(template);
```

### Renderer → Workspace (`serializeTabs`)

Converts renderer state to workspace format for persistence:

1. **Convert pane storage** - Transform `Record<string, Pane>` to `Pane[]`
2. **Serialize each pane in its feature** - `serializeTerminalPane` (`terminal/main/serialize.ts`) captures the command a terminal is running and its PTY's `cols` and `rows`, and drops `sessionId` and `title`, which only last while it runs. A clone saves only which pane it shows. `serializeBrowserPane` (`browser/main/serialize.ts`) saves the page's back/forward history as `navigation`, up to 6 pages on each side of the one showing, with each page's scroll position and form values, and drops `webContentsId`. A page that hasn't attached since it reopened keeps the history the open workspace saved it with. A browser pane keeps its `title` to label its tab until the page loads. Other panes save as they are.

```typescript
const serializedTabs = await serializeTabs(tabs);
```

### Workspace → Renderer (pages' history)

Only main has a page's `navigation`. `getState` and every change's reply leave it out, since it can be large and only main restores it. As the renderer reopens a workspace, `stagePages` hands its pages' history to the browser and resolves to their panes' ids. Their webviews start at an address that names the pane, which main drops as the webview attaches, and the page gets its history back with `navigationHistory.restore()` (`browser/main/restore.ts`). A page without saved history loads its `url` as before.

### Workspace → Renderer (the sidebar's page)

The sidebar has one browser for the whole app, and its webview outlives the sidebar. As a workspace reopens, `openSidebarPage` (`browser/client/sidebar.ts`) loads the workspace's page in that webview, or `about:blank` for a workspace without one, and clears its back/forward history once the page is there, so pages from the last workspace aren't in it. The sidebar opens on its browser when the workspace had it open, and closes when it showed the browser and the workspace didn't. Its editor and canvas stay as they are. Before the sidebar has shown its browser there's no webview, and it makes one at the workspace's page when it first does.

## File Structure

### Source Files

```
src/features/workspaces/
├── model.ts              # Workspace, WorkspaceTab, WorkspaceState
├── main/
│   ├── service.ts        # Service methods, serializeTabs
│   ├── startup.ts        # Loads state, builds the menu
│   └── template/
│       ├── types.ts      # Template type definitions
│       ├── import.ts     # Template to workspace
│       ├── export.ts     # Workspace to template
│       └── utils.ts      # Shared conversion helpers
├── client/
│   ├── actions.ts        # Open, close and restore workspaces
│   ├── atoms.ts          # Which workspace dialog is open
│   ├── autosave.ts       # Saves the open workspace as its tabs change
│   └── queries.ts        # The workspaces query, and the mutations that change it
├── commands.ts           # Save, Rename, Duplicate and Close Workspace, with their keybindings
└── components/           # WorkspaceMenu, WorkspacePicker, WorkspaceDialogs

src/features/browser/
├── main/serialize.ts     # serializeBrowserPane, a page's back/forward history
├── main/restore.ts       # Gives a reopening page its history back
└── client/sidebar.ts     # The sidebar's page, and openSidebarPage

src/shared/types/panes.ts        # PaneType, Pane types, TabMetadata

src/features/workbench/model.ts  # Layout types, runtime pane types with extensions
```

### Service Methods

The renderer calls these as `window.conduit.workspaces.<method>()`.

| Method                | Description                                               |
| --------------------- | --------------------------------------------------------- |
| `getState`            | Get current workspace state                               |
| `saveWorkspace`       | Save the tabs and sidebar page into the open workspace    |
| `saveWorkspaceAs`     | Save the tabs under a name and make it the open workspace |
| `setCurrentWorkspace` | Make a named workspace the open one, or `null` for none   |
| `recoverLastSession`  | Start over, keeping the unnamed tabs as "Recovered …"     |
| `stagePages`          | Hand a reopening workspace's pages their history          |
| `deleteWorkspace`     | Delete a named workspace other than the open one          |
| `renameWorkspace`     | Rename existing workspace                                 |
| `importFromFile`      | Import from YAML file, numbering the name if it's taken   |
| `exportToFile`        | Export to YAML file                                       |

### Storage Locations

| File              | Location      | Content                                               |
| ----------------- | ------------- | ----------------------------------------------------- |
| `workspaces.json` | `~/.conduit/` | Named workspaces, the unnamed tabs, and which is open |
| `*.yaml`          | User-chosen   | Exported workspace templates                          |
