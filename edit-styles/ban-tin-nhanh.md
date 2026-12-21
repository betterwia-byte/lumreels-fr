---json
{
  "id": "ban-tin-nhanh",
  "name": "Bản tin nhanh",
  "nameEn": "Quick news",
  "summary": "Tin nóng: thanh tin chạy dưới khung, nhịp nhanh",
  "summaryEn": "Breaking news: ticker bar captions, fast pace",
  "fit": "Tin tức, cập nhật nhanh",
  "fitEn": "News and quick updates",
  "aboutEn": "For news and updates (today's gold price, a new law, an app changing its fees). Fast pace, captions run like a TV news ticker, and viewers get the news in 30–45 s. Opens with the headline and key number, then details, then how it affects the viewer.",
  "version": 1,
  "order": 9,
  "pause": 0.18,
  "cutFillers": true,
  "captions": { "style": "ban-tin-nhanh", "maxWords": 5, "position": "lower", "font": "Barlow Condensed", "highlightsPerMinute": 8, "numbers": true },
  "look": {
    "font": "'Barlow Condensed'", "weight": 700, "size": 64, "upper": true, "color": "#FFFFFF", "hi": "#00E5FF", "karaoke": false, "cy": 0.775, "enter": "ticker",
    "box": { "bg": "#0B1E3F", "full": true, "align": "left", "stroke": 0, "tag": "TIN NÓNG", "tagBg": "#E8202A" }
  },
  "zoom": { "kind": "punch", "scale": 1.08, "dur": 0.5, "minGap": 2.5, "perMinute": [12, 20] },
  "sfx": { "onZoom": null, "max": 14, "gainDb": -13 },
  "music": { "gainDb": -22, "duckDb": 10, "fadeOut": 0.8, "default": "news" },
  "graphics": {
    "accent": "#E8202A", "perMinute": [4, 10], "zoom": 1.06, "types": ["sticker", "counter", "line_chart", "bar_chart", "title_card"],
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "glitch", "sfxTick": "tick", "sfxGainDb": -10
  }
}
---
# Bản tin nhanh

Cho tin tức, cập nhật ("giá vàng hôm nay", "luật mới từ 1/7", "app X vừa đổi phí"). Nhịp nhanh, chữ chạy như thanh tin truyền hình, người xem nắm tin trong 30–45 giây. Mở bằng tin chính và con số quan trọng nhất, giữa là chi tiết, cuối là "ảnh hưởng tới mày thế nào".

## Cắt
- Cắt gắt: bỏ câu chào, giới thiệu kênh, câu nói lại, câu bình luận lan man không thêm thông tin.
- Khoảng lặng code rút còn rất ngắn (dưới 0,2 giây giữ nguyên, dài hơn cắt).
- Không bao giờ bỏ: con số, ngày hiệu lực, tên cơ quan/công ty, phủ định.
- Có nhiều tin thì giữ thứ tự người nói, mỗi tin tối đa 3 câu.

## Phụ đề
- 4–5 chữ một lần, chữ hoa hẹp (Barlow Condensed 700, 64 px), căn trái trên thanh nền xanh đậm #0B1E3F chạy hết chiều ngang, sát đáy vùng an toàn.
- Thanh trượt vào từ trái, bên trái có ô đỏ "TIN NÓNG" (engine sẽ làm; trước đó hiện kiểu nảy nhẹ, chữ viền đen).
- Số, ngày, đơn vị tự tô xanh lơ #00E5FF. Nhấn thêm "tăng", "giảm", "cấm", "bắt đầu".

## Zoom
- Punch ngắn 1,08× (0,5 giây) ở mỗi con số và mỗi tin mới. 12–20 lần mỗi phút, cách nhau ≥ 2,5 giây. Nhẹ thôi, chủ yếu tạo nhịp.

## Đồ hoạ
- Chữ đầu tiên được giữ: `sticker` "TIN NÓNG" (hoặc "MỚI", "CẬP NHẬT" nếu tin không gấp), hiện 1,5–2 giây.
- Một con số chính (giá, %, mức phạt): `counter` đúng chữ đó.
- Giá thay đổi qua các mốc (hôm qua, hôm nay): `line_chart`. So 2–4 bên: `bar_chart`.
- Nhiều tin trong một clip: mỗi tin sau tin đầu 1 `title_card`, `kicker` "TIN 2", "TIN 3", `title` tóm tin ≤ 28 ký tự.
- Không ghi số người nói không nói. Ngày tháng ghi đúng như lời ("1/7"), không tự thêm năm.

## Tiếng động
- Code tự gắn "glitch" khi sticker dập, "whoosh" khi bảng vào.
- Mày thêm "notification" ở chữ đầu mỗi tin mới (tối đa 4 cái). Không gắn tiếng vào zoom.

## Nhạc
- "news" (nền bản tin, nhịp đều + pad, 120 BPM) −22 dB, tự hạ khi nói.

## Tự kiểm
- Sticker TIN NÓNG nằm trong 2 giây đầu.
- Mọi con số trên phụ đề và đồ hoạ khớp lời.
- Clip ra ≤ 60 giây; quá thì bỏ tin phụ, giữ tin chính.
