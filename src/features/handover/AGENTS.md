# Handover boundaries

- Every handover aggregate and child record carries both tenant ID and school slug; visibility is authorized before metrics, filters, pending counts or activity are calculated.
- Items store only source type and source ID, never copied asset or financial records. Leadership names are immutable snapshots for historical continuity.
- Draft content is editable only in draft/returned states. Approved, accepted and completed content is immutable; lifecycle transitions and append-only signatures/audits use separate validated mutations.
- Approval, acceptance and completion require a live connection at both submission and store/replay boundaries. Offline storage is for drafts, notes and discrepancy preparation.
- An incomplete incoming handover blocks that leader's operational department actor, but the separate handover page remains available for review and acceptance. Completion removes the gate without rewriting leadership history.
