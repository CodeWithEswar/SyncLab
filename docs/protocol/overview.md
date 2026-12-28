# SyncLab Protocol Overview (`sync/v1`)

`@synclab/protocol` defines the framework-independent wire contract shared between browser clients, Fastify API, future SDKs, and CLIs.

## Message Catalog

| Message Type                                    | Purpose                                   | Implemented Status (Phase 08)              |
| :---------------------------------------------- | :---------------------------------------- | :----------------------------------------- |
| `handshake.request` / `handshake.response`      | Version & capability negotiation          | Live on `/v1/protocol/handshake`           |
| `operation.envelope` (create / update / delete) | Single mutation envelope                  | Live validation on `/v1/protocol/validate` |
| `sync.push.request` / `sync.push.response`      | Bounded batch of operations + per-op acks | Validation contract only (exec Phase 11)   |
| `sync.pull.request` / `sync.pull.response`      | Cursor-scoped incremental changes         | Validation contract only (exec Phase 12)   |
| `sync.checkpoint.ack`                           | Durably applied client cursor ack         | Validation contract only (exec Phase 12)   |
| `sync.resync.required`                          | Full-resync directive                     | Contract only                              |

## Safety Limits (`DEFAULT_PROTOCOL_LIMITS`)

| Limit                 |                   Default |
| :-------------------- | ------------------------: |
| `maxBatchOperations`  |                     `100` |
| `maxRequestBytes`     | `1,048,576` (1 MiB UTF-8) |
| `maxOperationBytes`   |   `65,536` (64 KiB UTF-8) |
| `maxPayloadDepth`     |                      `20` |
| `maxObjectProperties` |                     `256` |
| `maxArrayLength`      |                   `1,000` |
| `maxStringLength`     |                  `16,384` |
| `maxPullPageSize`     |                     `500` |

## Versioning & Compatibility

- Only `protocolVersion: 1` is active and advertised.
- Unknown versions fail with `PROTOCOL_VERSION_UNSUPPORTED`.
- Update semantics in `v1` are **full replacement** with explicit non-null `baseRevision`.
