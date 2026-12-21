---json
{
  "id": "cau-noi-hay",
  "name": "Trích câu nói hay",
  "nameEn": "Quote of the day",
  "summary": "Câu chốt to giữa khung kiểu trích dẫn, nền mờ tối",
  "summaryEn": "Key line as a big centred quote over a dimmed video",
  "fit": "Truyền cảm hứng, lời khuyên, câu nói hay",
  "fitEn": "Inspiration, life advice, quotable lines",
  "aboutEn": "For inspirational clips, life advice and memorable lines. The whole clip leads to ONE key line, shown large mid-frame as a quote while the video behind dims and blurs. 15–40 s.",
  "version": 1,
  "order": 14,
  "pause": 0.7,
  "pauseKeep": 0.6,
  "cutFillers": true,
  "target": 30,
  "captions": { "style": "cau-noi-hay", "maxWords": 4, "position": "lower", "font": "Lora", "highlightsPerMinute": 3 },
  "look": {
    "font": "'Lora'", "weight": 600, "size": 66, "upper": false, "color": "#F5F1E8", "hi": "#D4AF37", "karaoke": false, "cy": 0.74, "enter": "fade-slow",
    "quote": { "font": "'Playfair Display'", "weight": 700, "italic": true, "size": 88, "cy": 0.48, "color": "#F5F1E8", "marks": "#D4AF37", "dimTo": 0.35, "blurPx": 8, "dimIn": 0.8, "wordStagger": 0.12 }
  },
  "zoom": { "kind": "push", "scale": 1.10, "dur": 6.0, "minGap": 10, "perMinute": [1, 3] },
  "sfx": { "onZoom": null, "max": 2, "gainDb": -15 },
  "music": { "gainDb": -25, "duckDb": 11, "fadeOut": 3.0, "default": "piano" }
}
---
# Trích câu nói hay

Cho clip truyền cảm hứng, lời khuyên đời, câu nói đáng nhớ. Cả clip dẫn tới MỘT câu chốt, câu đó hiện chữ to giữa khung như trích dẫn, video phía sau tối và mờ dần. Hook là câu đặt vấn đề hoặc câu chuyện ngắn, end là câu chốt nói trọn, dài 15–40 giây.

## Cắt
- Bỏ câu chào, câu nói lại (giữ lần sau cùng), từ đệm, câu nói về buổi quay.
- Giữ nhịp chậm: khoảng lặng dưới 0,7 giây để nguyên. Khoảng ngừng ngay trước câu chốt phải còn (code rút khoảng dài còn khoảng 0,6 giây).
- Câu chốt giữ nguyên văn, không cắt chữ nào trong câu, kể cả trợ từ.
- Không kết clip ngay sau câu chốt: giữ thêm tối đa 1 câu ngắn nếu nó làm câu chốt thấm hơn, còn không thì kết ở câu chốt.

## Phụ đề
- Phần dẫn: 3–4 chữ một lần, chữ có chân (Lora 600, 66 px), màu kem #F5F1E8, ở dưới khung, mờ vào chậm.
- Câu chốt: hiện kiểu trích dẫn (engine sẽ làm): chữ Playfair Display nghiêng 88 px giữa khung, dấu ngoặc kép vàng đồng #D4AF37, từng chữ hiện lần lượt theo lời, video phía sau tối còn 35% và mờ 8 px trong 0,8 giây. Phụ đề thường tắt trong lúc đó.
- Ghi câu chốt vào notes dạng `QUOTE: [i]–[j]`. Trước khi engine làm được: nhấn (highlights) MỌI chữ của câu chốt để cả câu hiện vàng đồng.
- Phần dẫn rất ít chữ nhấn (khoảng 1 chữ mỗi 20 giây).

## Zoom
- Push rất chậm 1,10× trong 6 giây, đặt ở chữ đầu câu chốt (bắt buộc 1 cú). Thêm tối đa 1–2 cú ở câu dẫn cảm xúc. Không punch.

## Đồ hoạ
- Không dùng bảng biểu. Câu chốt là đồ hoạ duy nhất.

## Tiếng động
- Tối đa 2: "riser" ở chữ khoảng 1,5 giây trước câu chốt, "chime" ở chữ đầu câu chốt. Không dùng tiếng mạnh.

## Nhạc
- "piano" (piano chậm, 70 BPM, không trống) −25 dB, fade dài 3 giây ở cuối.

## Tự kiểm
- notes có đúng 1 dòng `QUOTE:` chỉ một câu trọn nghĩa, 6–25 chữ.
- Câu chốt không bị cắt chữ nào.
- Có zoom ở chữ đầu câu chốt.
