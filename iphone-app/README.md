# Manifold on iPhone: options, effort and the owner's steps

This folder holds the plan for bringing Manifold to the iPhone. It is a report only: nothing
here changes the game, and the GitHub Pages deploy does not copy this folder.

The folder is called `iphone-app/` and not `ios/` on purpose: Capacitor's `npx cap add ios`
creates its own `ios/` folder for the Xcode project, so `ios/` is kept free for that.

Facts about Apple, Capacitor and Safari were checked on the web on 12 December 2026; each one
links to its source in [Sources](#sources). They change every year, so check them again before
acting on them.

## Recommendation

**Start with an installable web app (option A), then wrap the same code with Capacitor
(option B) once an App Store listing is worth 99 USD a year to you. Don't rewrite it in Swift
(option C).**

For a service aimed at students, the web app reaches every student at once: iPhone, Android,
Chromebooks and school laptops, with nothing to install and nothing to pay Apple. Since iOS 26,
any site added to the Home Screen from Safari opens as a full-screen web app [1]. Manifold
already runs offline from local files, keeps everything on the device and works by touch, so it
is most of the way there.

An App Store app adds a listing students can search for, a place in school device programs and
a way to sell through Apple. It also adds a yearly fee, a Mac in the loop, Apple's review, and a
second release process to keep up every year. Option B reuses every line of today's code, so it
can wait until those things are worth it without losing anything.

```mermaid
flowchart TD
  W["Manifold today<br/>web app on GitHub Pages"] --> A["A. Installable web app<br/>manifest, icons, offline cache"]
  A --> B["B. Capacitor wrapper<br/>same code inside an App Store app"]
  W -.-> C["C. Native Swift rewrite<br/>not recommended"]
  A --> S1["Students on any device<br/>free, no review"]
  B --> S2["App Store listing<br/>99 USD a year, Mac, review"]
```

## How Manifold works today, as it bears on an app

| Area | Today | What it means on iPhone |
|---|---|---|
| Code | Plain HTML, CSS and about 7,000 lines of JavaScript in `src/`, no build step, loaded by `index.html` | Runs unchanged in Safari and in an app's web view |
| Input | Pointer events throughout: drag from the parts palette, drag, pinch-zoom and pan on the diagram, larger snap radius for touch (`src/editor.js`, `src/app.js`) | Touch already works; no rewrite of the editor |
| Layout | `viewport-fit=cover`, phone breakpoints at 960 and 480 px, `pointer: coarse` sizes (`style.css`) | Needs padding for the notch and Home bar (`env(safe-area-inset-*)`), which `style.css` doesn't use yet |
| Equations | KaTeX in `vendor/katex/`, with a CDN fallback | Works offline once the files are cached or bundled |
| Saves | Stars, designs and the last mission in `localStorage`, through `load`/`save` in `src/app.js` plus five direct calls | iOS can clear web storage; see the risks below |
| File menu | Copy share link (clipboard), download design and results (`<a download>` on a Blob), open design (`<input type="file">`), progress codes | Downloads and share links need changes inside an app |
| Network | None needed: missions are in `src/missions-data.js`, solver runs on the device | Works with no signal, which helps App Store review |

## The three options

### A. Installable web app (PWA)

Add a web app manifest and icons, a service worker that caches every file the game loads, and
a request for persistent storage. Players open the site in Safari, tap Share, then Add to Home
Screen.

**Pros**

- Free, and needs no Mac, no Apple account and no review.
- One code base and one release: a merge to `main` updates every player.
- Works on Android and desktops too, which matters for a student service.
- Safari 26 opens every Home Screen site as a web app, with no manifest required, so even
  today's site installs [1]. The manifest adds the name, icon and colors.
- A Home Screen web app gets more lasting storage: WebKit grants persistent storage by
  heuristics such as whether the site runs as a Home Screen web app, and data in persistent
  mode can be left out of eviction [3].

**Cons**

- Not in the App Store, so students have to be told about it.
- No install prompt: iOS has no `beforeinstallprompt`, so the game can only show a hint [2].
- Home Screen storage is separate from Safari's [2]: stars earned in Safari don't follow the
  player to the installed app. Progress codes already solve this.
- Push notifications work only for installed web apps, from iOS 16.4 [2] (Manifold doesn't
  need them).

**Work**

| Piece | What it takes |
|---|---|
| `manifest.webmanifest` and icons | Name, short name, `display: standalone`, theme color, 180, 192 and 512 px icons |
| Service worker | Cache `index.html`, `style.css`, `src/*.js`, KaTeX and its fonts; update when a new version deploys, keyed to the same commit stamp as the versioned script links |
| Storage | Call `navigator.storage.persist()` once installed |
| Layout | Safe-area padding for the notch and Home bar; check the toolbar and File menu in standalone mode |
| Share | Use the share sheet (`navigator.share`) where available, keep the clipboard as the fallback |
| Tests and README | A test that every file `index.html` loads is in the cache list; README section |

**Effort:** about 2 to 3 days of work, in one or two pull requests.

### B. Capacitor wrapper (App Store app from the same code)

[Capacitor](https://capacitorjs.com/) puts the web files inside a native iOS app with a web view
and gives JavaScript access to native features through plugins. Version 9 is current; it needs
Node 24 or later, a Mac with Xcode 27 or later, and supports iOS 16 and later [4][5].

**Pros**

- In the App Store, searchable, and installable through school device programs.
- Reuses all of `src/`; the website keeps working from the same files.
- Native share sheet, Files app and storage that iOS doesn't clear.
- Can sell through Apple: the Small Business Program takes 15% on paid apps and in-app purchases
  for developers under 1 million USD in proceeds a year [10].

**Cons**

- 99 USD every membership year [6]. The fee waiver is only for nonprofits, schools and
  government entities, not individuals [7].
- A Mac is needed to build. Since 28 April 2026, uploads must be built with Xcode 26 or later
  on the iOS 26 SDK [8], and Apple raises that each year, so the app needs a rebuild and
  upload at least yearly to stay current. A cloud Mac or build service can stand in for your
  own, but the Simulator and Xcode debugger still need macOS [9].
- App Review. Guideline 4.2 asks that an app "include features, content, and UI that elevate it
  beyond a repackaged website" [11][12]. Manifold is a full offline simulator, not a website's
  pages, which helps, but a reviewer can still reject a thin wrapper. Native share, Files
  export and full offline use make the case stronger.
- Two release paths: a website change ships on merge; an app change waits for an upload and
  review.

**Changes the code needs**

| Area | Why | Change |
|---|---|---|
| Saves | Capacitor's guide says iOS can reclaim web view `localStorage`, and IndexedDB, when space is low [13] | Move stars, designs and the last mission to the Preferences plugin. `load`/`save` in `src/app.js` are almost the only place to change, but Preferences is asynchronous, so the game loads saves into memory at start |
| Download design and results | `<a download>` on a Blob doesn't save a file in an iOS web view; Capacitor users write the file and hand it to the share sheet instead [14] | Filesystem and Share plugins in the app; the website keeps `<a download>` |
| Share links | In the app the address is `capacitor://localhost`, not the website | Build share links from the website's address |
| Opening share links in the app (optional) | Universal Links need an `apple-app-site-association` file at `https://<domain>/.well-known/` on the domain's root [15]. The game lives under the `arefabdala.github.io` user domain, so the file would go in a user-site repository or on a custom domain | Optional; without it, links open the website |
| Layout | Notch, Home bar and full-screen web view | Safe-area padding (same as option A) |
| Build | Capacitor copies a web folder into the app | A small script copies `index.html`, `style.css`, `src/` and `vendor/` into `www/`; the `ios/` Xcode project is checked in |
| CI | Check that the app still builds | A macOS job in GitHub Actions. Standard GitHub-hosted runners are free for public repositories [16]; larger runners are billed |

**Effort:** about 5 to 8 days of work in pull requests here, after option A, plus 1 to 2 days of
your own time for Apple's side (below), plus App Review, which can take a few days and more if
it asks for changes.

### C. Native rewrite in Swift

Rewrite the solver, editor, charts and equations in Swift and SwiftUI.

**Pros:** the most native feel, and the lowest App Review risk.

**Cons:** two code bases to keep in step. The real-gas solver, the B31 code checks, the 11
missions and the CI check against the study guide's B31 data would all need a Swift twin, and
every physics fix would land twice. Equations would still need KaTeX in a web view or a Swift
math library. No Android or web from that code.

**Effort:** months of full-time work, then ongoing double maintenance. Not recommended for this
project.

## Your manual steps

Only you can do these: they need your accounts, your money, your devices or your legal name.

### For option A (installable web app)

1. Review and merge the pull request that adds it.
2. On your iPhone, open the game's Pages site in Safari, tap Share, then Add to Home Screen, and
   check that it opens full screen, works in Airplane Mode and keeps your stars.

### For option B (App Store app)

1. **Get a Mac with Xcode 27 or later**, or pick a cloud Mac or build service. Xcode is free
   from the Mac App Store; the Mac needs a recent macOS (check Xcode's own page for the version).
2. **Choose how to enroll** in the Apple Developer Program. As an individual you need an Apple
   Account with two-factor authentication and your legal name, which shows as the seller. As an
   organization (for a student service run as a company) you need a legal entity, a D-U-N-S
   Number, a website on its domain and a work email there [6].
3. **Enroll and pay 99 USD** per membership year [6], and accept the agreements in App Store
   Connect. A free app needs no banking or tax forms; selling the app or anything in it needs
   the Paid Apps Agreement with tax and bank details.
4. **Check the name.** "Manifold" may be taken on the App Store; App Store Connect shows this when
   you create the app record. Keep "ASME" out of the app's name and icon, since ASME owns that
   mark and the Code.
5. **Create the app record** in App Store Connect with the bundle id the pull request uses.
6. **Sign in to Xcode** with your Apple Account so it can sign the app. If you want GitHub to
   upload builds, create an App Store Connect API key and add it to the repository's secrets
   yourself.
7. **Test on your iPhone.** A free Apple Account can install the app on your own device, but its
   profile expires after 7 days [17]; with the paid program, use TestFlight.
8. **Fill in the App Store listing:** a privacy policy URL is required for iOS apps [18] (it can be
   a page on the Pages site; Manifold collects nothing), the App Privacy answers ("Data Not
   Collected"), the age rating questionnaire, category (Education), description, support URL and
   iPhone screenshots.
9. **Answer the export compliance question** about encryption (Manifold uses none of its own).
10. **Submit for review** and answer any questions from App Review.
11. **Each year:** renew the membership, and rebuild and upload with the Xcode Apple requires so
    updates keep being accepted [8].

## What I can do and what I can't

I can write all of option A, the Capacitor setup and code changes for option B, the CI job, the
privacy policy page and the listing text. I can't enroll you, pay, sign, take screenshots on a
device, or upload to Apple: those are the steps above.

## Sources

1. WebKit, [WebKit Features in Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/): every site added to the Home Screen opens as a web app; no manifest required.
2. Maximiliano Firtman, [iOS PWA Compatibility](https://firt.dev/notes/pwa-ios/): install methods, no install prompt, storage not shared with Safari, Web Push from iOS 16.4.
3. WebKit, [Updates to Storage Policy](https://webkit.org/?p=14403): quotas, eviction, persistent mode granted by heuristics such as running as a Home Screen web app.
4. Capacitor, [Environment Setup](https://capacitorjs.com/docs/getting-started/environment-setup): Capacitor 9, Node 24+, Xcode 27+, Swift Package Manager by default.
5. Capacitor, [iOS](https://capacitorjs.com/docs/ios): iOS 16+ supported; `npx cap add ios`.
6. Apple, [Become a member](https://developer.apple.com/programs/enroll/?product=WM): 99 USD per membership year; individual and organization requirements, D-U-N-S for organizations.
7. Apple, [Fee waivers](https://developer.apple.com/support/fee-waiver): nonprofits, accredited schools and government entities only.
8. Apple, [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/?id=04282026a): from 28 April 2026, uploads built with Xcode 26 and the iOS 26 SDK or later.
9. Capgo, [Capacitor iOS Development Without a Mac](https://capgo.app/blog/capacitor-ios-development-without-mac-faq/): own Mac, rented cloud Mac or build service; Simulator and debugger still need macOS.
10. Apple, [App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/?page=2): 15% commission under 1 million USD in proceeds a year.
11. Apple, [App Review Guidelines (PDF)](https://developer.apple.com/support/downloads/terms/app-review-guidelines/App-Review-Guidelines-English-UK.pdf), Guideline 4.2 Minimum Functionality.
12. MobiLoud, [App Store Review Guidelines for WebView apps](https://www.mobiloud.com/blog/app-store-review-guidelines-webview-wrapper): what helps a web view app pass 4.2.
13. Capacitor, [Data Storage](https://capacitorjs.com/docs/guides/storage): iOS can reclaim web view local storage; use Preferences or SQLite.
14. Ionic Forum, [Downloading files with Capacitor](https://forum.ionicframework.com/t/why-is-there-no-clear-guide-on-downloading-files-with-capacitor/216789): Filesystem plugin and the native share sheet on iOS.
15. Apple, [Supporting associated domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains.md): the file goes at `https://<domain>/.well-known/apple-app-site-association`, HTTPS, no redirects.
16. GitHub, [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions): standard GitHub-hosted runners in public repositories are free.
17. Apple, [Choosing a Membership](https://developer.apple.com/support/compare-memberships): a free account installs on your own devices with 7 day profiles; TestFlight and the App Store need the paid program.
18. Apple, [App information](https://developer.apple.com/help/app-store-connect/reference/app-information/): Privacy Policy URL required for iOS apps; age rating required.
