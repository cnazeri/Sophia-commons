# Version 1.1.0: Anthroposophy.world with Ask (draft, 2026-12-23)

Send only after Apple and Google approve the current version (1.0.x as Sophia Commons).
The older files (app_store.md, play_console.md) record what was submitted for 1.0; this file is what changes for 1.1.
Bundle id, package name, scheme and sophiacommons.org links stay the same.

---------------------------------------------------------------------------
## Both stores: what changes

| Field | Now | 1.1.0 |
|---|---|---|
| App name (30 max) | Sophia Commons | Anthroposophy.world |
| Name under the icon | Sophia Commons | Anthroposophy (set in app.json, owner's choice) |
| Price | Free | Free, with in-app purchases (Ask plan) |
| Privacy | as 1.0 | add purchases and Ask questions (below) |

---------------------------------------------------------------------------
## App Store Connect

### App Information
- Name: Anthroposophy.world
- Subtitle (30 max, unchanged): Anthroposophy near you

### Subscriptions (Monetization > Subscriptions)
Make one subscription group, then two subscriptions in it. The product ids must match exactly, or purchases will not unlock Ask.

- Subscription group reference name: Ask
- Group display name (shown to people): Ask plan

| Reference name | Product id | Duration | Price (US) |
|---|---|---|---|
| Ask monthly | sc_chat_monthly | 1 month | $7.99 |
| Ask yearly | sc_chat_yearly | 1 year | $69.99 |

For each subscription, English (U.S.) localization:
- Display name: Ask monthly / Ask yearly
- Description (55 max): Up to 100 questions a month, answers with links

Review information for each: a screenshot of the plan screen (Home > Ask a question, after the 10 free questions) and this note:
"Ask answers questions about Waldorf schools, biodynamic farms, events, doctors and books from the app's own directory, with a link to each source. Every account gets 10 free questions; the plan gives up to 100 a month."

Then add both subscriptions to the 1.1.0 version page ("In-App Purchases and Subscriptions") so they are reviewed with the build. First subscriptions must be sent with a new app version.

### Promotional text (170 max)
Find Waldorf schools, biodynamic farms, Camphill communities and events near you, and now ask a question and get an answer with links to the places themselves.

### What's New
Sophia Commons is now Anthroposophy.world. New: Ask. Type a question about schools, farms, events, doctors or books and get an answer with links to the listings it comes from. Your first 10 questions are free.

### Description: add this paragraph after the first one
Ask a question. "Is there a Waldorf school near me?" "What's on this weekend?" "Which Rudolf Steiner book should I read first?" Ask answers from the directory and events calendar, with a link to every place or page it mentions. Your first 10 questions are free; the Ask plan gives up to 100 questions a month for $7.99 a month or $69.99 a year. Answers can be wrong, so check the listing before you go, and they are not medical advice.

And change every "Sophia Commons" in the description to "Anthroposophy.world".

### App Privacy: add to the 1.0 answers
| Data type | Used for | Linked to the person? | Tracking |
|---|---|---|---|
| Purchases > Purchase History (the Ask plan) | App Functionality | Yes | No |
| User Content > Other User Content: also covers the questions typed into Ask | App Functionality | Yes | No |

Questions are sent to Anthropic, the AI company that writes the answers, and are not used to train its models. The app keeps only a count of questions per account. This matches the privacy page and Settings > Privacy in the app.

### Notes for the reviewer: add
"New in 1.1: Ask (Home > Ask a question). It needs a free account; the test account above has questions left. Before the first question it shows a "Before you ask" screen that says questions go to an AI service and asks for permission (the service is Anthropic, named on the privacy page) (guideline 5.1.2(i)); nothing is sent until the person taps Agree and continue. To see it again, use a new test account or reinstall the app. Questions go to Anthropic's AI, which answers from our own directory and events and links to each source. The first 10 questions per account are free; after that the Ask plan (auto-renewing subscription, sc_chat_monthly or sc_chat_yearly) can be bought with a sandbox account. Restore purchases is on the plan screen."

Before submitting: give the test account a fresh set of free questions so the reviewer does not hit the plan screen at once.

---------------------------------------------------------------------------
## Google Play Console

### Monetize > Products > Subscriptions
Same two products: sc_chat_monthly ($7.99, monthly, auto-renewing) and sc_chat_yearly ($69.99, yearly, auto-renewing). Each needs a base plan; no free trial (the 10 free questions are the trial). Name: Ask monthly / Ask yearly. Benefits line: Up to 100 questions a month, answers with links.

### Store listing
- App name: Anthroposophy.world
- Short description (80 max): Waldorf schools, biodynamic farms and events near you, and answers with links
- Full description: add the same Ask paragraph as the App Store, and change "Sophia Commons" to "Anthroposophy.world".

### Release notes (500 max)
Sophia Commons is now Anthroposophy.world. New: Ask. Type a question about schools, farms, events, doctors or books and get an answer with links to the listings it comes from. Your first 10 questions are free.

### Data safety: add to the 1.0 answers (Collected YES, Shared NO)
1. Financial info > Purchase history
   - Optional. Purposes: App functionality
2. App activity > Other user-generated content: also covers Ask questions
   - Optional. Purposes: App functionality
   - Anthropic receives the questions as our service provider, which Google does not count as sharing.

### App content
- Generative AI: the app makes AI text answers. Declare it where Play asks about AI-generated content. Google's required in-app report: every answer has a Report link (sent to Admin > app feedback, marked [Ask report]).
- Content rating: answer the questionnaire again if Play asks; the answers do not change (no chat between users, AI answers only about listings, events and books).

---------------------------------------------------------------------------
## German, Spanish and Russian
The descriptions in descriptions/de.txt, es.txt and ru.txt already use the new name. Translations of What's New and the Ask paragraph are to be added before submission.

---------------------------------------------------------------------------
## Open items before submitting 1.1.0
1. DONE 2026-12-23: Apple 5.1.2(i), a "Before you ask" screen asks for permission before the first question goes to Anthropic.
2. DONE 2026-12-23: Google AI-generated content policy, a Report link under each Ask answer.
3. Payments: deploy revenuecat-webhook, set RC_WEBHOOK_AUTH, set up RevenueCat (entitlement "chat") and the store products above.
4. Merge feat/ai-chat, set CHAT_PAYWALL=1, then build: eas build --platform all --profile production (EAS raises the build numbers).
5. New screenshots: Home with the Ask card, an Ask answer with links, the plan screen.
