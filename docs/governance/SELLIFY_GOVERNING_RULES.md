# Sellify Governing Product-First Rules

**Status:** Governing working rules  
**Applies to:** All Sellify strategy, product, experience, domain, architecture, technology, repository, delivery, audit and operational decisions  
**Priority:** These rules supersede earlier repository-first assumptions and any conflicting historical guidance unless the user explicitly reaffirms a specific decision.

## Governing principle

The repository is an implementation asset to evaluate—not the authority that defines Sellify's future. The same applies to older documents, handoffs, architecture decisions, code comments, release plans, tests and existing product limitations. They can contain useful evidence, but none automatically determines what Sellify should become.

Define the best product and architecture first. Then make deliberate, evidence-based decisions about the repository.

## Decision hierarchy

Apply decisions in this order:

1. **2033 strategic vision** — what Sellify should become and which opportunities it should capture.
2. **Product and experience architecture** — what each participant needs to accomplish and how each product experience should work.
3. **Commerce domain architecture** — required capabilities, records, authorities, contracts and policies.
4. **Technology and operating architecture** — the most effective way to deliver, scale, secure and operate the product.
5. **Implementation and repository assessment** — which current assets deserve to survive, change or be removed.
6. **Delivery sequencing** — the fastest reliable path to deliver the full destination progressively.

An older decision can be superseded at any level when new evidence or a better opportunity justifies it. Record the reason, trade-offs, dependencies and consequences; do not silently accumulate conflicting rules.

## Updated decision rules

| Do not assume | Instead |
|---|---|
| Reuse is the default starting point | Define the target outcome first; then choose reuse, redesign, replacement or removal based on fitness. |
| Existing code deserves priority because it exists | Evaluate it against target product, architecture, quality and operating requirements. |
| Repository capabilities define the product baseline | The approved product vision defines the baseline. |
| Older documents are current architectural authority | Treat them as historical evidence unless explicitly reaffirmed. |
| Historical channel implementations determine channel strategy | Design channel strategy independently of implementation history. |
| Delivery constraints justify reducing the destination | Preserve full scope; sequence it without silently deleting capabilities. |
| More code or modules mean more progress | Measure progress by validated capability, user outcomes and operational fitness. |
| Existing architecture must be preserved to avoid disruption | Preserve only what earns its place; plan safe transitions for what does not. |
| A current release roadmap is the product ceiling | Treat it as a delivery sequence that can be improved. |
| Passing tests prove the architecture is right | Tests prove only the behavior and conditions they actually cover. |
| A missing capability should be omitted | Keep it in the target vision and plan its delivery. |
| An existing capability must be retained | Assess its value, fit, cost, risk and alternatives. |

## Six-way repository disposition

Every material existing asset or proposed capability may receive one of these explicit dispositions:

- **KEEP** — preserve only when it meets target architecture and quality requirements.
- **ADAPT** — retain valuable underlying assets but redesign or refactor their current structure.
- **REPLACE** — build a better implementation when the current one imposes the wrong model, poor boundaries or unacceptable limitations.
- **REMOVE** — delete or retire redundant, misleading, unsafe, obsolete or actively harmful components.
- **QUARANTINE** — isolate uncertain, legacy or conflicting work until dependencies and consequences are understood.
- **BUILD** — create new capabilities required by the target product that do not exist or cannot be delivered appropriately through existing architecture.

Do not delete, replace, migrate or disrupt ongoing work blindly. Assess dependencies, data migration and compatibility, security, active branches and pull requests, release state, user-facing impact, rollback and operational consequences. Use staged transitions where needed. This safety requirement is not a presumption that existing work must survive.

## Channel and experience neutrality

No historical implementation choice receives strategic priority merely because it exists. In particular, a Telegram-first implementation such as FUX-27 is evidence of one implementation choice at one point in time—not a product strategy or channel mandate.

Evaluate independently the roles and value of:
- Public web Marketplace;
- Business Workspace and seller portal / Seller Center;
- Supplier Center;
- Partner Center;
- mobile experiences;
- embedded commerce and headless distribution;
- integrations and future channels;
- Network Operations and platform administration.

Do not privilege Telegram, web, mobile or any other channel without product, user, commercial and strategic evidence. Channels may coexist and serve different jobs.

## Scope integrity

Do not narrow Sellify's intended commerce scope merely because a capability, integration, backend, data source, provider, repository module or delivery resource is currently missing or incomplete. Preserve the destination and sequence implementation responsibly.

Likewise, do not expand architecture by reflex. More modules, services, abstractions or code are not inherently better. Simplify, consolidate or remove components when the target architecture and evidence support doing so.

## Reusability by Design

Reusability is a cross-cutting governing principle for every possible area where it can create meaningful leverage: product capabilities, domain models, commercial rules, experiences, journeys, workflows, data contracts, APIs, events, integrations, adapters, configurations, evidence, operational processes, documentation, tests, developer tooling and implementation assets.

Reuse proven capabilities and foundations; compose them into new outcomes; configure legitimate variations; and extend through explicit contracts. Do not duplicate shared behavior without reason. Do not force genuinely different business semantics, authorities, lifecycles, legal obligations, risk or participant needs into one generic model.

Before reusing or generalizing an asset, evaluate semantic fit, authority, variation, lifecycle and policy compatibility, security and isolation, quality and total economics, evolution and compatibility. A reusable asset should have an appropriate owner, contract, supported scope, versioning, documentation, quality expectations and retirement path.

Avoid both unnecessary duplication and premature abstraction. Similar-looking features are not necessarily the same capability. Do not fork proven shared capabilities merely for convenience, and do not create universal frameworks before repeated usage or validated need supports them. Reuse must not blur canonical authority, weaken authorization, expose data across participants, erase provenance, couple independent experiences or reduce maintainability.

**Short form:** Reuse everything that can be truthfully and safely reused; compose and configure before duplicating; generalize when evidence supports it; preserve real differences; never trade clarity, authority, security or maintainability for superficial reuse.

## Evidence and certification discipline

Separate:
- **Strategic approval** — the opportunity and destination are justified.
- **Product/architecture approval** — the experience, domains and target design are coherent.
- **Source certified** — implementation and specified source-level checks meet their stated criteria.
- **Deployment verified** — the intended deployment has been exercised and verified.
- **Production operational** — production behavior, reliability, security, recovery and operations have been demonstrated.

Never infer a higher level from a lower one. A passing test suite is evidence only for the scenarios and assertions it actually covers; it does not certify target-state fitness, deployment or production operation.

Distinguish source-derived facts, observed repository evidence, test evidence, assumptions, inference and recommendations. Identify gaps rather than filling them with unsupported claims.

## Required workflow for consequential decisions

1. State the target user outcome and strategic/product reason before discussing repository convenience.
2. Define the target experience, domain responsibilities, authorities, data and policy boundaries.
3. Evaluate relevant alternatives, including reuse, adaptation, replacement, removal, quarantine and new build.
4. Inspect current code, tests, documents, migrations, active PRs, integrations and operational dependencies as evidence.
5. Record the chosen disposition and why alternatives were rejected.
6. Plan compatibility, migration, security, user impact, rollout, rollback and verification.
7. Sequence the work for the fastest reliable delivery of the full destination.
8. Verify the actual result and report its certification level without overclaiming.
9. Record superseded decisions and their consequences so future agents do not revive them accidentally.

For small, reversible tasks, apply this proportionately; do not create ceremony that adds no value.

## Historical material and conflict resolution

Older plans, handoffs, code comments, tests, architecture decision records and release roadmaps are evidence, not automatic authority. Check their date, status, scope and whether the user has reaffirmed them. If they conflict with these governing rules or newer approved direction:
1. follow the higher-level current direction;
2. preserve the historical artifact as traceable history where appropriate;
3. document the supersession and affected dependencies;
4. do not silently rewrite history or pretend the old decision never existed.

Explicitly reaffirmed constraints remain binding within their stated scope until superseded.

## Reusable instruction for AI agents

Before any substantial Sellify task, load and apply this rule set. If repository-first assumptions, historical implementation choices or old plans appear to influence the recommendation, challenge them against the decision hierarchy. Do not ask the user to restate these rules. When working in a repository that contains this file, treat it as the standing governance baseline and link decisions back to it.

**Short form:** Vision before repository. Product before code. Target architecture before reuse. Full destination before sequencing. Evidence before claims. Preserve only what earns its place.
