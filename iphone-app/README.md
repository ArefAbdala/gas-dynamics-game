# Manifold on iPhone: the plan

A report only. Nothing in this folder is loaded by the game, the tests or the GitHub Pages
deploy (which copies just `index.html`, `style.css`, `src/`, `vendor/`), so it cannot change
how Manifold works. It is called `iphone-app/` and not `ios/` because Capacitor's
`npx cap add ios` makes its own `ios/` folder. Facts about Apple, Capacitor and Safari were
checked on 12 December 2026 and link to [Sources](#sources); they change yearly, so check
again before acting.

## The short answer

1. **Do phase 1 first: make the website installable** (free, 2 to 3 days of coding, no Apple
   account). Students open the site in Safari and tap Share, then Add to Home Screen.
2. **Do phase 2 only if you want an App Store listing: wrap the same code with Capacitor**
   (5 to 8 more days of coding, 99 USD a year, a Mac, Apple's review).
3. **Never rewrite it in Swift.** Months of work and two code bases to keep in step.

## What it takes, in plain terms

| | Phase 1: installable website | Phase 2: App Store app |
|---|---|---|
| What the player gets | An icon on the Home Screen, full screen, works offline | The same, plus a listing in the App Store |
| Money | 0 | 99 USD per year |
| Hardware | Your iPhone, to test | A Mac with Xcode (own, rented or a build service), your iPhone |
| Accounts | None | Apple Developer Program, App Store Connect |
| Coding (me) | 2 to 3 days | 5 to 8 days, after phase 1 |
| Your time | About 15 minutes: merge, install, check | 1 to 2 days of Apple setup, then waiting on review (days; longer if rejected) |
| Updates | Merge to `main`, everyone has it | Rebuild, upload and wait for review; at least once a year even with no changes |
| Also works on | Android, laptops, Chromebooks | iPhone and iPad only |
| Main risk | iOS can clear a website's saved data | App Review may call a thin wrapper "a repackaged website" |

Why phase 1 comes first: it fixes the things phase 2 needs anyway (notch padding, the share
sheet, saved data), and the website keeps working for everyone else.

## What stays the same

Manifold is plain HTML, CSS and about 6,600 lines of JavaScript with no build step. The editor
already uses touch (pointer) events, the solver and all 11 missions run on the device, and no
network is needed. That is why neither phase changes the physics, the missions or the tests.

## Phase 1: installable website

Safari 26 already lets any site be added to the Home Screen and opens it as a web app [1], so
today's site installs. What phase 1 adds:

| Piece | What it takes |
|---|---|
| `manifest.webmanifest` and icons | Name, `display: standalone`, theme color, 180, 192 and 512 px icons |
| Service worker | Cache every file the game loads (`index.html`, `style.css`, `src/*.js`, KaTeX and fonts); refresh it when a new version deploys, keyed to the same commit stamp as the versioned script links |
| Saved data | Ask the browser to keep it (`navigator.storage.persist()`); a Home Screen app is more likely to be granted this [3] |
| Layout | Padding for the notch and Home bar (`env(safe-area-inset-*)`, not used in `style.css` yet); check the toolbar and File menu full screen |
| Share | Use the share sheet (`navigator.share`) where there is one; keep the clipboard as the fallback |
| Test and docs | A test that every file `index.html` loads is in the cache list; a README section |

Limits to accept: no install prompt on iOS, so the game can only show a hint [2]; stars earned
in Safari do not carry to the installed app, because storage is separate [2] (the existing
progress codes cover that).

**Your steps:** merge the pull request; on your iPhone open the site in Safari, Share, Add to
Home Screen; check it opens full screen, works in Airplane Mode and keeps your stars.

## Phase 2: App Store app with Capacitor

[Capacitor](https://capacitorjs.com/) puts the web files inside a native iOS app. Version 9
needs Node 24 or later and Xcode 27 or later, and supports iOS 16 and later [4][5].

**Code changes (me), on top of phase 1**

| Area | Why | Change |
|---|---|---|
| Saved data | iOS can reclaim a web view's `localStorage` when space is low [13] | Use the Preferences plugin. `load`/`save` in `src/app.js` plus a few direct calls; Preferences is asynchronous, so saves load into memory at start |
| Download design and results | `<a download>` on a Blob saves nothing in an iOS web view [14] | Filesystem and Share plugins in the app; the website keeps `<a download>` |
| Share links | Inside the app the address is `capacitor://localhost` | Build links from the website's address |
| Open links in the app (optional) | Needs an `apple-app-site-association` file on the domain root [15]; the game lives under the `arefabdala.github.io` user domain | Skip it: links just open the website |
| Build | Capacitor copies one web folder into the app | A small script copies `index.html`, `style.css`, `src/` and `vendor/` into `www/`; the `ios/` project is checked in |
| CI | Catch a broken app build | A macOS GitHub Actions job (free for public repositories [16]) |

**Risks to plan for**

- **App Review, Guideline 4.2:** an app must "elevate it beyond a repackaged website" [11][12].
  A full offline simulator is a good case; native share, Files export and offline use make it
  stronger.
- **Yearly upkeep:** since 28 April 2026 uploads need Xcode 26 and the iOS 26 SDK or later [8],
  raised every year, so the app needs a rebuild and upload at least yearly.
- **Two release paths:** a website change ships on merge; an app change waits for review.
- **Money, if you ever sell:** the Small Business Program takes 15% under 1 million USD a year
  [10].

**Your steps, in order**

1. **Mac and Xcode 27 or later,** or a cloud Mac or build service (the Simulator and debugger
   still need macOS [9]).
2. **Enroll in the Apple Developer Program, 99 USD per year** [6]. An individual needs an Apple
   Account with two-factor authentication and a legal name (shown as the seller). An
   organization needs a legal entity, a D-U-N-S Number, a website on its domain and a work
   email. The fee waiver is only for nonprofits, schools and governments [7].
3. **Accept the agreements** in App Store Connect. A free app needs no bank or tax forms.
4. **Check the name.** "Manifold" may already be taken (App Store Connect tells you when you
   create the app record). Keep "ASME" out of the name and icon: ASME owns that mark and the
   Code.
5. **Create the app record** with the bundle id the pull request uses, and **sign in to Xcode**
   with your Apple Account.
6. **Test on your iPhone.** A free account works but its profile expires after 7 days [17];
   the paid program gives you TestFlight.
7. **Fill in the listing:** a privacy policy URL [18] (I can add a page to the site; Manifold
   collects nothing), App Privacy answers ("Data Not Collected"), the age rating questions,
   category (Education), description, support URL and iPhone screenshots.
8. **Answer the export compliance question** (Manifold uses no encryption of its own).
9. **Submit for review** and answer any questions.
10. **Every year:** renew, then rebuild and upload with the Xcode Apple requires [8].

Optional: if you want GitHub to upload builds, you create the App Store Connect API key and add
it to the repository's secrets yourself.

## Option C, a native Swift rewrite: not recommended

The solver, editor, charts, equations, B31 checks and 11 missions would all need a Swift copy,
and every physics fix would land twice. No Android or web from that code. Months of work, then
double maintenance.

## Who does what

| Me | You |
|---|---|
| All of phase 1; the Capacitor setup, code changes and CI job; the privacy policy page; the listing text | Enroll, pay, sign in and accept agreements; own or rent the Mac; test on your phone; take screenshots; upload; answer App Review |

## Suggested pull requests

1. Phase 1: manifest, icons, service worker, safe-area padding, share sheet, cache test.
2. Phase 2a: saved-data and file-export changes behind a check for "running inside the app".
3. Phase 2b: Capacitor project, `www/` copy script, macOS CI job, privacy policy page.

Each leaves the website working exactly as before.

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
