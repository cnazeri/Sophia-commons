# App Store Connect: text to paste (2026-12-02, first iPhone build)

STATUS 2026-12-05: version 1.0 (build 5) submitted for review. The sections below are what was actually entered.

Where each part goes:
- App Information (left menu): name, subtitle, category, age rating, privacy policy URL.
- Pricing and Availability: Free, all countries.
- App Privacy: the privacy answers below.
- iOS App > 1.0 Prepare for Submission: screenshots, promotional text, description, keywords, support and marketing URLs, review notes, the build.
- Other languages: top right language menu on the version page > add German, Spanish, Russian. The long descriptions are the same text as Google Play (mobile/store/play_console.md).

Same facts as the Google Play listing (build 11). Keep both stores in step when one changes.

---------------------------------------------------------------------------
## App Information

- Name (30 max): Sophia Commons
- Bundle ID: org.sophiacommons.app
- SKU: sophiacommons
- Primary language: English (U.S.)
- Primary category: Lifestyle
- Secondary category: Education
- Content rights: "Yes, it contains, shows, or accesses third-party content, and I have the necessary rights". It shows public listing details and links to YouTube talks, podcasts and articles from their own sites; it does not host copies of them.
- Privacy policy URL: https://sophiacommons.org/privacy
- Copyright: 2026 Reform Industries LLC  (owner, 2026-12-03: the company on the Apple developer account)

---------------------------------------------------------------------------
## English (U.S.)

Subtitle (30 max):
Anthroposophy near you

Promotional text (170 max, can be changed any time without review):
Find Waldorf schools, biodynamic farms, Camphill communities and anthroposophic events near you, and follow the festivals of the year with the Calendar of the Soul.

Keywords (100 max, commas, no spaces after commas). "anthroposophy" is left out because Apple already indexes the subtitle:
waldorf,steiner,biodynamic,camphill,eurythmy,festivals,events,lectures,christian community,school

Description (4000 max):
Sophia Commons is a free directory and events calendar for the anthroposophic community worldwide.

Find what's near you. Search more than 8,000 Waldorf and Steiner schools, kindergartens, biodynamic farms, Camphill communities, Christian Community congregations, study groups, clinics, eurythmists and initiatives in 79 countries. Tap "Near me" to see the closest places, then call, email, visit the website or get directions.

See what's happening. The calendar brings together conferences, courses, festivals, lectures and study groups, in person and online. Each event shows the time where you are and the local time where it takes place. Add an event to your calendar, share it, or save it and get a reminder the day before.

Keep the year. The app follows the festivals of the year, from Advent and the Holy Nights to Easter, St. John's and Michaelmas, and shows each week's verse from Rudolf Steiner's Calendar of the Soul and the exercise for each day.

Read and listen to Rudolf Steiner. Search more than 6,600 of his lectures by subject, date, place or GA number, see what he said on this day, and browse his books and free audio recordings. Read links open the free texts at the Rudolf Steiner Archive.

Join the community board. Ask questions, share news and add a picture to your post.

Add your place. With a free account you can submit a school, farm, clinic or group to the directory.

Listen and read. New talks from anthroposophic YouTube channels, essays and podcasts, all in one place.

No ads. No account needed to browse. Available in English, German, Spanish and Russian.

Support URL: https://sophiacommons.org/about  (the About page; it lists hello@sophiacommons.org. Apple needs a web page, not an email)
Marketing URL: https://sophiacommons.org/app  (the app landing page, app.html, added in v1.140.6)
User Privacy Choices URL: left blank (optional)

---------------------------------------------------------------------------
## Deutsch

Untertitel: Anthroposophie in Ihrer Nähe
Werbetext: Waldorfschulen, Demeter-Höfe, Camphill-Gemeinschaften und anthroposophische Veranstaltungen in Ihrer Nähe, dazu die Feste des Jahres und der Seelenkalender.
Schlüsselwörter: Anthroposophie,Waldorfschule,Steiner,Demeter,biodynamisch,Camphill,Eurythmie,Christengemeinschaft
Beschreibung: the German full description in play_console.md.

## Español

Subtítulo: Antroposofía cerca de ti
Texto promocional: Escuelas Waldorf, granjas biodinámicas, comunidades Camphill y eventos antroposóficos cerca de usted, con las fiestas del año y el Calendario del Alma.
Palabras clave: antroposofía,Waldorf,Steiner,biodinámica,Camphill,euritmia,festividades,Comunidad de Cristianos
Descripción: the Spanish full description in play_console.md.

## Русский

Подзаголовок: Антропософия рядом
Рекламный текст: Вальдорфские школы, биодинамические фермы, общины Кэмпхилл и антропософские события рядом с вами, праздники года и "Календарь души".
Ключевые слова: антропософия,вальдорф,Штейнер,биодинамика,Кэмпхилл,эвритмия,школа,праздники,Христианская община
Описание: the Russian full description in play_console.md.

---------------------------------------------------------------------------
## App Privacy (same facts as Google Play Data safety)

"Do you or your third-party partners collect data from this app?" YES

Tick these data types. For each, Apple asks three things: how it is used, whether it is linked to the person, and whether it is used for tracking. Tracking is NO for every one (no ads, no data brokers).

| Data type | Used for | Linked to the person? |
|---|---|---|
| Contact Info > Email Address | App Functionality, Developer's Advertising or Marketing (the weekly newsletter opt-in) | Yes |
| Contact Info > Name (display name on the board, event sign-ups) | App Functionality | Yes |
| Contact Info > Phone Number (contact phone on posted events, jobs and places) | App Functionality | Yes |
| Identifiers > User ID | App Functionality | Yes |
| Identifiers > Device ID (PostHog's random install ID) | Analytics | No |
| Location > Coarse Location | App Functionality | No |
| User Content > Photos or Videos (pictures on posts and listings) | App Functionality | Yes |
| User Content > Other User Content (board posts, comments, suggested places) | App Functionality | Yes |
| Usage Data > Product Interaction (anonymous PostHog stats, can be turned off in Settings) | Analytics | No |

Coarse location note: the app asks for approximate location only and does not store or send it. Apple still counts it if it leaves the phone; if PostHog does not receive it (it does not), you may leave Location unticked. Ticking it is the safer answer for review.

Search History is NOT ticked: the search event records only where a search happened, never the words.
Do NOT tick: precise location, health, financial info, contacts, browsing history, search history, purchases, crash data, audio, emails or text messages (there are no private messages).

---------------------------------------------------------------------------
## Age rating (the questionnaire as answered 2026-12-05)

In-app controls: Parental Controls No, Age Assurance No.
Capabilities: Unrestricted Web Access No; User-Generated Content Yes; Social Media Yes (the Board is a public feed);
Social Media Disabled for Users Under 13 No; Messaging and Chat No (the old chat rooms are read-only); Shared Location No;
Advertising No.
Mature themes: Profanity None; Horror None; Alcohol, Tobacco or Drug References Infrequent (biodynamic wineries in the
directory). Dating No.
Medical or Treatment Information None (remedies are listed by name only, never indications or doses); Health or Wellness
Topics Yes (daily soul exercises, Calendar of the Soul).
Sexuality or Nudity: None for all three.
Expected result: 13+.

---------------------------------------------------------------------------
## App Review Information

Sign-in required: YES (some features). Give a test account:
- User name: (make a separate test account, not your own)
- Password: (its password)

Contact: Cameron Nazeri, phone, hello@sophiacommons.org

Notes for the reviewer (as submitted):
Sophia Commons is a free directory and events calendar for the anthroposophic community (Waldorf schools, biodynamic farms, Camphill communities, Christian Community congregations and related groups). Browsing the directory, events, festivals and media needs no account. A free account is needed only to post on the community board and to suggest a new place; the test account above is already set up for that.

Events tab: a worldwide calendar of anthroposophic conferences, courses, festivals, lectures and study groups, in person and online. Each event shows the time where you are and the local time where it takes place. From an event page you can add it to Apple Calendar, share it, or save it for a reminder the day before. The Home tab also shows the festivals of the year (Advent, Easter, St. John's, Michaelmas) and each week's verse from Rudolf Steiner's Calendar of the Soul.

How to test: no special settings or hardware are needed. Home > Near me (or Directory > Near me) asks for approximate location and lists the closest places; if you decline, you can search by name or city instead. Events > tap any event > Add to calendar or Save. Board > sign in with the test account > create a post with a picture; tap Report on any post to report it or block the member.

The community board has a report button on every post, members can block other members, a word filter screens new posts, and reports are reviewed within 24 hours. Members can delete their account in the app: Settings > Account > Delete account (also under Board > Account).

Location is used only when you tap "Near me" or open the map, to sort places by distance; the app asks for approximate location. The calendar is used only when you tap "Add to calendar" and choose Apple Calendar. Notifications are local reminders for saved events, scheduled on the phone.

---------------------------------------------------------------------------
## Screenshots

Uploaded 2026-12-05: Home, Events, Directory, Map, News, made from the iPhone screenshots IMG_7717-7720 and 7723.
All sizes are in ~/Desktop/SophiaCommons-iPhone-screenshots/ (one folder per display; not in the repo):
- 6.9" accepts 1320x2868, 1290x2796, 1260x2736. 6.5" accepts 1284x2778, 1242x2688. 6.3" accepts 1206x2622, 1179x2556.
- The originals are only 591x1280, so they look a little soft; retake full-size screenshots for the next version.
The app is iPhone only (supportsTablet: false), so no iPad screenshots.
Header and Search Results creative asset (optional): app-store-banner/banner-5244x2950.png (also 3840x1646).

## For 1.0.1 (ready 2026-12-05; send after Apple approves 1.0)
- Done in the code: Rudolf Steiner's works screen (Media tab and Home), and back buttons show just an arrow (the "< index" fix).
- app.json version is 1.0.1. EAS raises the build numbers itself (iOS 6, Android 13).
- Build and send: `eas build --platform ios --profile production`, then `eas submit --platform ios`. Same for android.
- App Store Connect: + Version 1.0.1, pick the build. The descriptions above and in play_console.md already have the Steiner paragraph.
- What's New: Rudolf Steiner's works: search more than 6,600 lectures by subject, date, place or GA number, see what he said on this day, and browse his books and free audio. Back buttons now show just an arrow.
