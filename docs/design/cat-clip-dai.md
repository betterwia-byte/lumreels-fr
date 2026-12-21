# Thiết kế: cắt clip dài thành nhiều reels

Trạng thái: bản thiết kế, chưa code. Ngày 2026-12-07. Người làm theo: coder (Opus).
Đề của founder: "Tool tự xem clip → cắt ra thành các đoạn reels + edit thêm nếu gốc chưa sẵn."

## 0. Kết luận ngắn

- Thêm một loại hồ sơ mới **"long"** (`longs/<id>/`) đứng TRƯỚC pipeline Edit hiện có. Long chỉ làm 3 việc: quét clip dài một lần, chọn ứng viên, xếp hàng dựng. Mỗi reel ra là **một edit bình thường** (`edits/<id>/`) nên Studio, sửa bằng lời, chỉnh tay dùng lại nguyên.
- Không đưa clip 2–3 giờ qua `ingest → proxy 1080p → analyze` hiện tại (proxy PCM 1080p cho 3 giờ cỡ chục GB, dò mặt mọi khung ~28 phút, whisper không có tiến độ và không resume). Thay bằng **bản xem trước nhẹ 540p** dùng chung cho chép lời, quét hình và màn duyệt.
- Mỗi ứng viên được cắt ra thành một file nguồn ngắn (có đệm 1 s hai đầu) rồi chạy `editVideo` như thường, kèm 2 tham số mới: `keepRange` (bỏ chữ ngoài ranh giới bằng cơ chế `exclude` sẵn có) và `treat` (quy tắc "edit thêm nếu gốc chưa sẵn").
- MVP chạy 1 reel một lúc (khoá toàn máy sẵn có). Số đo thật trong log: 1 edit 35 s mất khoảng 2–2,5 phút, vậy 10 reels khoảng 25–35 phút.

## 1. Hiện trạng và chỗ vướng (dẫn file:dòng)

| Việc | Hiện tại | Vướng với clip dài |
|---|---|---|
| Giới hạn độ dài | `edit/jobs.mjs:94` chặn > 30 phút | Giữ nguyên cho edit thường; long có đường riêng |
| Upload | `edit/http.mjs:38` 2 GB, cần trống 5× (`:41`) | File 5–20 GB: cần nhập theo đường dẫn (đã có JSON `{path}` ở `http.mjs:239`) |
| Proxy | `edit/ingest.mjs:293–320` CFR 30, cạnh ngắn 1080, tiếng PCM | 3 giờ: rất nặng đĩa và thời gian, không cần cho việc chọn đoạn |
| Chép lời | `edit/askeditor/fx/core/words.py:283` đọc CẢ tiếng vào RAM, 1 lượt, `language=LANG` cố định (`:256`), không tiến độ | 3 giờ: không resume, không tiến độ; ngôn ngữ lấy từ `FX_LANG` mặc định `vi` (`edit/env.mjs:66`) |
| Dò mặt | `face.py:207` chạy MỌI khung, chỉ giữ mặt to nhất | Đo thật: 1 050 khung mất ~5,4 s (~195 khung/s) → 3 giờ ≈ 28 phút; không biết có mấy người |
| Người nói | `speakers.py` (ai đang nói khi 2 người trong hình) và `shots.py` (cảnh cắt) CÓ trong gói nhưng `lumedit.py:137–153` không dùng: reframe chỉ bám mặt to nhất | Podcast 2 người khung rộng sẽ bám sai người |
| Chọn đoạn | `edit/graphics.mjs:138` `selectSegments`: 1 lượt LLM, in `[i]chữ` cho cả clip | 3 giờ ≈ 30–36 nghìn chữ, kèm chỉ số thì quá dài cho 1 lượt, CLI timeout 6 phút (`planner.mjs:17`) |
| LLM | Edit chỉ gọi Claude Code CLI (`planner.mjs:146`), chưa dùng `generator/llm.mjs` | Đề yêu cầu "CLI hoặc API" |
| Ngôn ngữ | `planner.mjs`, `pipeline.mjs`, `jobs.mjs` không có tham số ngôn ngữ; prompt ghi cứng "tiếng Việt" | Clip tiếng Anh cần truyền `lang` xuyên suốt |
| Giữ nguyên | `pipeline.mjs:182` `keepWhole` (nhập từ reel): không cắt, phụ đề tắt, không zoom | Đúng khuôn cho "gốc đã edit sẵn", chỉ cần tổng quát hoá |
| Hàng chờ | `jobs.mjs:160` khoá toàn máy, 1 edit một lúc; `:47` tự dọn job chết | Dùng lại nguyên cho dựng hàng loạt |

## 2. Phương án

**Đề xuất (A): long đứng ngoài, mỗi reel là một edit thường từ file nguồn ngắn.**
Ưu: pipeline 9 bước không đổi cấu trúc; mọi tính năng Studio dùng được ngay; hỏng 1 reel không ảnh hưởng reel khác; xoá long không làm hỏng reel. Nhược: mỗi reel mã hoá thêm 1 lần (file nguồn ngắn CRF 14, mất chất lượng không đáng kể) và ở MVP chép lời lại 20–60 s (đo thật 16–27 s mỗi reel, khoảng 12–18% thời gian 1 reel).

**Thay thế (B): cho pipeline Edit nhận `range` trên nguồn dài** (proxy cắt thẳng từ nguồn, EDL giữ giây nguồn gốc). Ưu: không mã hoá thêm, không chép lời lại. Nhược: phá bất biến "proxy cùng trục thời gian với nguồn" (`ingest.mjs:3`), đụng `makeProxy`, dựng lại proxy khi sửa (`cleanupEdit` xoá proxy), `lumedit` cache theo file proxy. Rủi ro hồi quy cao trên luồng đang chạy tốt. Không chọn.

Tái dùng chép lời (không chép lại cho từng reel) vẫn làm được trong A, ở giai đoạn 2: ghi sẵn cache chữ cạnh proxy của reel (mục 7.3).

## 3. Luồng dữ liệu

```
nguồn dài (đường dẫn hoặc upload)
  └─ S1 nạp: ffprobe, chữ ký nhanh (cỡ + mtime + băm 1 MB đầu/cuối)                    → source.json
  └─ S2 bản xem trước: 540p (cạnh ngắn), CFR 30, H.264 CRF 28, GOP 2 s, AAC 96k, faststart → preview.mp4
        + tiếng 16 kHz mono s16le thô                                                    → audio.pcm (xoá sau S3)
  └─ S3 chép lời theo khối ~5 phút (cắt khối ở chỗ lặng), tự nhận ngôn ngữ              → words/part-NNN.json → transcript.json
  └─ S4 quét hình trên preview.mp4 ở 5 khung/s: tối đa 4 mặt/khung, cảnh cắt, viền đen   → visual.json
  └─ S5 chọn ứng viên: tách câu → chia khúc → LLM từng khúc → khử trùng → LLM xếp hạng   → candidates.json
  └─ (người duyệt: chỉnh vào/ra, chọn/bỏ, kiểu, ghi đè cách xử lý)
  └─ S6 dựng: mỗi ứng viên đã chọn → cắt file nguồn ngắn → createEdit + runEditJob        → edits/<id>/ (edit thường)
```

S2 không cần khoá. S3 chạy dưới khoá toàn máy `withLock` (whisper large-v3 chiếm phần lớn 8 GB VRAM của máy; không chạy chung với edit đang dựng). S4 chạy song song S3 (CPU). Mỗi bước ghi `stages.<tên>.done` vào `long.json`; chạy lại thì bỏ qua bước đã xong.

## 4. Module và file

### Mới
| File | Nhiệm vụ |
|---|---|
| `edit/long.mjs` | Hồ sơ long: `createLong`, `runLongScan`, `findCandidates`, `patchCandidate`, `addCandidate`, `buildReels`, `cancelBuild`, `longView`, `listLongs`, `deleteLong`, `markStaleLongs`. Ghi `long.json` kiểu atomic như `writeJob` (`jobs.mjs:33`). |
| `edit/long-scan.mjs` | S1–S4: `probeLong`, `makePreview`, `extractPcm`, gọi `lumedit scan`, gộp `transcript.json`. |
| `edit/long-select.mjs` | S5: `toSentences`, `chunkSentences`, `buildMapPrompt`, `checkMap`, `dedupe`, `buildRankPrompt`, `snapEdges`. Hàm thuần, test không cần LLM. |
| `edit/long-treat.mjs` | `decideTreat(source, visualWindow, override)` và `applyTreat(edl, treat, ing, range)`. |
| `edit/llm-text.mjs` | `callText(prompt, {log})`: chọn API (`createLLM().message`, `generator/llm.mjs:337`) khi `llmReady()`, không thì Claude Code CLI (`callClaude`). Trả `{text, usage, costUSD}`. Dùng luật chọn engine như `generator/rewrite.mjs:90`. |
| `edit/long-http.mjs` | REST `/api/longs…` và file tĩnh `/longs/<id>/…` (có Range, như `server.mjs:101`). |
| `server/public/studio/long.js` (+ CSS, khoá i18n) | Tab "Cắt clip dài": nhập → tiến độ → duyệt → dựng. |
| `edit/test/long-*.test.mjs` | Test hàm thuần (tách câu, chia khúc, khử trùng, bắt mép, quy tắc xử lý). |

### Sửa (nhỏ, có điểm chạm rõ)
| File | Sửa |
|---|---|
| `edit/py/lumedit.py` | Lệnh mới `scan` (S3 + S4). Giai đoạn 2: `seed-words`, `textscan`. Không đổi lệnh cũ. |
| `edit/pipeline.mjs` | `editVideoIn`: nhận `opts.keepRange`, `opts.treat`, `opts.lang`; lưu vào `state`; `buildEdl` gọi `applyTreat` ngay sau chỗ `keepWhole` (`:276`). `treat.cut === 'keep'` và `captions === 'off'` thì bỏ bước LLM như nhánh `keepAll` (`:107`). |
| `edit/jobs.mjs` | `createEdit` nhận `long: {id, cand}`, `keepRange`, `treat`, `lang`; `runEditJob` truyền xuống. `editView` trả `long` để Studio có link "↩ Clip dài". |
| `edit/env.mjs` | `runLumedit(args, {env})` đã nhận `env`; thêm `FX_LANG` theo job ở mọi chỗ pipeline gọi (analyze, render, hear). Cách ít đụng nhất: pipeline giữ `const pyLang = {FX_LANG: lang}` và truyền vào `env` của từng lần gọi. |
| `edit/http.mjs` | Lỗi "> 30 phút" (`jobs.mjs:94`) đổi câu: gợi ý sang tab Cắt clip dài. Gắn `handleLong` cạnh `handleEdit`. |
| `mcp/server.mjs`, `cli.mjs` | Tool và lệnh mới (mục 9). |
| `server/public/index.html` | Thêm tab `data-tab="long"`. |
| `.gitignore` | `longs/`. |

## 5. Quét clip dài (S2–S4)

### 5.1 Bản xem trước
`ffmpeg -i <nguồn> -vf "scale=-2:'min(540,ih)',fps=30,format=yuv420p" (ngang) | "scale='min(540,iw)':-2,…" (dọc) -c:v h264 (NVENC nếu có, `edit/encoder.mjs`) -crf/-cq 28 -g 60 -c:a aac -b:a 96k -movflags +faststart preview.mp4`, cùng lúc xuất thêm `-map 0:a:0 -ac 1 -ar 16000 -f s16le audio.pcm`. HDR: dùng lại chuỗi tonemap của `ingest.mjs:304`. Trục thời gian: như proxy (t = PTS nguồn − start_time).
Dung lượng ước tính: ~0,3 GB/giờ preview + 115 MB/giờ pcm. Tốc độ: CHƯA XÁC MINH (phụ thuộc giải mã nguồn; kỳ vọng 10–20× thời gian thật với 1080p H.264).

### 5.2 `lumedit scan`
```
python lumedit.py scan <preview.mp4> --pcm audio.pcm --out-dir <longs/id> --lang auto|vi|en [--block 300]
  @progress {"step":"lang","lang":"vi","prob":0.97}
  @progress {"step":"words","done":7,"total":36,"sec":2100}
  @progress {"step":"visual","pct":40}
  @result  {"ok":true,"lang":"vi","words":31240,"blocks":36,"seconds":{...},"device":"cuda float16"}
```
- **Ngôn ngữ**: `--lang auto` → nghe 3 mẫu 30 s (đầu, 1/3, 2/3) bằng `detect_language` của faster-whisper, lấy đa số; chỉ nhận `vi`/`en`, khác thì báo lỗi rõ. Sau đó đặt `words.LANG` cho cả tiến trình (prompt, câu bịa, từ đệm theo ngôn ngữ đã có trong `words.py:44`).
- **Chép lời theo khối**: `np.memmap` file pcm (không nạp cả vào RAM), khối danh nghĩa 300 s, mép khối dời tới chỗ năng lượng thấp nhất trong ±10 s. Mỗi khối gọi `words._hear(engine, samples)` (`words.py:278`), cộng offset, ghi `words/part-NNN.json`. Khối đã có file thì bỏ qua (resume). Không làm "nghe lần hai" ở đây: việc đó pipeline của từng reel tự làm trên đoạn ngắn.
- **Quét hình** (5 khung/s qua `ffmpeg -vf fps=5` đọc ống): mediapipe FaceDetector lấy tối đa 4 mặt/khung; chênh lệch khung liên tiếp để tìm cảnh cắt (ý tưởng của `shots.py`, ở 5 khung/s); `cropdetect` lấy mẫu để biết viền đen/khung dọc lồng trong ngang.
Tốc độ whisper cho clip dài: CHƯA XÁC MINH. Log hiện có chỉ đo clip 35 s (16–27 s, gồm cả nạp model). Cần spike S1 (mục 12).

### 5.3 `transcript.json`
```json
{ "version": 1, "lang": "vi", "model": "large-v3:vi", "duration": 9423.1,
  "words": [ { "i": 0, "w": "Xin", "s": 12.34, "e": 12.52, "p": 0.98 } ],
  "sentences": [ { "id": 0, "from": 0, "to": 11, "s": 12.34, "e": 16.90, "pauseAfter": 0.62, "text": "Xin chào…" } ] }
```
Tách câu (`toSentences`, code, không LLM): kết câu khi chữ có dấu `. ? !`, hoặc lặng sau ≥ 0,6 s, hoặc đủ 28 chữ thì ngắt ở chỗ lặng dài nhất gần đó.

### 5.4 `visual.json`
```json
{ "version": 1, "fps": 5, "frame": [960, 540], "contentBox": [0, 0, 960, 540],
  "faces": [ [12.4, [[x, y, w, h, score], …]] ],
  "shots": [0, 41.2, 55.0],
  "sourceCaptions": { "value": null, "score": null, "by": null, "band": null } }
```

## 6. Chọn ứng viên (S5)

### 6.1 Chiến lược cho transcript rất dài
1. **Câu, không phải chữ.** LLM đọc dòng `S412 (1:02:05) nội dung câu` và trả về **id câu đầu/cuối**. Ranh giới vì thế luôn trùng mép câu; không bao giờ cụt chữ do LLM.
2. **Chia khúc** (`chunkSentences`): ~10 phút lời nói mỗi khúc, chồng 60 s, mép khúc ở chỗ lặng dài nhất. Clip ≤ 12 phút: 1 khúc.
3. **Map** (mỗi khúc 1 lượt, chạy song song tối đa 3): trả tối đa 4 ứng viên/khúc. Đầu vào có lời dặn người dùng, tên riêng, độ dài min/max, ngôn ngữ nội dung, phần "Chọn đoạn" của thẻ kiểu (`style.guide` đoạn đầu, như `graphics.mjs:79`). Kết quả lưu `llm/map-NN.json`; khúc đã có file thì không gọi lại.
4. **Kiểm bằng code** (`checkMap`, khuôn 2 vòng báo lỗi như `selectSegments`): id hợp lệ, thời lượng NÓI (`speechSeconds`, `graphics.mjs:50`) trong [min, max × 1,25], câu mở không phải câu hỏi của người dẫn nếu thẻ kiểu cấm.
5. **Khử trùng** (`dedupe`, code): hai ứng viên chồng thời gian IoU > 0,5 giữ điểm cao hơn; chồng 0,2–0,5 thì giữ cả hai nhưng đánh dấu `overlaps`; trùng nội dung ở vùng chồng khúc cũng rơi vào luật này.
6. **Rank** (1 lượt): đưa toàn văn các ứng viên còn lại (≤ 40) → điểm chung 0–100 đã cân giữa các khúc, loại ý lặp, đa dạng chủ đề, viết lại tiêu đề và câu mở theo ngôn ngữ nội dung. Trả về N theo `params.count`, phần còn lại giữ ở `items` với `picked: false` để người dùng lấy thêm không tốn token.
7. **Bắt mép** (`snapEdges`, code): `start` = đầu chữ đầu − 0,10 s, `end` = cuối chữ cuối + 0,22 s (hằng số `LEAD`/`TAIL` của `planner.mjs:299`). Ghi `edges.in.pause`, `edges.out.pause`; lặng trước < 0,15 s hoặc sau < 0,25 s thì gắn cờ `tight` để UI cảnh báo. Việc cắt chính xác ở chỗ ngắt giọng thật do `compileEdl` của reel làm (theo đường bao âm, đã có).

Prompt map yêu cầu JSON:
```json
{ "candidates": [ { "from": 412, "to": 431, "hook": 412, "title": "…", "why": "…", "topic": "…",
    "scores": { "hook": 9, "standalone": 8, "payoff": 8, "emotion": 7 } } ] }
```
Tiêu chí ghi trong prompt: 3 giây đầu là nhận định mạnh/câu gây tò mò của chính người nói; nghe riêng vẫn hiểu (không "như tôi vừa nói", không đại từ treo); có chốt; không phải quảng cáo kênh, chào hỏi, đọc bình luận.

### 6.2 Token ước tính (CHƯA XÁC MINH, cần đếm thật ở spike S1)
Tiếng Việt nói ~170–200 âm tiết/phút, khoảng 1,5–2 token/âm tiết → **~20–25 nghìn token/giờ** lời chép, cộng ~4 token/câu cho id và giờ.

| Clip | Lượt gọi | Token vào | Token ra |
|---|---|---|---|
| 30 phút | 3 map + 1 rank | ~25 nghìn | ~5 nghìn |
| 1 giờ | 7 map + 1 rank | ~50 nghìn | ~8 nghìn |
| 3 giờ | 20 map + 1 rank | ~130 nghìn | ~20 nghìn |

Tiếng Anh khoảng một nửa. Dựng từng reel vẫn tốn như 1 edit thường (đề xuất cắt + đồ hoạ, 1–3 lượt). `candidates.json.usage` ghi số thật; qua CLI lấy `total_cost_usd` (`planner.mjs:168`), qua API dùng `createLLM().cost()` (trả null khi không rõ giá, không đoán).

### 6.3 `candidates.json`
```json
{ "version": 1, "long": "L261207-ab12",
  "params": { "minSec": 20, "maxSec": 60, "count": 12, "lang": "vi", "engine": "cli", "model": "…" },
  "usage": { "calls": 21, "inputTokens": 128400, "outputTokens": 19800, "costUSD": null },
  "items": [ {
    "id": "c07", "rank": 1, "score": 86, "scores": { "hook": 9, "standalone": 8, "payoff": 8, "emotion": 7 },
    "title": "Đừng mua nhà trước 30 tuổi", "hook": "Câu mở nguyên văn…", "why": "…", "topic": "…",
    "sent": [412, 431], "words": [5120, 5388],
    "start": 3725.42, "end": 3771.90, "seconds": 46.5, "speechSeconds": 41.2,
    "edges": { "in": { "pause": 0.62, "tight": false }, "out": { "pause": 0.48, "tight": false } },
    "origin": "llm", "chunk": 6, "overlaps": [], "edited": false,
    "visual": { "layout": "two", "faces": 2, "faceShare": 0.93, "faceHeight": 0.21, "shotsPerMin": 0,
                "captions": { "value": false, "score": 0.08, "by": "source" } },
    "treat": { "reframe": "face", "captions": "on", "graphics": "on", "zoom": "on", "cut": "tidy",
               "why": ["ngang 16:9 → 9:16 bám mặt", "chưa có phụ đề"] },
    "override": {}, "style": null, "picked": true,
    "reel": { "editId": null, "status": null }
  } ] }
```
`origin`: `llm` hoặc `manual` (người dùng tự quét chọn câu). `style: null` = dùng kiểu chung. `treat` = máy quyết; `override` = người dùng ghi đè từng trường; giá trị dùng khi dựng = `{...treat, ...override}`.

## 7. "Edit thêm nếu gốc chưa sẵn"

### 7.1 Bảng quyết định (`decideTreat`), tính cho từng ứng viên trên cửa sổ [start, end] của `visual.json`

| Điều kiện (xét từ trên xuống) | reframe | captions | graphics | zoom | cut |
|---|---|---|---|---|---|
| Gốc đã có phụ đề cháy hình, tỉ lệ đã đúng khung ra | none | off | off | off | keep |
| Gốc đã có phụ đề cháy hình, tỉ lệ khác khung ra | fill | off | off | off | keep |
| Tỉ lệ đã đúng khung ra, chưa phụ đề | none | on | on | on | tidy |
| Không có mặt (`faceShare < 0,2`) hoặc mặt nhỏ (`faceHeight < 0,12`: quay màn hình + webcam góc) | fill | on | on | off | tidy |
| 1 người, hoặc nhiều máy quay mỗi cảnh 1 người | face | on | on | on | tidy |
| 2+ người cùng khung rộng | face (MVP, kèm cờ `multi`) → speaker (giai đoạn 3) | on | on | on | tidy |

- `keep` = chỉ cắt đúng vào/ra + chuẩn âm −14 LUFS, không cắt ngập ngừng bên trong (cắt trong sẽ làm phụ đề cháy hình nhảy), không LLM.
- `fill` = cả hình đặt trên nền mờ của chính nó, đã có trong `framing.plan` (`mode="fill"`) và EDL (`edl.schema.json:238`). Dùng khi cắt theo mặt sẽ xén mất phụ đề hoặc nội dung màn hình.
- Zoom tắt khi có phụ đề cháy hình (zoom xén chữ) và khi không có mặt.
- Cờ `multi`: UI hiện "2 người trong khung, máy bám mặt to nhất" để người dùng xem lại hoặc đổi sang `fill`.

### 7.2 Phát hiện "đã có phụ đề cháy hình"

Đề xuất theo giai đoạn:
- **MVP: mức nguồn, người dùng xác nhận.** Ô chọn khi nhập: "Clip gốc đã có phụ đề trên hình? Chưa / Có rồi". Với 1 clip dài, phụ đề cháy hình gần như luôn đồng nhất cả clip, nên 1 câu hỏi đúng hơn 1 bộ dò chưa hiệu chỉnh. Mọi ứng viên thừa hưởng (`captions.by = "user"`), ghi đè được từng đoạn ở màn duyệt (có khung hình để nhìn).
- **Giai đoạn 2: máy tự nhìn (`lumedit textscan`), chạy tại máy, không gửi khung hình ra ngoài.** Dò VÙNG CHỮ (text detection, không cần đọc chữ nên không phụ thuộc tiếng Việt) bằng model DBNet ONNX qua `onnxruntime` (đã có trong venv), 1 khung/s trong cửa sổ ứng viên. Coi là phụ đề khi: có hộp chữ ở cùng một dải ngang (tâm dọc lệch ≤ 6% chiều cao) trong ≥ 50% khung có tiếng nói, bề rộng hộp đổi theo thời gian, và vắng ở khung lặng. Hộp chữ đứng yên ≥ 90% khung = logo/tiêu đề cố định, không phải phụ đề (ghi lại vị trí để phụ đề của mình né, giai đoạn 3). Điểm 0–1; ≥ 0,6 = có, ≤ 0,3 = không, giữa thì hỏi LLM nhìn (dưới).
- **Thay thế / bổ trợ: cho LLM nhìn 1 ảnh ghép 3 khung của ứng viên** (qua API có `vision`, `generator/llm.mjs:305`). Rẻ (~0,5–1 nghìn token/ảnh) và trả lời được cả "đã edit đẹp chưa", nhưng: khung hình rời máy, nhà cung cấp `vision: false` không dùng được, và đường Claude Code CLI với ảnh CHƯA XÁC MINH (`callClaude` đang tắt hết tool). Vì vậy chỉ dùng cho vùng điểm lưng chừng và chỉ khi engine hỗ trợ.

"Đã dọc đẹp" không cần dò riêng: tỉ lệ đúng khung + có phụ đề → hàng 1 của bảng (chỉ cắt + chuẩn âm, không chồng phụ đề).

### 7.3 Vào pipeline thế nào (đoạn mấu chốt)
```js
// edit/long-treat.mjs
/** treat: {reframe:'face'|'fill'|'none', captions:'on'|'off', graphics, zoom, cut:'tidy'|'keep'}; range: {start,end} giây trên file nguồn ngắn */
export function applyTreat(edl, treat, ing, range) {
  const e = { ...edl };
  if (treat.reframe) e.reframe = { mode: treat.reframe };
  if (treat.captions === 'off') { e.captions = { ...e.captions, off: true }; e.hookText = null; e.quote = null; }
  if (treat.graphics === 'off') e.graphics = [];
  if (treat.zoom === 'off') e.zooms = [];
  if (treat.cut === 'keep') {
    const a = Math.max(0, range.start - 0.10); const b = Math.min(ing.source.duration, range.end + 0.22);
    e.keep = [{ start: +a.toFixed(3), end: +b.toFixed(3) }]; e.removed = []; e.hook = null; e.sfx = [];
  }
  return e;
}
```
- `state.treat` và `state.keepRange` phải lưu trong `state.json` vì `buildEdl` chạy lại ở mỗi lần sửa bằng lời/chỉnh tay (như `state.keepAll` hiện nay).
- `keepRange` (khi `cut: 'tidy'`): sau bước phân tích, mọi chữ có tâm ngoài `[start, end]` đưa vào `state.exclude`; `propose` và `compileEdl` đã hiểu `exclude` (`pipeline.mjs:117`, `:273`). Không gọi `selectSegments` (`target = null`).
- Không dùng lại cờ `keepAll`: nó mang nghĩa "nhập từ reel" ở Studio (`jobs.mjs:309`).
- **Tái dùng chép lời (giai đoạn 2)**: cache chữ hợp lệ khi khớp `version`, `model`, `bytes` của file (`words.py:153`). Lệnh `lumedit seed-words <proxy.mov> --from transcript.json --offset <t0> --end <t1>` ghi `<proxy>.words.json` đúng khuôn (chữ thô đã trừ offset) ngay sau bước nạp, trước `analyze`. `Clip.words` sẽ đọc cache, không chạy whisper. Dò mặt từng khung của reel vẫn chạy trên proxy ngắn (≈ 9 s cho 60 s, cần cho reframe mượt).

### 7.4 Nhiều người nói (giai đoạn 3)
Thêm `reframe.mode = "speaker"`: trong `lumedit.build` (`lumedit.py:150`) gọi `speakers.find/people/talk` rồi truyền `faces=` và `cuts=` vào `framing_mod.plan` (tham số đã có, `framing.py:370`). Khi `speakers` báo không phân biệt được thì rơi về mặt to nhất (hành vi gói đã mô tả). Cần thêm `"speaker"` vào enum của `edl.schema.json`. Phương án hình khác (xếp 2 người trên/dưới) là quyết định của founder (mục 13).

## 8. Màn duyệt

Tab mới **"Cắt clip dài"** (`#long`, hồ sơ `#long/<id>`), 4 trạng thái trên cùng một trang:
1. **Nhập**: kéo thả hoặc dán đường dẫn file trên máy (không chép file); ngôn ngữ (Tự nhận / Việt / Anh); độ dài reel (thanh kép min–max, mặc định 20–60 s); số reel muốn có (mặc định 12); kiểu edit chung (mặc định `podcast-trich-doan`); khung ra; "Clip gốc đã có phụ đề?"; lời dặn; tên riêng. Hiện ước tính thời gian và dung lượng trước khi bấm.
2. **Đang quét**: thanh 4 bước (bản xem trước → chép lời → quét hình → chọn đoạn) với phần trăm; đóng tab được, mở lại vẫn thấy.
3. **Duyệt**: trái là danh sách thẻ ứng viên (điểm, tiêu đề, câu mở, lý do, độ dài, huy hiệu cách xử lý, ô chọn); phải là trình phát `preview.mp4` chạy lặp đúng [vào, ra] (`#t=`) kèm dải câu quanh đoạn. Bấm vào mép câu để dời điểm vào/ra (bắt theo câu); phím `[` `]` nhích ±0,1 s (bắt theo chữ gần nhất, không cho cắt giữa chữ). Mỗi thẻ: đổi kiểu edit riêng, ghi đè Khung (Tự động / Bám mặt / Cả hình / Giữ nguyên) và Phụ đề (Tự động / Thêm / Không). "Thêm đoạn": quét chọn câu trong lời chép. "Tìm thêm": chạy lại rank/map với lời dặn mới, không quét lại.
4. **Dựng**: hàng đợi từng reel (chờ / đang dựng + bước / xong + nút "Mở trong Studio" / lỗi + "Dựng lại"), nút "Dừng sau reel này".

Sửa điểm vào/ra đi qua `PATCH`, server chạy `snapEdges` và trả cờ cảnh báo; client không tự tính.

## 9. Dựng hàng loạt (S6)

- `buildReels(id, {ids})`: với từng ứng viên theo thứ tự `rank`:
  1. Cắt nguồn: `ffmpeg -ss <start−1> -i <nguồn> -t <dur+2>` mã hoá lại H.264 CRF 14 (NVENC nếu có) + AAC 256k → `edits/<editId>/source.mp4`. Mã hoá lại để cắt đúng khung, không lệ thuộc keyframe.
  2. `createEdit({video, style, ratio, content, names, long:{id,cand}, keepRange:{start:1, end:1+dur}, treat, lang, sourceName: "<tiêu đề> · <tên clip>"})`.
  3. `await runEditJob(editId)` (tự chờ khoá toàn máy), ghi `reel.status`.
- **Song song**: MVP = 1. Lý do: máy 8 GB VRAM (whisper + NVENC), bước nặng nhất là phụ đề HyperFrames (đo thật 36–100 s cho 35 s) ăn CPU; khoá hiện tại là toàn máy cho mọi tiến trình (server, CLI, MCP). Tách khoá GPU/CPU để chạy 2 luồng chỉ làm khi đã đo được lợi ích (giai đoạn 3).
- **Resume**: `long.json.build` giữ `queue/current/done/failed`. Server khởi động gọi `markStaleLongs()` (như `markStaleEdits`): long đang `scanning`/`building` mà pid chết → `interrupted`. "Tiếp tục" chạy lại đúng bước dang dở: quét bỏ qua bước/khối đã xong; dựng bỏ qua reel `done`, reel dở thì `runEditJob` lại (edit đã có sẵn cơ chế "Dựng lại").
- **Đĩa**: kiểm trước khi quét: trống ≥ 0,45 GB × số giờ + 2 GB. Kiểm trước khi dựng: trống ≥ số reel × 0,4 GB + 2 GB (đo thật: 1 edit sau dọn còn 100–130 MB, cộng file nguồn ngắn và đỉnh lúc đang dựng). Không đủ thì từ chối với con số cụ thể (mã 507 như `http.mjs:199`). `audio.pcm` xoá sau S3. Xoá long không xoá reel; có nút "Xoá bản xem trước" để lấy lại chỗ khi đã dựng xong (mất khả năng duyệt thêm).
- **Huỷ**: `cancel` đặt cờ, dừng sau reel đang chạy (không giết giữa chừng).

## 10. Tích hợp

### 10.1 Thư mục dữ liệu
```
longs/<id>/            id: L<yymmddhhmmss>-<4 hex>
  long.json            hồ sơ + tiến độ (mục 10.2)
  source.json          ffprobe + chữ ký
  preview.mp4          540p, dùng cho quét và màn duyệt
  words/part-NNN.json  chép lời từng khối (resume)
  transcript.json      chữ + câu
  visual.json          mặt, cảnh cắt, khung nội dung
  llm/map-NN.json, llm/rank.json
  candidates.json
  thumbs/<cid>.jpg
  log.txt
edits/<editId>/        mỗi reel: edit thường + source.mp4; job.json có "long": {"id","cand"}
```

### 10.2 `long.json`
```json
{ "id": "L261207153012-ab12", "status": "scanning", "stage": "transcribe", "pct": 41, "note": "khối 15/36",
  "source": { "file": "D:/video/podcast-42.mp4", "name": "podcast-42.mp4", "bytes": 8123456789, "sig": "…",
              "duration": 9423.1, "width": 1920, "height": 1080, "fps": 29.97, "uploaded": false },
  "lang": { "want": "auto", "detected": "vi", "prob": 0.97 },
  "params": { "minSec": 20, "maxSec": 60, "count": 12, "style": "podcast-trich-doan", "ratio": "9:16",
              "sourceCaptions": "no", "content": "", "names": [] },
  "stages": { "preview": { "done": true, "seconds": 612 }, "transcribe": { "done": false, "blocks": 36, "blocksDone": 14 },
              "visual": { "done": true }, "select": { "done": false } },
  "build": { "queue": [], "current": null, "done": [], "failed": [], "cancel": false },
  "pid": 1234, "createdAt": "…", "updatedAt": "…", "error": null }
```
`status`: `queued | scanning | ready | building | done | interrupted | error`.

### 10.3 REST (cùng lớp chặn Origin như `/api/edits`)
| Lệnh | Việc |
|---|---|
| `POST /api/longs` | multipart `video` hoặc JSON `{path}`; trường: `lang, minSec, maxSec, count, style, ratio, sourceCaptions, content, names` → 202 hồ sơ, bắt đầu quét |
| `GET /api/longs`, `GET /api/longs/:id` | danh sách; hồ sơ + tiến độ + ứng viên + trạng thái từng reel |
| `POST /api/longs/:id/resume` | chạy tiếp sau khi bị ngắt |
| `POST /api/longs/:id/find` | `{count?, minSec?, maxSec?, instruction?}` chọn lại, không quét lại |
| `POST /api/longs/:id/candidates` | `{start, end}` thêm đoạn tay → ứng viên đã bắt mép |
| `PATCH /api/longs/:id/candidates/:cid` | `{start?, end?, picked?, style?, title?, override?}` → ứng viên mới + cảnh báo |
| `POST /api/longs/:id/build` | `{ids?: [], top?: N, style?, ratio?}` → 202, vào hàng |
| `POST /api/longs/:id/cancel` | dừng sau reel đang chạy |
| `DELETE /api/longs/:id` | xoá hồ sơ long (409 nếu đang chạy); không xoá reel |
| `GET /longs/:id/preview.mp4`, `/thumbs/*.jpg` | tĩnh, có Range |

Kiểm đầu vào: `id`/`cid` theo regex, `path` phải là file có đuôi trong `VIDEO_EXT`, `minSec` 10–120, `maxSec` 15–180 và > min, `count` 1–40; dài tối đa 4 giờ. Upload cho long: trần 20 GB, cần trống ≥ 1,3× (không phải 5×, vì không dựng proxy đầy đủ).

### 10.4 CLI
```
node cli.mjs long <video> [--lang auto|vi|en] [--count 12] [--min 20] [--max 60] [--style <id>] [--ratio 9:16] [--has-captions] [--content "…"] [--names "…"]
node cli.mjs long-show <id>                 # bảng ứng viên: hạng, điểm, giờ, độ dài, tiêu đề, cách xử lý
node cli.mjs long-build <id> [--top 8 | --pick c07,c02] [--style <id>]
node cli.mjs long-resume <id> · long-rm <id>
```

### 10.5 MCP
- `cut_long_video` `{path, lang?, count?, minSec?, maxSec?, style?, ratio?, hasCaptions?, content?, names?}` → `{id}` (chạy nền).
- `get_long` `{id}` → trạng thái, tiến độ, ứng viên (rút gọn: id, điểm, giờ, tiêu đề, câu mở, treat), reel đã dựng.
- `build_reels` `{id, picks?: [{cand, start?, end?, style?, override?}], top?}` → danh sách `editId`; theo dõi bằng `get_edit` sẵn có.

## 11. Các bước triển khai

Mỗi bước tự chạy được và có kiểm chứng riêng; không bước nào đổi hành vi edit thường.

**Giai đoạn 0 — spike (nửa ngày, không vào sản phẩm)**
- S1: quét 1 clip 60 phút thật: thời gian bản xem trước, whisper theo khối, quét hình; đếm token map/rank thật. Điền lại các ô CHƯA XÁC MINH.
- S2: thử `seed-words` trên 1 đoạn 45 s: cache có được nhận, kết quả cắt có khớp bản chép lại không.

**Giai đoạn 1 — MVP (tiếng Việt, 1 người hoặc đa máy quay, người dùng khai phụ đề)**
1. `lumedit scan` + `edit/long-scan.mjs` + `long.json` + CLI `long` chỉ tới `transcript.json`/`visual.json`. Xong khi: clip 60 phút quét hết, ngắt giữa chừng rồi `long-resume` chạy tiếp không chép lại khối đã xong.
2. `edit/long-select.mjs` + `edit/llm-text.mjs` + `long-show`. Xong khi: test hàm thuần xanh; clip thật ra ≥ 10 ứng viên, 100% ranh giới trùng mép câu.
3. `keepRange` + `treat` trong pipeline/jobs + `long-build`. Xong khi: reel dựng ra mở được trong Studio, sửa bằng lời vẫn giữ `treat`; test hồi quy edit thường không đổi.
4. REST + tab UI (nhập, tiến độ, duyệt, dựng). 
5. MCP + tài liệu (`README`, `docs/CHI-TIET.md`).

**Giai đoạn 2 — tự nhìn và tiết kiệm**
- `textscan` (tự phát hiện phụ đề cháy hình, theo từng ứng viên).
- `seed-words` (không chép lời lại từng reel).
- Tiếng Anh trọn luồng: truyền `lang` vào prompt cắt/đồ hoạ, định dạng số (`numbers.mjs` đang là kiểu Việt), kiểm 3 thẻ kiểu chính với clip Anh.
- Kiểm mép sau dựng: nghe lại 1,5 s đầu và cuối `out.mp4` (`lumedit hear`), so 2 chữ đầu/cuối với ứng viên → `checks.edges`.

**Giai đoạn 3 — nhiều người, nhanh hơn**
- `reframe: speaker` (mục 7.4). Phụ đề né logo/chữ cố định. Chạy 2 luồng nếu đo thấy lợi. LLM nhìn ảnh cho vùng lưng chừng.

## 12. Rủi ro và cách thử

| Rủi ro | Mức | Giảm thiểu / quay lui |
|---|---|---|
| Whisper clip dài chậm hơn dự tính hoặc trôi mốc giờ | Cao (chưa đo) | Spike S1 trước khi code; khối 5 phút có tiến độ + resume; mốc giờ mỗi khối tính từ offset khối nên không cộng dồn sai số |
| RAM khi đọc tiếng 3 giờ | Trung bình | `np.memmap` pcm, không dùng `video.read_audio` cho cả clip |
| LLM chọn đoạn nhạt hoặc trùng ý | Trung bình | Điểm thành phần + lý do hiện ra cho người duyệt; rank chung; giữ ứng viên dự bị; "Tìm thêm" với lời dặn |
| Cụt chữ ở mép | Trung bình | LLM chỉ trả id câu; đệm 1 s + `exclude` để `compileEdl` cắt theo đường bao âm; cờ `tight`; kiểm mép giai đoạn 2 |
| Bám sai người khi 2 người cùng khung | Trung bình (MVP chấp nhận) | Cờ `multi` + nút đổi sang "Cả hình"; giai đoạn 3 làm `speaker` |
| Khai sai "đã có phụ đề" → chồng phụ đề hoặc thiếu phụ đề | Thấp | Ghi đè từng đoạn có khung hình để nhìn; reel đã dựng bật/tắt phụ đề được trong Studio |
| Đầy đĩa giữa lô | Trung bình | Kiểm trước theo công thức; dừng lô với lỗi rõ, reel đã xong giữ nguyên |
| Tranh GPU với edit đang chạy | Trung bình | S3 chạy dưới `withLock`; dựng reel đã dùng khoá sẵn |
| Lời chép chứa câu lệnh lừa LLM | Thấp | Kết quả LLM chỉ được dùng sau `checkMap` (id trong khoảng, số hợp lệ); tiêu đề hiển thị như chữ thường (không chèn HTML) |
| Dữ liệu rời máy | Ghi nhận | Chỉ lời chép gửi tới nhà cung cấp AI đang chọn (như edit hiện nay); khung hình không rời máy ở MVP và giai đoạn 2 |
| Hồi quy edit thường | Thấp | Tham số mới đều tuỳ chọn, mặc định tắt; chạy lại `edit/test` + 1 edit mẫu trước/sau |

Quay lui: tính năng nằm sau tab và route riêng; gỡ = bỏ tab + route. Ba tham số mới của pipeline vô hại khi không truyền.

**Clip thử (cần founder đưa file; repo hiện chỉ có clip 35 s):**
1. Podcast Việt 2 người, ngang 1080p, 60–90 phút (khung rộng + đa máy quay).
2. Livestream bán hàng dọc 2 giờ, ồn, chưa phụ đề.
3. Video YouTube tiếng Anh 20 phút, đã có phụ đề cháy hình và b-roll.
4. Quay màn hình hướng dẫn 45 phút có webcam góc.
5. File nặng: 3 giờ, HEVC 4K hoặc MKV quay OBS (VFR).

**Tiêu chí "xong" MVP:**
- Clip 1 (60 phút) từ lúc nhập tới có ứng viên: không cần người can thiệp; ngắt 1 lần giữa chừng vẫn chạy tiếp được.
- ≥ 10 ứng viên; người duyệt chấm ≥ 6/10 "đăng được sau khi chỉnh nhẹ"; 0 ứng viên trùng nhau > 50% thời gian.
- 10/10 reel dựng xong mở được trong Studio; nghe đầu và cuối không cụt chữ ở ≥ 9/10.
- Clip 3 khai "đã có phụ đề": reel ra không có lớp phụ đề của mình, âm lượng −14 LUFS ±1.
- Clip 5: quét xong, RAM tiến trình Python < 4 GB, không đầy đĩa bất ngờ.
- `edit/test` hiện có vẫn xanh.

## 13. Quyết định cần founder chốt

1. **Nguồn từ link YouTube**: MVP chỉ nhận file trên máy (người dùng tự tải). Có muốn dán link để tool tự tải không? (thêm phụ thuộc yt-dlp, rủi ro điều khoản nền tảng và bản quyền nội dung người khác).
2. **Có chế độ tự động hoàn toàn không**: mặc định thiết kế là dừng ở màn duyệt. Thêm lựa chọn "tự dựng N đoạn điểm cao nhất, không cần duyệt" (tốn thời gian dựng cho đoạn có thể bị bỏ)?
3. **Khung rộng 2 người**: giai đoạn 3 làm kiểu "cắt qua lại theo người đang nói" (đã có nền trong gói) hay kiểu "xếp 2 người trên/dưới" (phải viết thêm phần dựng hình)?

## 14. Số đo thật (7/12/2026, máy RTX 3070 Ti + NVENC, Windows)

Clip thử 60,4 phút: ghép 6 lần `_final/27-thu-giong/drive/rog-astral.mp4` (4K 3840×2160, HDR, tiếng Việt, 1 người nói; 10,2 GB). Vì là 1 clip lặp 6 lần nên lời trùng nhau: dùng để đo tốc độ và thử khử trùng, không dùng để chấm chất lượng chọn đoạn.

**Quét (S1–S4), clip 60,4 phút**

| Bước | Spike | Chạy thật trong sản phẩm |
|---|---|---|
| Bản xem trước 540p + pcm 16 kHz (1 lượt ffmpeg, NVENC, tonemap HDR) | 186 s (~19× thời gian thật) | 204,6 s; preview 469 MB, pcm 116 MB |
| Chép lời whisper large-v3 (cuda float16), 12 khối × 5 phút | 324 s (nạp model 7,4 s, ~25 s/khối); 12 744 chữ, nhận ra `vi` 0,996 | ngắt bằng cách giết tiến trình ở khối 11/12 → `long-resume`: chỉ chép khối còn lại + gộp, **34,6 s**; 11 khối đã xong không chép lại |
| Quét hình 5 khung/s (chạy song song với chép lời) | 42,3 s; 18 110 khung, 10 098 có mặt, 265 cảnh cắt | 44,7 s |
| Tách câu | — | 1 066 câu |
| Chọn đoạn (map 7 khúc + 1 lượt xếp hạng) | — | **83,5 s**, 8 lượt AI, **91 969 token vào / 14 349 token ra** (Sonnet qua Claude Code CLI; CLI báo tương đương $0,49) → 18 ứng viên |
| Tổng từ lúc nhập tới màn duyệt | — | ~10,5 phút (≈ 205 + 325 + 84 s) |

Bộ xếp hạng tự nhận ra lời lặp: các bản trùng bị hạ điểm và ghi lý do "Lặp ý với c14" (hạng 1 điểm 88, bản trùng 30–50). 100% ranh giới trùng mép câu (LLM chỉ trả id câu).

**Dựng reel (S6)**, 9:16, kiểu `podcast-trich-doan`, khung "bám mặt":

| Reel | Đoạn | Dài bản ra | Cắt nguồn | Dựng (pipeline Edit) | Tổng |
|---|---|---|---|---|---|
| c14 (hạng 1, 88 điểm) | 39:16–39:50 | 33,5 s | 6,2 s | 300,3 s (phân tích 60 s, LLM lập EDL 24 s, render nền 49 s, phụ đề 98,5 s, kiểm 25,8 s) | 306,5 s |
| c19 (hạng 2, 82 điểm) | 58:19–59:04 | 43,8 s | 6,6 s | 450 s (chạy cùng lúc với quét clip khác nên chậm hơn) | 456,6 s |

Ra `edits/261207212935-883f/out.mp4` và `edits/261207213442-1262/out.mp4` (1080×1920), mở được trong Studio, nút "về" của Studio quay lại đúng hồ sơ clip dài.

**Chế độ tự dựng** (`node cli.mjs long "test/VGA ngáo giá.mp4" --count 4 --auto 2`, clip 5,5 phút): preview 43 s, quét hình 7,7 s, chép lời 99,9 s (1 khối, chờ chung GPU với reel đang dựng), chọn đoạn 33,1 s (2 lượt AI, 14 537 vào / 2 858 ra) → 5 ứng viên → tự dựng 2 đoạn điểm cao nhất không dừng ở màn duyệt: c01 (1:13–1:53) 462,6 s (dựng chung GPU với reel khác), c04 (4:12–4:39) 298,7 s → `edits/261207214433-cdda/out.mp4`, `edits/261207215216-c5a1/out.mp4`.

**Link YouTube**: video công khai ngắn (Blender "Caminandes 2", CC-BY, 146 s) tải 1080p AV1 29 MB trong 14 s; hồ sơ dừng đúng với lỗi "clip gần như không có lời nói (11 chữ)" vì phim hoạt hình không thoại. Hồ sơ thử đã xoá sau khi đo.

**Khác thiết kế ban đầu**: khoá API trong "Kiểm tra máy" bị từ chối (401) thì `llm-text` tự chuyển sang Claude Code CLI và ghi 1 dòng log (Edit vốn dùng CLI). Nút nhích ← → đi theo **chữ**; dời theo **câu** bằng nút "Đầu"/"Cuối" trong dải câu.

## 15. Sửa sau QA (7/12/2026)

- **Mép reel**: bỏ đệm lần 2 trong `applyTreat`; `snapEdges` đặt mép ở giữa khoảng lặng ngoài câu đầu/cuối (`gapPad`, tối đa 0,4 s). Lúc cắt nguồn đo lại mép trên **tiếng thật** của file vừa cắt (`refineEdges`, khung 20 ms): whisper báo "5070T" bắt đầu 1,40 s nhưng giọng có từ 0,95 s, nên mép theo mốc chữ vẫn lẹm "Năm". Reel tự chép lời lại thì khớp chữ đầu/cuối theo **nội dung** lời clip dài (`alignRange`: "5070" ↔ "50 70", không giữ "Đó" của câu sau). Chế độ gọn: giữa đoạn vẫn cắt lặng như edit thường, 2 mép ngoài lấy đúng mép đã đo.
- **Độ dài**: `maxSec` chặn độ dài thật từ đầu câu đầu tới cuối câu cuối (cả khoảng lặng), trần cứng 180 s; bỏ dung sai 1,25.
- **Chọn đoạn**: câu mở bằng từ nối ("Và…", "Thì…", "So…") bị trừ 2 điểm hook/đứng riêng và prompt dặn tránh; xếp hạng trả `dupOf`, "Tự dựng N" bỏ đoạn cùng ý (dupOf, cùng chủ đề, tiêu đề trùng chữ ≥ 50%).
- **REST**: JSON chỉ nhận đúng 1 nguồn path/url + tuỳ chọn (upload chỉ từ multipart); path phải là file video cục bộ có thật (từ chối URL, UNC); body > 32 KB → 413 không cắt kết nối; ghi `candidates.json` luôn đọc bản mới nhất, thao tác có await xếp hàng theo hồ sơ.
- **Kết quả dựng**: done / partial (có reel lỗi) / failed (`status: error`); reel lỗi trước khi tạo edit thì xoá `edits/<id>/` mồ côi. Tải YouTube kiểm chỗ trống trước (2 × dung lượng ước + 1 GB).
- **AI**: khoá API bị từ chối → dùng Claude Code 10 phút hoặc tới khi đổi khoá/nhà cung cấp; `candidates.json` ghi engine thật (`cli`), giao diện báo "Khoá API lỗi, đang dùng Claude Code". Chi phí cộng dồn qua các lần "Tìm thêm".
