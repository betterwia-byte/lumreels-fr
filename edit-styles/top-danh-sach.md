---json
{
  "id": "top-danh-sach",
  "name": "Top N",
  "nameEn": "Top N list",
  "summary": "\"3 cách…\", \"5 lỗi…\": thẻ #1 #2 #3, tổng kết cuối",
  "summaryEn": "\"3 ways…\", \"5 mistakes…\": #1 #2 #3 cards, recap at the end",
  "fit": "Liệt kê: 3 cách, 5 lỗi, 4 app…",
  "fitEn": "Lists: 3 ways, 5 mistakes, 4 apps…",
  "aboutEn": "For list clips (\"3 ways…\", \"5 mistakes…\"). Viewers count along, so every new item shows a clear number. Opens with the topic and the count, then each item in order, and ends with a recap or the standout item.",
  "version": 1,
  "order": 6,
  "pause": 0.3,
  "cutFillers": true,
  "captions": { "style": "top-danh-sach", "maxWords": 2, "position": "lower", "font": "Bungee", "highlightsPerMinute": 8 },
  "look": { "font": "'Bungee'", "weight": 400, "size": 78, "upper": true, "color": "#FFFFFF", "hi": "#FF2E93", "karaoke": false, "cy": 0.74, "enter": "slide-left" },
  "zoom": { "kind": "punch", "scale": 1.15, "dur": 0.6, "minGap": 3, "perMinute": [8, 15] },
  "sfx": { "onZoom": "swipe", "max": 24, "gainDb": -11 },
  "music": { "gainDb": -23, "duckDb": 10, "fadeOut": 1.0, "default": "retro-8bit" },
  "graphics": {
    "accent": "#FF2E93", "perMinute": [4, 10], "zoom": 1.08, "types": ["title_card", "checklist", "counter", "sticker"],
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Top N

Cho clip liệt kê "3 cách…", "5 lỗi…", "4 app…". Người xem đếm theo từng mục, nên mỗi lần sang mục mới phải thấy rõ số thứ tự. Mở bằng câu nêu chủ đề và con số N, giữa là từng mục theo thứ tự, cuối là tổng kết hoặc mục đáng nhớ nhất.

## Cắt
- Bỏ câu chào, giới thiệu kênh, câu nói lại (giữ lần sau cùng), từ đệm.
- Mỗi mục giữ: tên mục + 1–2 câu giải thích. Giải thích dài hơn 3 câu thì bỏ câu phụ, giữ câu có ví dụ hoặc con số.
- Không bao giờ bỏ câu nêu số thứ tự ("thứ hai là", "cách cuối cùng") vì đồ hoạ bám vào đó.

## Phụ đề
- 1–2 chữ một lần, chữ hoa khối (Bungee), dưới khung, trượt vào từ phải.
- Chữ nhấn hồng sen #FF2E93: tên mục, con số. Khoảng 1 chữ mỗi 7 giây.

## Zoom
- Punch 1,15× ngắn (0,6 giây) ở chữ đầu mỗi mục và ở chữ mạnh trong phần giải thích. 8–15 lần mỗi phút, cách nhau ≥ 3 giây.
- Zoom gần thẻ đồ hoạ thì code tự nhường cho đồ hoạ.

## Đồ hoạ
- Mỗi mục 1 `title_card`, `at` = chữ người nói bắt đầu mục ("thứ nhất", "số một", "cách 1"), `until` = hết câu nêu tên mục.
  - `kicker`: "#1", "#2", "#3"… đúng thứ tự người nói.
  - `title`: tên mục ≤ 28 ký tự, lấy đúng chữ người nói ("Không mua trả góp").
- Mục có một con số đáng nhớ: `counter` nhỏ ở chính chữ số đó, không chồng title_card.
- Cuối clip 1 `checklist` tổng kết, mỗi ý là tên một mục (≤ 30 ký tự), `ok: true`.
  - Người nói có nhắc lại các mục: `word` của từng ý là chữ lúc nhắc.
  - Người nói không nhắc lại: đặt checklist trên câu cuối, `word` các ý rải đều trên các chữ của câu đó, cách nhau ≥ 0,4 giây.
- Clip "lỗi/điều không nên" thì checklist dùng `ok: false` (dấu X).
- Số thứ tự trên thẻ phải khớp lời. Người nói đếm ngược (#5 → #1) thì thẻ cũng đếm ngược.

## Tiếng động
- Code tự gắn "swipe" ở mỗi zoom, "whoosh" khi title_card vào, "tick" mỗi ý checklist.
- Mày thêm "success" ở chữ cuối cùng của clip nếu là lời khuyên tích cực.

## Nhạc
- "retro-8bit" (kiểu game qua màn) −23 dB.

## Tự kiểm
- Đủ N thẻ title_card cho N mục, không thiếu, không trùng số.
- Checklist cuối có đúng N ý, cùng thứ tự với thẻ.
- Không có 2 đồ hoạ lớn chồng nhau.
