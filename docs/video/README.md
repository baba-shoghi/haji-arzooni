# ویدیوی معرفی

ویدیوی ۶۲ ثانیه‌ای معرفی «حاجی ارزونی» (۱۹۲۰×۱۰۸۰، ۳۰fps، با موسیقی)، کاملاً از **رابط واقعی** ساخته شده:

- اسکرین‌شات‌های واقعی از اسنپ‌فود و تکنولایف، با اکستنشن واقعی روی کروم (`assets/`)
- خود پاپ‌آپ اکستنشن (`extension/popup/popup.html`) داخل iframe
- قیمت‌های واقعی که لحظه‌ی ساخت از فروشگاه‌ها گرفته شده (`real-data.js`)

هیچ ابزار اضافه‌ای (ffmpeg و…) لازم نیست: ضبط با Chrome، موسیقی با Node و انکود با Swift (فریم‌ورک‌های خود macOS).

```bash
S=/tmp/arzooni && mkdir -p $S
node docs/video/record.mjs $S/frames 30                # ضبط scene.html → فریم‌های ۳۰fps
node docs/video/audio.mjs $S/music.wav 61.9            # موسیقی و صداها (زمان‌ها با scene.js هم‌خوانند)
swiftc -O docs/video/encode.swift -o $S/encode
$S/encode $S/frames 30 $S/music.wav demo.mp4 4000000   # H.264 + AAC
swiftc -O docs/video/probe.swift -o $S/probe && $S/probe demo.mp4 $S/check 3 19 33 50   # بررسی: دیکود و بیرون‌کشیدن فریم
```

برای قیمت‌های تازه، `real-data.js` را دوباره بسازید (مقایسه‌ی ۴ قلم با `compareList` و گرفتن قیمت گوشی)، و اسکرین‌شات‌ها را با
`SHOT_CLIP=… SHOT_SCALE=2 npm run e2e -- <url> 40 out.png` تازه کنید.

> قیمت‌های داخل ویدیو مربوط به همان لحظه‌ی ضبط است (آذر ۱۴۰۵) و ممکن است با قیمت امروز فرق داشته باشد.
