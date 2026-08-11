# ReHeader

**Modify HTTP request & response headers in Chrome. Open source, private, no tracking — ever.**

ReHeader is a lightweight, privacy-first replacement for ModHeader, built after ModHeader shipped
malware (v7.0.18 contained a spyware SDK that exfiltrated users' browsing domains) and was blocked
by Chrome.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png">
  <img src="docs/screenshot-light.png" alt="ReHeader popup" width="560">
</picture>

## Why you can trust it

- **Structurally incapable of spying.** ReHeader uses Chrome's `declarativeNetRequest` API: your
  rules are handed to the browser's network stack, which applies them itself. The extension has no
  access to your requests, responses, or browsing activity — there is nothing to exfiltrate.
- **No remote code, no analytics, no network calls.** The extension makes zero requests of its own.
  Grep the source; it's small enough to audit in one sitting.
- **No build step.** What you see in this repo is byte-for-byte what runs in your browser.

## Features

- ✅ Add / override / remove **request headers**
- ✅ Add / override / remove **response headers** (CORS unblocking, CSP testing, …)
- ✅ **Redirect URLs** with regex capture groups (`https://prod/(.*)` → `http://localhost:3000/\1`)
- ✅ **Multiple profiles** with color coding, cloning, and one-click switching — all enabled
  profiles apply simultaneously
- ✅ **Filters**: apply a profile only to URLs matching a regex, exclude URLs, or limit by
  resource type (XHR, main frame, image, …)
- ✅ **Per-header comments**
- ✅ **Import / export** profiles as JSON — including **direct import of ModHeader exports**, so
  migrating takes seconds
- ✅ **Pause** everything with one click; badge shows the number of active modifications
- ✅ Header-name **autocomplete**, live regex validation, **undo**, dark mode

## Install

Until it's on the Chrome Web Store, install from source (takes ~30 seconds):

1. Download the latest `reheader.zip` from [Releases](https://github.com/amishraj/reheader/releases)
   and unzip it — or clone this repo.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (toggle, top right).
4. Click **Load unpacked** and select the unzipped `reheader` folder.
5. Pin ReHeader from the puzzle-piece menu. Done.

> Keep the folder where it is — Chrome loads the extension from that path. Chrome may show a
> "developer mode extensions" notice on startup; that's expected for any extension installed
> outside the Web Store. Updates are manual: download the new release and click ↻ on
> `chrome://extensions`.

Works on Chrome, Edge, Brave, Arc, and any Chromium ≥ 121.

> **Extensions blocked by IT policy?** Use
> [**ReHeader Desktop**](https://github.com/amishraj/reheader-desktop) instead — a
> tiny local app that does the same thing through a local proxy, with no
> extension, no certificate install, and no admin rights. Profiles are
> interchangeable with this extension.

## Migrating from ModHeader

Open ReHeader → **⋮ menu → Import** and select a ModHeader JSON export. Profiles, request/response
headers, comments, URL filters, resource-type filters, and URL replacements are all mapped
automatically.

## Usage notes

- **DevTools won't show the modifications — they are still applied.** `declarativeNetRequest`
  rewrites headers inside the browser's network stack, *after* the point where DevTools records
  the request. The Network panel therefore shows the original headers even though the modified
  ones went out on the wire. Verify with an echo service (e.g. `https://httpbin.org/headers`) or
  your server's logs, not the DevTools panel.
- **Empty value = remove.** A header row with a name but an empty value strips that header from
  requests (or responses).
- **Filters use RE2 regex** (Chrome's `declarativeNetRequest` engine). Lookaheads/backreferences
  aren't supported; invalid patterns get a red border in the UI. If every include filter on a
  profile is invalid, the profile is disabled rather than silently applied everywhere.
- **Exclude-filter nuance:** exclude filters are implemented as DNR `allow` rules, which exempt a
  matching URL from profiles at the same or lower priority. With multiple simultaneously enabled
  profiles, a later profile's exclude also exempts earlier profiles on those URLs.
- Some headers (e.g. `Host`, `Content-Length`) are protected by Chrome and cannot be modified by
  any extension.

## Development

```sh
node --test              # run unit tests
python3 scripts/gen_icons.py  # regenerate icons
sh scripts/zip.sh        # build a distributable zip into dist/
```

No dependencies, no bundler. `src/rules.js` (state → DNR rules) is pure and fully unit-tested.
Open `popup/popup.html` over HTTP for a mock-data demo of the UI outside the extension context.

## Permissions explained

| Permission | Why |
|---|---|
| `declarativeNetRequest` | Ask Chrome to modify headers / redirect requests. The extension never sees the traffic. |
| `storage` | Save your profiles locally. Nothing leaves your machine. |
| `<all_urls>` (host permission) | Required by Chrome for header rules to apply on any site you target. Grants no ability to read page content or traffic. |

## License

[MIT](LICENSE)
