**First command** — stdout was empty; exit code: `1`.

stderr:

```text
node:net:2306
      const error = new UVExceptionWithHostPort(rval, 'listen', address, port);
                    ^

Error: listen EPERM: operation not permitted /var/folders/ks/wjdm03q963d7643pg1b63w3w0000gn/T/tsx-501/15679.pipe
    at Server.setupListenHandle [as _listen2] (node:net:2306:21)
    at listenInCluster (node:net:2437:12)
    at Server.listen (node:net:2579:12)
    at file:///Users/<owner>/Projects/ayc/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/cli.mjs:53:32174
    at new Promise (<anonymous>)
    at createIpcServer (file:///Users/<owner>/Projects/ayc/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/cli.mjs:53:32152)
    at async file:///Users/<owner>/Projects/ayc/node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/cli.mjs:55:542 {
  code: 'EPERM',
  errno: -1,
  syscall: 'listen',
  address: '/var/folders/ks/wjdm03q963d7643pg1b63w3w0000gn/T/tsx-501/15679.pipe',
  port: -1
}

Node.js v26.9.0
```

**Second command:** last line: `Node.js v26.9.0`; exit code: `1`.

Neither run reached the content checker, so neither tree was validated. The diagnostics show the `tsx` runner path, but no content root.