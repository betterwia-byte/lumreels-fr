---json
{
  "id": "phu-de-nay-mau",
  "name": "Phụ đề nảy màu, zoom dồn dập",
  "nameEn": "Bold pop captions, rapid zooms",
  "summary": "Chữ hoa to nảy màu từng chữ, zoom dồn dập",
  "summaryEn": "Big uppercase karaoke captions, fast punch zooms",
  "fit": "Kinh doanh, tài chính, giữ chân người xem",
  "fitEn": "Business and finance, high retention",
  "aboutEn": "A retention style for business and finance channels. Fast pace with a zoom every 1–2 seconds; one big word at a time mid-frame, and the spoken word pops and changes colour.",
  "version": 1,
  "order": 2,
  "pause": 0.25,
  "cutFillers": true,
  "captions": { "style": "phu-de-nay-mau", "maxWords": 1, "position": "middle", "font": "Anton", "highlightsPerMinute": 12 },
  "zoom": { "kind": "punch", "scale": 1.22, "dur": 0.9, "minGap": 1.2, "perMinute": [25, 45] },
  "sfx": { "onZoom": "swoosh", "max": 60, "gainDb": -9 },
  "music": { "gainDb": -18, "duckDb": 8, "fadeOut": 1.0 }
}
---
# Phụ đề nảy màu, zoom dồn dập

Kiểu "giữ chân người xem" cho kênh kinh doanh, tài chính. Nhịp nhanh, mỗi 1–2 giây có một cú zoom, phụ đề từng chữ to giữa khung, chữ đang nói nảy lên và đổi màu.

## Cắt
- Cắt gắt: bỏ mọi chỗ nói lại (giữ lần sau cùng), câu nói dở, câu nói về buổi quay, từ đệm, câu chào rườm rà ở đầu nếu không mang ý.
- Khoảng lặng code tự rút còn rất ngắn.
- Không bỏ chữ mang ý (số, tên, phủ định).

## Phụ đề
- Từng chữ một, chữ hoa đậm (Anton), giữa khung hơi thấp, chữ đang nói nảy lên.
- Chữ nhấn (đổi màu vàng, to hơn): số tiền, con số, động từ mạnh, từ gây tò mò. Khoảng 1 chữ mỗi 5 giây.

## Zoom
- Zoom punch vào hầu hết các chữ mạnh, cách nhau 1,2–2 giây, 25–45 lần mỗi phút. Chọn đúng chữ nặng nhất của cụm, không chọn trợ từ.

## Tiếng động
- Code tự gắn "swoosh" vào mỗi cú zoom. Mày có thể thêm "pop" hoặc "ding" ở con số quan trọng (tối đa vài cái).

## Tự kiểm
- Câu giữ lại phải trọn nghĩa.
- Zoom không rơi vào chữ đệm.
