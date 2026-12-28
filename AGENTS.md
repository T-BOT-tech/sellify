# Sellify Agent Governing Instructions

These instructions apply to all AI agents, coding agents, contributors, reviews, plans, and implementation tasks operating in this repository.

## Mandatory decision and continuity lookup

Before proposing or changing product scope, channel strategy, frontend architecture, identity, onboarding, Marketplace, domain boundaries, capabilities, or release plans:

1. Read [Sellify Architecture Continuity and Agent Handoff](docs/SELLIFY_ARCHITECTURE_CONTINUITY.md). It records the current strategic direction and completed architecture exploration.
2. Read the applicable accepted decision records under `docs/architecture/decisions/`.
3. Consult [the documentation index](docs/README.md) and refresh the existing Implementation Register against live GitHub before relying on its dated operational status.

The continuity handoff is strategic context, not implementation certification, and does not override the latest explicit product-owner direction or accepted ADRs. Do not reopen its settled subjects without new evidence or explicit product-owner direction. Do not create parallel registers or handoffs.

## Binding channel decision

Read and obey [ADR-001: Sellify Channel Independence and Telegram Scope](docs/architecture/decisions/ADR-001-SELLIFY-CHANNEL-INDEPENDENCE-AND-TELEGRAM-SCOPE.md).

Its Release 1 and Release 2 Telegram exclusion and future Mini App/messaging separation are binding. Do not re-open, debate, or re-propose Telegram Bot or Mini App implementation for those releases. Historical plans, existing code, tests, and previous discussions do not override the ADR.

If a task includes Telegram scope, remove that scope and continue with the channel-independent Sellify outcome. If it cannot proceed without Telegram, mark it blocked and cite ADR-001. Only explicit product-owner direction followed by a recorded superseding decision can change this rule.

## General evidence discipline

- Repository implementation and historical documents are evidence, not automatic product authority.
- Do not turn speculative possibilities into release requirements.
- Preserve canonical domain ownership and avoid duplicate business authorities.
- Do not claim implementation, test, release, or production readiness without corresponding evidence.
- Keep conceptual decisions, source observations, implemented behavior, executed tests, released capability and real business validation distinct.
- The next recommended architecture activity is a current-source, end-to-end pilot readiness assessment; it is not authorization to change code.
