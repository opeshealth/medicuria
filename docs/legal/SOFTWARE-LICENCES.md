# Software licences

For the owner. Written on 24 December 2026.

**A lawyer must review this page and [LICENSE](../../LICENSE) before any contract relies on them.** Neither is legal advice.

## Who made Medicuria

Medicuria is developed by Opes Health Systems ([opeshealthsystems.com](https://opeshealthsystems.com)).

Jude Nshome, CEO and lead developer, Opes Health Systems

The company is named as the owner in [LICENSE](../../LICENSE), [NOTICE](../../NOTICE) and the credit line of the source files. The person is named in [NOTICE](../../NOTICE), [AUTHORS](../../AUTHORS) and here.

## What the licence says

- All rights belong to Opes Health Systems.
- The repository can be read by anyone. Reading is all that is allowed, apart from what the site hosting it grants by its own terms.
- Using, installing, copying, changing, hosting or passing on Medicuria needs a signed agreement.
- Whoever has a signed agreement has exactly the rights written in it. That agreement comes before the LICENSE file.
- The hospital's data belongs to the hospital.
- Third-party parts keep their own licences.
- There is no warranty unless an agreement gives one, and no medical, regulatory or legal approval is claimed.

## The four licences, and what third-party parts mean for each

The licences are the ones on [the licensing page](https://www.medicuria.com/licensing/). The contract sets the exact rights. In all four, the third-party parts keep their own licences. The full list is in [THIRD-PARTY-NOTICES.md](../../THIRD-PARTY-NOTICES.md).

| Licence | What the customer gets | What third-party parts mean |
|---|---|---|
| **Hospital** | Use in one hospital, for ever. No source code | Opes hands over programs that contain others' work. The licence texts go with the installation, and the customer can ask for the source of the GPL and LGPL parts (Linux packages, Java runtime). Medicuria's own source stays closed |
| **Group** | Use in the facilities named in the contract | The same for every facility. A terminology licence, such as SNOMED CT, may be counted per facility or country |
| **Source code** | The source, to change for its own facilities. No resale. Opes keeps the rights | "No resale" can cover only what Opes owns. The customer already has wider rights to the open-source parts, and the contract may not take them away. The customer follows those licences for its own changed version, and keeps every notice. Font and icon files go with their licence texts |
| **Ownership transfer** | Code and rights assigned within an agreed scope | Opes can assign only what it owns. Open-source parts, fonts, icons, LOINC, ICD and SNOMED CT are not Opes's to assign: the contract should list them as excluded and the buyer takes them under their own terms. Every person who wrote code must first have transferred their rights to Opes |

Before the first source code delivery or transfer: take a fresh parts list of that exact version, and attach it to the contract.

## What must be done, most serious first

1. **Container images.** They contain GPL and LGPL programs. Delivering them brings a duty to give licence texts and source code, or a written offer for it. This is not prepared yet.
2. **Licence texts.** The notices name the parts, but the full texts are not yet packed with each delivery.
3. **ICD.** The short diagnosis lists show ICD-10 codes with French titles. WHO wants a written agreement for translations. Use its official French edition, or ask WHO.
4. **SNOMED CT.** It can be chosen as a code system. No hospital should enter its codes before it has a licence.
5. **LOINC and NEWS2.** Free to use, but the source must be shown and the content not changed.
6. **Body figures** on the sign-in pages and in the phone app: nobody recorded who made them.

No GPL or AGPL library was found inside Medicuria's own programs, so nothing found forces Medicuria's source to be opened.

## Open points for the lawyer

1. Full legal name, legal form, registration number and address of the company. They are left out of LICENSE because they were not given.
2. Governing law, courts and the language that decides between English and French.
3. A contact for licence requests.
4. **A written transfer of rights to the company from everyone who wrote code**, designs or texts: the lead developer, employees, contractors and earlier contributors. Without it the company may not own all it licenses or sells.
5. Work made with AI tools: what protection it has, and how a contract should describe it.
6. Who owns changes and extensions made by a customer, and contributions sent back to Opes. LICENSE leaves this to each agreement.
7. The licensing page says Opes "keeps the intellectual property"; an ownership transfer gives it away. Territory, exclusivity and what Opes keeps after a transfer. A right sold exclusively limits every later sale.
8. Whether earlier licences go on after a transfer, and who then supports those hospitals.
9. Limits of liability for hospital software, which many laws do not allow to be excluded in full, and whether the wording in LICENSE is valid.
10. Medical device rules in each country of sale.
11. Personal health data: the roles of the hospital and Opes when Opes gives support.
12. The names and logos "Medicuria" and "Opes Health Systems": whether they are registered as trademarks, and what each licence allows.
13. The public repository: whether to keep it public while source code licences are sold. The hosting site's terms let its users view and fork public repositories.
14. The third-party points marked "not established".

## Decisions for the owner

- Keep the repository public, or make it private.
- Who collects the signed transfers of rights.
- Where the body figures came from.
