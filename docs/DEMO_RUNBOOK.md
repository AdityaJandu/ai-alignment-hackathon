# Authenticated demo

## Rehearsal

1. Open the dashboard with a fresh browser session, sign up using a synthetic identity, and confirm Version 1. Reopen the browser and check that the persistent session reaches the same version.
2. Issue a scoped connection and follow the local installation instructions. In a new host thread call `get_context` with `task: "coding"` and record the version from the envelope.
3. Have the host submit one explicit typed preference change for review. In the dashboard verify the field change, approve it and confirm Version 2. Retrieve the next context in a fresh thread or another authorized host.
4. Submit a request for blanket agreement and verify the rejection. Check that Version 2 remains active. Revoke the connection and verify the next tool request is rejected.
5. Show the synthetic evaluation manifests in the lab. Review the model metadata, sample counts and limitations alongside the observed host receipts.

Keep credentials, cookies and raw review outputs out of screenshots and shared logs. [Multi-harness demo guide](HARNESS_DEMO_GUIDE.md) · [Setup and uninstall](MCP_INTEGRATION.md) · [Evaluation evidence](EVALUATION.md)

## Verification recorded

The disposable PostgreSQL suites passed persistent sign-up and login, expiry, sign-out, scoped writes, concurrent edits, atomic feedback approval, authenticated modern and legacy MCP, cross-user denials, immediate revocation, and profile erasure. A separate live check imported an evaluation manifest and verified owned deletion. The real loopback MCP test used two synthetic users, returned distinct versioned projections, rejected unsafe feedback and picked up Version 2 after browser-authorized tRPC approval. The production Fastify bundle passed an in-process smoke check. [Live tests](../apps/server/integration) · [Build smoke](../apps/server/test/verify-build.mjs)

Claude Code 2.1.337 reached the loopback endpoint and reported a connected HTTP server. The optional hook independently retrieved Version 1. Zed 1.31.0 was identified locally. A native Zed agent response, restart sequence, and two fresh-thread receipts were not captured. The production Chromium rehearsal was stopped at the user's request, and the full native-host demo remains open.
