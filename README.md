<p align="center">
  <img src="app/icons/icon-192.png" width="96" height="96" alt="Renewly icon">
</p>

<h1 align="center">Renewly</h1>

<p align="center">
  <a href="https://hanish-tolana.github.io/renewly/media/explainer.mp4"><img src="docs/preview.gif" width="720" alt="Watch the 37-second explainer: countdown rings tick down and a liquid-glass date lens glides across the year"></a><br>
  <sub><a href="https://hanish-tolana.github.io/renewly/media/explainer.mp4">▶ Watch the 37-second explainer</a></sub>
</p>

<p align="center">
  Never miss a renewal or expiry date again.<br>
  A private, offline tracker for passports, insurance, warranties, subscriptions and anything else that expires or renews.
</p>

## Use it now

**[Open Renewly in your browser →](https://hanish-tolana.github.io/renewly/)**

It works on phones, tablets and computers. There is no account and no sign-up. On a phone you can
use your browser's *Add to Home Screen* to install it like an app. It keeps working offline.

## Download

| System  | Download |
| ------- | -------- |
| Windows | [Renewly-Windows-Setup.exe](https://github.com/hanish-tolana/renewly/releases/latest/download/Renewly-Windows-Setup.exe) |
| Mac     | [Renewly-Mac.dmg](https://github.com/hanish-tolana/renewly/releases/latest/download/Renewly-Mac.dmg) (Apple silicon and Intel) |

The desktop apps are not code-signed yet, so your computer will warn you the first time:

- **Windows:** SmartScreen says "Windows protected your PC". Click **More info**, then **Run anyway**.
- **Mac:** macOS says it can't verify the developer. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.

## What it does

- **A countdown ring on every item.** Each ring is full while the date is far away and empties as it gets close. It turns amber
  inside your reminder window and red once the date has passed, with the time left in the middle.
- **Next up.** The most urgent item sits at the top with a big ring, **Mark renewed** and **Calendar** buttons, and the two after it.
- **Your next 12 months on one timeline.** Drag it, scroll it or use the arrow keys. A floating date lens follows your pointer,
  and choosing an item jumps to its card. Overdue items wait at the left edge in red.
- **One list for everything that expires**: ID cards, passports, driver's licences, visas, car and health insurance, warranties, subscriptions, domain names, memberships, vehicle registration and more.
- **See what needs attention first.** Items are sorted by urgency and colour-coded (overdue, due soon, later) with a plain countdown such as "in 12 days" or "3 days ago".
- **Repeating dates**: monthly, every 3 or 6 months, yearly, or every N months or years. Month-end dates stay correct, so the 31st becomes the 30th or the 28th in shorter months and goes back to the 31st afterwards.
- **Subscriptions that renew by themselves** roll forward on their own. Things you renew by hand stay overdue until you click **Mark renewed**.
- **Know what you spend.** Add a cost and Renewly shows the yearly total of your recurring items, per currency.
- **Quick start templates** for common items, plus search and a category filter.
- **Delete with Undo.** Deleting or renewing an item shows a small message with an **Undo** button. With a keyboard, press
  **Ctrl+Z** (**⌘Z** on a Mac) while it shows.
- **Backup and restore** as a JSON file, to move your list to another device or browser.
- **Glass design** in light and dark mode, with liquid glass on the floating controls. It respects *Reduce motion*
  and is built to work with a keyboard and screen readers.

## How reminders work

Renewly has no server, so it cannot send you messages by itself. Your own calendar does that job:

1. Click **Calendar** on an item, or **Add all to calendar**, to download a `.ics` calendar file.
2. Open the file. Apple Calendar and Outlook import it straight away. For Google Calendar, use
   *Settings → Import & export* on calendar.google.com.
3. Each date becomes an all-day event with an alert at 09:00 for every reminder you chose, for example 30 days and 7 days before.
   Repeating items repeat in your calendar too.

Your calendar reminds you even when Renewly is closed. Google Calendar may replace the alerts in the file with
your default notification settings when it imports.

If you change an item later, download its calendar file again and import it. Each item keeps the same event ID,
which lets many calendar apps update the existing event. If yours adds a second copy, delete the old one.

You can also turn on **notifications** in Renewly. When you open the app, it notifies you once a day about
anything inside its reminder window.

## Privacy

Everything you enter is saved only in your browser's local storage, on your device. Renewly has no account, no server,
no analytics and no trackers, and it makes no network requests apart from loading its own files. Notes you write on an item are
included in the calendar file when you export it, so leave secrets out of notes you plan to put in a shared calendar.

Clearing your browser data deletes your list, so download a backup now and then. If the list saved in your browser
ever can't be read, Renewly keeps a copy of it and offers it as a download, instead of saving over it.

## Run it locally

The web app is plain HTML, CSS and JavaScript with no build step:

```sh
python -m http.server 8080 -d app
# or: npx serve app
```

Then open http://localhost:8080.

## Build the desktop apps

```sh
npm install
npm start        # run the desktop app
npm run dist     # build an installer for your system into dist/
```

Installers for Windows and Mac are built automatically by GitHub Actions when a version tag such as `v1.0.0` is pushed,
and attached to the [latest release](https://github.com/hanish-tolana/renewly/releases/latest).

## Tests

```sh
npm test
```

The tests cover the date maths (month ends, leap years, next occurrence), the calendar file (escaping,
line folding, repeat rules, alerts), yearly cost totals, backup import, and the countdown ring and timeline layout.

## Explainer video

The video is made from [`media/explainer.html`](media/explainer.html), a page drawn with the app's own styles.
[`media/README.md`](media/README.md) says how to render it again.

## License

[MIT](LICENSE). The app uses the [Inter](https://rsms.me/inter/) typeface, under the SIL Open Font License
([app/fonts/OFL.txt](app/fonts/OFL.txt)).
