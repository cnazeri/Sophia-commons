# App Store Connect: text to paste (2026-12-02, first iPhone build)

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
- Content rights: "Does your app contain, show, or access third-party content?" YES. It shows public listing details and links to YouTube talks, podcasts and articles from their own sites; it does not host copies of them.
- Privacy policy URL: https://sophiacommons.org/privacy
- Copyright: 2026 Reform Industries LLC  (owner, 2026-12-03: the company on the Apple developer account)

---------------------------------------------------------------------------
## English (U.S.)

Subtitle (30 max):
Anthroposophy near you

Promotional text (170 max, can be changed any time without review):
Find Waldorf schools, biodynamic farms, Camphill communities and anthroposophic events near you, and follow the festivals of the year with the Calendar of the Soul.

Keywords (100 max, commas, no spaces after commas):
anthroposophy,waldorf,steiner,biodynamic,camphill,eurythmy,festivals,events,christian community

Description (4000 max):
Sophia Commons is a free directory and events calendar for the anthroposophic community worldwide.

Find what's near you. Search over 4,800 Waldorf and Steiner schools, kindergartens, biodynamic farms, Camphill communities, Christian Community congregations, study groups, clinics, eurythmists and initiatives in 79 countries. Tap "Near me" to see the closest places, then call, email, visit the website or get directions.

See what's happening. The calendar brings together conferences, courses, festivals, lectures and study groups, in person and online. Each event shows the time where you are and the local time where it takes place. Add an event to your calendar, share it, or save it and get a reminder the day before.

Keep the year. The app follows the festivals of the year, from Advent and the Holy Nights to Easter, St. John's and Michaelmas, and shows each week's verse from Rudolf Steiner's Calendar of the Soul and the exercise for each day.

Join the community board. Ask questions, share news and add a picture to your post.

Add your place. With a free account you can submit a school, farm, clinic or group to the directory.

Listen and read. New talks from anthroposophic YouTube channels, essays and podcasts, all in one place.

No ads. No account needed to browse. Available in English, German, Spanish and Russian.

Support URL: https://sophiacommons.org/about  (the About page; it lists hello@sophiacommons.org. Apple needs a web page, not an email)
Marketing URL: https://sophiacommons.org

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
| Contact Info > Email Address | App Functionality | Yes |
| Contact Info > Name (display name on the board) | App Functionality | Yes |
| Identifiers > User ID | App Functionality | Yes |
| Identifiers > Device ID (PostHog's random install ID) | Analytics | No |
| Location > Coarse Location | App Functionality | No |
| User Content > Photos or Videos (pictures on posts and listings) | App Functionality | Yes |
| User Content > Other User Content (board posts, comments, suggested places) | App Functionality | Yes |
| Usage Data > Product Interaction (anonymous PostHog stats, can be turned off in Settings) | Analytics | No |

Coarse location note: the app asks for approximate location only and does not store or send it. Apple still counts it if it leaves the phone; if PostHog does not receive it (it does not), you may leave Location unticked. Ticking it is the safer answer for review.

Do NOT tick: precise location, health, financial info, contacts, browsing history, search history, purchases, crash data, audio, emails or text messages (there are no private messages).

---------------------------------------------------------------------------
## Age rating

Answer the questionnaire this way:
- Violence, sexual content, profanity, horror, drugs, alcohol, gambling, contests: None.
- Medical or treatment information: None (clinics are listed, no medical advice).
- Unrestricted web access: No (links open in the browser or an in-app browser page; there is no free web browser in the app).
- User-generated content: YES (the community board). Apple then asks about moderation: the app has a report button, block a member, a word filter and admin removal; reports are reviewed within 24 hours.
- Messaging and chat: No private messages.
Expected result: 13+ (because of user-generated content).

---------------------------------------------------------------------------
## App Review Information

Sign-in required: YES (some features). Give a test account:
- User name: (make a separate test account, not your own)
- Password: (its password)

Contact: Cameron Nazeri, phone, hello@sophiacommons.org

Notes for the reviewer:
Sophia Commons is a free directory and events calendar for the anthroposophic community (Waldorf schools, biodynamic farms, Camphill communities and related groups). Browsing the directory, events, festivals and media needs no account. A free account is needed only to post on the community board and to suggest a new place; the test account above is already set up for that.

The community board has a report button on every post, members can block other members, a word filter screens new posts, and reports are reviewed within 24 hours. Members can delete their account in the app: Board > Account > Delete account.

Location is used only when you tap "Near me" or open the map, to sort places by distance; the app asks for approximate location. The calendar is used only when you tap "Add to calendar" and choose Apple Calendar. Notifications are local reminders for saved events, scheduled on the phone.

---------------------------------------------------------------------------
## Screenshots

Required: iPhone 6.9" display, 1320 x 2868 (portrait), 3 to 10 images.
Suggested five, same as Google Play: Home, Events, an event page, Directory with Near me, the Board with a post.
If the app stays available on iPad (supportsTablet: true in app.json), Apple also requires iPad 13" screenshots, 2064 x 2752.
