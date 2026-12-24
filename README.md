<p align="center">
  <img src="app/icons/icon-192.png" width="96" height="96" alt="Cadentia icon">
</p>

<h1 align="center">Cadentia: subscription tracker and renewal and expiry date reminder</h1>

<p align="center">
  <a href="https://hanish-tolana.github.io/subscription-tracker/media/explainer.mp4"><img src="docs/preview.gif" width="720" alt="Watch the 47-second explainer: countdown rings tick down, a liquid-glass date lens glides across the year, and the money view adds up what it all costs"></a><br>
  <sub><a href="https://hanish-tolana.github.io/subscription-tracker/media/explainer.mp4">▶ Watch the 47-second explainer</a></sub>
</p>

<p align="center">
  Never miss a renewal or expiry date again.<br>
  A private, offline tracker for passports, insurance, warranties and subscriptions: what is coming, what it all costs,
  which prices went up, and the documents that go with them, locked with a passphrase.
</p>

## Use it now

**[Open Cadentia in your browser →](https://hanish-tolana.github.io/subscription-tracker/)**

It works on phones, tablets and computers. There is no account and no sign-up. On a phone you can
use your browser's *Add to Home Screen* to install it like an app. It keeps working offline.

## Download

| System  | Download |
| ------- | -------- |
| Windows | [Cadentia-Windows-Setup.exe](https://github.com/hanish-tolana/subscription-tracker/releases/latest/download/Cadentia-Windows-Setup.exe) |
| Mac     | [Cadentia-Mac.dmg](https://github.com/hanish-tolana/subscription-tracker/releases/latest/download/Cadentia-Mac.dmg) (Apple silicon and Intel) |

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
- **Know what it all costs.** Add a cost and the money view shows your spend per month or per year, split by category,
  a bar for each of the next 12 months, the charges due in the next 30 days, prices that went up since you started
  tracking, free trials about to end, and what cancelling has saved you.
- **Find subscriptions in a bank statement.** Drop in a CSV export from your bank or card. Cadentia reads it on your
  device, spots charges that come back monthly, quarterly or yearly, and offers them as items with the real price,
  the last charge date and the next one. Charges that match something you already track update it instead.
- **Price history.** Every price change is kept, whether you typed it or a statement found it, so a card can say
  "+16% since Mar 2026".
- **Duplicate an item** to add a similar one in seconds, and see on the app icon how many items need attention (where the
  system supports badges).
- **Quick actions**: press Ctrl+K (⌘K on a Mac) to find any action by typing. Light, dark or automatic colours.
- **Cancel, and see the saving.** Mark a subscription cancelled and it leaves the countdowns and the calendar but keeps
  its history, with the yearly amount you no longer pay. Bring it back any time.
- **Free trials, shared costs and manage links.** Flag a trial so the date reads "Trial ends", say how many people share
  the cost to see your share, and keep the page where you manage or cancel it one tap away.
- **Documents, locked.** Attach the scan, the policy or the receipt to an item. Files are encrypted on your device with
  a passphrase you choose and never stored anywhere else. They open in the app and travel inside backups, still encrypted.
- **Duplicates.** When two items look like the same thing, both cards say so.
- **Spending report.** Download a CSV of every item, its share per year, the category totals, the savings and the
  12-month schedule, for any spreadsheet.
- **More than one currency.** Items can carry different currencies. Type your own exchange rates once and the totals
  come out in your home currency; without a rate, the other currency is shown alongside instead of being guessed.
- **Quick start templates** for common items, plus search and a category filter.
- **Delete with Undo.** Deleting or renewing an item shows a small message with an **Undo** button. With a keyboard, press
  **Ctrl+Z** (**⌘Z** on a Mac) while it shows.
- **Backup and restore** as a JSON file, to move your list to another device or browser. Attached documents are
  included, still encrypted.
- **Glass design** in light and dark mode, with liquid glass on the floating controls. It respects *Reduce motion*
  and is built to work with a keyboard and screen readers.

## How reminders work

Cadentia has no server, so it cannot send you messages by itself. Your own calendar does that job:

1. Click **Calendar** on an item, or **Add all to calendar**, to download a `.ics` calendar file.
2. Open the file. Apple Calendar and Outlook import it straight away. For Google Calendar, use
   *Settings → Import & export* on calendar.google.com.
3. Each date becomes an all-day event with an alert at 09:00 for every reminder you chose, for example 30 days and 7 days before.
   Repeating items repeat in your calendar too.

Your calendar reminds you even when Cadentia is closed. Google Calendar may replace the alerts in the file with
your default notification settings when it imports.

If you change an item later, download its calendar file again and import it. Each item keeps the same event ID,
which lets many calendar apps update the existing event. If yours adds a second copy, delete the old one.

You can also turn on **notifications** in Cadentia. When you open the app, it notifies you once a day about
anything inside its reminder window.

## How the statement import works

1. In your bank's or card's website or app, export a statement as a CSV file (usually under *Download*, *Export* or
   *Statements*). Three months or more works best, because a charge has to appear at least twice to count as recurring.
2. In Cadentia, open **Import a bank statement** and choose the file, or drop it on the page.
3. Cadentia works out which columns hold the date, the amount and the description, groups charges by merchant, and keeps
   the groups that come back on a regular rhythm: monthly, every 2 or 3 months, twice a year or yearly. Money coming in
   is ignored.
4. Untick anything that is not a subscription, fix a name or a category if you like, and add them. A charge that
   matches an item you already track updates that item's price, last charge and next date instead of making a copy.

The file is read in your browser and never uploaded. Nothing from it is kept except the charges behind each item you add.
Statements with unusual layouts may not be read; the message says what was found.

## Documents

Each item can hold up to 20 images or PDFs. The first time you attach one, you choose a passphrase. A key made from
it (PBKDF2, 310,000 rounds) encrypts every file with AES-256-GCM through the browser's own Web Crypto API before it is
stored in the browser's IndexedDB. The passphrase is never saved: it stays in memory until you lock the documents or
close the page, so if you forget it, nobody can open the files, Cadentia included. Backups carry the encrypted files
and restore them into a browser that uses the same passphrase.

## Privacy

Everything you enter is saved only in your browser's local storage, on your device. Cadentia has no account, no server,
no analytics and no trackers, and it makes no network requests apart from loading its own files. Bank statements are read
on your device and are not stored. Attached documents are encrypted before they are saved. Exchange rates are the ones
you type, because Cadentia never fetches anything. Notes you write on an item are included in the calendar file when you
export it, so leave secrets out of notes you plan to put in a shared calendar.

If you used this app when it was called Renewly, your list and locked documents move over by themselves the first time you
open Cadentia in the same browser, or on the same computer with the desktop app.

Clearing your browser data deletes your list, so download a backup now and then. If the list saved in your browser
ever can't be read, Cadentia keeps a copy of it and offers it as a download, instead of saving over it.

<!-- links -->
## Guides

- [Find subscriptions you forgot](https://hanish-tolana.github.io/subscription-tracker/guides/find-forgotten-subscriptions.html)
- [Track passport and warranty dates](https://hanish-tolana.github.io/subscription-tracker/guides/track-expiry-dates.html)

## More free apps

- [Photonym](https://github.com/hanish-tolana/photo-metadata-remover): EXIF Remover & Image Resizer
- [Heliogram](https://github.com/hanish-tolana/qr-file-transfer): Offline QR File Transfer & QR Code Generator
- [Covenara](https://github.com/hanish-tolana/grc-compliance-tracker): GRC Compliance Tracker
- [Drawgate](https://github.com/hanish-tolana/usb-port-blocker): USB Port Blocker & Data Leak Prevention
- [Hushpoint](https://github.com/hanish-tolana/env-secret-scanner): .env Checker & Secret Scanner
<!-- /links -->

## License

[MIT](LICENSE). The app uses the [Inter](https://rsms.me/inter/) typeface, under the SIL Open Font License
([app/fonts/OFL.txt](app/fonts/OFL.txt)).
