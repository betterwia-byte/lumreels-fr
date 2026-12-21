---json
{
  "id": "podcast-trich-doan",
  "name": "Trích đoạn podcast",
  "nameEn": "Podcast clip",
  "summary": "Cắt 1 ý hay từ buổi nói dài, tiêu đề ghim trên",
  "summaryEn": "One strong idea from a long talk, pinned title",
  "fit": "Podcast, phỏng vấn, buổi nói dài",
  "fitEn": "Podcasts, interviews, long talks",
  "aboutEn": "Cuts ONE strong, complete idea from a long talk (podcast, interview, chat livestream) into a 40–60 s short: a clear claim, a reason or example, and a closing line. Opens on the speaker's own hook, not a long question from the host.",
  "version": 1,
  "order": 4,
  "pause": 0.45,
  "pauseKeep": 0.4,
  "cutFillers": true,
  "target": 50,
  "captions": { "style": "podcast-trich-doan", "maxWords": 3, "position": "middle", "font": "Montserrat", "highlightsPerMinute": 5 },
  "look": { "font": "'Montserrat'", "weight": 800, "size": 96, "upper": false, "color": "#FFFFFF", "hi": "#FF8A3D", "karaoke": false, "cy": 0.56, "enter": "fade" },
  "zoom": { "kind": "push", "scale": 1.04, "dur": 4.0, "minGap": 15, "perMinute": [1, 3] },
  "sfx": { "onZoom": null, "max": 2, "gainDb": -14 },
  "music": { "gainDb": -30, "duckDb": 12, "fadeOut": 2.0, "default": null },
  "graphics": {
    "accent": "#FF8A3D", "perMinute": [1, 2], "zoom": null, "types": ["title_card"], "pinFirst": true,
    "sfxBig": "whoosh", "sfxSmall": null, "sfxStamp": null, "sfxTick": null, "sfxGainDb": -16
  }
}
---
# Trích đoạn podcast

Cắt MỘT ý hay, trọn vẹn từ buổi nói dài (podcast, phỏng vấn, livestream nói chuyện) thành short 40–60 giây. Chọn đoạn có một nhận định rõ, có lý do hoặc ví dụ đi kèm, kết bằng câu chốt. Đoạn đầu phải là câu gây tò mò hoặc nhận định mạnh của chính người nói, không mở bằng câu dẫn của người hỏi ("thế anh nghĩ sao về…") nếu câu đó dài quá 3 giây.

## Cắt
- Chỉ giữ một mạch ý. Người nói rẽ sang chuyện khác giữa chừng thì bỏ cả nhánh rẽ ("aside"), nối lại chỗ quay về ý chính.
- Bỏ câu nói lại (giữ lần sau cùng), từ đệm đứng riêng, tiếng "ừ, ừ" của người nghe chen vào.
- Giữ nhịp nói chuyện: khoảng lặng ngắn dưới 0,45 giây để nguyên, đừng cố cắt cho nhanh. Đây là kiểu nghe, không phải kiểu giật.
- Không bỏ câu ví dụ hay con số làm bằng chứng cho ý chính.

## Phụ đề
- 2–3 chữ một lần, chữ thường đậm (Montserrat 800), cỡ lớn 96 px, nằm giữa khung (dưới mặt một chút).
- Hiện kiểu trượt nhẹ lên, không nảy. Chữ nhấn màu cam #FF8A3D: từ then chốt của nhận định, con số. Khoảng 1 chữ mỗi 12 giây, ít thôi.
- Sửa đúng tên khách mời, tên chương trình theo danh sách tên riêng.

## Zoom
- Gần như không zoom. Chỉ 1–3 lần đẩy rất chậm (1,04×, 4 giây) mỗi phút, đặt ở câu chốt hoặc chỗ người nói hạ giọng nói điều quan trọng.
- Cách nhau ít nhất 15 giây. Không zoom vào câu hỏi của người dẫn.

## Đồ hoạ
- Đúng 1 `title_card` ở chữ đầu tiên được giữ: `kicker` là tên chương trình hoặc tên người nói (≤ 20 ký tự, lấy từ lời dặn/tên riêng), `title` là ý chính của đoạn viết thành câu ngắn ≤ 28 ký tự (vd "Đừng mua nhà trước 30 tuổi").
- `until` kéo tới hết câu thứ 2–3 (thẻ hiện 6–12 giây). Code hiện giữ tối đa 14 giây; khi engine có ghim tiêu đề (`pinFirst`), thẻ nằm cố định phía trên suốt clip.
- Không thêm đồ hoạ nào khác. Không có tên chương trình thì bỏ `kicker`.

## Tiếng động
- Code tự gắn "whoosh" nhỏ khi thẻ tiêu đề vào. Ngoài ra không thêm, tối đa 1 "ding" rất nhẹ ở câu chốt nếu thật sự đắt.

## Nhạc
- Mặc định không nhạc: giọng nói là chính. Người dùng chọn nhạc thì để rất thấp (−30 dB) và tự hạ sâu khi nói.

## Tự kiểm
- Nghe từ đầu tới cuối như một đoạn trọn: có mở, có lý do, có chốt. Không kết giữa câu.
- Tiêu đề trên thẻ đúng ý người nói, không nói quá lên.
- Zoom ≤ 3 lần cả clip.
