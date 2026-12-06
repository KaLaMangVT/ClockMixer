# ClockMixer User Guide

[ภาษาไทย](user-guide-th.md) · [Back to home](../README.md)

## Contents
1. [Install](#1-install)
2. [Your first clock](#2-your-first-clock)
3. [Move, resize and the right-click menu](#3-move-resize-and-the-right-click-menu)
4. [Clock types](#4-clock-types)
5. [Editing a clock](#5-editing-a-clock)
6. [Ticker slides](#6-ticker-slides)
7. [Countdown, stopwatch and alarm](#7-countdown-stopwatch-and-alarm)
8. [OBS / Streamlabs](#8-obs--streamlabs)
9. [Presets](#9-presets)
10. [Settings](#10-settings)
11. [FAQ](#11-faq)

---

## 1. Install

- **Microsoft Store:** install from the [Store page](https://apps.microsoft.com/detail/9P707F7VPXP3). Updates are automatic.
- **Portable file (testers):** double-click `ClockMixer-x.y.z-portable.exe`, no install needed. It keeps its data in a `ClockMixerData` folder next to the file; copy both to move to another PC.
  - The first time, Windows SmartScreen may warn you: click **More info → Run anyway**.

Requires Windows 10 or 11 (64-bit).

## 2. Your first clock

1. Open ClockMixer: the manager window appears.
2. Click **New clock**, pick a style (theme), then a clock type.
3. The widget appears on your desktop. Drag it where you like.

Each clock is its own window and you can make as many as you want. Everything saves automatically.

## 3. Move, resize and the right-click menu

- **Move:** drag the clock.
- **Resize:** drag the bottom-right corner, or Ctrl + mouse wheel.
- **Double-click:** open that clock's editor.
- **Right-click:** edit, always on top, lock (click-through), show in taskbar, hide controls, control buttons position, opacity, size, export HTML, duplicate, hide, delete.

> Locked a clock click-through and can't click it? Right-click the tray icon (bottom-right of the screen) and choose **Unlock all**.

## 4. Clock types

| Type | What it is |
|---|---|
| Digital | Time and date, 12/24-hour, any time zone |
| Flip clock | Digit cards that flip down as the time changes |
| 7-segment LCD | LCD-style digits with faint unlit segments, AM/PM, small seconds |
| Digital / Flip / LCD + ticker | The time with a sliding line below (see section 6) |
| Analog | Adjustable dial, numbers and hands |
| Time rings | Hours, minutes and seconds as filling rings |
| Word clock | The time spelled out in English on a letter grid (5-minute steps, corner dots add the minutes) |
| Binary | Each digit as binary dots |
| Date | 10 languages, Buddhist year option |
| World clock | Several time zones in one widget |
| Countdown | Up to 99 hours, quick-pick buttons, alert sound |
| Stopwatch | With laps; copy the lap table |
| Alarm | Weekday repeat and snooze |

## 5. Editing a clock

Double-click a widget, or click the clock in the manager. The editor has three tabs.

**General:** name, time zone, 12/24-hour, seconds, date (DMY/MDY/YMD, pattern, language, Buddhist year) and options for that clock type.
- **Split date into new widget** makes a separate date widget.

**Design:**
- **Themes:** click **All themes** to preview every theme before you pick.
- **Font:** any font on your PC, or type a font name. Installed a new font? Click rescan ↻.
- **Background:** solid, gradient, **image** (with a darken slider), transparent, green screen.
- Colours, border, corner radius, shadow/glow, fixed-width digits (stops the frame from jumping).
- Flip clocks have a card colour; time rings have a seconds-ring colour.

**Window:** always on top, click-through lock, show in taskbar, hide controls, control buttons below or inside the clock, opacity.

## 6. Ticker slides

For the three "+ ticker" types. Add as many slides as you like:
- **Social:** pick a platform (Twitch, YouTube, Kick, TikTok, X, Instagram, SOOP, SociaBuzz and many more) and type your name; the icon is added for you.
- **Text:** with an optional highlighted label, e.g. `Art` + `#my_fanart`.
- **Image:** your own PNG.
- **Date.**

Choose the transition (slide ↑↓←→ / random, fade, cut), time per slide, shuffle and text size.

**My platforms** (Settings): add a platform that isn't listed, with your own icon, or **Import icon pack (folder)** with files named after platforms, e.g. `youtube.png`, `twitch.png`.

## 7. Countdown, stopwatch and alarm

- Hover a widget to see Start / Pause / Reset / Lap and the quick-pick buttons.
- Edit the countdown's quick-pick buttons in the General tab.
- Sounds play from the main app even while it sits in the tray.
- An alarm with no days selected rings once and then switches off.
- Timers keep their state when you restart the app.

## 8. OBS / Streamlabs

**Option 1: Window Capture (transparent background)**
1. Add a **Window Capture** and pick `ClockMixer – <clock name>`.
2. Set Capture Method to **Windows 10 (1903 and up)**.
3. If OBS can't find the window, turn on **Show in taskbar** in the Window tab.

**Option 2: Green screen.** Choose the green-screen background and add a **Chroma Key** filter in OBS.

**Option 3: Browser Source**
1. Right-click the widget → **Export HTML**. You get one `.html` file with the design and images built in.
2. In OBS add a **Browser Source**, tick **Local file** and pick that file.
3. When opened as a URL you can add `?controls=0` (hide buttons) or `?sound=0` (mute).
- The fonts you use must be installed on the PC running OBS.

> The control buttons sit in their own row under the clock, so they are easy to crop off in OBS, or you can hide them.

## 9. Presets

- **Save as preset:** keep a design and its settings for new clocks.
- **Export file:** a `.clockmixer.json` file (images and platform icons included) to share with friends.
- **Import preset:** on the New clock page.

## 10. Settings

- Language (English / ไทย)
- Launch with Windows, start hidden (widgets only), keep running in the tray when the window is closed
- Default design for new clocks
- Platform icons / My platforms
- **Open data folder** and clean up unused images

## 11. FAQ

**My clock goes behind other windows.** Turn on **Always on top**. Some full-screen games cover everything: use borderless/windowed mode.

**A font I just installed isn't listed.** Click rescan ↻, or type the font name.

**I can't click my clock at all.** It's probably locked click-through: right-click the tray icon → **Unlock all**.

**Move my setup to a new PC.** Export presets, or copy the data folder (Settings → Open data folder).

**Found a bug?** [Report it here](https://github.com/KaLaMangVT/ClockMixer/issues/new/choose) with your ClockMixer version, the steps and a screenshot.
