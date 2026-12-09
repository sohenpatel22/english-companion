# English Companion

I built this for my mum. She speaks Hindi and Gujarati, can read some English, and wants to get comfortable speaking it. I wanted something patient, aimed at her level, and free to run.

## What it does

- **Lessons** on everyday things (family, shopping, the doctor), or any topic she types in
- **Talk** with the tutor, by voice or keyboard, including a few role-plays
- **Say it** practice that checks whether a sentence came through
- **My words**, a small spaced repetition list
- Explanations in Hindi, Gujarati or both

## How it works

It's a plain HTML/CSS/JavaScript web app served by one Cloudflare Worker. There's no framework, build step or database. Progress stays in the browser.

| Job | What does it |
|---|---|
| Lessons and chat | Gemma 4 26B on Workers AI |
| Speech to text | Whisper large v3 turbo |
| Reading aloud | The device's built-in voice |
| Backup (optional) | gpt-oss-120b on Groq |

```
public/    the app itself
src/       worker API and the tutor prompts
scripts/   demo server and icon generator
test/      tests
```

## Running it

To click around without any account (the tutor gives canned replies):

```
npm run demo
```

For the real models you need a free Cloudflare account:

```
npx wrangler@4 login
npm run dev
```

## Deploying

```
npm run deploy
npx wrangler@4 secret put APP_PASSCODE
```

The passcode is optional but recommended, otherwise anyone with the link can use up your daily allowance. Enter the same one in the app under Settings. For the Groq backup, add a `GROQ_API_KEY` secret the same way.

On the free Workers plan you can't be billed. If the daily limit runs out, the app asks you to try again later.

To install it, open the link in Chrome on Android and choose "Install app", or in Edge on Windows go to Apps > "Install this site as an app".

### App stores

- **Microsoft Store:** free. Register at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com), then package the site with [PWABuilder](https://www.pwabuilder.com). The privacy page is at `/privacy.html`.
- **Google Play:** $25 once, plus a closed test for new personal accounts. PWABuilder makes this package too; put its `assetlinks.json` in `public/.well-known/`.

## Status

Early days. The tests and demo mode work, but I still need to try it with the real models and a real microphone, and check how natural the Gujarati and Hindi sound.

## Tests

```
npm test
```
