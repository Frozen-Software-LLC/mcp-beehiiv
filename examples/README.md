# Example MCP configs

Copy one of these into your client config and replace:

- `/absolute/path/to/mcp-beehiiv/dist/index.js`
- `your-beehiiv-api-key`
- `pub_your-publication-id`

| File                        | Use                                                          |
| --------------------------- | ------------------------------------------------------------ |
| `cursor.mcp.json`           | Cursor — **full read/write** (default for posting schedules) |
| `claude-desktop.json`       | Claude Desktop — full read/write                             |
| `cursor.read-only.mcp.json` | Safer read-only + filtered tools                             |

Build first:

```bash
npm install
npm run build
```
