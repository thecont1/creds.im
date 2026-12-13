## Design Context

### Users

creds.im primarily serves builders: developers integrating imaging or document infrastructure, media-system maintainers, and software agents/pipelines consuming REST or MCP APIs. These users often arrive with a concrete integration task and need endpoints, pricing, auth behavior, failure modes, and operational constraints to be immediately legible.

Media professionals and members of the public are an important secondary audience. They use the free human-facing surfaces to verify image provenance or write and publish documents, often as a low-friction demonstration of what the underlying API makes possible. The interface should respect both audiences without blurring their paths: give builders dense, precise operational information while keeping the human path simple and understandable.

The job to be done is practical and trust-sensitive: determine whether an image carries valid content credentials; render, assist, extract, or deliver documents programmatically; understand cost before committing; and diagnose failure without guessing.

### Brand Personality

Plain, generous, utilitarian.

The voice is concise, direct, and concrete. Say what an instrument does, what it costs, and what happens when it fails. Generosity is expressed through useful free human access, transparent pricing, explanatory documentation, and honest failure behavior — not through ornamental friendliness. The desired emotional effect is calm confidence: users should feel that the service is competent, inspectable, and respectful of their time.

The “instrument” metaphor is central. Each service is a precise public tool, not a lifestyle product, platform empire, or marketing funnel. Avoid hype, persuasion copy, trust theater, and crypto-adjacent visual or verbal signaling.

### Aesthetic Direction

Use the existing austere system as a baseline, but allow controlled evolution. Do not freeze every token forever, and do not treat the current look as provisional scaffolding awaiting a redesign. Extend it deliberately when new surfaces require new patterns.

The current visual language is typography-led, technical, and editorial:

- Neutral canvas/ink palette with hairline rules and raised surfaces.
- Monochrome-first composition, with blue reserved for links/accents and green/amber/red reserved for semantic state.
- Archivo for compact, heavy display type; Inter for body text; IBM Plex Mono for metadata, labels, endpoints, code, numbers, and operational details.
- Large but economical headlines, generous whitespace, thin separators, sharp 2–4px radii, dense but readable tables, and restrained chips.
- Circled instrument numerals and numbered sections provide structure without ornamental illustration.
- Light mode is the default. Dark mode exists as an explicit user choice, persists across surfaces, and should use parallel tokens rather than ad hoc inversion.
- Motion is minimal and functional: small entrance rises or live-status pulses only, always disabled or minimized for reduced-motion users.

Avoid decorative SaaS gloss, excessive rounding, gradients, glass effects, feature-card monotony, mascot-like friendliness, and visual noise that competes with evidence, data, or documentation. New patterns should feel like they belong to the same public-workshop instrument fleet.

### Design Principles

1. **Builders first, never opaque.** Optimize for scanning, copying, integration, and operational clarity, while keeping the human-facing path legible and unpatronizing.
2. **Plainness is a feature.** Prefer exact language, visible constraints, explicit prices, and honest failure states over persuasion or atmosphere.
3. **Evidence before ornament.** Let content, endpoints, documents, provenance, and system state carry the visual weight. Use decoration only when it improves comprehension.
4. **Evolve the instrument grammar deliberately.** Preserve the shared typography, token structure, hairline rhythm, mono metadata, sharp geometry, and numbered-instrument motif unless there is a clear reason to extend them.
5. **Accessibility is part of utility.** WCAG 2.2 AA is the floor; prefer AAA contrast where feasible, semantic HTML, keyboard operability, visible focus, reduced-motion support, and status that never depends on color alone.
