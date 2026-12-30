# Veritas – AI Content Filter for YouTube & Web

<img src="src/icons/icon-128.png" width="64" alt="">

Veritas is a browser extension for Firefox, Chromium-based browsers (Chrome,
Edge, Brave), and Safari. It labels or hides AI-generated videos and images on
YouTube, Google Search, social media, and any website. It can also hide the
sites' own AI features and mark sites whose text is written by AI.

## What it filters

| Setting | Default | What it covers |
| --- | --- | --- |
| AI-generated videos and images | On | YouTube videos and Shorts, Google results from AI image sites, social media posts that the platform labels as AI-made, images whose files say they were made with AI |
| The sites' own AI features (experimental) | Off | Google AI Overviews and AI Mode, YouTube's Ask button, Meta AI, Grok |
| AI-written text | Off | Pages from the sites in your list, on the sites themselves and in Google results |

**Label** (the default) adds an "AI" badge and blurs the thumbnail, image, or
video until you click **Show**. On a YouTube watch page, the player is
blurred. **Hide** removes the item; on a watch page it covers the player,
pauses the video, and offers **Show anyway**. A site from your list gets a
notice bar, or a full-page cover when hiding. The sites' own AI features are
always hidden when you turn them on.

## How it recognizes AI content

- **The platform's own labels.** YouTube shows "How this was made: Made with
  AI" on a video's page when the creator discloses AI use, when the file's
  C2PA metadata says AI was used, or when YouTube detects it. Veritas reads
  the label from YouTube's page data in every interface language, and
  remembers labeled videos so it can also mark them in feeds, where YouTube
  does not show the label. On social media, Veritas looks for Meta's "AI
  info", TikTok's "AI-generated", and Pinterest's "AI modified" labels.
- **Community lists**, downloaded from GitHub once a day (on by default):
  - [AiSList](https://github.com/Override92/AiSList), YouTube channels that
    use AI-generated content (CC BY-NC 4.0). Channels on its main list are
    labeled or hidden; channels on its warnlist (medium confidence) are only
    labeled.
  - [HUGE AI Blocklist](https://github.com/laylavish/uBlockOrigin-HUGE-AI-Blocklist),
    sites with AI-generated images (CC0), used for Google results.
- **Image metadata** (off by default, needs access to all websites): image
  files whose XMP metadata or C2PA Content Credentials give the IPTC digital
  source type `trainedAlgorithmicMedia` (made by a generative AI model) or
  `compositeWithTrainedAlgorithmicMedia` (contains AI-generated elements).
  Veritas checks images shown at least 150 pixels wide and high. It does not
  verify C2PA signatures; a fake claim can only get an image labeled.
- **Your lists**: YouTube channels to mark as AI, channels never to mark
  (this overrides every other signal), and sites with AI-written text. Edit
  them on the options page, or right-click on YouTube and choose **Mark this
  channel as AI** or **Never mark this channel as AI**, or right-click any
  page and choose **Mark this site as AI content**.

Veritas does not guess from the content itself: AI detectors for text and
images are unreliable and often flag human work.

## Sites

- **YouTube** (`www.youtube.com` and `m.youtube.com`): home feed, search,
  recommendations, Shorts, and watch pages. YouTube's page data gives each
  video's channel, so community and personal lists apply everywhere. Shorts
  in feeds come without a channel, so they are only marked once Veritas has
  seen YouTube's label on them.
- **Google Search** (`www.google.com`, experimental): AI Overviews, AI Mode,
  and web and image results from listed sites. Google changes its markup
  often, and Veritas finds AI Overviews by their English heading.
- **Social media** (experimental): Facebook, Instagram, X, TikTok, and
  Pinterest. These sites need sign-in and change their markup often, so
  Veritas finds labels by their English text and AI assistants by their
  links and button names.
- **Any website**, with image metadata turned on and access granted.

Each site group can be turned off on the options page.

## Privacy

Veritas sends no data anywhere. Its network requests are:

- the daily download of the community lists from `raw.githubusercontent.com`
  (turn off community lists to stop it);
- with image metadata turned on, a second request for each checked image, to
  the same address the page already loaded it from, without cookies.

Settings, your lists, the downloaded lists, and the IDs of videos YouTube
labeled are kept in the browser's local storage on this device.

On YouTube, a small script runs in the page itself to read YouTube's data
(the page's initial data and the responses YouTube loads with `fetch`). It
reads responses without changing them and has no access to the extension.

## Install for development

### Firefox (140 or later; Firefox for Android 142 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `src/manifest.json`.
3. If nothing is labeled on a supported site, open `about:addons`, select
   Veritas, and allow the site access on the **Permissions** tab.

### Chrome, Edge, Brave (Chromium 121 or later)

1. Open `chrome://extensions` (`edge://extensions` in Edge).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `src` folder.

### Safari (18 or later)

Safari extensions are built on macOS with Xcode.

1. Convert the extension into an Xcode project:

   ```sh
   xcrun safari-web-extension-converter src --app-name Veritas
   ```

2. Build and run the generated app in Xcode.
3. In Safari, allow unsigned extensions in the developer settings, then turn
   on Veritas under **Settings → Extensions** and allow it on the sites.

The toolbar button opens the options page.

## Browser differences

- Firefox for Android and Safari on iOS have no right-click menus; edit your
  lists on the options page instead.
- Google Search is covered on `www.google.com` only, not on country domains
  such as `google.de`.

## Limitations

- YouTube's AI label depends on creators disclosing AI use and on YouTube's
  own detection; many AI videos carry no label. The community lists cover
  channels, not single videos.
- Most social media sites and image hosts remove metadata when they process
  uploads, so image metadata mostly helps on sites that serve original files.
- The Google Search and social media support is experimental and has not been
  tested on the live sites signed in.
- Labels can be wrong. Use **Never mark this channel as AI** for channels a
  community list marks by mistake.

## Development

The extension has no build step and no runtime dependencies. Tests use the
Node.js built-in test runner (tested with Node.js 22):

```sh
npm test
```

Lint the extension and build a ZIP package with Mozilla's
[web-ext](https://github.com/mozilla/web-ext) tool:

```sh
npx web-ext lint --source-dir src
npx web-ext build --source-dir src
```

`web-ext lint` reports one expected warning: Firefox ignores
`background.service_worker` (Chromium uses it, Firefox and Safari use
`background.scripts`).

The PNG icons in `src/icons` are rendered from `assets/icon.svg`:

```sh
for size in 16 32 48 96 128; do
  inkscape assets/icon.svg --export-type=png --export-width=$size --export-height=$size \
    --export-filename=src/icons/icon-$size.png
done
```

## License

GNU General Public License v3.0. See [LICENSE](LICENSE). The community lists
are not part of this repository; they are downloaded at run time under their
own licenses.
