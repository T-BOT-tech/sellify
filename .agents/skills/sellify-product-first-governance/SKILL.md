---
name: sellify-product-first-governance
description: Apply Sellify's governing product-first decision hierarchy to strategy, product experiences, commerce domains, architecture, repository audits, implementation choices, migrations, and delivery sequencing. Use for every substantial Sellify task; especially when historical documents, existing code, tests, channel implementations, or delivery constraints might bias the decision.
---

# Sellify Product-First Governance

## Mandatory first step

Read and follow the repository's canonical rules at `docs/governance/SELLIFY_GOVERNING_RULES.md`. If that file is unavailable in another context, the complete governing rules are reproduced below in this skill. Do not ask the user to repeat them.

## Core principle

The repository is an implementation asset to evaluate—not the authority that defines Sellify's future. Older documents, handoffs, architecture decisions, code comments, release plans, tests and current limitations are evidence, not automatic authority.

Define the best product and architecture first. Then decide deliberately what to KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE or BUILD.

## Decision hierarchy

1. 2033 strategic vision — destination and opportunities.
2. Product and experience architecture — participant needs, jobs and channel experiences.
3. Commerce domain architecture — capabilities, records, authorities, contracts and policies.
4. Technology and operating architecture — delivery, scale, security and operations.
5. Implementation and repository assessment — disposition of existing assets.
6. Delivery sequencing — fastest reliable progressive route to the full destination.

A newer, better-supported decision can supersede an older one at any level. Record rationale, trade-offs, dependencies and consequences.

## Six dispositions

- **KEEP:** meets target architecture and quality requirements.
- **ADAPT:** valuable asset, insufficient current structure; redesign/refactor.
- **REPLACE:** wrong model, poor boundaries or unacceptable limitations; build a better implementation.
- **REMOVE:** redundant, misleading, unsafe, obsolete or harmful.
- **QUARANTINE:** uncertain, legacy or conflicting work isolated pending dependency and consequence analysis.
- **BUILD:** required target capability absent or not appropriately deliverable through current assets.

Never disrupt ongoing work blindly. Assess dependencies, migrations, security, active PRs/branches, releases, user impact, rollback and operational consequences. This is a safe-transition rule, not a presumption that current work must survive.

## Non-negotiable reasoning rules

- Existing code gets no priority merely because it exists.
- Reuse is not inherently better than redesign, replacement or removal.
- More modules or code are not inherently better than simplification.
- Existing capabilities are not automatically worth preserving.
- Missing capabilities are not grounds to remove them from the vision.
- Tests establish only the behavior and conditions they cover; passing tests do not prove architectural fitness.
- Older documents are historical evidence unless explicitly reaffirmed.
- Existing channel implementations do not define channel strategy.
- Delivery sequencing must not silently reduce the intended destination.
- Measure progress by validated capability and user outcomes, not code volume.

## Channel neutrality

A Telegram-first implementation such as FUX-27 is one historical implementation choice, not product strategy. Do not let it outrank public web Marketplace, Business Workspace/seller portal, mobile experiences, Supplier Center, Partner Center, embedded/headless commerce, integrations or future channels without evidence. Evaluate each experience and channel according to participant needs, commercial value and strategic fit.

## Scope and architecture discipline

Preserve the full intended commerce destination even when capabilities, providers, integrations, data or infrastructure are currently missing. Sequence delivery responsibly; do not narrow the vision to fit the repository.

Do not add architecture reflexively. Consolidate, simplify or remove when target-state reasoning supports it. Avoid both repository-first underbuilding and module-count-driven overengineering.

## Reusability by design

Apply reusability across every area where it can create meaningful leverage: capabilities, domain models, commercial rules, experiences, journeys, workflows, data contracts, APIs, events, integrations, adapters, configurations, evidence, operations, documentation, tests, developer tooling and implementation assets.

Prefer reuse of proven foundations, composition of capabilities, configuration of legitimate variations and explicit extension contracts over unnecessary duplication. But do not force different business meanings, authorities, lifecycles, legal obligations, risk or participant needs into one generic model.

Evaluate semantic fit, authority, variation, lifecycle/policy compatibility, security/isolation, total quality and economics, evolution/compatibility and fallback. Reusable assets need appropriate ownership, contracts, scope, versioning, documentation, quality expectations and retirement paths.

Avoid both duplication and premature abstraction. Do not fork proven shared capabilities for convenience; do not create universal frameworks just because two features look similar. Reuse must not blur canonical authority, weaken authorization, expose data across participants, erase provenance, couple independent experiences or reduce maintainability.

**Short form:** Reuse everything that can be truthfully and safely reused; compose and configure before duplicating; generalize when evidence supports it; preserve real differences; never trade clarity, authority, security or maintainability for superficial reuse.

## Evidence and certification

Separate source facts, repository observations, test evidence, assumptions, inference and recommendations. Do not overclaim.

Keep these states distinct:
- Strategic approval.
- Product/architecture approval.
- SOURCE CERTIFIED.
- DEPLOYMENT VERIFIED.
- PRODUCTION OPERATIONAL.

No state automatically implies the next. CI success is not deployment or production proof.

## Required workflow

For consequential work:
1. State the user outcome and strategic/product reason.
2. Define target experience, domain boundaries, authorities, data and policies.
3. Consider reuse, adaptation, replacement, removal, quarantine and new build.
4. Inspect code, tests, documents, migrations, active PRs, integrations and operations as evidence.
5. Record disposition and why alternatives were rejected.
6. Plan migration, compatibility, security, rollout, rollback and user impact.
7. Sequence for the fastest reliable path to the full destination.
8. Verify results and report certification level accurately.
9. Record superseded decisions and consequences.

Scale the process to the risk and reversibility of the task; avoid unnecessary ceremony.

## Conflict handling

When old plans, handoffs, comments, tests or architecture records conflict with current approved direction, follow the higher-level current direction, preserve historical traceability where useful, document supersession and affected dependencies, and do not silently rewrite history. Explicitly reaffirmed constraints remain binding within their stated scope until superseded.

## Output expectations

When useful, state:
- target outcome;
- target-state decision;
- repository disposition(s);
- evidence and uncertainties;
- migration/dependency/safety implications;
- delivery sequence;
- verification and certification status.

Do not present repository convenience as strategic justification. Do not ask the user to restate this governance baseline.
