---json
{
  "id": "quan-diem-gat",
  "name": "Quan điểm gắt",
  "nameEn": "Hot take",
  "summary": "Câu gắt nhất kéo lên đầu, chữ đập, zoom mạnh",
  "summaryEn": "Spiciest line pulled to the front, slam captions, hard zooms",
  "fit": "Hot take, tranh luận",
  "fitEn": "Hot takes, debates",
  "aboutEn": "For hot takes and debates. The most controversial line is heard in the very first second, then the argument. Hook is the spiciest claim (≤ 4 s), body is 2–3 reasons, and the ending challenges the viewer.",
  "version": 1,
  "order": 10,
  "pause": 0.22,
  "cutFillers": true,
  "hook": { "pullToFront": true, "maxSec": 4, "repeatInPlace": true, "sfx": "boom", "flash": true },
  "captions": { "style": "quan-diem-gat", "maxWords": 2, "position": "middle", "font": "Alfa Slab One", "highlightsPerMinute": 14 },
  "look": { "font": "'Alfa Slab One'", "weight": 400, "size": 104, "upper": true, "color": "#FFFFFF", "hi": "#FF1F1F", "karaoke": true, "cy": 0.50, "enter": "slam" },
  "zoom": { "kind": "punch", "scale": 1.35, "dur": 0.7, "minGap": 2, "perMinute": [15, 25] },
  "sfx": { "onZoom": "punch", "max": 30, "gainDb": -8 },
  "music": { "gainDb": -22, "duckDb": 10, "fadeOut": 0.8, "default": "epic" },
  "graphics": {
    "accent": "#FF1F1F", "perMinute": [1, 3], "zoom": null, "types": ["sticker"],
    "sfxBig": null, "sfxSmall": null, "sfxStamp": "impact", "sfxTick": null, "sfxGainDb": -9
  }
}
---
# Quan điểm gắt

Cho hot take, tranh luận ("tiết kiệm là vô dụng nếu…", "đừng nghe lời khuyên mua nhà"). Câu gây tranh cãi nhất phải nghe được ngay giây đầu, rồi mới tới lập luận. Khi chọn đoạn: hook là câu nhận định gắt nhất (≤ 4 giây), body là 2–3 lý do, end là câu chốt thách thức người xem.

## Cắt
- Cắt rất gắt: bỏ câu chào, câu rào đón ("theo quan điểm cá nhân thôi nhé…" nếu dài), câu nói lại, từ đệm.
- Khoảng lặng code rút còn rất ngắn. Nhịp dồn, không cho người xem thở.
- Không bỏ phủ định, điều kiện ("nếu", "trừ khi") vì bỏ là đổi nghĩa và thành nói sai.
- Tìm câu móc: câu gắt nhất, ngắn nhất, đứng một mình vẫn hiểu. Ghi vào notes dạng `HOOK: [i]–[j]` (chỉ số chữ đầu và cuối). Khi engine có `hook.pullToFront`, code kéo câu này lên đầu clip, chèn chớp trắng + "boom", rồi phát clip từ đầu (câu đó vẫn nằm ở chỗ cũ). Trước khi engine làm được: bỏ mọi câu đứng trước câu móc mà không mang ý, để câu móc rơi vào 2 giây đầu nhiều nhất có thể.

## Phụ đề
- 1–2 chữ một lần, chữ hoa chân vuông dày (Alfa Slab One, 104 px), chính giữa khung.
- Chữ đập xuống (to rồi thu về, rung nhẹ; engine sẽ làm, trước đó dùng kiểu nảy). Karaoke chữ đang nói đỏ #FF1F1F.
- Chữ nhấn đỏ (khoảng 1 chữ mỗi 4 giây): từ phán xét ("sai", "vô dụng", "lừa"), con số, chữ phủ định.

## Zoom
- Punch mạnh 1,35× (0,7 giây) ở chữ nặng nhất mỗi câu. 15–25 lần mỗi phút, cách nhau ≥ 2 giây.
- Câu móc luôn có 1 cú zoom ở chữ gắt nhất.

## Đồ hoạ
- 1–2 `sticker` chữ ngắn ≤ 16 ký tự ở câu móc và câu chốt, lấy từ chính lời người nói ("SAI BÉT", "ĐỪNG MUA"). Không bịa nhận định người nói không nói.

## Tiếng động
- Code tự gắn "punch" vào mỗi zoom, "impact" khi sticker dập.
- Mày thêm "boom" ở chữ cuối câu móc (1 cái) và tối đa 1 "braam" ở câu chốt.

## Nhạc
- "epic" (dàn dây, trống trận) −22 dB, tự hạ khi nói.

## Tự kiểm
- notes có dòng `HOOK:` chỉ đúng một câu trọn nghĩa, ≤ 4 giây.
- Câu giữ lại không bị cắt mất điều kiện làm đổi nghĩa.
- Không dán sticker công kích cá nhân/nhóm người cụ thể.
