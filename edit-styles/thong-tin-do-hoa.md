---json
{
  "id": "thong-tin-do-hoa",
  "name": "Thông tin, nhiều đồ hoạ bảng biểu",
  "nameEn": "Info graphics heavy",
  "summary": "Bảng giá, biểu đồ, thông số hiện đúng lúc nói",
  "summaryEn": "Price tags, charts and spec tables timed to speech",
  "fit": "Review phần cứng, giá cả, so sánh",
  "fitEn": "Hardware reviews, prices, comparisons",
  "aboutEn": "For hardware reviews, pricing and product comparisons. A 30–60 s info short: every number spoken turns into a graphic (counter, bar chart, comparison, spec table, price tag), so viewers hear it and see it.",
  "version": 1,
  "order": 3,
  "pause": 0.3,
  "cutFillers": true,
  "captions": { "style": "thong-tin-do-hoa", "maxWords": 4, "position": "lower", "font": "Be Vietnam Pro", "highlightsPerMinute": 8, "numbers": true },
  "zoom": { "kind": "push", "scale": 1.06, "dur": 2.0, "minGap": 6, "perMinute": [2, 6] },
  "sfx": { "onZoom": null, "max": 40, "gainDb": -12 },
  "music": { "gainDb": -24, "duckDb": 10, "fadeOut": 1.5, "default": "chill" },
  "graphics": {
    "accent": "#FCE802", "perMinute": [6, 14], "zoom": 1.06,
    "sfxBig": "whoosh", "sfxSmall": "pop", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -11
  }
}
---
# Thông tin, nhiều đồ hoạ bảng biểu

Cho clip review phần cứng, giá cả, so sánh sản phẩm (người nói về card đồ hoạ, giá, hiệu năng, có máy/bàn phím trong khung). Short 30–60 giây kiểu "thông tin": mỗi con số người nói ra hiện thành đồ hoạ (số đếm, biểu đồ cột, bảng so sánh, bảng thông số, tem giá), người xem nghe một mạch và nhìn thấy số.

## Cắt
- Bỏ mọi chỗ nói lại (giữ lần sau cùng), câu nói dở, câu chào/giới thiệu kênh dài, câu nói về buổi quay.
- Bỏ từ đệm "ờ, ừm, à…" đứng riêng. Không bỏ trợ từ cuối câu ("nhá, ạ, nha").
- Không bao giờ bỏ chữ mang số liệu, tên sản phẩm, đơn vị, phủ định.

## Phụ đề
- 2–4 chữ một lần ở 1/3 dưới khung, chữ trắng viền đen, chữ số và đơn vị đi kèm ("20 triệu", "16GB") tự tô màu nhấn.
- Chữ nhấn thêm: tên sản phẩm, từ then chốt ("tăng", "cắt", "hết hàng"). Không nhấn trợ từ.
- Sửa đúng tên sản phẩm/thuật ngữ máy nghe sai theo danh sách tên riêng (vd "vờ ga" → "VGA", "5060T" → "5060 Ti").

## Đồ hoạ
- Khi người nói đọc MỘT con số đáng nhớ (giá, %, FPS, dung lượng): `counter` hoặc `price_tag` đúng lúc nói số đó.
- Khi người nói so 2–5 sản phẩm theo một số (giá, FPS): `bar_chart`, mỗi cột mọc lên đúng lúc nhắc tới sản phẩm đó.
- Khi so 2 sản phẩm theo nhiều tiêu chí: `compare` (A vs B), dòng hiện khi nói tới tiêu chí.
- Khi liệt kê thông số (VRAM, xung, công suất, bus): `spec_table`, dòng nổi lên theo lời.
- Khi kể giá thay đổi qua các mốc (trước/nay/sắp tới): `line_chart`.
- Khi liệt kê lý do/lời khuyên: `checklist`, tick dần theo từng ý.
- Khi chuyển sang ý lớn (lý do 1, lý do 2…): `title_card` ngắn.
- Nhận định mạnh, ngắn ("NGÁO GIÁ", "HẾT HÀNG"): `sticker`.
- Số phải đúng như người nói. Người nói "9 rưỡi" thì ghi 9,5 triệu; người nói khoảng "22–23" thì ghi đúng khoảng đó trong ô chữ. Không tự cộng/trừ/quy đổi.
- Số nào cũng mang đơn vị người nói dùng (triệu, %, GB, FPS…): "sát 30 triệu", không ghi "sát 30". Người nói bỏ lửng đơn vị mà câu trước/sau đang nói cùng loại số thì vẫn ghi đơn vị đó (code tự điền nếu thiếu).
- Số máy nghe không chắc (xác suất thấp, nghe lại ra khác, sai đơn vị) thì code không in lên đồ hoạ, chỉ ghi vào ghi chú cho người xem lại.
- Không dồn: ít nhất 1 giây trống giữa 2 đồ hoạ lớn, không phải câu nào cũng có đồ hoạ.

## Zoom và tiếng
- Zoom đẩy nhẹ (1,06×) khi đồ hoạ lớn vào (code tự thêm); ngoài ra rất ít zoom.
- Đồ hoạ lớn vào kèm "whoosh", số/tem kèm "pop"/"stamp", checklist "tick" mỗi ý (code tự thêm).
- Nhạc nền nhẹ (lofi) nằm dưới giọng, tự hạ khi nói.

## Tự kiểm
- Mỗi đồ hoạ có số nào thì người nói đã nói số đó (hoặc ghi "ước tính").
- Đồ hoạ không đè mặt, không đè phụ đề, chữ không tràn khung.
