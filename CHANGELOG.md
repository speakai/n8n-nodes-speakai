# Changelog

## 0.1.4

- **Speak AI** node version 1.1 (new default): optional fields now sit in an **Additional Fields** collection. Workflows built with 0.1.x stay on version 1 and keep their saved values.
- **Run AI Chat**: Assistant Type is now a list of the types Speak AI accepts (General, Researcher, Marketer, Sales, Recruiter, Custom). A free-text value outside that list was rejected by the API. Assistant Template ID is required, and shown, only for Custom.
- New **Get Media Status** operation to check whether an upload or text note has finished processing.
- **Speak AI Trigger**: new **New Text Note Analyzed** event (`text.analyzed`), hydrated with the note's text and insights.
- Errors: responses that Speak AI returns with `status: failed` (for example out of credits) now fail the node with Speak AI's message instead of passing through as a successful item. AI Chat answers in the `failed` state fail the node too.
- Trigger: failing to register a webhook now shows a clear error instead of a generic one, and a failed webhook removal is logged.
- Trigger is no longer marked as usable as an AI tool (trigger nodes cannot be tools).
- Upload: the unused `X-MEDIA-TYPE` request header is no longer sent; the media type is sent in the body as before.
- Tooling: `@n8n/node-cli` pinned to 1.5.4. The publish workflow uses npm trusted publishing only (npm 11.5.1 or later, no npm token).

## 0.1.0

Initial release.

- **Speak AI** action node with four operations: upload a file to transcribe and analyze, upload a text note to analyze, run a magic prompt, and find media by ID.
- **Speak AI Trigger** node that registers a webhook with Speak AI and fires on new automated transcriptions, captions, sentiment analysis, magic prompt responses, and recordings.
- **Speak AI API** credential (server URL + API key).
