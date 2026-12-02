# ClockMixer

ClockMixer new Version: customisable desktop clock widgets (digital, analog, ticker, world clock, countdown, stopwatch, alarm). Works with OBS.

| | |
|---|---|
| Creator | KaLaMangVT |
| GitHub | https://github.com/KaLaMangVT/ClockMixer |
| Donate | https://sociabuzz.com/kalamangvt/donate |
| YouTube | https://www.youtube.com/@KaLaMangVT |
| License | GPL-3.0 (see `LICENSE`) |

ClockMixer เวอร์ชันใหม่ เขียนด้วย Electron ล้วนๆ แอปนี้**ไม่มีไลบรารีภายนอกตอนรันเลย** (ไม่มี Newtonsoft หรือ native module ใดๆ)
ไฟล์ที่ถูกแพ็กลงไปมีแค่ Electron กับโค้ดในโฟลเดอร์ `src/` เท่านั้น จึงไม่มีไลบรารีอะไรให้ติดปัญหาตอนตรวจรับรองของ Microsoft Store

## เริ่มใช้งาน

```bash
npm install
npm start
```

ภาษาเริ่มต้นเป็นอังกฤษ เปลี่ยนเป็นไทยได้ที่ Settings → Language

## คำสั่ง Build

| คำสั่ง | ไฟล์ Windows | ผลลัพธ์ (ในโฟลเดอร์ `dist/`) |
|---|---|---|
| `npm run build` | ดับเบิลคลิก `build.bat` | **build แบบปกติ**: `ClockMixer-<ver>-portable.exe` (ไม่ต้องติดตั้ง) + `ClockMixer Setup <ver>.exe` (ตัวติดตั้ง) |
| `npm run build:portable` | – | เฉพาะไฟล์ portable |
| `npm run build:installer` | – | เฉพาะตัวติดตั้ง NSIS |
| `npm run build:store` | ดับเบิลคลิก `build-store.bat` | **Microsoft Store**: `ClockMixer <ver>.appx` |

ก่อน build ใหม่ทุกครั้ง ให้เพิ่ม `version` ใน `package.json` และลบโฟลเดอร์ `dist/` เก่าทิ้ง

## ฟีเจอร์ (เทียบกับคอนเซ็ปเดิม)

| คอนเซ็ปเดิม | ใน ClockMixer ใหม่ |
|---|---|
| Type: Analog / Digital | นาฬิกาเข็ม, ดิจิทัล + วันที่, เวลาโลก, นับถอยหลัง, จับเวลา Lap, นาฬิกาปลุก |
| Resize / Move | ลากตัวนาฬิกาเพื่อย้าย ลากมุมขวาล่างหรือ Ctrl+ล้อเมาส์เพื่อย่อขยาย หน้าต่างจะปรับสัดส่วนตามเนื้อหาเอง |
| Multi Clock | นาฬิกาแต่ละอันเป็นหน้าต่างแยกของตัวเอง สร้างได้ไม่จำกัด และมีชนิด “เวลาโลก” ที่รวมหลายโซนไว้ในวิดเจ็ตเดียว |
| Time Zone | นาฬิกาทุกอันเลือกโซนเวลาได้ (ทุกโซนของ IANA) |
| Timer Single (+Easy Select, max 99 Hr) | นับถอยหลังได้สูงสุด 99:59:59 มีปุ่มเลือกเวลาด่วนแก้ไขได้ มีเสียงเตือน แจ้งเตือน และเริ่มใหม่อัตโนมัติ |
| Timer Count Multi Stamp (+Reset) | จับเวลาแบบ Lap แสดงเวลาแยกรอบ/เวลารวม และคัดลอกตาราง Lap ได้ |
| Show Date (order, patterns, multi-lang, split) | เลือกลำดับ DMY/MDY/YMD, รูปแบบ 31/12/23 · 31/12/2023 · 31/Dec/23 · 31/December/23, ตัวคั่น, 10 ภาษา, ปี พ.ศ. และปุ่ม **แยกวันที่เป็นวิดเจ็ตใหม่** |
| Data: Last setting / Default All Clock / Last Clock Call | บันทึกอัตโนมัติลง JSON, มี “ดีไซน์ตั้งต้นของนาฬิกาใหม่” และสถานะตัวจับเวลายังอยู่หลังปิดเปิดโปรแกรม |
| (ใหม่) Digital + ข้อความสไลด์ | เวลาพร้อมไอคอนนาฬิกา (เปิด/ปิดได้) และแถวล่างที่สไลด์เปลี่ยน เพิ่มได้ไม่จำกัด: โซเชียล (เลือกแพลตฟอร์ม + ชื่อ), ข้อความ (มีคำเน้นสี), รูปภาพ PNG, วันที่ · การเปลี่ยน: สไลด์ ↑↓←→/สุ่มทิศ, เฟดอยู่กับที่, ตัดทันที · ตั้งเวลาต่อสไลด์ได้ทีละอัน · สุ่มลำดับได้ |
| [Custom Preset] | บันทึกเป็นพรีเซ็ต, ส่งออก/นำเข้าไฟล์ `.clockmixer.json` |
| Tray icon (โค้ดเก่า) | เมนูในถาด: เปิด/ซ่อนนาฬิกาแต่ละอัน, แสดง/ซ่อนทั้งหมด, ปลดล็อกทั้งหมด, ออกจากโปรแกรม |
| เมนูคลิกขวา Setting/Remove (โค้ดเก่า) | คลิกขวาที่วิดเจ็ต: แก้ไข, อยู่บนสุด, ล็อกคลิกทะลุ, Taskbar, ซ่อนปุ่ม, ความโปร่งใส, ขนาด, ทำสำเนา, ซ่อน, ลบ |

ดีไซน์: มีธีมสำเร็จรูป 8 แบบ (Midnight, Neon, Paper, Glass, Retro LCD, Sunset, Stream แบบโปร่งใส, Green screen)
ปรับฟอนต์ น้ำหนักตัวอักษร สีทุกส่วน พื้นหลัง (สีเดียว/ไล่สี/โปร่งใส/chroma) ความโค้งมุม ขอบ เงา/เรืองแสง/ขอบตัวอักษร ได้หมด
นาฬิกาเข็มปรับหน้าปัด ขอบ ขีด ตัวเลข ทรงเข็มและสีเข็มได้

## ที่เก็บข้อมูลและรูปภาพ (Portable vs Store)

รูปที่อัปโหลด (สไลด์รูปภาพ และไอคอนแพลตฟอร์ม) จะถูก**ก็อปเข้าโฟลเดอร์ข้อมูลของโปรแกรม** และตั้งชื่อตามแฮชของไฟล์ ถ้าไฟล์ต้นฉบับถูกลบหรือย้ายไป รูปในแอปก็ยังอยู่

| เวอร์ชัน | ที่เก็บข้อมูล |
|---|---|
| Portable (`npm run build:portable`) | `ClockMixerData\` ข้างไฟล์ `ClockMixer-x.y.z-portable.exe` → ก็อป exe ไปพร้อมโฟลเดอร์นี้ ใช้เครื่องอื่นต่อได้ทันที |
| ติดตั้งด้วย NSIS (`npm run build:installer`) | `ClockMixerData\` ข้าง ClockMixer.exe (ถ้าเขียนไม่ได้ เช่นติดตั้งใน Program Files จะใช้ %APPDATA%\ClockMixer แทน) |
| Microsoft Store (`npm run build:store`) | %APPDATA%\ClockMixer (โฟลเดอร์ติดตั้งของ Store เป็นแบบอ่านอย่างเดียว) |
| `npm start` (พัฒนา) | `ClockMixerData\` ในโฟลเดอร์โปรเจ็ค |

โค้ดชุดเดียวใช้ build ได้ทั้งสองแบบ โปรแกรมตรวจเองตอนรันว่าเป็นเวอร์ชันไหน (`src/main/paths.js`)
ไฟล์พรีเซ็ตที่ส่งออกจะฝังรูปไว้ในไฟล์ `.json` ด้วย จึงนำเข้าบนเครื่องไหนก็ได้

## ไอคอนแพลตฟอร์ม

มีแพลตฟอร์มให้เลือก 30 อย่าง แบ่งเป็นกลุ่ม
- สตรีมมิ่ง: Twitch, YouTube, Kick, TikTok, Facebook Gaming, Trovo, Bilibili, Niconico, SOOP (AfreecaTV), CHZZK, Rumble, DLive, Steam
- โซเชียล: X, Instagram, Threads, Bluesky, Discord, Reddit, LINE, pixiv, GitHub, Spotify
- สนับสนุน/โดเนท: Tipme, Streamlabs, Patreon, Ko-fi
- อื่นๆ: Website, E-mail และ Other

ไอคอนในตัวเป็นป้ายสีตัวย่อที่ออกแบบขึ้นเอง **ไม่ได้ใส่โลโก้ทางการมาในแอป** เพราะการแจกเครื่องหมายการค้าของบริษัทอื่นต้องได้รับอนุญาตจากแต่ละแพลตฟอร์มก่อน
ถ้าจะใช้โลโก้จริง เลือกได้ 3 วิธี:

1. **นำเข้าชุดไอคอน**: Settings → Platform icons → *Import icon pack* แล้วเลือกโฟลเดอร์ที่มีไฟล์ตั้งชื่อตามแพลตฟอร์ม เช่น
   `twitch.png`, `youtube.svg`, `kick.png`, `x.png`, `tiktok.png`, `soop.png`, `tipme.png`
   ชื่อแบบ `YouTube-logo.png`, `Kick_icon.png`, `twitter.png`, `afreecatv.png` ก็จับคู่ได้ ชื่อไฟล์ของแต่ละแพลตฟอร์มดูได้โดยเอาเมาส์ชี้ที่ชื่อในหน้า Settings
2. **อัปโหลดทีละแพลตฟอร์ม**: กดปุ่ม ⇪ ข้างชื่อแพลตฟอร์ม
3. **แพลตฟอร์มที่แอปยังไม่รู้จัก**: Settings → *My platforms* → New platform ตั้งชื่อ เลือกรูปไอคอน และตั้งคำนำหน้า (เช่น `@`) แพลตฟอร์มนั้นจะไปอยู่ในเมนูสไลด์ทันที
   หรือในสไลด์โซเชียล เลือก *Other (own icon)* แล้วเลือกไอคอนเฉพาะสไลด์นั้น

ไฟล์พรีเซ็ตที่ส่งออกจะพาแพลตฟอร์มที่สร้างเองและไอคอนของมันไปด้วย

## ใช้กับ OBS

1. ใน OBS เพิ่ม **Window Capture** แล้วเลือกหน้าต่าง `ClockMixer – <ชื่อนาฬิกา>`
2. Capture Method: **Windows 10 (1903 and up)** แล้วติ๊ก Client area เพื่อให้พื้นหลังโปร่งใสใช้ได้
3. ถ้าอยากได้แบบคีย์สี ให้เลือกธีม **Green screen** แล้วใส่ฟิลเตอร์ Chroma Key
4. เปิด **ซ่อนปุ่มควบคุม** ในแท็บหน้าต่าง ปุ่มจะได้ไม่โผล่ขึ้นมาในไลฟ์
5. ถ้า OBS หาหน้าต่างไม่เจอ ให้เปิด **แสดงใน Taskbar**

แอปปิดระบบ occlusion/throttling ของ Chromium ไว้แล้ว วิดเจ็ตจึงยังอัปเดตใน OBS ได้แม้จะมีหน้าต่างอื่นบังอยู่

## โครงสร้างโปรเจ็ค

```
src/
  main/main.js            หน้าต่าง, tray, IPC, ตัวตั้งเวลาปลุก/นับถอยหลัง
  main/store.js           ที่เก็บ JSON (%APPDATA%/ClockMixer/clockmixer.json)
  preload/preload.js      API ที่ส่งให้หน้าจอผ่าน contextBridge (sandbox เปิดอยู่)
  renderer/shared/        clock-core.js (เอนจินนาฬิกา), clock.css, i18n.js (ไทย/อังกฤษ), sound.js
  renderer/manager/       หน้าต่างจัดการหลัก
  renderer/widget/        หน้าต่างวิดเจ็ตนาฬิกา (ไม่มีกรอบ, โปร่งใส)
  assets/                 ไอคอนแอปและไอคอนถาด
  main/paths.js           เลือกโฟลเดอร์ข้อมูลตามเวอร์ชัน (portable / store / dev)
build/                    ไอคอน (icon.svg = ตัวการ์ตูนนาฬิกาปลุก, icon-small.svg = ขนาดเล็กสำหรับถาด) + โลโก้ Store ใน build/appx/
```

* เพิ่มชนิดนาฬิกาใหม่: เพิ่มค่าเริ่มต้นใน `TYPE_DEFAULTS`, เพิ่มตัววาดใน `RENDERERS` (clock-core.js) และเพิ่มฟิลด์ใน `generalSchema()` (manager.js)
* เพิ่มภาษา UI: เพิ่มชุดข้อความใหม่ใน `src/renderer/shared/i18n.js`
* เสียงสร้างด้วย Web Audio ทั้งหมด จึงไม่มีไฟล์เสียงที่ต้องจัดการเรื่องลิขสิทธิ์

## ส่งขึ้น Microsoft Store

### ต้องใส่ key หรือรหัสอะไรในโค้ดไหม?

**ไม่ต้องใส่ key, password หรือ certificate ใดๆ ในโค้ดเลย**
- Microsoft จะเซ็นไฟล์ (code signing) ให้เองตอนเผยแพร่บน Store ไฟล์ `.appx` ที่อัปโหลดจึงไม่ต้องเซ็นมาก่อน
- แอปไม่ได้เรียก API หรือบริการออนไลน์ใดๆ ไม่ต้องมี API key

สิ่งเดียวที่ต้องใส่คือ **ค่า "ตัวตนแพ็กเกจ" 3 ค่าจาก Partner Center** ใน `package.json` → `build.appx`
ค่าเหล่านี้เป็นข้อมูลสาธารณะ (ใครดาวน์โหลดแอปก็เห็นได้) จึง commit ขึ้น GitHub ได้ ไม่เป็นความลับ

| ใน `package.json` | เอามาจาก Partner Center → แอป → Product management → **Product identity** |
|---|---|
| `identityName` | `Package/Identity/Name` (เช่น `12345KaLaMangVT.ClockMixer`) |
| `publisher` | `Package/Identity/Publisher` (เช่น `CN=ABCD1234-...`) ต้องตรงทุกตัวอักษร |
| `publisherDisplayName` | `Package/Properties/PublisherDisplayName` (เช่น `KaLaMangVT`) |

ถ้ายังมีคำว่า `REPLACE_WITH` อยู่ `build-store.bat` จะหยุดและเตือนให้ใส่ค่าก่อน

### ขั้นตอน

1. สมัครบัญชีนักพัฒนาที่ [Partner Center](https://partner.microsoft.com/dashboard) แล้วไปที่ Apps and games → New product → **MSIX or PWA app** แล้วจองชื่อ `ClockMixer`
2. คัดลอกค่า 3 ค่าจากหน้า Product identity มาใส่ใน `package.json` ตามตารางด้านบน
3. รัน `build-store.bat` (หรือ `npm run build:store`) จะได้ `dist/ClockMixer <ver>.appx`
   electron-builder จะดาวน์โหลดเครื่องมือที่ต้องใช้ (makeappx) มาเองตอน build ครั้งแรก ถ้าขึ้น error ว่าหา makeappx ไม่เจอ ให้ติดตั้ง Windows SDK
4. ในหน้า Submission → **Packages** อัปโหลดไฟล์ `.appx`
5. ในหน้า Submission options → **Restricted capabilities** ให้อธิบายเหตุผลของ `runFullTrust` (แอป Electron ทุกตัวต้องใช้) เช่น
   *“Desktop app built with Electron; needs full trust to show always-on-top desktop clock widgets and a system tray icon.”*
6. กรอก Store listing (คำอธิบาย ภาพหน้าจอ) และ Age rating แล้วกด Submit

### ถ้าอยากลองติดตั้ง .appx ในเครื่องตัวเองก่อนส่ง (ไม่บังคับ)

Windows จะติดตั้งได้เฉพาะ `.appx` ที่ถูกเซ็นแล้ว ให้สร้าง certificate ทดสอบไว้ใช้**เฉพาะในเครื่องตัวเอง** และ**ห้าม commit ไฟล์ `.pfx` ขึ้น GitHub**
ส่วนไฟล์ที่จะอัปโหลดขึ้น Store ให้ build ใหม่แบบไม่เซ็น

ในเวอร์ชัน Store ตัวเลือก “เปิดพร้อม Windows” จะถูกซ่อนไว้ เพราะแอป MSIX ต้องใช้ StartupTask แทน
ผู้ใช้เปิดเองได้ที่ Settings → Apps → Startup
