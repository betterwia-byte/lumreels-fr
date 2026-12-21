---json
{
  "id": "chot-don-livestream",
  "name": "Cắt livestream bán hàng",
  "nameEn": "Livestream sales cut",
  "summary": "Clip bán hàng: giá, giảm giá, kêu gọi đặt",
  "summaryEn": "Sales clip: price, discount, call to order",
  "fit": "Clip cắt từ livestream bán hàng",
  "fitEn": "Clips from live-selling streams",
  "aboutEn": "For clips cut from live-selling streams: the item, the price, the deal and the call to order. A 30–45 s short where viewers remember the item name, the price and how to order.",
  "version": 1,
  "order": 11,
  "pause": 0.25,
  "cutFillers": true,
  "target": 40,
  "captions": { "style": "chot-don-livestream", "maxWords": 3, "position": "middle", "font": "Baloo 2", "highlightsPerMinute": 12, "numbers": true },
  "look": { "font": "'Baloo 2'", "weight": 800, "size": 96, "upper": false, "color": "#FFFFFF", "hi": "#FFB020", "karaoke": false, "cy": 0.62, "enter": "pop" },
  "zoom": { "kind": "punch", "scale": 1.18, "dur": 0.8, "minGap": 2.5, "perMinute": [10, 18] },
  "sfx": { "onZoom": "pop", "max": 30, "gainDb": -10 },
  "music": { "gainDb": -20, "duckDb": 9, "fadeOut": 1.0, "default": "upbeat" },
  "graphics": {
    "accent": "#FFB020", "perMinute": [4, 10], "zoom": 1.06, "types": ["price_tag", "sticker", "counter", "checklist"],
    "sfxBig": "whoosh", "sfxSmall": "coin", "sfxStamp": "stamp", "sfxTick": "tick", "sfxGainDb": -10
  }
}
---
# Cắt livestream bán hàng

Cho clip cắt từ livestream bán hàng: giới thiệu món, nói giá, ưu đãi, kêu gọi đặt. Short 30–45 giây, người xem phải nhớ được tên món, giá, và cách đặt. Hook là câu nói giá hoặc ưu đãi gây chú ý, body là món có gì đặc biệt, end là lời kêu gọi đặt hàng.

## Cắt
- Livestream dài: chỉ giữ phần nói về MỘT sản phẩm. Bỏ phần đọc tên người xem, chào người mới vào, trả lời câu hỏi không liên quan, phần nói về sản phẩm khác.
- Bỏ câu nói lại, từ đệm, câu "đợi chị xíu", "mạng lag".
- Giữ nguyên câu giá, giá cũ/giá mới, quà tặng, số lượng còn, cách đặt.
- Không bao giờ bỏ điều kiện ưu đãi ("chỉ hôm nay", "từ 2 hộp") vì bỏ là thành quảng cáo sai.

## Phụ đề
- 2–3 chữ một lần, chữ tròn mập (Baloo 2, 800, 96 px), hơi dưới giữa khung, nảy khi vào.
- Giá và số tự tô hổ phách #FFB020. Nhấn thêm tên món, "tặng", "freeship", "còn". Khoảng 1 chữ mỗi 5 giây.

## Zoom
- Punch 1,18× ở chữ giá, chữ "tặng", lúc người bán giơ sản phẩm. 10–18 lần mỗi phút, cách nhau ≥ 2,5 giây.

## Đồ hoạ
- Giá: `price_tag` ở chính chữ giá, `label` = tên món ≤ 24 ký tự. Người bán nói cả giá gốc thì điền `old` (giá gốc gạch ngang).
- Giảm %, số lượng còn, số suất quà: `counter` nếu người bán nói thẳng con số.
- Quà/ưu đãi liệt kê ("tặng kèm…, freeship…, bảo hành…"): `checklist` `ok: true`.
- Cuối clip 1 `sticker` kêu gọi ở câu kêu gọi đặt hàng:
  - mặc định "BÌNH LUẬN ĐỂ ĐẶT" (16 ký tự),
  - người bán nói kênh khác thì theo lời: "INBOX ĐỂ ĐẶT", "BẤM GIỎ HÀNG".
  - Không có câu kêu gọi thì đặt trên câu cuối được giữ.
- Giá ghi đúng lời: "199 nghìn" → value 199, suffix "nghìn"; "1 triệu 2" → 1,2 triệu. Không tự tính % giảm.

## Tiếng động
- Code tự gắn "pop" vào mỗi zoom, "stamp" khi tem giá/sticker dập, "coin" khi số đếm.
- Mày thêm "ding" ở chữ "tặng" hoặc "freeship" (tối đa 2 cái).

## Nhạc
- "upbeat" −20 dB, to hơn các kiểu khác cho không khí chợ phiên, tự hạ khi nói.

## Tự kiểm
- Có ít nhất 1 price_tag, số khớp lời.
- Điều kiện ưu đãi còn nguyên trong phần giữ.
- Sticker kêu gọi nằm trong 4 giây cuối.
