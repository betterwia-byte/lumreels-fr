---json
{
  "id": "vlog-nhe",
  "name": "Vlog nhẹ nhàng",
  "nameEn": "Chill vlog",
  "summary": "Đời thường, chữ nhỏ mờ vào, ít cắt khoảng lặng",
  "summaryEn": "Everyday life, small soft captions, pauses kept",
  "fit": "Vlog đời thường, không khí chill",
  "fitEn": "Everyday vlogs, chill mood",
  "aboutEn": "For everyday vlogs: coffee runs, tidying up, a day at work. Chill and unhurried; viewers stay for the mood. Keeps scenery and ambient sound and cuts only real mistakes. Opens on a nice moment or a natural line, ends softly.",
  "version": 1,
  "order": 12,
  "pause": 1.5,
  "pauseKeep": 0.8,
  "cutFillers": false,
  "captions": { "style": "vlog-nhe", "maxWords": 5, "position": "lower", "font": "Patrick Hand", "highlightsPerMinute": 2 },
  "look": { "font": "'Patrick Hand'", "weight": 400, "size": 60, "upper": false, "color": "#FFFDF7", "hi": "#F5C6A5", "karaoke": false, "cy": 0.77, "enter": "fade-slow", "stroke": 3, "shadow": "0 3px 10px rgba(0,0,0,.45)" },
  "zoom": { "kind": "push", "scale": 1.03, "dur": 6.0, "minGap": 20, "perMinute": [1, 2] },
  "sfx": { "onZoom": null, "max": 2, "gainDb": -16 },
  "music": { "gainDb": -19, "duckDb": 8, "fadeOut": 3.0, "default": "chill" }
}
---
# Vlog nhẹ nhàng

Cho vlog đời thường, đi cà phê, dọn nhà, một ngày làm việc. Chill, không vội, người xem ở lại vì không khí. Giữ cảnh và tiếng xung quanh, chỉ cắt chỗ hỏng thật sự. Khi chọn đoạn: hook là khoảnh khắc đẹp hoặc câu nói tự nhiên dễ thương, end là câu kết nhẹ.

## Cắt
- Ít cắt. Chỉ bỏ câu nói lại rõ ràng (giữ lần sau cùng) và câu nói về buổi quay ("quay lại nhé").
- KHÔNG bỏ từ đệm, tiếng cười, "ừm" khi đang nghĩ: đó là chất tự nhiên của vlog. Kiểu này tắt cắt từ đệm tự động.
- Khoảng lặng dưới 1,5 giây để nguyên (tiếng mưa, tiếng pha cà phê). Dài hơn code rút còn khoảng 0,8 giây.
- Không bỏ câu nào chỉ vì nó không có thông tin.

## Phụ đề
- 4–5 chữ một lần, chữ viết tay nhỏ (Patrick Hand, 60 px), màu kem #FFFDF7, viền mảnh, sát dưới khung.
- Hiện mờ dần vào và mờ dần ra, chậm (engine sẽ làm; trước đó hiện kiểu trượt lên).
- Rất ít chữ nhấn (khoảng 1 chữ mỗi 30 giây), màu đào #F5C6A5: tên món, tên chỗ, cảm xúc ("thích", "mệt").
- Không viết hoa cả câu. Giữ nguyên cách nói ("hong", "nè") nếu máy nghe đúng.

## Zoom
- Gần như không. Tối đa 1–2 lần đẩy rất chậm (1,03×, 6 giây) mỗi phút, ở cảnh đẹp hoặc câu cảm xúc. Không punch.

## Đồ hoạ
- Không dùng.

## Tiếng động
- Tối đa 2 cái, rất nhẹ: "sparkle" ở khoảnh khắc dễ thương, "chime" ở câu kết. Không có cũng được.

## Nhạc
- "chill" (lofi, tiếng đĩa than) −19 dB, nổi hơn các kiểu khác vì là một phần không khí. Hạ nhẹ khi nói (8 dB).

## Tự kiểm
- Clip nghe vẫn tự nhiên, không có cú nhảy hình liên tục.
- Không mất tiếng cười hay câu cảm thán.
- Số zoom ≤ 2 mỗi phút.
