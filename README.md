# braveMCP

Connect MCP clients to your active Brave Browser session over the Chrome DevTools Protocol (CDP), keeping your existing tabs, cookies, and logged-in sessions intact.

This package wraps [`chrome-devtools-mcp`](https://www.npmjs.com/package/chrome-devtools-mcp) and adds a small CLI for launching Brave with remote debugging enabled and checking CDP connectivity.

## Requirements

- Node.js 20+
- Brave Browser

## Install

```bash
git clone https://github.com/sujithx13/braveMCP.git
cd braveMCP
npm install
```

## 1. Start Brave with remote debugging

Close any running Brave instances first, then launch Brave with `--remote-debugging-port=9222`:

```bash
npm run launch
```

Or run the command directly for your OS:

**Linux**
```bash
brave-browser --remote-debugging-port=9222 --user-data-dir="$HOME/.config/BraveSoftware/Brave-Browser" --restore-last-session &
```

**macOS**
```bash
"/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" --remote-debugging-port=9222 --user-data-dir="$HOME/Library/Application Support/BraveSoftware/Brave-Browser" --restore-last-session &
```

**Windows (PowerShell)**
```powershell
& "$env:PROGRAMFILES\BraveSoftware\Brave-Browser\Application\brave.exe" --remote-debugging-port=9222 --user-data-dir="$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\User Data" --restore-last-session
```

Verify that CDP is reachable and see your open tabs:

```bash
npm run status
```

## 2. Register in your MCP client

Add `brave-browser` to your MCP configuration (for example `~/.gemini/config/mcp_config.json`, Claude Desktop, or Cursor):

```json
{
  "mcpServers": {
    "brave-browser": {
      "command": "node",
      "args": ["/absolute/path/to/braveMCP/bin/brave-mcp.mjs"],
      "disabled": false
    }
  }
}
```

Or without cloning, using `npx` directly:

```json
{
  "mcpServers": {
    "brave-browser": {
      "command": "npx",
      "args": [
        "-y",
        "chrome-devtools-mcp@latest",
        "--browser-url=http://127.0.0.1:9222"
      ],
      "disabled": false
    }
  }
}
```

## CLI Reference

```text
brave-mcp                    Start the MCP stdio server (default: http://127.0.0.1:9222)
brave-mcp status [--json]    Check CDP health and list open tabs
brave-mcp doctor             Verify Node.js, Brave binary, and CDP reachability
brave-mcp launch             Launch Brave with --remote-debugging-port=9222
```

Environment variable: `BRAVE_CDP_URL` overrides the default `http://127.0.0.1:9222`.

## Background Automation (No Focus Stealing)

When `brave-browser` is attached to your active Brave window, UI input tools (`click`, `type_text`, `press_key`, and `select_page` with `bringToFront: true`) can switch tabs or steal window focus.

To run commands or read state in a background tab without interrupting your active window:

- Do not pass `bringToFront: true` to `select_page`.
- Use `evaluate_script` against the target `pageId` to read DOM state and dispatch events (for example, `ClipboardEvent('paste')` + `KeyboardEvent('keydown')` on `.xterm-helper-textarea` for web terminals) directly inside that tab's JS context.

## License

MIT
