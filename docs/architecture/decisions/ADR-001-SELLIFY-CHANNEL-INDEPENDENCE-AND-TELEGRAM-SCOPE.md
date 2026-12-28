# ADR-001: Sellify Channel Independence and Telegram Scope

- **Status:** Accepted
- **Decision ID:** SELLIFY-CHANNEL-001
- **Decision date:** 2026-12-28
- **Applies to:** Sellify product strategy, architecture, engineering plans, AI-agent tasks, reviews, and Releases 1 and 2
- **Authority:** Governing product/architecture decision. This record supersedes older planning documents wherever they imply that Telegram is a required, primary, or foundational Sellify channel.

## Context

Earlier Sellify planning documents discussed Telegram Bot, Telegram Mini App/WebApp, browser/PWA, POS, and other channels together. That historical inclusion has repeatedly caused channel-specific assumptions and implementation discussions to distract from Sellify's product objective.

The product objective is to build and maintain Sellify itself: a coherent, independently accessible commerce experience backed by Sellify's governed capabilities and canonical commercial authorities. A distribution or communication platform must not become the product's architectural foundation or constrain its release priorities.

Three distinct concepts must not be conflated:

1. **Sellify Web App:** the product experience that Sellify builds, owns, maintains, and improves.
2. **Telegram Mini App / WebApp:** a possible future access surface that may open or host the same Sellify web experience, preferably through a shareable/deep link. It is not a separate Sellify application or business backend.
3. **Telegram Bot / messaging:** an optional communication interface for conversations, text, notifications, sharing, and other messaging interactions. It is not the definition of Sellify and is not a prerequisite for the Mini App concept or for Sellify itself.

## Decision

### 1. Release 1 and Release 2 exclusion

Telegram is **out of scope as a required or planned implementation channel for Sellify Releases 1 and 2**.

This excludes:
- Building, expanding, or maintaining a Telegram Bot as a required Sellify interface.
- Telegram-specific onboarding, workspace, seller, buyer, Marketplace, order, payment, inventory, fulfillment, or administration journeys as release requirements.
- Telegram identity, Telegram user IDs, Bot APIs, bot availability, or Telegram account linkage as prerequisites for Sellify identity, business authority, authorization, or commercial records.
- Telegram-specific architecture, dependencies, adapters, testing, release gates, delivery milestones, or operational support being added to Releases 1 or 2 without a new explicit decision.
- Repeatedly proposing Telegram work merely because historical code, documentation, or plans mention it.

### 2. Primary product and channel direction

Sellify's independently maintained **web application is the primary product experience**. Browser access and a shareable URL are foundational. Installable PWA behavior may be used where it materially improves the web experience and is justified by the release goals.

The product must remain usable without Telegram. No Sellify capability, participant journey, identity flow, or commercial operation may depend on Telegram being available.

### 3. Future Mini App interpretation

After Release 2, Telegram Mini App/WebApp may be considered as an optional distribution/access surface. If approved, it should open or host the existing Sellify web experience using shareable/deep links and the same backend contracts, identity and authorization model, domain authorities, and commercial records.

It must not create:
- A second Sellify frontend that duplicates the maintained web application;
- A Telegram-specific business or transaction authority;
- A Telegram-specific identity or authorization system;
- A separate implementation of Marketplace, Commerce, Payment, Inventory, Booking, Fulfillment, or Logistics.

Any platform-specific integration must remain a replaceable adapter and must not make Sellify dependent on Telegram.

### 4. Future messaging interpretation

Telegram messaging may be evaluated independently as an optional communication/distribution channel for conversations, text, notifications, sharing, or contextual information. This is not a Release 1 or Release 2 commitment. It must be justified by measurable participant or commercial value and must not create parallel business state or authority.

### 5. Existing implementation and historical documents

This decision does not direct blind deletion of existing Telegram-related code or data. Existing functionality may be retained temporarily where removing it would cause a real regression or unnecessary cost. It must not be expanded or treated as a future requirement by default. Any retirement must be based on dependency and user-impact evidence.

Older plans and handoffs that list Telegram as an existing/target channel remain historical evidence. Their inclusion does not override this accepted decision. Update or annotate them only when they are actively reused for release planning or agent execution; do not launch a documentation-cleanup project solely for this decision.

## Mandatory instructions for all agents and contributors

1. Read and obey this ADR before proposing or changing channel, frontend, identity, onboarding, Marketplace, or release architecture.
2. Do not re-open, debate, or re-propose Telegram Bot or Mini App implementation for Releases 1 or 2. Treat it as a settled scope exclusion, not an unresolved option.
3. Do not infer authorization from legacy Telegram code, historical documentation, tests, or previous implementation.
4. Do not introduce Telegram IDs, Bot API contracts, Telegram SDK dependencies, or Telegram-specific business assumptions into canonical Sellify contracts.
5. If a task contains Telegram scope, remove that scope from the proposed Release 1/2 work and continue with the channel-independent Sellify outcome. If the task cannot proceed without it, mark the task blocked and cite this ADR rather than silently expanding scope.
6. Reconsideration is permitted only when the product owner explicitly asks to reopen this decision or accepts a concrete decision proposal supported by material participant/commercial evidence. An agent's preference, a historical document, implementation convenience, or a speculative opportunity is not sufficient.
7. Any approved future exception must be recorded as a new, explicit superseding decision. Do not silently amend or bypass this ADR.

## Consequences

- Release capacity remains focused on Sellify's own web experience, commercial outcomes, participant journeys, and canonical capabilities.
- Sellify retains the option to distribute through Telegram or other channels later without depending on them.
- The web application remains the maintained product; a future Mini App is an access surface, not a competing application.
- Historical Telegram work is neither automatically deleted nor automatically prioritized.

## Decision summary

**Build Sellify first. Web-first and shareable-link capable. Telegram Bot and Telegram Mini App are excluded from Release 1 and Release 2. A future Mini App may only be an optional access surface to the same Sellify web experience; messaging is a separate optional channel. No agent may reopen this scope absent explicit product-owner direction and a superseding decision.**
