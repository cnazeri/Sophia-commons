# Version 1.1.0: Anthroposophy.world with AnthroChat (draft, 2026-12-23)

Send only after Apple and Google approve the current version (1.0.x as Sophia Commons).
The older files (app_store.md, play_console.md) record what was submitted for 1.0; this file is what changes for 1.1.
Bundle id, package name, scheme and sophiacommons.org links stay the same.

---------------------------------------------------------------------------
## Both stores: what changes

| Field | Now | 1.1.0 |
|---|---|---|
| App name (30 max) | Sophia Commons | Anthroposophy.world |
| Name under the icon | Sophia Commons | Anthroposophy (set in app.json, owner's choice) |
| Price | Free | Free, with in-app purchases (AnthroChat plan) |
| Privacy | as 1.0 | add purchases and AnthroChat questions (below) |

---------------------------------------------------------------------------
## App Store Connect

### App Information
- Name: Anthroposophy.world
- Subtitle (30 max, unchanged): Anthroposophy near you

### Subscriptions (Monetization > Subscriptions)
Make one subscription group, then two subscriptions in it. The product ids must match exactly, or purchases will not unlock AnthroChat.

- Subscription group reference name: AnthroChat
- Group display name (shown to people): AnthroChat plan

| Reference name | Product id | Duration | Price (US) |
|---|---|---|---|
| AnthroChat monthly | sc_chat_monthly | 1 month | $6.99 |
| AnthroChat yearly | sc_chat_yearly | 1 year | $59.99 |

For each subscription, English (U.S.) localization:
- Display name: AnthroChat monthly / AnthroChat yearly
- Description (55 max): Up to 100 questions a month, answers with links

Review information for each: a screenshot of the plan screen (Home > AnthroChat, after the 10 free questions) and this note:
"AnthroChat answers questions about Waldorf schools, biodynamic farms, events, doctors and books from the app's own directory, with a link to each source. Every account gets 10 free questions; the plan gives up to 100 a month."

Then add both subscriptions to the 1.1.0 version page ("In-App Purchases and Subscriptions") so they are reviewed with the build. First subscriptions must be sent with a new app version.

### Promotional text (170 max)
Find Waldorf schools, biodynamic farms, Camphill communities and events near you, and now ask a question and get an answer with links to the places themselves.

### What's New
Sophia Commons is now Anthroposophy.world. New: AnthroChat. Type a question about schools, farms, events, doctors or books and get an answer with links to the listings it comes from. Your first 10 questions are free.

### Description: add this paragraph after the first one
Ask a question. "Is there a Waldorf school near me?" "What's on this weekend?" "Which Rudolf Steiner book should I read first?" AnthroChat answers from the directory and events calendar, with a link to every place or page it mentions. Your first 10 questions are free; the AnthroChat plan gives up to 100 questions a month for $6.99 a month or $59.99 a year. Answers can be wrong, so check the listing before you go, and they are not medical advice.

And change every "Sophia Commons" in the description to "Anthroposophy.world".

### App Privacy: add to the 1.0 answers
| Data type | Used for | Linked to the person? | Tracking |
|---|---|---|---|
| Purchases > Purchase History (the AnthroChat plan) | App Functionality | Yes | No |
| User Content > Other User Content: also covers the questions typed into AnthroChat | App Functionality | Yes | No |

Questions are sent to Anthropic, the AI company that writes the answers, and are not used to train its models. The app keeps only a count of questions per account. This matches the privacy page and Settings > Privacy in the app.

### Notes for the reviewer: add
"New in 1.1: AnthroChat (Home > AnthroChat). It needs a free account; the test account above has questions left. Before the first question it shows a "Before you ask" screen that says questions go to an AI service and asks for permission (the service is Anthropic, named on the privacy page) (guideline 5.1.2(i)); nothing is sent until the person taps Agree and continue. To see it again, use a new test account or reinstall the app. Questions go to Anthropic's AI, which answers from our own directory and events and links to each source. The first 10 questions per account are free; after that the AnthroChat plan (auto-renewing subscription, sc_chat_monthly or sc_chat_yearly) can be bought with a sandbox account. Restore purchases is on the plan screen."

Before submitting: give the test account a fresh set of free questions so the reviewer does not hit the plan screen at once.

---------------------------------------------------------------------------
## Google Play Console

### Monetize > Products > Subscriptions
Same two products: sc_chat_monthly ($6.99, monthly, auto-renewing) and sc_chat_yearly ($59.99, yearly, auto-renewing). Each needs a base plan; no free trial (the 10 free questions are the trial). Name: AnthroChat monthly / AnthroChat yearly. Benefits line: Up to 100 questions a month, answers with links.

### Store listing
- App name: Anthroposophy.world
- Short description (80 max): Waldorf schools, biodynamic farms and events near you, and answers with links
- Full description: add the same AnthroChat paragraph as the App Store, and change "Sophia Commons" to "Anthroposophy.world".

### Release notes (500 max)
Sophia Commons is now Anthroposophy.world. New: AnthroChat. Type a question about schools, farms, events, doctors or books and get an answer with links to the listings it comes from. Your first 10 questions are free.

### Data safety: add to the 1.0 answers (Collected YES, Shared NO)
1. Financial info > Purchase history
   - Optional. Purposes: App functionality
2. App activity > Other user-generated content: also covers AnthroChat questions
   - Optional. Purposes: App functionality
   - Anthropic receives the questions as our service provider, which Google does not count as sharing.

### App content
- Generative AI: the app makes AI text answers. Declare it where Play asks about AI-generated content. Google's required in-app report: every answer has a Report link (sent to Admin > app feedback, marked [AnthroChat report]).
- Content rating: answer the questionnaire again if Play asks; the answers do not change (no chat between users, AI answers only about listings, events and books).

---------------------------------------------------------------------------
## Full description, English (both stores, 4000 max; written 2026-12-28)
Paste this as the whole description. It replaces the 1.0 text: new name, the AnthroChat paragraph, and the listing count (7,718 approved in 79 countries on 2026-12-28).

Anthroposophy.world is a free directory and events calendar for the anthroposophic community worldwide.

Find what's near you. Search nearly 8,000 Waldorf and Steiner schools, kindergartens, biodynamic farms, Camphill communities, Christian Community congregations, study groups, clinics, eurythmists and initiatives in 79 countries. Tap "Near me" to see the closest places, then call, email, visit the website or get directions.

Ask a question. "Is there a Waldorf school near me?" "What's on this weekend?" "Which Rudolf Steiner book should I read first?" AnthroChat is an AI assistant that answers from the directory and the events calendar, with a link to every place or page it mentions. Your first 10 questions are free. The AnthroChat plan gives you up to 100 questions a month for $6.99 a month or $59.99 a year. AI answers can be wrong, so check the listing before you go, and they are not medical advice.

See what's happening. The calendar brings together conferences, courses, festivals, lectures and study groups, in person and online. Each event shows the time where you are and the local time where it takes place. Add an event to your calendar, share it, or save it and get a reminder the day before.

Keep the year. The app follows the festivals of the year, from Advent and the Holy Nights to Easter, St. John's and Michaelmas, and shows each week's verse from Rudolf Steiner's Calendar of the Soul and the exercise for each day.

Read and listen to Rudolf Steiner. Search more than 6,600 of his lectures by subject, date, place or GA number, see what he said on this day, and browse his books and free audio recordings. Read links open the free texts at the Rudolf Steiner Archive.

Join the community board. Ask questions, share news and add a picture to your post.

Add your place. With a free account you can submit a school, farm, clinic or group to the directory.

Listen and read. New talks from anthroposophic YouTube channels, essays and podcasts, all in one place.

No ads. No account needed to browse. Available in English, German, Spanish and Russian.

---------------------------------------------------------------------------
## German, Spanish and Russian
The descriptions in descriptions/de.txt, es.txt and ru.txt already use the new name. Translations of What's New and the AnthroChat paragraph are to be added before submission.

---------------------------------------------------------------------------
## Open items before submitting 1.1.0
1. DONE 2026-12-23: Apple 5.1.2(i), a "Before you ask" screen asks for permission before the first question goes to Anthropic.
2. DONE 2026-12-23: Google AI-generated content policy, a Report link under each AnthroChat answer.
3. Payments: deploy revenuecat-webhook, set RC_WEBHOOK_AUTH, set up RevenueCat (entitlement "chat") and the store products above.
4. Merge feat/ai-chat, set CHAT_PAYWALL=1, then build: eas build --platform all --profile production (EAS raises the build numbers).
5. New screenshots: Home with the AnthroChat card, an AnthroChat answer with links, the plan screen.
