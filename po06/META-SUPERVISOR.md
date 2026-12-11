# Asynchronous collaboration in PTC

Wish refines the input before sending. During execution, a lookup needs a question and the decision it can change. Diagnosis needs two failures on the same check. The Goal advisor provides an acceptance contract for a new or materially revised native Goal, and a recovery recommendation when a later observation challenges the plan. Visual polish uses an existing preview. Independent review defaults to Lite outside a Goal and uses comprehensive checks for a ready Goal. [Routing rules and permissions](../docs/AUTOPILOT.md)

The **Wish advisors** conversation view and sidebar show actual calls grouped by role, including visual polish. Background lookup and polish cards attach to their triggering tool row when DSH supplies the event identity. Expand a card for the response, then expand the input for its question or evidence.

## Optional domain knowledge library

The [generic lens](lenses/generic.md) works with no installed domain or cards. The proposal advisor can generate a draft domain outline for its own task; drafts stay separate and require explicit import to become a curated lens.

Use the existing local same-origin control API. Write requests require the existing x-po06: 1 header. Use your own absolute workspace and library paths; the following is a synthetic example, not a bundled corpus.

    {
      "name": "engineering",
      "text": "API contracts, boundary conditions, reproducibility",
      "source": "Team-reviewed engineering notes",
      "keywords": ["API", "contract"],
      "boundOnly": true,
      "library": {
        "root": "/absolute/local/knowledge",
        "cards": [
          {"id": "contract", "path": "contract.md", "keywords": ["API", "contract"]}
        ]
      }
    }

- POST /po06/api/lens-import: import the object above.
- POST /po06/api/lens-bind: {"cwd":"/absolute/project","name":"engineering"}.
- GET /po06/api/lenses: list registered domains and bindings.
- GET /po06/api/lens-cards?cwd=/absolute/project&query=contract: bounded read of at most two matching registered Markdown cards, with source, SHA-256 and completeness.
- GET /po06/api/collaboration-runs?session=<id>: actual calls for the session.

Registered roots and manifests are local, never bundled. Bound-only domains do not activate for other projects. Invalid/unavailable cards are omitted; the generic pathway remains functional. The advisor distinguishes source claims from actual verified results.

## Advisor visibility and expired advice

The native conversation's live process shows the background Advisor cards, with expandable request, response, actual duration, trigger, and delivery state. On closed turns the same cards follow the native Think disclosure. The current host does not provide an arbitrary background-event slot, so this is display-only mounting using verified native tool/step identities (unanchored calls remain in the advisor panel); it does not invent tool calls, alter the model context or block the Worker. The response appears first; Request is separately collapsed. Explicit consultation cards remain available.

Queued for Worker is a durable delivery-queue receipt, not a pending execution queue or proof of implementation. An expired `[do]` is not blindly replayed. Up to three expired originals within the same request and Goal revision may be reconsidered on the next ordinary advisory call; a materially updated action can be queued once with a new ID, and the original is preserved as expired. No extra inference is scheduled.

New automatic advisor calls save a local, credential-redacted snapshot of the actual composed system prompt and payload, including selected Lens, cached domain dimensions and attached card excerpts. The collaboration feed carries only a recorded flag and Lens name; expand Request to read the snapshot on demand via `GET /po06/api/advisor-request?session=<id>&run=<uuid>`. Local snapshots are in `po06-advisor-requests.jsonl` with restricted permissions; they are not distributed. Oversized snapshots (>256 KiB) are omitted without affecting execution. Historical missing snapshots remain unknown. No extra model calls.
