# @superheld/summae-mcp

Lets an AI assistant **read** books kept with [summae](https://github.com/Superheld/summae): balances,
journal, open items, statements, VAT returns. An [MCP](https://modelcontextprotocol.io) server over stdio.

```bash
npm install -g @superheld/summae-mcp
summae-mcp --dir ./accounting        # the directory with summae.json, as created by `summae init`
```

In the configuration of an MCP client:

```json
{ "mcpServers": { "books": { "command": "npx", "args": ["-y", "@superheld/summae-mcp", "--dir", "/path/to/accounting"] } } }
```

**It cannot write.** There is no tool that does, and the database is opened so that SQLite refuses it.
You can keep posting with the CLI or your application meanwhile; every answer reads the books afresh.

**What it reads goes to the provider of the model**, including the names and texts in the books. Whether
that is allowed for these books is for you to decide.

Eleven common reports are tools of their own. The others are reached through `otherReport`, and
`describeReport` explains their parameters. Exports for auditors and tax advisers are not offered: they
are files, and `summae report` writes them. `journal` and `auditLog` come in pages of 100 unless `limit`
says otherwise, and an answer of more than 200,000 characters is refused with a hint to ask for less.

Full documentation: **[handbook](https://github.com/Superheld/summae/blob/main/docs/handbuch/README.md)**.
