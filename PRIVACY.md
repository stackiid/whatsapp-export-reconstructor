# Privacy and data handling

An exported conversation can contain information about many people. Obtain permission to handle it, use a trusted copy of the reader and decide what to keep before choosing any files. A synthetic example is available in the [README](README.md#try-an-invented-transcript).

## What leaves the device

Loading the public site requests a static application from the host. The host can see ordinary request information such as network address, time and requested path. The application processes a chosen conversation in the browser. There is no chat upload endpoint, user account, tracking pixel or third-party analytics integration in the reader. Production assets including fonts and icons are bundled locally.

Opening an external website from a message or project link can send a request to the destination. An email or telephone link may launch another application. Treat links as untrusted even if you recognize the displayed sender. The application does not need to retrieve remote link thumbnails to display the conversation.

## Contact and site counts

Opening Contact does not send anything. Submitting sends the name, email address, chosen topic and message you type, plus a derived subject and an empty anti-spam field. There is no file field or automatic attachment of chat content. A message can persist in correspondence after the tab closes. Avoid personal transcripts, phone numbers, private links and screenshots. For a privacy request, use [Contact](https://warecon.netlify.app/#/contact) or email [the developer](mailto:iubaidahmad303@gmail.com).

Optional counting is off until you choose **Allow**. The app sets no tracking cookie. The home page can then send one fixed request to `visit.txt` per page load over HTTPS without cookies or a referrer. It skips this request when Do Not Track or Global Privacy Control is enabled. Use **Cookie settings** in the footer to change your choice. Declining stops future counts and leaves the reader fully available.

The full Netlify deployment increments a single total per UTC date. It stores no per-visitor history in that counter. Static deployments return an ordinary asset instead. The host can still process ordinary request metadata. Already aggregated totals cannot be separated by visitor. The in-reader Analytics screen is separate and computes statistics from open files locally.

## Where information lives

| Location | Contents | How to remove it |
| --- | --- | --- |
| Open tab | Parsed text, inventory, selected media handles, search results and session changes | Clear the reader session and close the tab |
| Local preferences | Optional site-count choice under `chat-reconstructor:statistics:v1` | Change the choice under Cookie settings or clear site data |
| Optional IndexedDB storage | One selected ZIP or TXT and related saved state | Use the app's stored-copy removal or clear site data in the browser |
| Downloads | Exported documents, bundles, copied attachments and file reports | Delete the files with the operating system and check any synchronized folders |
| Browser and operating system | Possible history, clipboard, crash reports, cache, print jobs and backups | Review the relevant browser or system controls |

A multi-file session can have one saved source. Confirm which file the storage view identifies before removing or replacing it. Companion files chosen separately for a TXT are temporary. Removing a saved copy has no effect on the original file you selected.

## Shared device checklist

1. Use a profile without untrusted extensions or screen recording.
2. Open a synthetic chat first if you are unfamiliar with the interface.
3. Keep previews and sensitive tabs out of screen shares. Leave saving disabled on a shared computer.
4. Before leaving, remove any saved copy, clear the session and close all open copies of the app.
5. Check downloads, print queues, clipboard and cloud sync. Clearing IndexedDB cannot remove other copies.

## Sharing a selection

Start with the smallest useful selection. Apply the sharing preset. Review aliases, free text, quoted names, dates, custom headings, file paths, document metadata and filenames. A unique combination of times or events may identify someone even after names have been removed.

For a text-only result, exclude media. For a visual result, also inspect every photo, sticker and optional frame. Voices, image details and embedded metadata can identify someone. The text scanner cannot evaluate all of them. An archive can include unchanged originals.

## Verifying local operation

Load a production build and switch the browser offline before opening a synthetic file. Search for a message and download a text copy. The automated [network test](tests/e2e/network-contract.spec.ts) checks this path. It does not test every extension, external app or modified deployment.

For unexpected transmission or exposure, stop processing private files. See [SECURITY.md](SECURITY.md) for private reporting. Do not post private data to the issue tracker.
