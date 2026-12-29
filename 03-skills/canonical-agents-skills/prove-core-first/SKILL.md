---
name: prove-core-first
description: >-
  Hour-0 feasibility and vertical-spike protocol for any non-trivial new or major
  feature (AI models, external APIs, payments, mobile flows, queues, infra, media).
  Skip for small bugfixes, refactors, CSS/copy tweaks, or routine CRUD. Activate
  BEFORE designing or writing UI, backend catalogs, admin controls, or multi-repo
  plumbing so broken assumptions surface in minutes instead of days.
---

# Prove the Core First (Hour-0 Protocol)

Skip on small fixes, refactors, CSS/copy tweaks, or routine CRUD. For any non-trivial
new or major feature, run this before writing UI, admin panels, catalogs, or wrappers.

## 1. Check Hard Constraints Up Front (Read-Only)
- **Hardware & limits:** live GPU/VRAM, container RAM limits, host swap, CPU, disk, and impact on existing prod workloads.
- **Dependencies & licenses:** confirm packages, binaries, weights, SDKs, or APIs exist, run on target hardware, and meet license/privacy rules (no unapproved GPLv3 runtime deps or unauthorized third-party data egress).
- **Live capability parity:** confirm what the live backend/engine actually exposes today.

## 2. Run One Minimal Real-World Spike (Zero UI)
- Execute the riskiest real path with **realistic worst-case input** (never a toy stub).
- Measure real wall-clock time, memory/VRAM peak, cold-start vs warm behavior, timeout margins across every service layer, and cost.
- Inspect the **actual end-user artifact** (open images/video frames via `read_file`, probe/listen to real audio, run the real API/payment/webhook/mobile flow). Never accept HTTP 200, byte counts, or numeric proxies (`ImageStat`, `diff > 0`).

## 3. Go / No-Go Report Before Building Product Layers
- Show the raw output and timings to the user, separating **VERIFIED** from **NOT YET VERIFIED**.
- If the core fails, is unusable, is too slow, or hurts existing prod features, **STOP immediately** and present concrete options.
- Never hide a broken/missing core behind browser stubs (`window.speechSynthesis`, `window.prompt/alert/confirm`), silent fallbacks, or unbacked UI controls.

## 4. Build Product Layers Only After Approval
- Lock key invariants into automated tests (e.g. token limits, cross-service timeout alignment, capability-flag honesty).
- Re-verify the real end-user flow end-to-end before pushing or enabling feature flags.
