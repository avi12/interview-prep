# Gemini Live tutor

A Chrome extension that gives the trainer a voice tutor which sees your VS Code. Press Start: a small Gemini window opens, the tutor is briefed once, and Gemini Live then follows what you do while you talk. It reads an exact text copy of the lesson, your file and your last test run, and sees a picture of the lines around your cursor.

The design is ported from `learn-math-5-units/apps/extension` (the same author's code). There the tutor looked at a pad drawn by the page; here it looks at a screenshot of the VS Code tab.

> [!WARNING]
> By default, the extension rides your Gemini subscription through Google's own web client, which Google doesn't offer for this use. **Google may suspend or ban an account that uses it.** If you'd rather not risk your account, switch to [your own Gemini API key](#use-your-own-api-key) - the official, public Live API.

## Install

```
bun install                                   # repo root
bun run --filter @interview-prep/gemini-live build
```

Then in Chrome: `chrome://extensions`, turn on Developer mode, Load unpacked, pick `apps/gemini-live/.output/chrome-mv3`.

You also need to be signed in to Google in that Chrome, so the Gemini window can start Live.

## Gemini Live extension

You can also skip the build and download a ready-made copy from GitHub. The hosted trainer shows these steps until the extension is installed.

1. Download [interview-prep-gemini-live.zip](https://github.com/avi12/interview-prep/releases/latest/download/interview-prep-gemini-live.zip) (or the `.crx` from the same release). Do not unzip it.
2. Open `chrome://extensions` and turn on Developer mode.
3. Drag the downloaded file onto that page and confirm Add extension.
4. To update, download it again and drag it onto the page again.

Both files install the same way. Chrome on Windows and macOS may turn off a `.crx` that does not come from the Chrome Web Store; if that happens, drop the zip instead.

The extension tells the trainer it is installed by setting `data-gemini-live-version` on the page's `<html>` (`src/entrypoints/install-marker.content.ts`), and the page hides the steps in CSS. It reads nothing from the page.

To publish a new release, bump `version` in `apps/gemini-live/package.json` and run `bun run release:gemini-live` at the repo root (`--dry-run` builds everything and prints the `gh` commands instead). The `.crx` is signed with the key at `GEMINI_LIVE_CRX_KEY`, by default `~/.config/interview-prep/gemini-live.pem`, created on first run. Keep it outside the repo and back it up.

## Use your own API key

The API key engine needs no extension. Click **Voice tutor** in the VS Code status bar: it opens the voice page at `http://127.0.0.1:8766/voice/`, served by the trainer's VS Code extension. Paste your key there once and press Start. The page offers to sideload this extension when you want the subscription engine instead.

With the extension installed, its popup picks what Gemini runs on: **Your Gemini subscription** or **Your API key**. On the API key, Start opens the same voice page in a small window, and the extension hands it the cropped picture of your VS Code tab and mirrors its state into the chip. **Set or change API key** in the popup opens the page's key form.

The key is kept in VS Code's secret storage and served only to that page, on this machine. A `GEMINI_API_KEY` environment variable, if set, takes precedence. The VS Code commands **Interview Prep: Set Gemini API Key** and **Clear Gemini API Key** do the same as the page.

Usage is billed to the key's Google Cloud project under the [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing); the free tier works, with lower rate limits. The quickest way to get a key is [Google AI Studio › API keys](https://aistudio.google.com/apikey) › **Create API key**. The Gemini API rejects unrestricted keys, and new keys must be bound to a service account ([details](https://ai.google.dev/gemini-api/docs/api-key)); AI Studio sets that up for you.

## Develop

```
bun run --filter @interview-prep/gemini-live dev
```

This builds a development copy into `.output/chrome-mv3-dev` and starts its own Chrome for Testing (the newest in `~/.cache/puppeteer/chrome`, or set `CHROME_FOR_TESTING`) with a profile of its own in `apps/gemini-live/.dev-profile`. It loads the extension there and opens VS Code: the full trainer URL when `bun run start` has saved its token, otherwise just the origin. Sign in to Google once in that window; the profile keeps it. The extension id is the same as the installed one, so the mic key helper works there too.

Every save under `src`, `public`, the config files or `scripts/lib` rebuilds, and the reload follows what the build actually changed:

| The build changed              | What reloads                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------ |
| the background or the manifest | the extension, then every VS Code and Gemini tab, because their content scripts lost the old extension |
| a content script               | only the tabs it runs in: VS Code for the chip, the Gemini window for the bridge and the relay         |
| the popup or another page file | the open popup pages                                                                                   |
| nothing                        | nothing                                                                                                |

Content scripts are never injected again into a live page: the bridge runs in the Gemini page's own world from the start, and the chip cannot be unmounted, so their tabs reload instead.

A running session survives a reload of the extension: a development build keeps the session when the extension is updated. The Gemini window still reloads with the new code, so it is briefed again, as after Live breaks (a new conversation).

Close the Chrome for Testing window or press Ctrl+C to stop.

## Use

1. `bun run start` at the repo root. It prints the VS Code URL (`http://127.0.0.1:8765/?tkn=...`) and opens your default browser. If that is not the Chrome with the extension, run `bun run start --no-open` and paste the URL into Chrome yourself.
2. A **Start voice tutor** button now sits at the bottom right of the VS Code page itself, with the tutor's status beside it. The popup does the same and also holds the language. Start is refused until a tab on `http://127.0.0.1:8765` exists.
3. Pick the tutor language (English by default, Hebrew optional). It applies to the next session.
4. Press Start. Allow the microphone in the Gemini window when Chrome asks.
5. Talk. Keep the VS Code tab in front in its window: Gemini only gets a picture while that tab is the visible one. The popup says so when it is not.
6. Stop in the popup, or just close the Gemini window or the VS Code tab. Any of them ends the session.

The tutor is briefed as a warm, patient teacher: it trusts the text copy for every word and line of code, keeps the hints and quiz answers to itself until you have tried, asks a Socratic question before giving an answer, explains why this approach and not another, keeps replies short, never writes the answer for you, and nudges early returns, descriptive names and named constants. The brief names the open file or lesson, read from the VS Code tab title (`<file or lesson> - <folder> - Visual Studio Code`). When the title says nothing, the brief tells the tutor to read the screen.

## How it works

```
popup --LIVE_START--> worker --opens--> Gemini window (gemini.google.com/glic)
                       |                     |
                       |        bridge (page world) <-DOM events-> relay (extension world)
                       |                     |
                       |<-- tutor view? -----+  every second: has anything changed?
  fetch 127.0.0.1:8766/tutor-view (VS Code extension: lesson notes, file, cursor, tests)
                       |                     |  changed and settled for 1.2 s: new shared-tab id
                       |                     |  -> Gemini pulls the page content (text) and a picture
                       |<----- picture? -----+
              captureVisibleTab(VS Code tab) -> crop to the lines around the cursor -> JPEG
```

Gemini Live reads streamed pictures at low resolution, so 15px code in a whole window is a blur. Two things fix that:

- **Text.** Gemini's web client asks its host for the shared tab's "annotated page content", the protobuf Gemini in Chrome reads pages through (`src/lib/page-content.ts`, schema from Chromium's `common_quality_data.proto`). The bridge answers with the tutor view that the trainer's VS Code extension serves (`apps/vscode-ext/src/tutorView.ts`), so Gemini gets the lesson, the numbered file and the test output as exact text.
- **Picture.** Each frame is cropped to the lines around the cursor (`src/lib/focus-rect.ts`), so the code is large.

The client only pulls a new picture and page content when the shared tab's id changes, so the bridge changes it once the view has changed and stayed still for a moment. Without the VS Code extension it falls back to a new id every second.

- `src/entrypoints/glic.content.ts` is the bridge. It plays the browser host the Gemini web client expects, so the client runs Live itself and asks the bridge for pictures.
- `src/entrypoints/glic-relay.content.ts` carries the bridge's reports to the worker and the worker's calls back.
- `src/lib/live.ts` is the worker: session states (opening, briefing, live, paused, reconnecting, failed), the brief, reconnects, and the picture of the VS Code tab (`src/lib/capture.ts`).
- The brief is typed into Gemini's text box with trusted key events through the `debugger` permission, because the box keeps Send disabled for anything else. It is the only text turn: the source project found that pausing Live for a second one leaves Live silent. Everything after it, including a new lesson, reaches Gemini as page content.
- Worker state lives in `storage.local` (not `storage.session`), is validated with zod on every read, and is reset when the browser starts or the extension is installed or updated (a development build keeps it across its own reloads).
- A paused Live (for example after a long silence) is resumed in the same conversation. Only Live breaking ("Something went wrong") is retried with Gemini's own Try again, then the Gemini window is reloaded and briefed again, up to three times in ten minutes.

## Tests

```
bun run --filter @interview-prep/gemini-live compile     # wxt prepare + tsc
bun run --filter @interview-prep/gemini-live test        # unit tests (title parsing, brief, message validation)
bun run --filter @interview-prep/gemini-live test:chain  # the whole chain in a real browser
```

`test:chain` builds the extension for a throwaway origin, serves a fake VS Code there, launches Chrome for Testing (found in `~/.cache/puppeteer/chrome`, or set `CHROME_FOR_TESTING`) with a fresh profile, and answers every request to `gemini.google.com` with `test/glic.test.html`, a stand-in for the Gemini client. It then drives the popup and checks the whole path: the brief typed with trusted keys, Live, pictures that really show the page, no picture when VS Code is hidden or navigated away, a renamed tab, Live breaking and recovering, Stop, the Hebrew brief, a signed-out Gemini, and the VS Code tab closing. It stops only the browser it started, by pid.

## Limits, honestly

- **The real Gemini path is unverified.** Nothing here has run against a signed-in `gemini.google.com`. The tests use a stand-in that copies how the real client behaved in the source projects. Button labels, phrases and flag keys in `glic.content.ts` are Google's and can change; each is named once at the top of that file.
- **`<all_urls>` is requested.** Chrome only allows `captureVisibleTab` with `<all_urls>` or a live `activeTab` grant, and `activeTab` is lost whenever the tab reloads. The code only ever captures a tab whose address is the VS Code origin. The `debugger` permission is already broader than this.
- **Gemini sees whatever VS Code shows**, including anything you would rather not share. Nothing else is captured.
- **Only the visible tab can be captured.** If the VS Code tab is in the background or its window is minimized, Gemini gets no picture and the popup says so. Keep the Gemini window at least partly uncovered so Chrome does not treat it as hidden.
- **The lesson name comes from the tab title only.** The extension cannot read `.progress/progress.json` or `dist/index.json`. A non-file page (Welcome, Settings) is treated as "most likely the lesson", and the screenshot settles it.
- **Chrome shows its "is debugging this browser" bar** on the Gemini window for the few seconds the brief takes to type.
- **Typing the brief uses key events one by one.** About 1,300 characters took about a second in the stand-in; the real page may be slower.
- Chrome only. Changing the port means building with `VSCODE_ORIGIN=http://127.0.0.1:<port> bun run build`.
- The Gemini window is placed at the top right of the VS Code window. If Chrome refuses that position (it must be at least half on a screen), it opens wherever Chrome puts it.
- Live may be refused by Google (sign-in, region, usage limits). The popup shows the reason it could see.
