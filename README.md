# n8n-nodes-speakai

[![npm version](https://img.shields.io/npm/v/n8n-nodes-speakai)](https://www.npmjs.com/package/n8n-nodes-speakai)
[![npm downloads](https://img.shields.io/npm/dw/n8n-nodes-speakai)](https://www.npmjs.com/package/n8n-nodes-speakai)

An [n8n](https://n8n.io) community node for [Speak AI](https://speakai.co). Upload media and text for transcription and analysis, run AI Chat, look up media, and trigger workflows automatically when Speak AI produces new insights.

[n8n](https://n8n.io) is a fair-code licensed workflow automation platform.

## Installation

Follow the n8n [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) and use the package name `n8n-nodes-speakai`, or install it directly:

```bash
npm install n8n-nodes-speakai
```

## Credentials

Both nodes use the **Speak AI API** credential:

| Field | Description |
| --- | --- |
| Server URL | Base URL of the Speak AI API. Defaults to `https://api.speakai.co`. |
| API Key | Your Speak AI API key. Create one in your Speak AI account under **Settings → API Keys**. |

## Nodes

### Speak AI

An action node with five operations:

| Operation | What it does |
| --- | --- |
| Upload File to Transcribe & Analyze | Send a public audio or video URL for transcription and analysis. |
| Upload Text Note to Analyze | Send raw text for analysis. |
| Run AI Chat | Ask a question against a folder or a set of media. |
| Find Media by ID | Look up a processed audio or video item and its insights. |
| Get Media Status | Check whether an upload or text note has finished processing. |

Optional values (description, folder, language, media scope) are under **Additional Fields**.

### Speak AI Trigger

A webhook trigger node. Pick one event; the node registers a webhook with Speak AI when the workflow is activated and removes it when the workflow is deactivated.

| Event | Fires when |
| --- | --- |
| New Automated Transcription | A media transcript is ready |
| New Captions (SRT/VTT) | Caption files are ready |
| New Sentiment Analysis | Sentiment analysis is ready |
| New AI Chat Response | An AI Chat response is ready |
| New Recording Captured | A recorder submission is received |
| New Text Note Analyzed | A text note finishes analysis |

Each emitted item carries a stable `id`, so repeated deliveries and re-analysis are not deduplicated away.

Speak AI only delivers webhooks to public internet addresses. On a self-hosted n8n, set `WEBHOOK_URL` to a public URL so the trigger receives events.

## Example workflow

1. **Speak AI Trigger** with the event **New Automated Transcription**.
2. **Speak AI** with **Run AI Chat**: Folder ID from the trigger output (`folderId`), Prompt `Summarize the key action items`.
3. Send the answer to Slack, email or a spreadsheet.

## Resources

- [Speak AI](https://speakai.co)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/)

## Support

Questions or issues? Contact [accounts@speakai.co](mailto:accounts@speakai.co).

## Credits

Created by [Vatsal Shah](https://github.com/vatsal2210).

## License

[MIT](LICENSE.md)
