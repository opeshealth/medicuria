# Zstandard offline bundle format

SEDM's requested `.tar.zst` format uses a pinned, pure-Go Zstandard encoder. `.tar.gz` remains supported for existing packages. The writer selects the explicit suffix and the reader checks frame magic bytes. Unsupported formats fail before archive processing.

The codec pins `github.com/klauspost/compress` to stable `v1.20.5`. The upstream release was checked on 28 November 2026. The implementation uses one encoder worker, content checksums, the default compression level and an 8 MiB window. Identical bytes and options are reproducible within this exact library version. Encoder upgrades require new artifact checksums and signatures. [Official release](https://github.com/klauspost/compress/releases/tag/v1.20.5)

The decoder uses one worker, an 8 MiB maximum frame window and a 64 MiB decoded-memory policy. These controls bound Zstandard frame allocation. Archive entry counts, decompressed payload size, safe paths and artifact authenticity remain enforced by SEDM's import layer. Large hardware claims in a frame header are rejected before the advertised allocation. [Supplier decoder options](https://pkg.go.dev/github.com/klauspost/compress/zstd@v1.20.5)

Import must consume the decompression frame through its footer before publishing the verified directory. Closing a partially read decoder releases resources but does not validate unread checksums. The archive layer must bound and reject unexpected trailing decoded data.

The signed manifest remains inside the compressed tar archive. Compression does not establish trust. The existing import prelude verifies the independently trusted manifest signature before extracting artifact payloads, then checks artifact byte hashes and declared modes. A codec unit test or signed synthetic package does not prove a complete offline hospital installation.

Tests cover deterministic round trips for both formats, empty frames, unsupported extensions, unknown and truncated headers, damaged checksums, truncated streams, excessive frame windows and memory claims, and output write failures. Final bundle integration and supplier dependency checks are recorded with the root implementation evidence.

Eight codec and signed-bundle test functions passed on Windows with Go 1.27.4. The signed integration test builds an actual `.tar.zst` archive with an isolated synthetic Ed25519 signer, verifies its Zstandard magic bytes, imports through the production bundle code and compares restored artifact bytes. The exact executed command was `go test ./internal/sedm -run '^Test(BundleCodec|SignedZstandard)' -count=1 -v`, exit `0`.

The downloaded module was verified by Go's module mechanism against `h1:rJj5VjH4xQxbnLphg6eqUcDxRFCw1jpMdDY9qXlrwSs=`. Its `go.mod` checksum is `h1:LUdAzn7YLVvxLpc7y3V1m40wESHTgc1422pwwBSKYuI=`. The upstream tag resolves to commit `25ef2419b213082aab10f81dc5a41d4f152c2532`. These dependency and synthetic-codec checks leave production signing custody and complete offline installation acceptance pending.
