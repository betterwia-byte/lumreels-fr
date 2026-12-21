# Soát + sửa bản dịch guidance Việt → Anh

Mỗi mẫu: so `templates/guidance/<id>.md` (gốc) với `templates/guidance-en/<id>.md` (bản dịch). Luật dịch gốc: hằng `SYSTEM` trong `scripts/guidance-en.mjs`.
Chỉ sửa file trong `templates/guidance-en/`. Không đọc `.env`. Không commit.

## Phải bắt và SỬA (lỗi làm video sai)
1. **Màu**: tên màu bằng chữ phải khớp gốc VÀ khớp mã hex đi kèm (vd "xanh" trong tiếng Việt có thể là xanh lá hoặc xanh dương — nhìn mã hex mà chọn green/blue). Không được mất màu (vd "gạch đỏ" → "red strike-through").
2. **Số**: mọi số trong gốc (px, giây, %, số lượng, giờ, giá trị trong ví dụ) phải còn và đúng. Giờ giữ dạng 24h như gốc (21:00, không đổi 9 PM). Ví dụ có số 0 (vd "0 ĐỒNG") phải giữ số 0 ("$0"). Được phép: 0,5 → 0.5; giá VNĐ ví dụ → $.
3. **Nghĩa**: thiếu câu/ý, dịch sai thuật ngữ (vd "tua ▸▸" = fast-forward, không phải rewind; "bụp" = soft thump), sai hướng/vị trí/thứ tự, sai mốc thời gian §6.
4. **Giới hạn ký tự**: mỗi giá trị ví dụ ở §3 (và ví dụ chữ trên màn ở chỗ khác) phải ≤ giới hạn của ô đó. Đếm thật. Vượt thì viết ngắn lại cho tự nhiên.
5. Câu đọc gượng, khó hiểu → viết lại cho rõ.

## Bỏ qua
- "1 lần" → "once", "2 bên" → "both sides" khi nghĩa không đổi.
- Khác biệt văn phong nhỏ.

## Không được đổi
Tên ô §3, 12 tiêu đề `## N.`, frontmatter key, mã hex, code trong backtick.

## Xong
Chạy `node scripts/guidance-en.mjs check --ids <các id của mày>` phải PASS hết.
Báo lại ngắn: mỗi id một dòng (OK / đã sửa N chỗ: liệt kê ngắn loại lỗi), tổng số lỗi nặng đã sửa.

## Lỗi Codex đã thấy (sửa nếu id thuộc đợt của mày)
Xem `C:\Users\namnt\AppData\Local\Temp\claude\3c7f5b1c345152ec\28577171-1770-4908-a03e-0a9540c0d1dd\scratchpad\codex-guidance-en-qa.txt` cho id 135 003 107 119 021 089 032 040 017 090.
