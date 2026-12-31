# Birthdays

Requested 2026-12-31: "Keep reminder of birthdays in calendar. When the
app opens there will be a celebration message on screen with fireworks
lay over and prompt to send message to the contact."

## What shipped

- **Calendar → 🎂 Add birthday**: name, day/month, optional birth year
  (shows "turns N"), optional linked Ksri 1:1 chat, optional note.
  Edit/delete from the Upcoming birthdays list; search by name/note.
- **Yearly repeat**: birthdays show as a 🎂 marker on the calendar
  month grid every year, in the selected day's list, and in
  **Upcoming birthdays** sorted by next occurrence. 29 February
  birthdays celebrate on 28 February in non-leap years.
- **Easy add**: Calendar button, contact profile (🎂 Add/Edit
  birthday), and New chat → Add birthday reminder.
- **Celebration overlay on app open**: once per day per birthday
  (resuming the app does not re-show a handled birthday). Full-screen
  matte card, "🎂 Happy Birthday, <name>!", finite canvas fireworks
  (~6 seconds, soft clay/gold/sage, no strobe), then rest.
  Elder mode / reduced-motion: still card, no animation.
  - **Send message** opens the linked chat with an editable birthday
    wish prefilled in the composer (existing draft is kept, wish
    appended). Unlinked birthdays open New chat to find the person.
  - **Remind later** snoozes 2 hours. **Close** marks today done.
  - Multiple birthdays the same day queue one after another.
  - Adding a birthday dated today celebrates immediately, so it can
    be tested straight away.
- **Birthday-morning notification**: 9:00 AM local notification on
  the day, scheduled only when notification permission is already
  granted (no surprise prompt); tapping it opens the celebration.
  Rescheduled on save/delete/app open.

## Privacy

Birthdays live only in `ksri_birthdays_v1` on this phone and in the
complete backup (`backup-complete.js` stores). Nothing is written to
Firestore or shared with the contact.

## Phone test

Calendar → 🎂 Add birthday with today's date, linked to a chat →
celebration with fireworks appears → Send message → wish prefilled
in that chat → edit and send. Reopen Ksri: no repeat celebration
today. Check the 🎂 marker on the calendar and Upcoming list.
