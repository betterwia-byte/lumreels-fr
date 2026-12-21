# Khuôn viết guidance cho 1 mẫu video

Mỗi mẫu trong `templates/catalog.json` có đúng 1 file `templates/guidance/<id>.md`.
Người đọc file này là **AI dựng cảnh**: nó nhận nội dung mới của người dùng + file guidance, rồi viết code cảnh mới ra video cùng phong cách với mẫu. Nó KHÔNG xem video gốc, nên guidance phải đủ để dựng lại mà không cần nhìn mẫu.

## Nguồn để viết
- Video tham chiếu của chính mày (tự quay, tự dựng, hoặc video mày có quyền dùng), tách khung bằng `python tools/fetch_refs.py` (xem README, mục "Thêm mẫu mới"). Thư mục `templates/ref/` chỉ nằm trên máy mày, không đưa lên repo.
- `templates/ref/<id>/sheet.jpg`: lưới 4x4, 16 khung, cách nhau 0,5 giây, đọc trái→phải, trên→dưới (khung 1 = 0,0s, khung 16 = 7,5s).
- `templates/ref/<id>/frames/f_01..16.jpg`: từng khung to hơn, mở khi cần xem chi tiết (chữ nhỏ, hoạ tiết, chuyển cảnh).
- `templates/catalog.json`: tên phong cách, nhóm (faceless / ads / multi-style).
- Không nghe được audio: phần âm thanh suy ra từ hình + mô tả, ghi rõ là "đề xuất".

## Luật viết
1. Tả cái nhìn thấy, bằng số đo: màu ghi mã hex ước lượng, vị trí ghi theo % khung 1080×1920, thời điểm ghi theo giây.
2. Tách **phong cách** (giữ nguyên với mọi nội dung) khỏi **nội dung mẫu** (thay được). KHÔNG chép tên thương hiệu, tên quán/kênh/handle, tên nhân vật, khẩu hiệu, giá hay thông số của video tham chiếu vào guidance — kể cả ở cột ví dụ: AI dựng cảnh sẽ chép thẳng ví dụ vào video. Ví dụ ô dùng chỗ giữ (`<tên quán>`, `@tenkenh`) hoặc ví dụ trung tính tiếng Việt tự đặt.
3. Mỗi luật phải kiểm được trên khung hình ("tiêu đề 2 dòng, dòng 2 có 1 cụm màu vàng"), không viết kiểu "đẹp, hiện đại".
4. Không bịa chi tiết không thấy trong khung. Chỗ đoán thì ghi "(đoán)".
5. Dài 80–160 dòng. Tiếng Việt.
6. Kỹ thuật phải chạy được với engine: chỉ Three.js lõi (không addon `examples/jsm`), font trong AUTHORING §4, ngân sách hiệu năng AUTHORING §10.8.

## Cấu trúc bắt buộc (giữ đúng tên mục, đúng thứ tự)

```
---
id: "009"
title: Biểu đồ lãi kép tăng dần   # tên phong cách = name trong catalog.json
category: faceless            # faceless | ads | multi-style
genre: tài chính cá nhân
technique: [svg, dom]         # svg | dom | canvas2d | webgl-shader | three
difficulty: 2                 # 1 dễ (2D phẳng) … 5 khó (3D + shader + nhân vật diễn)
aspect: "9:16"
duration_s: 8
narration: false              # mẫu gốc có lời đọc không (đoán theo mô tả)
---

## 1. Một câu
Video này là gì, cho kênh/ngành nào, cái gì làm người xem dừng lại.

## 2. Hợp với nội dung nào
3–5 gạch: loại nội dung đổ vào mẫu này thì hợp; 1–2 gạch: loại không hợp.

## 3. Ô nội dung
Dòng đầu mục luôn là: "Ví dụ chỉ để hiểu định dạng ô; không chép ví dụ vào video."
Bảng: tên ô | bắt buộc? | giới hạn (số chữ, số dòng, kiểu dữ liệu) | ví dụ trung tính (không lấy chữ của video tham chiếu).
Đây là thứ AI phải rút ra từ nội dung người dùng trước khi dựng.

## 4. Phong cách hình
Bảng màu (hex + vai trò), font (kiểu chữ + font Google gần nhất), chất liệu/texture,
nét vẽ, ánh sáng, hạt/nhiễu, độ sâu. Thứ gì luôn có mặt trên khung.

## 5. Bố cục
Các vùng trên khung 1080×1920 theo % (trên xuống dưới), cái gì nằm ở đâu, lề an toàn.

## 6. Dòng thời gian
Bảng theo nhịp: mốc giây | chuyện gì xảy ra | phần tử nào vào/ra | kiểu chuyển động (easing, độ dài).
Phải phủ hết 0–8s. Ghi rõ nhịp hook (0–1s), cao trào, và khung kết.

## 7. Luật chuyển động
Nhịp chung (bao lâu có 1 phần tử mới), easing đặc trưng, chuyển động nền liên tục,
camera (đứng yên / đẩy / bay), chuyển cảnh. Thứ gì KHÔNG BAO GIỜ đứng im.

## 8. Cách dựng bằng code
Gợi ý kỹ thuật cụ thể để ra đúng chất: thành phần nào SVG, thành phần nào canvas/shader/three,
mẹo tạo texture bằng thủ tục (không dùng ảnh ngoài), công thức nếu có.

## 9. Âm thanh (đề xuất)
Nhạc nền kiểu gì, tiếng động gắn vào mốc nào, có lời đọc không và giọng thế nào.

## 10. Khi nội dung dài hơn 8 giây
Cách nhân mẫu thành nhiều cảnh: cảnh nào lặp, cái gì giữ xuyên suốt, chuyển cảnh ra sao.

## 11. Đừng làm
3–6 lỗi sẽ làm video lệch khỏi phong cách mẫu.

## 12. Tự kiểm
5–8 câu hỏi có/không để so khung hình vừa dựng với mẫu.
```

Mẫu tham khảo đã viết xong: `templates/guidance/009.md`.

## Bản tiếng Anh (`templates/guidance-en/<id>.md`)
Nội dung người dùng tiếng Anh → `generator/prompt.mjs` nạp bản Anh nếu có (không có thì dùng bản Việt + luật "mọi chữ trên màn bằng tiếng Anh").
Bản Anh giữ nguyên frontmatter (chỉ dịch `title`, `genre`), giữ nguyên tên ô §3, đủ 12 mục với tên: 1. One line · 2. Fits which content · 3. Content slots · 4. Visual style · 5. Layout · 6. Timeline · 7. Motion rules · 8. How to build in code · 9. Sound (suggested) · 10. When content runs longer than 8 seconds · 11. Don't · 12. Self-check.
Kiểm: `node scripts/guidance-en.mjs check`. Dịch hàng loạt: `prep` → công cụ batch → `apply` (xem đầu file script).
