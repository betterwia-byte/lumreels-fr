---json
{
  "id": "huong-dan-buoc",
  "name": "Hướng dẫn từng bước",
  "nameEn": "Step-by-step tutorial",
  "summary": "Hướng dẫn: Bước 1/2/3, chữ gõ từng ký tự, tick dần",
  "summaryEn": "Tutorial: Step 1/2/3, typewriter captions, ticks as you go",
  "fit": "Hướng dẫn làm theo từng bước",
  "fitEn": "Step-by-step tutorials",
  "aboutEn": "For tutorials: installing an app, cooking, opening an account, changing a setting. Viewers follow along, so they always see which step they are on and how many are left. Opens with the result, then each step in order, ends with the result or a tip.",
  "version": 1,
  "order": 8,
  "pause": 0.4,
  "cutFillers": true,
  "captions": { "style": "huong-dan-buoc", "maxWords": 4, "position": "lower", "font": "Space Grotesk", "highlightsPerMinute": 6, "numbers": true },
  "look": { "font": "'Space Grotesk'", "weight": 700, "size": 70, "upper": false, "color": "#FFFFFF", "hi": "#5EA2FF", "karaoke": false, "cy": 0.72, "enter": "typewriter" },
  "zoom": { "kind": "push", "scale": 1.06, "dur": 2.0, "minGap": 7, "perMinute": [2, 5] },
  "sfx": { "onZoom": null, "max": 25, "gainDb": -12 },
  "music": { "gainDb": -26, "duckDb": 12, "fadeOut": 1.5, "default": "chill" },
  "graphics": {
    "accent": "#5EA2FF", "perMinute": [4, 10], "zoom": 1.05, "types": ["title_card", "checklist", "spec_table", "counter"], "stepTracker": true,
    "sfxBig": "click", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Hướng dẫn từng bước

Cho tutorial: cài app, nấu món, mở tài khoản, chỉnh cài đặt. Người xem làm theo, nên phải biết đang ở bước mấy và còn bao nhiêu bước. Mở bằng kết quả sẽ đạt ("3 bước để…"), giữa là từng bước theo thứ tự, cuối là kết quả hoặc lưu ý.

## Cắt
- Bỏ câu nói lại (giữ lần sau cùng), câu nói về buổi quay, từ đệm.
- Giữ đủ mọi bước, kể cả bước ngắn. Thiếu một bước là người xem làm sai.
- Giữ tên nút, tên menu, con số (nhiệt độ, phút, số tiền) nguyên văn.
- Khoảng lặng lúc người nói đang thao tác dưới 0,4 giây để nguyên cho người xem kịp nhìn.

## Phụ đề
- 3–4 chữ một lần ở dưới khung, chữ thường (Space Grotesk 700, 70 px).
- Hiện kiểu gõ từng chữ cái như đang gõ máy (engine sẽ làm; trước đó hiện kiểu trượt lên).
- Chữ nhấn xanh #5EA2FF: tên nút/menu ("Cài đặt", "Lưu"), con số, chữ "không" trong lời cảnh báo. Khoảng 1 chữ mỗi 10 giây.

## Zoom
- Push nhẹ 1,06× khi người nói chỉ vào màn hình hoặc vật đang làm. 2–5 lần mỗi phút, cách nhau ≥ 7 giây. Không punch.

## Đồ hoạ
- Mỗi bước 1 `title_card` ở chữ người nói bắt đầu bước ("bước một", "đầu tiên", "tiếp theo", "sau đó"):
  - `kicker`: "BƯỚC 1", "BƯỚC 2"… đúng thứ tự,
  - `title`: việc phải làm ≤ 28 ký tự, bắt đầu bằng động từ ("Mở app, vào Cài đặt").
- Người nói không đánh số bước thì mày vẫn đánh số theo thứ tự xuất hiện.
- Bước có thông số (nhiệt độ, thời gian, liều lượng): `counter` hoặc `spec_table` ở chữ của số đó.
- Cuối clip 1 `checklist` các bước đã làm, `ok: true`, mỗi ý ≤ 30 ký tự. Người nói tóm lại thì bám chữ đó; không tóm thì rải `word` đều trên câu cuối, cách ≥ 0,4 giây.
- Khi engine có thanh tiến độ bước (`stepTracker`), các bước tick dần ở góc trên suốt clip; checklist cuối vẫn giữ.

## Tiếng động
- Code tự gắn "click" khi thẻ bước vào, "tick" mỗi ý checklist.
- Mày thêm "success" ở câu kết quả cuối (chỉ 1 cái).

## Nhạc
- "chill" (lofi) −26 dB, thấp để không lấn lời chỉ dẫn.

## Tự kiểm
- Số thẻ BƯỚC bằng số bước người nói làm, đúng thứ tự, không nhảy số.
- Tên nút/menu trên thẻ đúng chính tả như trên màn hình (theo tên riêng người dùng khai).
- Checklist cuối cùng số ý với số bước.
