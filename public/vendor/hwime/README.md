# Nhập chữ Nhật bằng viết tay — bản tích hợp

Thư viện thuần JavaScript (không phụ thuộc gì), chạy hoàn toàn trên trình duyệt. Vẽ hiragana / katakana / kanji / số / chữ Latin / ký tự đặc biệt lên khung vẽ rồi chèn vào ô nhập liệu đang focus.

## Chọn 1 trong 2 cách

**A. Một file duy nhất (dễ nhất, ~4 MB):** `handwriting-ime.all.min.js` — đã gộp sẵn dữ liệu nét chữ và danh sách từ.

```html
<script src="handwriting-ime.all.min.js" data-auto data-lang="vi"></script>
```

**B. Tách rời (nhẹ hơn khi tải trang, dữ liệu cache riêng):** thư mục `split/` — đặt 3 file cùng một thư mục.

```html
<script src="split/handwriting-ime.min.js" data-auto data-lang="vi"
        data-data-url="split/handwriting-ime.data.bin"
        data-words-url="split/handwriting-ime.words.txt"></script>
```

## Cách dùng sau khi nhúng
- Bấm vào một ô nhập liệu → hiện ô xanh lá ✎ ở góc dưới bên phải (hoặc nhấn **Alt+Shift+H**) → khung viết tay hiện giữa màn hình.
- Chuột phải / Ctrl+Z = xoá nét cuối; Ctrl+Y = làm lại. Bút cảm ứng có chống chạm nhầm lòng bàn tay.
- ⚙ Cài đặt: mức nhận diện (dễ / mặc định / khó), tự chọn gợi ý đầu sau N giây, ẩn khung tạm thời sau mỗi chữ (0.1–5 s, mặc định 0.5), gợi ý từ, kích thước khung vẽ, chống chạm nhầm. Cài đặt lưu trong `localStorage['hwime.settings']`.

## Thuộc tính `data-*` trên thẻ script (cần có `data-auto`)
| Thuộc tính | Ý nghĩa |
|---|---|
| `data-lang` | `vi` / `ja` / `en` |
| `data-hotkey` | đổi phím tắt, vd `Ctrl+Shift+KeyK`; để trống = tắt |
| `data-launcher="false"` | không hiện ô xanh |
| `data-level` | 0 dễ / 1 mặc định / 2 khó |
| `data-auto-sec` | 1–5 giây tự chọn gợi ý đầu |
| `data-peek="false"` | tắt chế độ ẩn khung sau mỗi chữ |
| `data-peek-sec` | 0.1–5 (mặc định 0.5) |
| `data-words="false"` | tắt gợi ý từ |
| `data-groups` | nhóm chữ tích sẵn, vd `hiragana,katakana,kanji,digit` |
| `data-data-url`, `data-words-url` | đường dẫn file dữ liệu (cách B) |
| `data-preload="true"` | tải dữ liệu ngay khi vào trang |

## Gọi từ mã
```js
HandwritingIME.install({ hotkey: 'Alt+Shift+KeyH', launcher: true, lang: 'vi' });  // ô xanh + phím tắt
HandwritingIME.open('#o-nhap');                       // mở khung giữa màn hình cho ô đó
HandwritingIME.open(null, { onInsert: (ch) => {} });  // không có ô: tự xử lý chữ nhận được
HandwritingIME.close();
```
Tuỳ chọn của `open`: `lang, level, autoSec, peek, peekSec, padSize, closeOnInsert, onInsert(text, el), onClose()`.

Giao diện nằm trong Shadow DOM nên CSS của trang chủ không ảnh hưởng. Ô nhập cần font hỗ trợ tiếng Việt đứng **trước** font Nhật nếu ô đó chứa cả hai thứ chữ.

## Giấy phép
Mã: MIT. Dữ liệu nét chữ: KanjiVG (CC BY-SA 3.0). Danh sách từ: wordfreq (CC BY-SA 4.0). Khi phát hành lại phải giữ ghi công — xem `LICENSE`.
