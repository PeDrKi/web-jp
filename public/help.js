/* Hướng dẫn sử dụng: mở từ nút "?" trên thanh đầu trang. Nút "?" mở thẳng mục đúng với trang đang xem (HELP_AT). */
'use strict';
const helpKbd = (s) => `<span class="kbd">${s}</span>`;
const HELP_LEARNER = [
  ['bat-dau', '🚪 Đăng ký và đăng nhập', `<ul>
    <li>Bấm <b>Đăng ký</b>, nhập tên, email, mật khẩu và <b>chọn kỳ thi bạn đang ôn</b> (Thi chuyên THCS, Thi chuyên THPT, JLPT, BJT, EJU). Chọn EJU thì thấy cả 3 môn Tiếng Nhật, Toán 1, Sogo. Sau đó web chỉ hiện đề và câu luyện tập của kỳ thi này.</li>
    <li>Muốn đổi sang kỳ thi khác: nhờ quản trị viên đổi. Bài đã làm của kỳ thi cũ vẫn có tên và điểm trong Lịch sử, nhưng không mở lại được.</li>
    <li>Quên mật khẩu: ở trang Đăng nhập bấm <b>Quên mật khẩu</b>, web gửi link đặt lại qua email.</li></ul>`],
  ['lam-de', '📝 Làm đề thi', `<ul>
    <li>Vào <b>Kho đề</b>, chọn một đề. Có hai cách làm:
      <ul><li><b>Thi thật:</b> có đồng hồ, hết giờ tự nộp, phần nghe chỉ nghe một lần, chưa xem được đáp án.</li>
      <li><b>Luyện tập:</b> không tính giờ, bấm kiểm tra để xem đáp án và giải thích từng câu, nghe lại thoải mái. Có thể chỉ luyện riêng một phần của đề.</li></ul></li>
    <li>Trong bài: bấm số câu để chuyển câu, ${helpKbd('Đánh dấu xem lại')} câu chưa chắc. Bài tự lưu, tắt máy mở lại vẫn làm tiếp được.</li>
    <li>Thanh trên cùng có bật/tắt furigana và cỡ chữ.</li></ul>`],
  ['ket-qua', '✅ Kết quả và xem lại', `<ul>
    <li>Nộp bài xong web chấm ngay câu trắc nghiệm. Câu tự luận có đáp án ngắn được tự chấm; câu còn lại chờ giáo viên chấm.</li>
    <li>Trang kết quả có điểm từng phần, đáp án, giải thích, văn bản bài nghe. Bấm <b>Làm lại câu sai</b> để luyện riêng những câu đã sai.</li>
    <li>Thấy câu hỏi có vấn đề: bấm <b>Báo lỗi câu hỏi</b> ngay dưới câu đó.</li></ul>`],
  ['luyen-tap', '🎯 Luyện tập theo dạng bài', `<ul>
    <li>Mục <b>Luyện tập</b> có 9 ô: Điền từ, Sắp xếp câu, Dịch Việt → Nhật, Dịch Nhật → Việt, Tìm lỗi sai, Ngữ pháp, Từ vựng, Đọc hiểu, Nghe hiểu. Mỗi ô ghi số câu đang có.</li>
    <li>Bấm một ô, chọn thêm cấp độ, mức độ, số câu rồi bấm <b>Bắt đầu</b>. Không tính giờ, xem đáp án ngay.</li></ul>`],
  ['viet-tay', '✍ Viết tay chữ Nhật', `<ul>
    <li>Bấm vào ô gõ tiếng Nhật (câu trả lời, chép chính tả, flashcard…), nút đỏ <b>✍</b> hiện ở góc dưới bên phải. Bấm nút hoặc ${helpKbd('Alt+Shift+H')}.</li>
    <li>Vẽ chữ vào khung, chọn chữ đúng trong các gợi ý là chữ được chèn vào ô. Chuột phải hoặc ${helpKbd('Ctrl+Z')} xóa nét cuối.</li>
    <li>Lần đầu mở cần tải khoảng 3 MB dữ liệu. Tắt nút ở Cài đặt → Hiển thị.</li></ul>`],
  ['lop-hoc', '👥 Lớp học và bài được giao', `<ul>
    <li>Vào <b>Lớp học</b> → nhập <b>mã lớp</b> giáo viên đưa (hoặc bấm link mời).</li>
    <li>Bài được giao hiện trong lớp kèm hạn nộp. Bài giao luôn làm được, kể cả khi không thuộc kỳ thi của bạn.</li></ul>`],
  ['hoc-lieu', '📚 Khóa học, Ngữ pháp, Đời sống, Chép chính tả', `<ul>
    <li><b>Khóa học:</b> học theo lộ trình từng bước.</li>
    <li><b>Ngữ pháp:</b> tra mẫu câu theo cấp độ, có ví dụ và bài tình huống dùng mẫu đó.</li>
    <li><b>Đời sống:</b> hội thoại tình huống có audio, nghe từng câu hoặc cả bài, chỉnh tốc độ.</li>
    <li><b>Chép chính tả:</b> nghe từng câu rồi gõ (hoặc viết tay) lại, web so và chỉ ra chỗ sai.</li></ul>`],
  ['flashcard', '🗂️ Flashcard', `<ul>
    <li>Thêm thẻ từ bài học, từ phần xem lại đề, hoặc tự thêm ở cuối trang Flashcard.</li>
    <li>Mỗi ngày web đưa ra các thẻ đến hạn. Bấm <b>Hiện đáp án</b>, rồi tự chấm Quên / Khó / Tốt / Dễ: thẻ càng dễ thì càng lâu mới hỏi lại.</li></ul>`],
  ['thong-ke', '📈 Thống kê và lịch sử', `<ul>
    <li><b>Thống kê:</b> tỉ lệ đúng theo phần thi, dạng câu và mẫu ngữ pháp, kèm gợi ý nên luyện gì tiếp.</li>
    <li><b>Lịch sử làm bài</b> (menu tài khoản): mọi bài đã làm, điểm, ngày làm, mở lại để xem.</li></ul>`],
  ['cai-dat', '⚙️ Cài đặt', `<ul>
    <li>Bật/tắt furigana, bản dịch tiếng Việt, nút viết tay; chọn cỡ chữ.</li>
    <li>Đổi tên, đổi mật khẩu, đăng xuất trên mọi thiết bị, xóa tài khoản.</li></ul>`],
];
const HELP_STAFF = [
  ['quan-tri', '🧭 Màn quản trị', `<ul>
    <li>Vào bằng menu tài khoản → <b>Vào trang quản trị</b>. Bấm <b>⎋ Thoát quản trị</b> để về giao diện học viên.</li>
    <li>Menu bên trái chia nhóm; bấm tên nhóm để thu gọn hoặc mở ra.</li>
    <li>Giảng viên tự đăng câu và đề của mình. Biên tập viên ${helpKbd('Gửi duyệt')}, người duyệt ${helpKbd('Duyệt & đăng')}.</li></ul>`],
  ['soan-cau', '✏️ Soạn câu hỏi', `<ul>
    <li><b>Ngân hàng câu hỏi → ＋ Câu trắc nghiệm</b> hoặc <b>＋ Câu tự luận</b>.</li>
    <li>Furigana: ${helpKbd('{漢字|かんじ}')}. Gạch chân: ${helpKbd('__chữ__')}. Chỗ trống: ${helpKbd('＿＿')} hoặc ${helpKbd('（　）')}. Câu sắp xếp kiểu JLPT: đánh dấu ô cần chọn bằng ${helpKbd('★')}.</li>
    <li>Nên chọn <b>Kỳ thi</b> cho mỗi câu: học viên chỉ luyện được câu thuộc kỳ thi của họ.</li>
    <li>Tự luận: chọn kiểu (Trả lời ngắn, Tìm và sửa lỗi sai, Dịch Nhật → Việt, Dịch Việt → Nhật, Viết văn), nhập đáp án mẫu. Có đáp án chấp nhận (cách nhau ${helpKbd('|')}) thì web tự chấm.</li>
    <li>Câu nghe cần file audio hoặc kịch bản ${helpKbd('M:lời|F:lời')}.</li></ul>`],
  ['excel', '📊 Tải đề từ Excel/CSV', `<ul>
    <li>Tải <b>file mẫu Excel</b>: có dòng ví dụ cho mọi dạng bài, trang <b>HuongDan</b> giải thích từng cột, trang <b>DangBai</b> cho biết câu vào ô luyện tập nào.</li>
    <li>Tích <b>Tạo luôn đề thi</b> để ra đề ngay; các dòng cùng cột ${helpKbd('part')} thành một phần (vd 問題1). Bỏ tích thì chỉ nhập câu vào ngân hàng.</li>
    <li>Hình ảnh: dán ảnh thẳng vào Excel ở dòng của câu đó, hoặc ghi tên file đã có trong Kho audio/ảnh vào cột ${helpKbd('image_url')}.</li>
    <li>Có dòng lỗi thì không câu nào được nhập; web báo đúng dòng và lý do.</li>
    <li>Đề JLPT, BJT chỉ nhận trắc nghiệm. Đề thiếu phần (vd không có Nghe) nên dùng thang điểm 10 hoặc 100.</li></ul>`],
  ['pdf', '📄 Tải đề PDF/Word', `<ul>
    <li><b>Đề có chữ</b> (PDF xuất từ Word, file .docx): web tự tách câu; bạn xem lại, chọn đáp án hoặc dán bảng đáp án ${helpKbd('1.C 2.B 3.A')}, rồi Tạo đề.</li>
    <li><b>Đề scan / ảnh:</b> tải file lên, tạo phiếu trả lời để học viên vừa xem đề vừa tô đáp án.</li>
    <li>Ảnh trong file Word/PDF chưa được lấy ra; thêm ảnh sau trong từng câu.</li></ul>`],
  ['ngan-hang', '🗃️ Ngân hàng câu hỏi', `<ul>
    <li>Lọc theo <b>Bộ đề</b> (hoặc <b>Chưa thuộc bộ đề nào</b>), <b>Dạng bài</b>, <b>Dạng câu</b> (vd chỉ Cách đọc Kanji), kỳ thi, cấp độ, phần thi, trạng thái. Bấm <b>Bỏ lọc</b> để xóa.</li>
    <li>Cột <b>Bộ đề</b> cho biết câu nằm trong đề nào; bấm tên đề để xem cả đề.</li></ul>`],
  ['de-thi', '🧩 Đề thi', `<ul>
    <li><b>Đề thi → ＋ Tạo đề:</b> đặt tên, cấp độ, thời gian, kỳ thi; tick chọn câu cho từng phần (lọc được theo dạng câu). Không bắt buộc đủ các phần.</li>
    <li>Thang điểm: 10, 100 hoặc theo JLPT. Đề chỉ đăng được khi mọi câu đã đăng.</li>
    <li>Nút <b>Câu hỏi</b> cạnh mỗi đề mở danh sách câu của đề đó.</li>
    <li><b>Gỡ đề</b> chỉ ẩn đề khỏi học viên. Muốn <b>xóa hẳn</b>: gỡ đề trước, rồi kéo xuống cuối trang sửa đề, bấm <b>Xóa đề</b> (tích thêm nếu muốn xóa luôn các câu chỉ nằm trong đề đó). Bài học viên đã làm vẫn còn trong lịch sử.</li></ul>`],
  ['media', '🎧 Kho audio/ảnh', `<ul>
    <li>Tải file một lần, dùng cho nhiều câu: bấm vào link của file rồi dán vào câu hỏi, hoặc ghi tên file trong Excel.</li>
    <li>Audio được <b>nén tự động</b> (MP3 48 kbps, nhẹ hơn 3–5 lần). Bỏ tích nếu cần giữ bản gốc. Trên cùng trang hiện dung lượng đã dùng trên 1 GB.</li></ul>`],
  ['lop', '👥 Lớp học, giao bài, chấm tự luận', `<ul>
    <li><b>Lớp học:</b> tạo lớp, gửi mã hoặc link mời cho học viên, giao đề kèm hạn nộp, chọn khi nào học viên được xem đáp án, xem bảng điểm.</li>
    <li><b>Chấm tự luận:</b> danh sách bài chờ chấm; xem bài làm cạnh đáp án mẫu, cho điểm và nhận xét.</li></ul>`],
  ['nguoi-dung', '🔑 Người dùng (quản trị viên)', `<ul>
    <li>Tạo tài khoản (web tạo link để người dùng tự đặt mật khẩu), đổi vai trò, khóa tài khoản.</li>
    <li>Đổi <b>kỳ thi</b> của học viên ở cột Kỳ thi.</li></ul>`],
  ['phan-hoi', '💬 Báo lỗi và bình luận', `<ul><li>Học viên báo lỗi câu hỏi hoặc bình luận; xử lý ở nhóm <b>Phản hồi</b>. Sửa câu xong nhớ đánh dấu đã xử lý.</li></ul>`],
];
// trang đang xem → mục hướng dẫn tương ứng
const HELP_AT = [['/quan-tri/nhap', 'excel'], ['/quan-tri/tai-de', 'pdf'], ['/quan-tri/cau-hoi/', 'soan-cau'], ['/quan-tri/cau-hoi', 'ngan-hang'], ['/quan-tri/de', 'de-thi'], ['/quan-tri/media', 'media'], ['/quan-tri/lop', 'lop'], ['/quan-tri/cham-bai', 'lop'], ['/quan-tri/nguoi-dung', 'nguoi-dung'], ['/quan-tri/bao', 'phan-hoi'], ['/quan-tri/binh-luan', 'phan-hoi'], ['/quan-tri', 'quan-tri'],
  ['/dang-ky', 'bat-dau'], ['/dang-nhap', 'bat-dau'], ['/de', 'lam-de'], ['/lam/', 'lam-de'], ['/ketqua/', 'ket-qua'], ['/luyen', 'luyen-tap'], ['/lop', 'lop-hoc'], ['/the', 'flashcard'], ['/chep-chinh-ta', 'hoc-lieu'], ['/khoa-hoc', 'hoc-lieu'], ['/ngu-phap', 'hoc-lieu'], ['/doi-song', 'hoc-lieu'], ['/thong-ke', 'thong-ke'], ['/lich-su', 'thong-ke'], ['/cai-dat', 'cai-dat']];
const helpLink = (path, admin) => { const m = (HELP_AT.find(([p]) => path.startsWith(p)) || [])[1]; return `#/${admin ? 'quan-tri/' : ''}huong-dan${m ? '?muc=' + m : ''}`; };

function helpPage(list, intro) {
  const want = S.query.muc;
  return `<h1>Hướng dẫn sử dụng</h1><p class="muted">${intro}</p>
    <input id="h-q" type="search" placeholder="Tìm trong hướng dẫn…" aria-label="Tìm trong hướng dẫn" class="mb">
    <div class="help">${list.map(([id, t, body]) => `<details class="card flat mb" id="h-${id}" ${id === want ? 'open' : ''}><summary><b>${t}</b></summary><div class="mt">${body}</div></details>`).join('')}</div>
    <p class="small muted" id="h-none" hidden>Không có mục nào khớp.</p>`;
}
function helpBind() {
  const want = S.query.muc && document.getElementById('h-' + S.query.muc);
  if (want) setTimeout(() => want.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
  const q = $('#h-q');
  q.oninput = () => { const s = q.value.trim().toLowerCase(); let n = 0;
    $$('.help details').forEach((d) => { const hit = !s || d.textContent.toLowerCase().includes(s); d.hidden = !hit; if (hit) n++; if (s) d.open = hit; });
    $('#h-none').hidden = n > 0; };
}
route(/^\/huong-dan$/, async () => {
  const staff = S.user && S.user.role !== 'learner';
  view(helpPage(HELP_LEARNER, `Cách dùng các chức năng dành cho người học. Bấm vào từng mục để mở.${staff ? ' Hướng dẫn cho giáo viên và quản trị nằm trong <a href="#/quan-tri/huong-dan">trang quản trị</a>.' : ''}`));
  helpBind();
});
route(/^\/quan-tri\/huong-dan$/, async () => {
  adminShell('huong-dan', helpPage(HELP_STAFF, 'Cách dùng các chức năng soạn đề, quản lý lớp và quản trị. Bấm vào từng mục để mở. Hướng dẫn cho học viên ở <a href="#/huong-dan">đây</a>.'));
  helpBind();
}, { staff: true });
