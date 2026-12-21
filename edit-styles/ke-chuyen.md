---json
{
  "id": "ke-chuyen",
  "name": "Kể chuyện",
  "nameEn": "Storytime",
  "summary": "Kể chuyện, karaoke từng chữ, giữ nhịp thở",
  "summaryEn": "Story or experience, word-by-word karaoke, room to breathe",
  "fit": "Storytime, kể trải nghiệm thật",
  "fitEn": "Storytime, real experiences",
  "aboutEn": "For storytime and real experiences. Viewers stay to find out how it ends, so it keeps the story flow and the speaker's breathing room. Opens on the problem or a curious outcome, then the events, then the twist or lesson.",
  "version": 1,
  "order": 5,
  "pause": 0.6,
  "pauseKeep": 0.55,
  "cutFillers": true,
  "captions": { "style": "ke-chuyen", "maxWords": 4, "position": "lower", "font": "Nunito", "highlightsPerMinute": 6 },
  "look": { "font": "'Nunito'", "weight": 800, "size": 80, "upper": false, "color": "#FFFFFF", "hi": "#7CF0C8", "karaoke": true, "cy": 0.66, "enter": "pop-soft" },
  "zoom": { "kind": "push", "scale": 1.12, "dur": 4.5, "minGap": 8, "perMinute": [2, 5] },
  "sfx": { "onZoom": null, "max": 4, "gainDb": -13 },
  "music": { "gainDb": -26, "duckDb": 12, "fadeOut": 2.5, "default": "tense" }
}
---
# Kể chuyện

Cho storytime, kể trải nghiệm thật ("hồi tao bị lừa 20 triệu…", "lần đầu đi phỏng vấn…"). Người xem ở lại vì muốn biết chuyện kết thế nào, nên giữ mạch kể và nhịp thở của người nói. Mở bằng câu đặt vấn đề hoặc kết quả gây tò mò, giữa là diễn biến, cuối là cú lật hoặc bài học.

## Cắt
- Bỏ câu nói lại (giữ lần sau cùng), câu nói về buổi quay, từ đệm "ờ, ừm" đứng riêng.
- KHÔNG cắt khoảng ngừng có chủ ý trước cú lật ("rồi… mày biết sao không?"). Khoảng lặng dưới 0,6 giây code để nguyên; dài hơn thì code rút còn khoảng 0,3–0,55 giây.
- Giữ chi tiết làm chuyện sống động (tên quán, số tiền, giờ giấc), dù nghe như lan man. Chỉ bỏ nhánh rẽ không liên quan tới chuyện.
- Không bỏ chữ cảm thán mang cảm xúc ("trời ơi", "thôi xong") vì đó là chất của kiểu này.

## Phụ đề
- 3–4 chữ một lần ở dưới khung (khoảng 2/3 chiều cao), chữ thường tròn (Nunito 800, 80 px).
- Karaoke: chữ đang nói sáng màu bạc hà #7CF0C8, chữ đã nói trở lại trắng. Code tự chạy theo mốc chữ.
- Chữ nhấn (giữ màu bạc hà suốt thẻ): số tiền, mốc thời gian, chữ ở cú lật. Khoảng 1 chữ mỗi 10 giây.

## Zoom
- Chỉ đẩy chậm (push 1,12×, 4,5 giây). Không punch.
- Đặt zoom ở chữ ĐẦU của đoạn căng nhất: lúc chuyện sắp lật, lúc người nói kể điều bất ngờ. 2–5 lần mỗi phút, cách nhau ≥ 8 giây.
- Phần kể bình thường để khung đứng yên.

## Đồ hoạ
- Không dùng. Mặt người kể là hình chính.

## Tiếng động
- Tối đa 4 cái, chỉ ở chỗ đắt:
  - "riser" ở chữ khoảng 1,5 giây trước cú lật,
  - "impact" hoặc "heartbeat" ngay chữ lật,
  - "ding" ở câu bài học cuối (tuỳ chọn).
- Không gắn tiếng vào zoom.

## Nhạc
- "tense" (drone, nhịp tim) để thấp −26 dB, tự hạ khi nói. Chuyện vui, không có căng thẳng thì người dùng đổi sang "playful".

## Tự kiểm
- Đọc lại phần giữ: chuyện có đầu, có diễn biến, có kết. Không mất câu lật.
- Khoảng ngừng trước cú lật còn nguyên.
- Zoom và tiếng động dồn vào cao trào, không rải đều.
