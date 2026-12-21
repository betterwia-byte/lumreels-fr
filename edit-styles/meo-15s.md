---json
{
  "id": "meo-15s",
  "name": "Mẹo nhanh 15 giây",
  "nameEn": "15-second tip",
  "summary": "Một mẹo duy nhất, ≤ 20 giây, chữ móc to đầu clip",
  "summaryEn": "One tip only, ≤ 20 s, big hook text up front",
  "fit": "Một mẹo nhanh duy nhất",
  "fitEn": "One quick tip",
  "aboutEn": "For ONE tip only. Output is 12–20 s, no longer. Hook states the tip's benefit (≤ 2 s), body shows how, and the ending shows the result. No intro, no follow call.",
  "version": 1,
  "order": 13,
  "pause": 0.15,
  "cutFillers": true,
  "target": 15,
  "maxSec": 20,
  "hook": { "pullToFront": true, "maxSec": 2, "repeatInPlace": false, "text": { "maxChars": 24, "until": 2.0, "font": "'Bangers'", "size": 150, "cy": 0.22, "color": "#FFFFFF", "hi": "#00FF87" } },
  "captions": { "style": "meo-15s", "maxWords": 2, "position": "middle", "font": "Bangers", "highlightsPerMinute": 15 },
  "look": { "font": "'Bangers'", "weight": 400, "size": 128, "upper": true, "color": "#FFFFFF", "hi": "#00FF87", "karaoke": false, "cy": 0.64, "enter": "pop" },
  "zoom": { "kind": "punch", "scale": 1.25, "dur": 0.5, "minGap": 1.5, "perMinute": [20, 35] },
  "sfx": { "onZoom": "bubble", "max": 16, "gainDb": -10 },
  "music": { "gainDb": -20, "duckDb": 9, "fadeOut": 0.6, "default": "playful" },
  "graphics": {
    "accent": "#00FF87", "perMinute": [2, 8], "zoom": null, "types": ["title_card", "sticker"],
    "sfxBig": "zap", "sfxSmall": null, "sfxStamp": "stamp", "sfxTick": null, "sfxGainDb": -10
  }
}
---
# Mẹo nhanh 15 giây

Cho MỘT mẹo duy nhất ("cách chặn trừ tiền ngầm trong app", "mẹo gấp áo 3 giây"). Bản ra 12–20 giây, không hơn. Hook là câu nêu lợi ích của mẹo (≤ 2 giây), body là cách làm, end là kết quả. Không có phần giới thiệu, không có phần kêu gọi follow.

## Cắt
- Cắt gắt nhất trong các kiểu. Bỏ câu chào, câu dẫn, câu nói lại, từ đệm, câu kêu gọi follow/like.
- Clip có nhiều mẹo: chỉ giữ mẹo hay nhất hoặc mẹo người dùng dặn. Bỏ phần còn lại.
- Mỗi câu cách làm giữ phần động từ + đối tượng, bỏ câu giải thích thêm nếu tổng vượt 20 giây.
- Không bỏ con số, tên nút, phủ định.
- Câu móc: câu nêu lợi ích ngắn nhất. Ghi vào notes `HOOK: [i]–[j]`. Khi engine có `hook.pullToFront`, code đưa câu này lên đầu (không lặp lại chỗ cũ). Trước đó: bỏ mọi chữ đứng trước câu móc mà không mang ý.
- Người dùng chạy với `--target 15` để code chọn đoạn. Bản ra vẫn trên 20 giây thì bỏ thêm câu giải thích.

## Phụ đề
- 1–2 chữ một lần, chữ hoa kiểu truyện tranh (Bangers, 128 px), dưới giữa khung, nảy mạnh.
- Chữ nhấn xanh lục neon #00FF87: con số, động từ chính của mẹo. Khoảng 1 chữ mỗi 4 giây.
- 0–2 giây đầu: chữ móc to (≤ 24 ký tự) nằm cao trên khung (engine sẽ làm qua `hook.text`).

## Zoom
- Punch 1,25× ngắn (0,5 giây) ở mỗi động từ thao tác và con số. 20–35 lần mỗi phút (tức 5–9 cú cho clip 15 giây), cách nhau ≥ 1,5 giây.

## Đồ hoạ
- Chữ móc 0–2 giây: tạm dùng 1 `title_card` ở chữ đầu tiên được giữ, `kicker` "MẸO 15 GIÂY", `title` = lợi ích của mẹo ≤ 28 ký tự, `until` = hết câu móc. Khi engine có `hook.text` thì bỏ thẻ này.
- Câu kết quả cuối: 1 `sticker` ≤ 16 ký tự lấy từ lời ("XONG!", "HẾT BỊ TRỪ TIỀN"). Không bịa kết quả.

## Tiếng động
- Code tự gắn "bubble" vào mỗi zoom, "zap" khi thẻ móc vào, "stamp" khi sticker dập.
- Mày thêm "success" ở chữ cuối (1 cái).

## Nhạc
- "playful" (marimba, 112 BPM) −20 dB, ngắt nhanh khi hết clip (fade 0,6 giây).

## Tự kiểm
- Tổng thời lượng giữ ≤ 20 giây (ước bằng mốc giây chữ đầu và chữ cuối được giữ trừ phần bỏ).
- Đúng một mẹo, có cách làm đủ để người xem làm theo được.
- Câu móc nằm trong 2 giây đầu.
