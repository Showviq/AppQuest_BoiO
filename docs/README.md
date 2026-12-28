# Docs

Start with the [product brief](00-product-brief.md), then the [decision log](01-decisions.md) (newest first).
What is real, demo or missing right now: [Project status](../PROJECT_STATUS.md).

| I want to know | Read |
|---|---|
| **Product** | |
| What Boi-O is and for whom | [00 Product brief](00-product-brief.md) |
| Why something is the way it is | [01 Decisions](01-decisions.md) |
| What is built | [02 Features](02-features.md) |
| How it earns | [03 Business model](03-business-model.md) |
| What comes when | [05 Roadmap](05-roadmap.md) |
| **Screens** | |
| Colours, type, components | [06 Design system](06-design-system.md) |
| Where each page lives, what Home shows | [10 Information architecture](10-information-architecture.md) |
| **How it works** | |
| Phone sign-up, billing and SMS | [04 Applink integration](04-applink-integration.md) |
| The app database | [08 Data architecture](08-data-architecture.md) · [db/README](../db/README.md) |
| Why it stays fast, in plain words | [15 How Boi-O stays fast](15-scaling.md) |
| What the catalog permanently keeps, and how to correct and undo | [16 Catalog core](16-catalog-core.md) |
| What a tap on a book does | [14 Reading model](14-reading-model.md) |
| Limits and spam | [09 Trust and safety](09-trust-and-safety.md) |
| **The book catalog** | |
| What comes next, and where it stands | [WORKPLAN](../catalog/WORKPLAN.md) |
| How to add or check books | [CATALOGING](../catalog/CATALOGING.md), then [RULES](../catalog/RULES.md) |
| Commands and tables | [catalog/README](../catalog/README.md) |
| Where facts come from and how they are cleaned | [12 Clean sources](12-clean-sources.md) · [13 Reference registry](13-reference-registry.md) |
| The plans behind it (2026-12) | [07 Catalog plan](07-catalog-plan.md) · [11 Quality plan](11-catalog-quality-plan.md) |
| **Running it** | |
| Server and catalog releases | [Deploying](deploy-catalog.md) |

`archive/` holds papers that were right on their day and are no longer updated.

## Keeping them true
- One fact, one place: link to it, don't copy it. Numbers that change live in code or in a check.
- The file names stay as they are: code and applied migrations refer to them.
- A changed decision gets a new row in the log; the old one is marked, not rewritten.
