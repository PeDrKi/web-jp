// Kiểm thử đầu-cuối trên DB tạm: node test/smoke.js
const { execFileSync } = require('child_process');
const os = require('os'), path = require('path'), fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nihongo-'));
process.env.DATA_DIR = tmp; process.env.UPLOAD_DIR = path.join(tmp, 'up');
// Kiểm thử XÓA SẠCH dữ liệu: chỉ chạy trên Postgres riêng cho kiểm thử (TEST_DATABASE_URL), mặc định dùng PGlite trong thư mục tạm
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; else delete process.env.DATABASE_URL;
delete process.env.SUPABASE_URL;   // kiểm thử lưu file trên ổ đĩa tạm
// Giả lập Brevo (không gọi mạng thật)
process.env.BREVO_API_KEY = 'test'; process.env.MAIL_FROM = 'no-reply@test.vn';
const mails = [];
const realFetch = global.fetch;
global.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.brevo.com/')) { mails.push(JSON.parse(o.body)); return new Response('{"messageId":"x"}', { status: 201 }); }
  return realFetch(url, o);
};
execFileSync('node', [path.join(__dirname, '..', 'seed', 'seed.js'), '--reset'], { env: process.env, stdio: 'pipe' });
const app = require('../server');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}/api`;
  const jar = {};
  const call = async (who, method, url, body, headers = {}) => {
    const h = { ...headers }; if (jar[who]) h.cookie = jar[who];
    let b = body;
    if (body !== undefined && !Buffer.isBuffer(body) && typeof body !== 'string') { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const r = await fetch(base + url, { method, headers: h, body: b });
    const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    return { s: r.status, d: data };
  };
  console.log('Tài khoản');
  let r = await call('u', 'POST', '/auth/register', { email: 'bad', password: '12345678' }); ok(r.s === 400, 'email sai bị từ chối');
  r = await call('u', 'POST', '/auth/register', { email: 'a@b.vn', password: '123' }); ok(r.s === 400, 'mật khẩu ngắn bị từ chối');
  r = await call('u', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'a@b.vn', password: 'matkhau123', name: 'An' }); ok(r.s === 200 && r.d.role === 'learner', 'đăng ký thành công');
  r = await call('u', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'a@b.vn', password: 'matkhau123' }); ok(r.s === 409, 'email trùng bị chặn');
  r = await call('u', 'PATCH', '/me', { goal: { type: 'both', level: 'N5', deadline: '2027-03-01' } }); ok(r.d.goal.level === 'N5', 'lưu mục tiêu');
  r = await call('anon', 'GET', '/dashboard'); ok(r.s === 401, 'chưa đăng nhập không vào được dashboard');

  console.log('Kho đề & lọc');
  r = await call('u', 'GET', '/exams'); ok(r.d.length === 8, '8 đề đã đăng');
  r = await call('u', 'GET', '/exams?level=N4'); ok(r.d.length === 3 && r.d.every((e) => e.level === 'N4'), 'lọc theo cấp độ');
  r = await call('u', 'GET', '/exams?level=N4&section=listening'); ok(r.d.length === 3, 'kết hợp nhiều bộ lọc');
  r = await call('u', 'GET', '/search?q=' + encodeURIComponent('benh vien')); ok(r.d.lessons.length === 1, 'tìm tiếng Việt không dấu: "benh vien"');
  r = await call('u', 'GET', '/search?q=' + encodeURIComponent('銀行')); ok(r.d.lessons.length >= 1, 'tìm tiếng Nhật: 銀行');

  console.log('Làm đề thi thật (N5)');
  const exams = (await call('u', 'GET', '/exams?level=N5')).d; const ex = exams.find((e) => e.question_count === 17);
  r = await call('u', 'POST', '/attempts', { exam_id: ex.id, mode: 'real' }); const at = r.d;
  ok(r.s === 200 && at.deadline > Date.now(), 'bắt đầu thi có hạn chót');
  ok(at.questions.length === 17, '17 câu');
  const leaked = JSON.stringify(at).match(/"answer"|"explanation"/);
  ok(!leaked, 'KHÔNG lộ đáp án/giải thích trong dữ liệu gửi về trình duyệt');
  ok(at.questions.filter((q) => q.section === 'listening').every((q) => q.tts.length > 0), 'câu nghe có kịch bản TTS cho trình phát');
  r = await call('u', 'POST', `/attempts/${at.id}/check`, { qid: at.questions[0].id }); ok(r.s === 403, 'thi thật không cho xem đáp án trước khi nộp');
  r = await call('u', 'POST', `/attempts/${at.id}/play`, { qid: at.questions[15].id }); ok(r.s === 200, 'lần nghe đầu được phép');
  r = await call('u', 'POST', `/attempts/${at.id}/play`, { qid: at.questions[15].id }); ok(r.s === 403, 'lần nghe thứ 2 bị chặn (thi thật)');
  r = await call('u', 'POST', '/attempts', { exam_id: ex.id, mode: 'real', sections: ['vocab'] }); ok(r.s === 400, 'thi thật không cho làm theo phần');
  // tự lưu + làm tiếp
  await call('u', 'PUT', `/attempts/${at.id}/answers`, { answers: { [at.questions[0].id]: { c: 0 }, [at.questions[1].id]: { c: 2, flag: true } }, leaves: 2 });
  r = await call('u', 'GET', `/attempts/${at.id}`); ok(r.d.answers[at.questions[0].id].c === 0 && r.d.answers[at.questions[1].id].flag === true, 'tải lại trang vẫn còn đáp án đã chọn và cờ đánh dấu');
  ok(!JSON.stringify(r.d).includes('"explanation"'), 'khi tải lại bài đang làm vẫn không lộ đáp án');
  r = await call('u', 'PUT', `/attempts/${at.id}/answers`, { answers: { [at.questions[0].id]: { c: 99 } } }); r = await call('u', 'GET', `/attempts/${at.id}`); ok(r.d.answers[at.questions[0].id].c === 0, 'đáp án ngoài phạm vi bị bỏ qua');
  // trả lời toàn bộ: biết đáp án đúng qua DB (chỉ test)
  const { db } = require('../lib/db');
  const snap = JSON.parse((await db.prepare('SELECT snapshot FROM attempts WHERE id=?').get(at.id)).snapshot);
  const ans = {}; snap.questions.forEach((q, i) => { ans[q.id] = { c: i < 14 ? q.answer : (q.answer + 1) % 4 }; });
  await call('u', 'PUT', `/attempts/${at.id}/answers`, { answers: ans });
  r = await call('u', 'POST', `/attempts/${at.id}/submit`);
  const att = r;
  ok(r.s === 200 && r.d.status === 'submitted', 'nộp bài');
  ok(r.d.result.correct === 14 && r.d.result.total === 17, 'chấm đúng 14/17');
  ok(r.d.result.groups.length === 2 && typeof r.d.result.passed === 'boolean', 'có điểm từng phần và kết quả đậu/rớt');
  ok(r.d.questions[0].explanation && r.d.questions[0].answer !== undefined, 'sau khi nộp mới có đáp án + giải thích');
  ok(r.d.questions.find((q) => q.tags.grammar?.includes('で(手段)')).lessons.length >= 1, 'FR-18: câu ngữ pháp được liên kết với bài đời sống');
  ok(r.d.leaves === 2, 'ghi nhận số lần rời tab');
  r = await call('u', 'PUT', `/attempts/${at.id}/answers`, { answers: {} }); ok(r.s === 409, 'không sửa được bài đã nộp');
  console.log('JFT-Basic / N2');
  r = await call('u', 'GET', '/exams?exam_type=JFT'); ok(r.d.length === 1 && r.d[0].sections.some((x) => x.key === 'conversation'), 'có đề JFT-Basic với phần Hội thoại và biểu hiện');
  r = await call('u', 'POST', '/attempts', { exam_id: r.d[0].id, mode: 'practice' }); const jf = r.d; r = await call('u', 'POST', `/attempts/${jf.id}/submit`);
  ok(r.d.result.maxScore === 250 && r.d.result.passScore === 200, 'JFT: thang 250, đạt 200');
  r = await call('u', 'GET', '/exams?level=N2'); ok(r.d.length === 1, 'có đề N2');
  console.log('Hết giờ');
  r = await call('u', 'POST', '/attempts', { exam_id: ex.id, mode: 'real' }); const at2 = r.d;
  (await db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now() - 60000, at2.id));
  r = await call('u', 'PUT', `/attempts/${at2.id}/answers`, { answers: {} }); ok(r.s === 409, 'hết giờ thì không lưu thêm');
  r = await call('u', 'POST', `/attempts/${at2.id}/submit`); ok(r.d.result.timed_out === true, 'nộp sau hạn được đánh dấu hết giờ');

  console.log('Luyện tập theo phần / dạng câu');
  r = await call('u', 'POST', '/attempts', { practice: { level: 'N5', section: 'grammar', qtype: 'Trợ từ', count: 10 } }); const pr = r.d;
  ok(r.s === 200 && pr.questions.every((q) => q.section === 'grammar'), 'luyện theo dạng câu Trợ từ');
  console.log('Luyện tập theo dạng bài (kỹ năng lẻ)');
  { const C = require('../lib/content');
    ok(C.skillsOf({ section: 'grammar', blank: true }).join() === 'fill,grammar', 'câu ngữ pháp có chỗ trống thuộc cả Điền từ và Ngữ pháp');
    ok(C.skillsOf({ section: 'writing', etype: 'vi_ja' }).includes('vi_ja') && C.skillsOf({ section: 'writing', etype: 'ja_vi' }).includes('ja_vi'), 'nhận dạng dịch hai chiều theo kiểu tự luận');
    ok(C.skillsOf({ qtype: 'Sắp xếp câu' }).includes('order') && C.skillsOf({ star: true }).includes('order') && C.skillsOf({ qtype: 'Tìm lỗi sai' }).includes('fix'), 'nhận dạng Sắp xếp và Tìm lỗi theo tên dạng câu');
    r = await call('u', 'GET', '/practice/options'); ok(r.d.every((o) => Array.isArray(o.skills)) && r.d.some((o) => o.skills.includes('fill')), 'danh sách luyện tập kèm dạng bài');
    r = await call('u', 'POST', '/attempts', { practice: { skill: 'fill', count: 50 } });
    ok(r.s === 200 && r.d.title.startsWith('Luyện tập: Điền từ') && r.d.questions.every((q) => /＿|（　）|\(　\)/.test(q.stem) || /điền|trợ từ|chọn từ/i.test(q.qtype)), 'luyện riêng dạng Điền từ');
    r = await call('u', 'POST', '/attempts', { practice: { skill: 'listening', count: 5 } }); ok(r.s === 200 && r.d.questions.every((q) => q.section === 'listening'), 'luyện riêng Nghe hiểu'); }
  r = await call('u', 'POST', `/attempts/${pr.id}/check`, { qid: pr.questions[0].id }); ok(r.s === 200 && r.d.explanation, 'chế độ luyện xem được đáp án từng câu');
  r = await call('u', 'POST', '/attempts', { exam_id: ex.id, mode: 'practice', sections: ['grammar'] }); ok(r.s === 200 && r.d.questions.every((q) => q.section === 'grammar') && !r.d.deadline, 'làm theo phần, không giới hạn thời gian');

  console.log('Thống kê / gợi ý');
  r = await call('u', 'GET', '/stats'); ok(r.d.sections.length > 0 && r.d.history.length >= 1, 'có thống kê theo phần và lịch sử');
  r = await call('u', 'GET', '/dashboard'); ok(r.d.plan.length > 0 && r.d.inProgress.length >= 1, 'dashboard có lộ trình và bài đang làm');

  console.log('Bài học đời sống / flashcard');
  r = await call('u', 'GET', '/lessons'); ok(r.d.length === 10, '10 bài tình huống');
  const l1 = (await call('u', 'GET', '/lessons/1')).d;
  ok(!JSON.stringify(l1).includes('"answer"') || !l1.quiz.some((x) => 'answer' in x), 'bài kiểm tra không lộ đáp án');
  ok(l1.related_questions.length >= 1, 'bài học liên kết ngược tới câu đề thi');
  r = await call('u', 'POST', '/lessons/1/submit', { answers: [0, 0, 0] });
  const keyed = r.d.detail.map((d) => d.answer); r = await call('u', 'POST', '/lessons/1/submit', { answers: keyed }); ok(r.d.score === 3, 'chấm bài kiểm tra tình huống (đáp án đã xáo)');
  const ex1 = (await call('u', 'GET', '/exams?level=N5')).d[0]; const orders = new Set(); const pos = new Set();
  for (let i = 0; i < 10; i++) { const a = (await call('u', 'POST', '/attempts', { exam_id: ex1.id, mode: 'practice' })).d; orders.add(a.questions[0].options.join('|')); const ch = (await call('u', 'POST', `/attempts/${a.id}/check`, { qid: a.questions[0].id })).d; pos.add(ch.answer); await call('u', 'DELETE', `/attempts/${a.id}`); }
  ok(orders.size > 1 && pos.size > 1, 'thứ tự đáp án được xáo mỗi lần làm (vị trí đáp án đúng thay đổi)');
  r = await call('u', 'POST', '/cards', { front: '袋', reading: 'ふくろ', back: 'túi' }); ok(r.d.created, 'lưu flashcard');
  r = await call('u', 'POST', '/cards', { front: '袋', reading: 'ふくろ', back: 'túi' }); ok(!r.d.created, 'không trùng thẻ');
  let cards = (await call('u', 'GET', '/cards')).d; ok(cards.due.length === 1, 'thẻ mới đến hạn ôn ngay');
  r = await call('u', 'POST', `/cards/${cards.cards[0].id}/review`, { grade: 2 }); ok(r.d.interval === 1, 'ôn "tốt" lần 1 → hẹn 1 ngày');
  cards = (await call('u', 'GET', '/cards')).d; ok(cards.due.length === 0, 'sau khi ôn, thẻ không còn đến hạn');

  console.log('Bình luận / báo lỗi');
  const qid = att.d.questions[0].id;
  r = await call('u', 'POST', `/questions/${qid}/comments`, { body: 'Tại sao không phải と?' }); ok(r.s === 200, 'bình luận');
  const cid = r.d.id;
  await call('adm', 'POST', '/auth/login', { email: 'admin@nihongo.local', password: 'Admin@12345' });
  r = await call('adm', 'POST', `/questions/${qid}/comments`, { body: 'Vì...', parent_id: cid }); ok(r.s === 200, 'trả lời bình luận');
  r = await call('u', 'GET', '/dashboard'); ok(r.d.notifications.length === 1, 'người học nhận thông báo khi có trả lời');
  r = await call('u', 'POST', '/reports', { question_id: qid, type: 'dap-an', note: 'Đáp án đáng ngờ' }); ok(r.s === 200, 'báo lỗi câu hỏi');
  const rid = r.d.id;
  r = await call('u', 'GET', '/admin/overview'); ok(r.s === 403, 'học viên không vào được API quản trị');

  console.log('Quản trị: soạn câu, quy trình duyệt, phiên bản');
  await call('ed', 'POST', '/auth/login', { email: 'bientap@nihongo.local', password: 'Editor@12345' });
  await call('rv', 'POST', '/auth/login', { email: 'duyet@nihongo.local', password: 'Review@12345' });
  const newQ = { catalog: 'jlpt', level: 'N5', section: 'grammar', qtype: 'Trợ từ', stem: 'わたしは パン＿＿ たべます。', options: ['を', 'が', 'で', 'へ'], answer: 0, explanation: 'を đánh dấu tân ngữ.', tags: { grammar: 'を(目的語)' } };
  r = await call('ed', 'POST', '/admin/questions', { ...newQ, options: ['を', 'を', 'で', 'へ'] }); ok(r.s === 422, 'đáp án trùng bị từ chối');
  r = await call('ed', 'POST', '/admin/questions', { ...newQ, explanation: '' }); ok(r.s === 422, 'thiếu giải thích bị từ chối');
  r = await call('ed', 'POST', '/admin/questions', newQ); const nq = r.d.id; ok(r.s === 200, 'biên tập viên soạn câu mới (nháp)');
  r = await call('ed', 'POST', `/admin/questions/${nq}/status`, { status: 'published' }); ok(r.s === 403, 'biên tập viên không tự đăng được (draft→published bị chặn)');
  r = await call('ed', 'POST', `/admin/questions/${nq}/status`, { status: 'pending' }); ok(r.s === 200, 'gửi duyệt');
  r = await call('ed', 'POST', `/admin/questions/${nq}/status`, { status: 'published' }); ok(r.s === 403, 'biên tập viên không duyệt được');
  r = await call('rv', 'POST', `/admin/questions/${nq}/status`, { status: 'published' }); ok(r.s === 200, 'người duyệt đăng');
  r = await call('rv', 'POST', '/admin/questions', newQ); ok(r.s === 403, 'người duyệt không soạn được');
  r = await call('u', 'POST', '/attempts', { practice: { level: 'N5', qtype: 'Trợ từ', count: 50 } });
  ok(r.d.questions.some((q) => q.id === nq), 'câu đã duyệt hiện cho người học');
  // phiên bản: sửa câu đã đăng không làm đổi điểm bài cũ
  const before = (await call('u', 'GET', `/attempts/${att.d.id}`)).d.result.score;
  const q0 = (await call('adm', 'GET', `/admin/questions/${qid}`)).d;
  r = await call('ed', 'PUT', `/admin/questions/${qid}`, { ...q0, answer: (q0.answer + 1) % 4 }); ok(r.d.version === 2 && r.d.status === 'pending', 'biên tập viên sửa câu đã đăng → v2, quay lại chờ duyệt');
  const after = (await call('u', 'GET', `/attempts/${att.d.id}`)).d.result.score; ok(before === after, 'kết quả cũ không đổi sau khi sửa đề (gắn phiên bản)');
  const oldView = (await call('u', 'GET', `/attempts/${att.d.id}`)).d.questions.find((q) => q.id === qid); ok(oldView.options[oldView.answer] === q0.options[q0.answer], 'xem lại bài cũ vẫn hiện đáp án đúng của phiên bản đã làm');
  await call('rv', 'POST', `/admin/questions/${qid}/status`, { status: 'published' });

  console.log('Quản trị: nhập hàng loạt (nguyên tử)');
  const head = 'level,section,qtype,stem,passage,option1,option2,option3,option4,answer,explanation,grammar,kanji,situation,audio_script\n';
  const good = 'N5,vocab,Chọn từ,"Câu có, dấu phẩy",,a,b,c,d,2,Giải thích 1,,,\nN5,listening,Nghe,Hỏi gì,,x,y,z,w,1,Giải thích 2,,,,"M:こんにちは|F:はい"\n';
  const badRow = 'N9,vocab,Chọn từ,Sai cấp,,a,b,c,d,2,GT,,,\n';
  const before2 = (await db.prepare('SELECT COUNT(*) n FROM questions').get()).n;
  r = await call('ed', 'POST', '/admin/import/questions', head + good + badRow, { 'content-type': 'text/csv' });
  ok(r.s === 422 && r.d.errors[0].row === 4, 'lỗi báo đúng số dòng (dòng 4)');
  ok((await db.prepare('SELECT COUNT(*) n FROM questions').get()).n === before2, 'có dòng lỗi → không nhập câu nào (không nhập một nửa)');
  r = await call('ed', 'POST', '/admin/import/questions', head + good, { 'content-type': 'text/csv' }); ok(r.s === 200 && r.d.imported === 2, 'nhập CSV hợp lệ (2 câu, có dấu phẩy trong ô)');
  const XLSX = require('xlsx');
  const ws = XLSX.utils.aoa_to_sheet([head.trim().split(','), ['N4', 'grammar', 'Mẫu câu', 'Câu xlsx', '', 'a', 'b', 'c', 'd', 3, 'GT', '', '', '', '']]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S1');
  r = await call('ed', 'POST', '/admin/import/questions', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { 'content-type': 'application/octet-stream' }); ok(r.s === 200 && r.d.imported === 1, 'nhập file Excel (.xlsx)');
  r = await call('adm', 'GET', '/admin/questions?status=draft'); ok(r.d.total >= 3, 'câu nhập vào ở trạng thái nháp');

  console.log('Quản trị: đề thi, báo lỗi, báo cáo, media, người dùng');
  const exAdmin = (await call('adm', 'GET', '/admin/exams')).d[0];
  r = await call('ed', 'POST', '/admin/exams', { ...exAdmin, title: 'Đề thử' }); const nexam = r.d.id; ok(r.s === 200, 'tạo đề mới');
  r = await call('rv', 'POST', `/admin/exams/${nexam}/status`, { status: 'pending' }); ok(r.s === 403 || r.s === 200, 'quy trình đề');
  await call('ed', 'POST', `/admin/exams/${nexam}/status`, { status: 'pending' });
  r = await call('adm', 'GET', '/admin/reports'); ok(r.d.length === 1 && r.d[0].status === 'open', 'báo lỗi hiện trong hộp thư quản trị');
  r = await call('ed', 'PATCH', `/admin/reports/${rid}`, { status: 'closed', reply: 'Cảm ơn, đã kiểm tra lại.' }); ok(r.s === 200, 'xử lý + trả lời báo lỗi');
  r = await call('u', 'GET', '/reports/mine'); ok(r.d[0].status === 'closed' && r.d[0].reply, 'người báo lỗi nhận được phản hồi');
  r = await call('adm', 'GET', '/admin/questions/stats'); ok(Array.isArray(r.d) && r.d.length > 0, 'báo cáo tỷ lệ đúng từng câu');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  r = await call('ed', 'POST', '/admin/media', png, { 'content-type': 'application/octet-stream', 'x-filename': 'a.png' }); const m1 = r.d; ok(r.s === 200 && !m1.reused, 'tải ảnh lên');
  r = await call('ed', 'POST', '/admin/media', png, { 'content-type': 'application/octet-stream', 'x-filename': 'copy.png' }); ok(r.d.reused && r.d.url === m1.url, 'tải lại cùng file → dùng lại, không lưu trùng');
  r = await call('ed', 'POST', '/admin/media', Buffer.from('<script>'), { 'content-type': 'application/octet-stream', 'x-filename': 'x.html' }); ok(r.s === 415, 'từ chối loại file không cho phép');
  const shaPng = require('crypto').createHash('sha256').update(png).digest('hex');
  r = await call('ed', 'POST', '/admin/media/sign', { filename: 'b.png', size: png.length, sha256: shaPng }); ok(r.s === 200 && r.d.mode === 'done' && r.d.url === m1.url, 'xin URL tải lên cho file đã có → dùng lại ngay');
  r = await call('ed', 'POST', '/admin/media/sign', { filename: 'n.mp3', size: 100, sha256: 'a'.repeat(64) }); ok(r.s === 200 && r.d.mode === 'server', 'không có Supabase → tải qua máy chủ');
  r = await call('ed', 'POST', '/admin/media/sign', { filename: 'n.mp3', size: 100, sha256: 'xyz' }); ok(r.s === 400, 'mã băm không hợp lệ bị từ chối');
  r = await call('ed', 'POST', '/admin/media/sign', { filename: 'n.exe', size: 100, sha256: 'a'.repeat(64) }); ok(r.s === 415, 'xin URL cho loại file cấm bị từ chối');
  r = await call('u', 'POST', '/admin/media/sign', { filename: 'n.mp3', size: 100, sha256: 'a'.repeat(64) }); ok(r.s === 403, 'học viên không tải media được');
  r = await call('ed', 'GET', '/admin/users'); ok(r.s === 403, 'biên tập viên không quản lý được người dùng');
  r = await call('adm', 'GET', '/admin/users'); const lu = r.d.find((x) => x.email === 'a@b.vn');
  r = await call('adm', 'PATCH', `/admin/users/${lu.id}`, { locked: true }); ok(r.s === 200, 'khóa tài khoản');
  r = await call('u', 'GET', '/me'); ok(r.d === null, 'tài khoản bị khóa mất phiên đăng nhập ngay');

  console.log('Ngữ pháp / chép chính tả / khóa học');
  await call('u3', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'e@f.vn', password: 'matkhau123' });
  r = await call('u3', 'GET', '/grammar?level=N3'); ok(r.d.length >= 8 && r.d.every((g) => g.level === 'N3'), 'thư viện ngữ pháp lọc theo cấp độ');
  r = await call('u3', 'GET', '/grammar/item?tag=' + encodeURIComponent('で(手段)')); ok(r.d.examples.length >= 3 && r.d.question_count >= 1 && r.d.lessons.length >= 1, 'mẫu ngữ pháp có ví dụ, câu đề và bài đời sống liên quan');
  r = await call('u3', 'GET', '/dictation/sets/1'); ok(r.d.lines.length === 7 && r.d.lines[2].tts.includes('千二百円'), 'bộ chép chính tả lấy từ hội thoại bài học');
  r = await call('u3', 'POST', '/dictation/check', { lesson_id: 1, line: 2, answer: 'ぜんぶで せんにひゃくえんです' }); ok(r.d.ok === true, 'chép bằng hiragana được chấm đúng');
  r = await call('u3', 'POST', '/dictation/check', { lesson_id: 1, line: 2, answer: '全部で千二百円です。' }); ok(r.d.ok === true, 'chép bằng kanji + dấu câu cũng đúng');
  r = await call('u3', 'POST', '/dictation/check', { lesson_id: 1, line: 2, answer: 'ぜんぶで せんひゃくえんです' }); ok(!r.d.ok && r.d.marks.some((m) => !m.hit), 'chép sai được đánh dấu ký tự sai');
  r = await call('u3', 'GET', '/courses'); ok(r.d.length === 3, '3 khóa học');
  const courseId = r.d.find((c) => c.level === 'N5').id;
  r = await call('u3', 'POST', `/courses/${courseId}/enroll`); r = await call('u3', 'GET', `/courses/${courseId}`); ok(r.d.enrolled && r.d.done === 0 && r.d.next.type === 'grammar', 'đăng ký khóa học, bước đầu là ngữ pháp');
  await call('u3', 'POST', '/lessons/1/submit', { answers: [0, 0, 0] });
  r = await call('u3', 'GET', `/courses/${courseId}`); ok(r.d.steps.find((s) => s.type === 'lesson' && s.week === 1).done === true, 'làm xong bài học thì bước khóa học tự được đánh dấu');
  for (let i = 0; i < 4; i++) await call('u3', 'POST', '/dictation/check', { lesson_id: 1, line: i, answer: i === 2 ? 'ぜんぶでせんにひゃくえんです' : i === 0 ? 'いらっしゃいませ ふくろはいりますか' : i === 1 ? 'はいおねがいします' : 'カードではらえますか' });
  r = await call('u3', 'GET', `/courses/${courseId}`); ok(r.d.steps.find((s) => s.type === 'dictation').done === true, 'chép đủ một nửa số câu thì bước chép chính tả hoàn thành');
  r = await call('u3', 'GET', '/dashboard'); ok(r.d.course && r.d.plan[0].type === 'course', 'dashboard hiện bước tiếp theo của khóa học');
  console.log('Quản trị ngữ pháp / khóa học');
  const gnew = { tag: 'ばかり(直前)', level: 'N3', title: 'Vたばかり', meaning: 'Vừa mới làm xong', examples: [{ ja: '{食|た}べたばかりです。', vi: 'Tôi vừa mới ăn xong.' }] };
  r = await call('ed', 'POST', '/admin/grammar', { ...gnew, examples: [] }); ok(r.s === 422, 'ngữ pháp thiếu ví dụ bị từ chối');
  r = await call('ed', 'POST', '/admin/grammar', gnew); ok(r.s === 200, 'biên tập viên thêm mẫu ngữ pháp');
  r = await call('ed', 'POST', '/admin/grammar', gnew); ok(r.s === 409, 'không ghi đè mẫu đã có khi tạo mới');
  r = await call('u', 'GET', '/grammar/item?tag=' + encodeURIComponent('ばかり(直前)')); ok(r.s === 200 && r.d.examples.length === 1, 'người học thấy mẫu mới ngay');
  const cnew = { title: 'Khóa thử', level: 'N5', weeks: 2, goal: 'Thử', steps: [{ week: 1, type: 'grammar', ref: 'で(手段)', title: 'Học で' }, { week: 2, type: 'practice', level: 'N5', title: 'Luyện N5' }] };
  r = await call('ed', 'POST', '/admin/courses', { ...cnew, steps: [{ week: 3, type: 'exam', ref: 'Không có', title: 'x' }] }); ok(r.s === 422 && r.d.errors.length >= 2, 'khóa học tham chiếu sai bị từ chối, báo từng lỗi');
  r = await call('ed', 'POST', '/admin/courses', cnew); const nc = r.d.id; ok(r.s === 200, 'tạo khóa học (nháp)');
  r = await call('u', 'GET', '/courses'); ok(!r.d.some((c) => c.title === 'Khóa thử'), 'khóa nháp không hiện cho người học');
  r = await call('ed', 'POST', `/admin/courses/${nc}/status`, { status: 'pending' }); r = await call('ed', 'POST', `/admin/courses/${nc}/status`, { status: 'published' }); ok(r.s === 403, 'biên tập viên không tự đăng khóa học');
  r = await call('rv', 'POST', `/admin/courses/${nc}/status`, { status: 'published' }); r = await call('u', 'GET', '/courses'); ok(r.d.some((c) => c.title === 'Khóa thử'), 'sau khi duyệt, khóa học hiện cho người học');
  r = await call('adm', 'DELETE', '/admin/grammar?tag=' + encodeURIComponent('で(手段)')); ok(r.s === 409, 'không xóa mẫu ngữ pháp đang dùng trong khóa học');
  console.log('Ngân hàng đề: giảng viên, câu tự luận, chấm bài');
  r = await call('gv', 'POST', '/auth/login', { email: 'giangvien@nihongo.local', password: 'Teacher@12345' }); ok(r.s === 200 && r.d.role === 'teacher', 'giảng viên đăng nhập');
  r = await call('gv', 'GET', '/admin/overview'); ok(r.s === 200 && r.d.bank && typeof r.d.grading_pending === 'number', 'giảng viên vào khu quản trị, thấy thống kê ngân hàng');
  const essayQ = { kind: 'essay', level: 'N5', section: 'writing', qtype: 'Dịch Việt → Nhật', stem: 'Dịch: "Tôi là sinh viên."', model_answer: 'わたしは がくせいです。', accepted: ['わたしはがくせいです', '私は学生です'], points: 2, explanation: '' };
  r = await call('gv', 'POST', '/admin/questions', { ...essayQ, model_answer: '', accepted: [] }); ok(r.s === 422, 'câu tự luận thiếu đáp án mẫu bị từ chối');
  r = await call('gv', 'POST', '/admin/questions', { ...essayQ, points: 0 }); ok(r.s === 422, 'điểm câu ngoài 1-100 bị từ chối');
  r = await call('gv', 'POST', '/admin/questions', essayQ); const eq1 = r.d.id; ok(r.s === 200, 'giảng viên thêm câu tự luận (có đáp án chấp nhận)');
  r = await call('gv', 'POST', '/admin/questions', { kind: 'essay', level: 'N5', section: 'writing', stem: 'Viết 3 câu giới thiệu bản thân.', model_answer: 'Gợi ý chấm: đủ 3 câu, đúng です/ます.', points: 8 }); const eq2 = r.d.id; ok(r.s === 200, 'thêm câu tự luận dài (chấm tay)');
  r = await call('gv', 'POST', '/admin/questions', { kind: 'mcq', level: 'N5', section: 'grammar', stem: 'バス＿＿ 行きます。', options: ['で', 'を', 'に'], answer: 0, explanation: 'で chỉ phương tiện.' }); const mq = r.d.id; ok(r.s === 200, 'giảng viên thêm câu trắc nghiệm');
  r = await call('gv', 'GET', `/admin/questions/${eq1}`); ok(r.d.kind === 'essay' && r.d.options.length === 0 && r.d.accepted.length === 2 && r.d.points === 2, 'câu tự luận lưu đúng loại, đáp án chấp nhận, điểm');
  r = await call('gv', 'POST', `/admin/questions/${eq1}/status`, { status: 'published' }); ok(r.s === 200, 'giảng viên tự đăng câu của mình (không cần người duyệt)');
  for (const qid of [eq2, mq]) await call('gv', 'POST', `/admin/questions/${qid}/status`, { status: 'published' });
  r = await call('ed', 'POST', '/admin/questions', { kind: 'mcq', level: 'N5', section: 'vocab', stem: 'テスト', options: ['a', 'b'], answer: 0, explanation: 'x' }); const edDraft = r.d.id;
  r = await call('gv', 'PUT', `/admin/questions/${edDraft}`, { kind: 'mcq', level: 'N5', section: 'vocab', stem: 'sửa', options: ['a', 'b'], answer: 0, explanation: 'x' }); ok(r.s === 403, 'giảng viên không sửa được câu của người khác');
  r = await call('gv', 'POST', `/admin/questions/${edDraft}/status`, { status: 'pending' }); ok(r.s === 403, 'giảng viên không đổi trạng thái câu của người khác');
  r = await call('gv', 'GET', `/admin/questions/${edDraft}`); ok(r.s === 404, 'giảng viên không xem được câu nháp của người khác');
  r = await call('gv', 'GET', '/admin/questions?mine=1'); ok(r.d.total === 3 && r.d.items.every((x) => x.author === 'Giảng viên Mẫu'), 'lọc "câu của tôi" + hiện tên người tạo');
  r = await call('gv', 'GET', '/admin/questions?kind=essay'); ok(r.d.total === 2 && r.d.items.every((x) => x.kind === 'essay'), 'lọc theo loại câu tự luận');
  // tải file: trộn trắc nghiệm + tự luận, cột tiếng Việt
  const csv2 = 'Loại câu,level,section,Câu hỏi,Đáp án 1,Đáp án 2,Đáp án đúng,Giải thích,Đáp án mẫu,accepted,Điểm\n'
    + 'trắc nghiệm,N5,vocab,"{水|みず}の読み方",みず,すい,1,"水 đọc là みず",,,\n'
    + 'tự luận,N5,writing,"Viết từ ""nước"" bằng hiragana",,,,,みず,みず,3\n'
    + ',N5,writing,"Viết từ ""núi"" bằng hiragana",,,,,やま,やま|ヤマ,\n';
  r = await call('gv', 'POST', '/admin/import/questions', Buffer.from(csv2), { 'content-type': 'text/csv' }); ok(r.s === 200 && r.d.imported === 3 && r.d.mcq === 1 && r.d.essay === 2, 'tải CSV trộn trắc nghiệm + tự luận (cột tiếng Việt, tự nhận loại)');
  const impIds = r.d.ids || [];
  r = await call('gv', 'POST', '/admin/import/questions', Buffer.from('kind,level,section,stem,option1,option2,answer\nessay,N5,writing,"Thiếu đáp án mẫu",,,\nxyz,N5,vocab,abc,a,b,1\n'), { 'content-type': 'text/csv' });
  ok(r.s === 422 && r.d.errors.length === 2, 'file có câu tự luận thiếu đáp án mẫu / loại sai -> báo lỗi từng dòng, không nhập');
  { // bộ lọc ngân hàng câu hỏi: theo đề, dạng câu, dạng bài, kỳ thi
    const ex0 = (await call('adm', 'GET', '/admin/exams')).d.find((e) => e.sections.some((s) => s.question_ids.length > 1));
    const ids0 = ex0.sections.flatMap((s) => s.question_ids);
    r = await call('adm', 'GET', `/admin/questions?exam_id=${ex0.id}&page=1`); ok(r.d.total === ids0.length && r.d.items.map((x) => x.id).join() === ids0.slice(0, 25).join(), 'lọc câu hỏi theo đề, giữ thứ tự trong đề');
    ok(r.d.items.every((x) => x.exams.some((e) => e.id === ex0.id)), 'mỗi câu kèm tên bộ đề chứa nó');
    r = await call('adm', 'GET', '/admin/questions?exam_id=none'); ok(r.d.total > 0 && r.d.items.every((x) => x.exams.length === 0) && !r.d.items.some((x) => ids0.includes(x.id)), 'lọc câu chưa thuộc bộ đề nào');
    r = await call('adm', 'GET', `/admin/questions/${ids0[0]}`); ok(r.d.exams.some((e) => e.id === ex0.id), 'trang câu hỏi cho biết câu thuộc bộ đề nào');
    r = await call('adm', 'GET', '/admin/questions/qtypes'); ok(r.d.some((x) => x.qtype === 'Cách đọc Kanji' && x.n > 0), 'danh sách dạng câu có sẵn');
    r = await call('adm', 'GET', '/admin/questions?qtype=' + encodeURIComponent('Cách đọc Kanji')); ok(r.d.total > 0 && r.d.items.every((x) => x.qtype === 'Cách đọc Kanji'), 'lọc chỉ câu Cách đọc Kanji');
    r = await call('adm', 'GET', '/admin/questions?skill=fill'); ok(r.d.total > 0 && r.d.items.every((x) => /＿|（　）|\(　\)/.test(x.stem) || x.etype === 'short' || /điền|trợ từ|chọn từ/i.test(x.qtype)), 'lọc theo dạng bài Điền từ');
    r = await call('adm', 'GET', '/admin/questions?catalog=jlpt'); ok(r.d.items.every((x) => x.catalog === 'jlpt'), 'lọc theo kỳ thi');
  }
  { const base0 = base.replace(/\/api$/, '');   // bộ viết tay tải được, dữ liệu được cache lâu
    const js = await fetch(base0 + '/vendor/hwime/handwriting-ime.min.js'); ok(js.status === 200 && (await js.text()).includes('HandwritingIME'), 'có thư viện viết tay');
    const bin = await fetch(base0 + '/vendor/hwime/handwriting-ime.data.bin', { method: 'HEAD' }); ok(bin.status === 200 && /max-age=2592000/.test(bin.headers.get('cache-control') || ''), 'dữ liệu nét chữ tải được, cache 30 ngày'); }
  r = await call('gv', 'GET', '/admin/media/usage'); ok(r.s === 200 && r.d.limit > 0 && r.d.bytes >= r.d.audio, 'xem dung lượng kho audio/ảnh');
  { const up = await call('adm', 'POST', '/admin/media', Buffer.from('ID3xoa-thu-' + Date.now()), { 'content-type': 'audio/mpeg', 'x-filename': 'xoa-thu.mp3' });
    r = await call('gv', 'DELETE', `/admin/media/${up.d.id}`); ok(r.s === 403, 'giảng viên không xóa được file trong kho');
    const qq = await call('adm', 'GET', '/admin/questions?section=listening'); const lq = qq.d.items[0];
    await call('adm', 'PUT', `/admin/questions/${lq.id}`, { ...(await call('adm', 'GET', `/admin/questions/${lq.id}`)).d, audio_url: up.d.url });
    r = await call('adm', 'DELETE', `/admin/media/${up.d.id}`); ok(r.s === 409, 'file đang được câu hỏi dùng thì không xóa ngay');
    r = await call('adm', 'DELETE', `/admin/media/${up.d.id}?force=1`); ok(r.s === 200, 'xóa hẳn file khi xác nhận');
    r = await call('adm', 'GET', '/admin/media'); ok(!r.d.some((m) => m.id === up.d.id), 'file đã biến khỏi kho'); }
  { const lr = await fetch(base.replace(/\/api$/, '') + '/vendor/lame.min.js'); ok(lr.status === 200 && (await lr.text()).includes('Mp3Encoder'), 'có bộ nén MP3 cho trình duyệt'); }
  r = await call('gv', 'GET', '/admin/import/template.xlsx'); ok(r.s === 200, 'tải file mẫu Excel');
  { // ảnh dán trong Excel (kiểu Excel ghi: tiền tố xdr:) gắn vào câu cùng dòng; cột image_url ghi tên file trong kho
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    r = await call('gv', 'POST', '/admin/media', png, { 'content-type': 'application/octet-stream', 'x-filename': 'hinh-kho.png' }); const kho = r.d.url;
    const mk = (rows, withPic = true) => {
      const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet(rows), 'CauHoi');
      const z = XLSX.CFB.read(XLSX.write(w, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
      if (withPic) {
        const sp = '/xl/worksheets/sheet1.xml', sx = Buffer.from(XLSX.CFB.find(z, sp).content).toString().replace('</worksheet>', '<drawing r:id="rIdD"/></worksheet>').replace('<worksheet ', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ');
        XLSX.CFB.utils.cfb_add(z, sp, Buffer.from(sx));
        XLSX.CFB.utils.cfb_add(z, '/xl/worksheets/_rels/sheet1.xml.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdD" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'));
        XLSX.CFB.utils.cfb_add(z, '/xl/drawings/drawing1.xml', Buffer.from('<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:twoCellAnchor><xdr:from><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:pic><xdr:blipFill><a:blip r:embed="rIdI"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>'));
        XLSX.CFB.utils.cfb_add(z, '/xl/drawings/_rels/drawing1.xml.rels', Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdI" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>'));
        XLSX.CFB.utils.cfb_add(z, '/xl/media/image1.png', png);
      }
      return Buffer.from(XLSX.CFB.write(z, { type: 'buffer', fileType: 'zip' }));
    };
    const head = ['kind', 'level', 'section', 'stem', 'option1', 'option2', 'answer', 'explanation', 'image_url'];
    const rows = [head, ['mcq', 'N5', 'vocab', 'これは なんですか。(ảnh dán)', 'りんご', 'みかん', 1, 'Táo.', ''], ['mcq', 'N5', 'vocab', 'これは なんですか。(ảnh trong kho)', 'りんご', 'みかん', 1, 'Táo.', 'HINH-KHO.png']];
    r = await call('gv', 'POST', '/admin/import/questions', mk(rows), { 'content-type': 'application/octet-stream' }); ok(r.s === 200 && r.d.imported === 2, 'nhập Excel có ảnh dán');
    const q1 = (await call('gv', 'GET', `/admin/questions/${r.d.ids[0]}`)).d, q2 = (await call('gv', 'GET', `/admin/questions/${r.d.ids[1]}`)).d;
    ok(q1.image_url === kho, 'ảnh dán trong Excel được lưu vào kho và gắn vào câu cùng dòng (trùng nội dung thì dùng lại)');
    ok(q2.image_url === kho, 'cột image_url ghi tên file trong kho (không phân biệt hoa thường)');
    r = await call('gv', 'POST', '/admin/import/questions', mk([head, ['mcq', 'N5', 'vocab', 'x', 'a', 'b', 1, 'y', 'khong-co.png']], false), { 'content-type': 'application/octet-stream' });
    ok(r.s === 422 && /Không tìm thấy ảnh/.test(JSON.stringify(r.d.errors)), 'tên ảnh không có trong kho thì báo lỗi dòng');
  }
  { // file mẫu tải về phải nhập lại được nguyên vẹn, và phủ đủ 9 dạng bài luyện tập
    const buf = Buffer.from(await (await fetch(base + '/admin/import/template.xlsx', { headers: { cookie: jar.gv } })).arrayBuffer());
    const tw = XLSX.read(buf, { type: 'buffer' }); ok(['CauHoi', 'HuongDan', 'DangBai'].every((n) => tw.SheetNames.includes(n)), 'file mẫu có trang câu hỏi, hướng dẫn và dạng bài');
    const C = require('../lib/content'); const SQLM = (st) => ({ blank: /＿|（　）|\(　\)/.test(st), star: st.includes('★') });
    const tq = XLSX.utils.sheet_to_json(tw.Sheets.CauHoi, { defval: '' });
    const etOf = { 'Trả lời ngắn': 'short', 'Tìm và sửa lỗi sai': 'fix', 'Dịch Nhật → Việt': 'ja_vi', 'Dịch Việt → Nhật': 'vi_ja', 'Viết văn': 'composition' };
    const covered = new Set(tq.flatMap((o) => C.skillsOf({ ...o, etype: etOf[o.etype] || '', ...SQLM(o.stem) })));
    ok(Object.keys(C.SKILLS).every((k) => covered.has(k)), 'file mẫu có ví dụ cho đủ 9 dạng bài');
    ok(tq.every((o) => C.EXAM_KINDS[o.catalog]), 'mọi dòng mẫu đều có kỳ thi');
    r = await call('gv', 'POST', '/admin/import/questions', buf, { 'content-type': 'application/octet-stream' }); ok(r.s === 200 && r.d.imported === tq.length, 'nhập lại file mẫu Excel không lỗi');
    const csvT = await (await fetch(base + '/admin/import/template.csv', { headers: { cookie: jar.gv } })).text();
    r = await call('gv', 'POST', '/admin/import/questions', Buffer.from(csvT), { 'content-type': 'text/csv' }); ok(r.s === 200 && r.d.imported === tq.length, 'nhập lại file mẫu CSV không lỗi');
    const tid = r.d.ids[r.d.ids.length - 2]; const tqq = await call('gv', 'GET', `/admin/questions/${tid}`);
    ok(tqq.d.section === 'listening' && tqq.d.audio_script.length === 2, 'dòng mẫu câu nghe giữ kịch bản audio');
    const allIds = r.d.ids; const ex1 = await call('gv', 'GET', `/admin/questions/${allIds[4]}`); ok(ex1.d.etype === 'vi_ja' && ex1.d.max_len === 30 && ex1.d.catalog === 'chuyen', 'dòng mẫu dịch giữ kiểu tự luận, giới hạn chữ, kỳ thi');
  }
  const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet([['kind', 'level', 'section', 'stem', 'model_answer', 'points'], ['essay', 'N4', 'writing', 'Viết về sở thích', 'Gợi ý: dùng 〜のが好きです', 5]]), 'S');
  r = await call('gv', 'POST', '/admin/import/questions', XLSX.write(wb2, { type: 'buffer', bookType: 'xlsx' }), { 'content-type': 'application/octet-stream' }); ok(r.s === 200 && r.d.essay === 1, 'tải XLSX câu tự luận');
  // tạo đề giảng viên thang 10
  const scoring10 = { groups: [{ key: 'all', name: 'Toàn bài', sections: ['vocab', 'conversation', 'grammar', 'reading', 'listening', 'writing'], max: 10, min: 0 }], total_pass: 5, decimals: 1 };
  r = await call('gv', 'POST', '/admin/exams', { title: 'Kiểm tra lớp N5 - tuần 1', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [edDraft] }] });
  ok(r.s === 422, 'giảng viên không đưa câu nháp của người khác vào đề');
  r = await call('gv', 'POST', '/admin/exams', { title: 'Kiểm tra lớp N5 - tuần 1', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [mq] }, { key: 'writing', question_ids: [eq1, eq2] }] });
  const gex = r.d.id; ok(r.s === 200, 'giảng viên tạo đề riêng (thang 10)');
  r = await call('gv', 'POST', `/admin/exams/${gex}/status`, { status: 'published' }); ok(r.s === 200, 'giảng viên tự đăng đề của mình');
  r = await call('gv', 'DELETE', `/admin/exams/${gex}`); ok(r.s === 409, 'đề đang đăng phải gỡ trước khi xóa');
  r = await call('gv', 'POST', '/admin/exams', { title: 'Đề nháp để xóa', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [mq] }] });
  const dex = r.d.id; r = await call('gv', 'DELETE', `/admin/exams/${dex}?questions=1`);
  ok(r.s === 200 && r.d.deleted_questions === 0, 'xóa đề nháp, giữ câu còn nằm trong đề khác');
  r = await call('gv', 'GET', `/admin/questions/${mq}`); ok(r.s === 200, 'câu dùng chung vẫn còn');
  r = await call('gv', 'GET', '/admin/exams'); ok(r.s === 200 && !r.d.some((e) => e.id === dex), 'đề đã xóa hẳn');
  r = await call('ed', 'PUT', `/admin/exams/${gex}`, { title: 'x', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [mq] }] }); ok(r.s === 200, 'biên tập viên vẫn sửa được đề (quyền chung)');
  await call('gv', 'PUT', `/admin/exams/${gex}`, { title: 'Kiểm tra lớp N5 - tuần 1', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [mq] }, { key: 'writing', question_ids: [eq1, eq2] }] });
  await call('gv', 'POST', `/admin/exams/${gex}/status`, { status: 'published' });
  // học viên làm đề
  await call('hv', 'POST', '/auth/login', { email: 'hocvien@nihongo.local', password: 'Hocvien@12345' });
  r = await call('hv', 'GET', '/exams?exam_type=CUSTOM'); ok(r.d.some((e) => e.id === gex), 'học viên thấy đề của giảng viên');
  r = await call('hv', 'POST', '/attempts', { exam_id: gex, mode: 'practice' }); const ga = r.d;
  const qE1 = ga.questions.find((q) => q.id === eq1), qE2 = ga.questions.find((q) => q.id === eq2), qM = ga.questions.find((q) => q.id === mq);
  ok(qE1 && qE1.kind === 'essay' && qE1.points === 2 && qE1.options.length === 0, 'câu tự luận gửi về đúng loại + điểm');
  ok(!JSON.stringify(ga).includes('model_answer') && !JSON.stringify(ga).includes('がくせいです') && !JSON.stringify(ga).includes('accepted'), 'KHÔNG lộ đáp án mẫu / đáp án chấp nhận khi đang làm');
  await call('hv', 'PUT', `/attempts/${ga.id}/answers`, { answers: { [eq1]: { t: 'ワタシハ　ガクセイデス。' }, [eq2]: { t: 'わたしは リンです。ベトナムじんです。よろしく おねがいします。', c: 1 } } });
  r = await call('hv', 'GET', `/attempts/${ga.id}`); ok(r.d.answers[eq1].t.startsWith('ワタシ') && r.d.answers[eq2].c === undefined, 'lưu bài viết tự luận; bỏ qua lựa chọn c ở câu tự luận');
  r = await call('hv', 'POST', `/attempts/${ga.id}/check`, { qid: eq1 }); ok(r.d.kind === 'essay' && r.d.model_answer && r.d.auto_ok === true, 'luyện tập: xem đáp án mẫu, báo khớp đáp án (katakana ≡ hiragana, bỏ dấu câu)');
  const gsnap = JSON.parse((await db.prepare('SELECT snapshot FROM attempts WHERE id=?').get(ga.id)).snapshot);
  await call('hv', 'PUT', `/attempts/${ga.id}/answers`, { answers: { [mq]: { c: gsnap.questions.find((q) => q.id === mq).answer } } });
  r = await call('hv', 'POST', `/attempts/${ga.id}/submit`); let R2 = r.d.result;
  ok(R2.pending_grading === 1 && R2.final === false, 'nộp bài: 1 câu tự luận chờ chấm');
  ok(R2.items.find((i) => i.qid === eq1).graded && R2.items.find((i) => i.qid === eq1).points === 2, 'câu khớp đáp án chấp nhận được tự chấm đủ điểm');
  ok(R2.score === 2.7 && R2.maxScore === 10, `điểm tạm tính thang 10 theo điểm từng câu (3/11 -> 2.7, nhận ${R2.score})`);
  ok(r.d.questions.find((q) => q.id === eq2).model_answer, 'sau khi nộp mới thấy đáp án mẫu');
  r = await call('hv', 'GET', '/attempts'); ok(r.d.find((x) => x.id === ga.id).pending_grading === 1, 'lịch sử hiện "chờ chấm"');
  // chấm bài
  r = await call('gv', 'GET', '/admin/grading'); ok(r.d.some((x) => x.id === ga.id && x.pending === 1), 'giảng viên thấy bài chờ chấm');
  r = await call('rv', 'POST', `/admin/grading/${ga.id}`, { grades: { [eq2]: { points: 5 } } }); ok(r.s === 403, 'người duyệt không chấm bài');
  r = await call('gv', 'GET', `/admin/grading/${ga.id}`); ok(r.d.items.length === 2 && r.d.items.find((x) => x.qid === eq2).text.includes('リン'), 'xem bài làm tự luận + đáp án mẫu');
  r = await call('gv', 'POST', `/admin/grading/${ga.id}`, { grades: { [eq2]: { points: 9 } } }); ok(r.s === 400, 'điểm vượt tối đa bị từ chối');
  r = await call('gv', 'POST', `/admin/grading/${ga.id}`, { grades: { [mq]: { points: 1 } } }); ok(r.s === 400, 'không chấm tay câu trắc nghiệm');
  r = await call('gv', 'POST', `/admin/grading/${ga.id}`, { grades: { [eq2]: { points: 6.5, feedback: 'Tốt, thiếu câu về sở thích.' } } });
  ok(r.s === 200 && r.d.pending === 0 && r.d.score === 8.6, `chấm xong, điểm cập nhật (9.5/11 -> 8.6, nhận ${r.d.score})`);
  r = await call('hv', 'GET', `/attempts/${ga.id}`); R2 = r.d.result;
  ok(R2.final && R2.passed === true && R2.items.find((i) => i.qid === eq2).feedback.includes('Tốt'), 'học viên thấy điểm chính thức + nhận xét');
  r = await call('hv', 'GET', '/dashboard'); ok(r.d.notifications.some((n) => n.text.includes('chấm xong')), 'học viên nhận thông báo đã chấm');
  r = await call('gv', 'GET', '/admin/grading'); ok(!r.d.some((x) => x.id === ga.id), 'bài đã chấm rời khỏi danh sách chờ');
  r = await call('gv', 'GET', '/admin/grading?status=all'); ok(r.d.some((x) => x.id === ga.id), 'vẫn xem lại / sửa điểm được ở "tất cả"');
  // giảng viên khác không chấm được
  const gv2 = (await db.prepare("INSERT INTO users(email,name,pass_hash,role,created_at) VALUES('gv2@x.vn','GV2',?, 'teacher', ?)").run(require('../lib/auth').hashPassword('Teacher@12345'), Date.now()));
  await call('gv2', 'POST', '/auth/login', { email: 'gv2@x.vn', password: 'Teacher@12345' });
  r = await call('gv2', 'GET', `/admin/grading/${ga.id}`); ok(r.s === 403, 'giảng viên khác không xem/chấm bài làm đề không phải của mình');
  r = await call('gv2', 'PUT', `/admin/exams/${gex}`, { title: 'x', exam_type: 'CUSTOM', level: 'N5', duration_min: 30, scoring: scoring10, sections: [{ key: 'grammar', question_ids: [mq] }] }); ok(r.s === 403, 'giảng viên khác không sửa được đề');
  r = await call('adm', 'PATCH', `/admin/users/${Number(gv2.lastInsertRowid)}`, { role: 'learner' }); ok(r.s === 200, 'quản trị viên đổi vai trò giảng viên');
  r = await call('gv', 'DELETE', `/admin/questions/${impIds[0]}`); ok(r.s === 200, 'giảng viên xóa câu nháp của mình');
  // luyện tập ngẫu nhiên có câu tự luận
  r = await call('hv', 'POST', '/attempts', { practice: { level: 'N5', section: 'writing', count: 10 } }); ok(r.s === 200 && r.d.questions.every((q) => q.kind === 'essay'), 'luyện tập phần Viết / Tự luận');

  console.log('Làm lại câu sai');
  r = await call('hv', 'POST', '/attempts', { practice: { level: 'N5', section: 'grammar', count: 5 } }); const ra = r.d;
  await call('hv', 'PUT', `/attempts/${ra.id}/answers`, { answers: { [ra.questions[0].id]: { c: 0 } } });
  r = await call('hv', 'POST', `/attempts/${ra.id}/submit`); const wrongN = r.d.result.items.filter((it) => !it.ok).length;
  r = await call('hv', 'POST', '/attempts', { practice: { retry: ra.id } }); ok(r.s === 200 && r.d.questions.length === wrongN && /^Làm lại câu sai/.test(r.d.title), 'tạo bài làm lại đúng các câu sai');
  r = await call('u3', 'POST', '/attempts', { practice: { retry: ra.id } }); ok(r.s === 404, 'không làm lại được bài của người khác');

  console.log('Đăng ký / đăng nhập / mật khẩu');
  r = await call('a1', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'm@n.vn', password: 'chiconchu', name: 'M' }); ok(r.s === 400 && /chữ và số/.test(r.d.error), 'mật khẩu không có số bị từ chối');
  r = await call('a1', 'POST', '/auth/register', { email: 'm@n.vn', password: 'matkhau123', website: 'spam.com' }); ok(r.s === 400, 'bot điền ô bẫy bị chặn');
  r = await call('a1', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'M@N.vn ', password: 'matkhau123', name: 'Minh' }); ok(r.s === 200 && r.d.email === 'm@n.vn' && r.d.has_password, 'đăng ký, email chuẩn hóa chữ thường');
  r = await call('a2', 'POST', '/auth/login', { email: 'm@n.vn', password: 'matkhau123' }); ok(r.s === 200, 'đăng nhập ở thiết bị thứ hai');
  r = await call('a1', 'POST', '/me/password', { current: 'sai12345', password: 'moimoi456' }); ok(r.s === 403, 'đổi mật khẩu: sai mật khẩu hiện tại bị từ chối');
  r = await call('a1', 'POST', '/me/password', { current: 'matkhau123', password: 'moimoi456' }); ok(r.s === 200, 'đổi mật khẩu thành công');
  r = await call('a1', 'GET', '/me'); ok(r.d?.email === 'm@n.vn', 'thiết bị vừa đổi mật khẩu vẫn đăng nhập');
  r = await call('a2', 'GET', '/me'); ok(r.d === null, 'thiết bị khác bị đăng xuất sau khi đổi mật khẩu');
  r = await call('a2', 'POST', '/auth/login', { email: 'm@n.vn', password: 'matkhau123' }); ok(r.s === 401, 'mật khẩu cũ không dùng được nữa');
  r = await call('a2', 'POST', '/auth/login', { email: 'm@n.vn', password: 'moimoi456' }); ok(r.s === 200, 'đăng nhập bằng mật khẩu mới');
  r = await call('a1', 'POST', '/auth/logout-all'); ok(r.s === 200, 'đăng xuất mọi thiết bị');
  r = await call('a2', 'GET', '/me'); ok(r.d === null, 'mọi phiên đều hết hiệu lực');
  r = await call('a3', 'GET', '/me', undefined, { cookie: 'sid=1.0.99999999999999.xxx' }); ok(r.d === null, 'cookie giả mạo không đăng nhập được');

  r = await call('anon', 'GET', '/auth/config'); ok(r.d.email_reset === true && !('google_client_id' in r.d), 'cấu hình đăng nhập công khai (không còn Google)');
  r = await call('anon', 'POST', '/auth/forgot', { email: 'khongco@x.vn' }); ok(r.s === 200 && mails.length === 0, 'quên mật khẩu với email lạ: trả lời như thường, không gửi thư');
  r = await call('anon', 'POST', '/auth/forgot', { email: 'm@n.vn' }); ok(r.s === 200 && mails.length === 1 && mails[0].to[0].email === 'm@n.vn', 'gửi email đặt lại mật khẩu');
  const tok = (mails[0].htmlContent.match(/dat-lai-mat-khau\?t=([\w-]+)/) || [])[1];
  r = await call('anon', 'GET', '/auth/reset?t=' + tok); ok(r.s === 200 && r.d.email === 'm@n.vn', 'mở link đặt lại mật khẩu');
  r = await call('anon', 'POST', '/auth/reset', { token: tok, password: 'ngan' }); ok(r.s === 400, 'mật khẩu mới yếu bị từ chối');
  r = await call('a4', 'POST', '/auth/reset', { token: tok, password: 'datlai789' }); ok(r.s === 200 && r.d.email === 'm@n.vn', 'đặt lại mật khẩu và đăng nhập luôn');
  r = await call('a4', 'POST', '/auth/reset', { token: tok, password: 'datlai000' }); ok(r.s === 410, 'link đặt lại chỉ dùng được một lần');
  r = await call('a5', 'POST', '/auth/login', { email: 'm@n.vn', password: 'datlai789' }); ok(r.s === 200, 'đăng nhập bằng mật khẩu vừa đặt lại');
  r = await call('anon', 'GET', '/auth/reset?t=abc'); ok(r.s === 410, 'link sai bị từ chối');

  r = await call('ed', 'POST', '/admin/users', { email: 'gv9@x.vn', role: 'teacher' }); ok(r.s === 403, 'chỉ quản trị viên tạo tài khoản');
  r = await call('adm', 'POST', '/admin/users', { email: 'gv9@x.vn', name: 'Cô Lan', role: 'teacher' }); ok(r.s === 200 && /dat-lai-mat-khau\?t=/.test(r.d.link), 'quản trị viên tạo tài khoản giảng viên, nhận link tự đặt mật khẩu');
  const tok2 = r.d.link.split('t=')[1];
  r = await call('a6', 'POST', '/auth/login', { email: 'gv9@x.vn', password: '' }); ok(r.s === 401, 'tài khoản chưa đặt mật khẩu không đăng nhập bằng mật khẩu rỗng');
  r = await call('a6', 'POST', '/auth/reset', { token: tok2, password: 'giangvien9' }); ok(r.s === 200 && r.d.role === 'teacher', 'giảng viên tự đặt mật khẩu lần đầu');
  r = await call('adm', 'POST', '/admin/users', { email: 'gv9@x.vn' }); ok(r.s === 409, 'không tạo trùng email');
  r = await call('adm', 'POST', '/admin/users', { email: 'hv9@x.vn', password: 'hocvien999', role: 'learner' }); ok(r.s === 200 && !r.d.link, 'tạo tài khoản có sẵn mật khẩu');
  const uid9 = r.d.id;
  r = await call('a7', 'POST', '/auth/login', { email: 'hv9@x.vn', password: 'hocvien999' }); ok(r.s === 200, 'học viên đăng nhập bằng mật khẩu được cấp');
  r = await call('adm', 'POST', `/admin/users/${uid9}/logout-all`); r = await call('a7', 'GET', '/me'); ok(r.d === null, 'quản trị viên đăng xuất người dùng khỏi mọi thiết bị');
  r = await call('adm', 'POST', `/admin/users/${uid9}/reset-link`); ok(r.s === 200 && r.d.hours === 24, 'quản trị viên cấp link đặt lại mật khẩu');
  r = await call('adm', 'GET', '/admin/users?q=hv9'); ok(r.d[0].last_login > 0 && r.d[0].has_password === true, 'danh sách người dùng có lần đăng nhập gần nhất');

  r = await call('g1', 'POST', '/auth/google', { credential: 'tok' }); ok(r.s === 404, 'đã bỏ đăng nhập Google');

  r = await call('khach', 'GET', '/health'); ok(r.s === 200 && r.d.ok === true && r.d.db === true, 'kiểm tra sống: lần đầu sau khởi động có truy vấn CSDL');
  r = await call('khach', 'GET', '/health'); ok(r.s === 200 && r.d.ok === true && r.d.db === 'skipped' && r.d.next_db_ping - Date.now() > 5 * 864e5, 'các lần sau không chạm CSDL, 6 ngày mới chạm lại');
  r = await call('khach', 'GET', '/health?db=1'); ok(r.s === 200 && r.d.db === true, 'kiểm tra sống ?db=1 luôn truy vấn CSDL');
  r = { s: (await fetch(base + '/health', { method: 'HEAD' })).status }; ok(r.s === 200, 'kiểm tra sống nhận cả HEAD (UptimeRobot)');
  console.log('Lớp học & giao bài');
  r = await call('hv', 'POST', '/admin/classes', { name: 'X' }); ok(r.s === 403, 'học viên không tạo được lớp');
  r = await call('gv', 'POST', '/admin/classes', { name: 'N5 tối thứ 3' }); ok(r.s === 200 && /^[A-Z2-9]{6}$/.test(r.d.code), 'giảng viên tạo lớp, có mã 6 ký tự');
  const cls = r.d;
  r = await call('hv', 'POST', '/classes/join', { code: 'SAIMA1' }); ok(r.s === 404, 'mã lớp sai bị từ chối');
  r = await call('hv', 'POST', '/classes/join', { code: cls.code.toLowerCase() }); ok(r.s === 200 && r.d.id === cls.id, 'học viên vào lớp bằng mã (không phân biệt hoa thường)');
  r = await call('gv', 'POST', `/admin/classes/${cls.id}/members`, { emails: 'e@f.vn, khongco@x.vn' }); ok(r.d.added === 1 && r.d.not_found[0] === 'khongco@x.vn', 'thêm học viên bằng email, báo email chưa có tài khoản');
  r = await call('ed', 'GET', `/admin/classes/${cls.id}`); ok(r.s === 403, 'biên tập viên không xem lớp của giảng viên');
  r = await call('gv', 'POST', `/admin/classes/${cls.id}/assignments`, { exam_id: 1, title: 'Bài tuần 1', due_at: Date.now() + 86400e3, max_attempts: 2, mode: 'practice', show_answers: 'after_due' });
  ok(r.s === 200, 'giao đề cho lớp'); const cas1 = r.d.id;
  r = await call('hv', 'GET', '/dashboard'); ok(r.d.notifications.some((n) => n.text.includes('Bài tuần 1')), 'học viên nhận thông báo bài mới');
  r = await call('hv', 'GET', '/classes'); ok(r.d.classes.length === 1 && r.d.upcoming[0].id === cas1 && r.d.upcoming[0].status === 'todo', 'học viên thấy lớp và bài cần làm');
  r = await call('a7', 'POST', '/attempts', { assignment_id: cas1 }); ok(r.s === 401 || r.s === 404, 'người ngoài lớp không làm được bài giao');
  r = await call('hv', 'POST', '/attempts', { assignment_id: cas1 }); const cat1 = r.d; ok(r.s === 200 && cat1.assignment_id === cas1 && cat1.title === 'Bài tuần 1', 'học viên bắt đầu bài được giao');
  r = await call('hv', 'POST', '/attempts', { assignment_id: cas1 }); ok(r.d.id === cat1.id, 'bấm lại thì mở tiếp bài đang làm dở');
  r = await call('hv', 'POST', `/attempts/${cat1.id}/check`, { qid: cat1.questions[0].id }); ok(r.s === 403, 'không xem đáp án từng câu khi giảng viên khóa đáp án tới hạn nộp');
  await call('hv', 'PUT', `/attempts/${cat1.id}/answers`, { answers: { [cat1.questions[0].id]: { c: 0 }, [cat1.questions[1].id]: { c: 1 } } });
  r = await call('hv', 'POST', `/attempts/${cat1.id}/submit`); ok(r.s === 200 && r.d.answers_locked_until > 0 && r.d.questions[0].answer === undefined && r.d.result.score != null, 'nộp bài: thấy điểm nhưng chưa thấy đáp án');
  r = await call('hv', 'POST', '/attempts', { practice: { retry: cat1.id } }); ok(r.s === 403, 'không làm lại câu sai khi đáp án còn khóa');
  r = await call('gv', 'GET', `/admin/assignments/${cas1}`); const st = r.d.students;
  ok(st.find((x) => x.email === 'hocvien@nihongo.local').status === 'done' && st.find((x) => x.email === 'e@f.vn').status === 'todo', 'giảng viên thấy ai đã nộp, ai chưa');
  ok(r.d.questions.length > 0 && r.d.questions.every((q) => q.pct >= 0 && q.pct <= 100), 'phân tích tỷ lệ đúng từng câu của lớp');
  r = await call('gv', 'GET', `/attempts/${cat1.id}`); ok(r.s === 200 && r.d.review_of.email === 'hocvien@nihongo.local' && r.d.questions[0].answer !== undefined, 'giảng viên xem bài làm của học viên (kèm đáp án)');
  r = await call('ed', 'GET', `/attempts/${cat1.id}`); ok(r.s === 404, 'người khác không xem được bài làm của học viên');
  r = await call('gv', 'POST', `/admin/assignments/${cas1}/remind`); ok(r.s === 200 && r.d.reminded === 1, 'nhắc người chưa nộp');
  r = await call('u3', 'GET', '/dashboard'); ok(r.d.notifications.some((n) => n.text.startsWith('Nhắc')), 'người chưa nộp nhận lời nhắc');
  r = await call('hv', 'POST', '/attempts', { assignment_id: cas1 }); const cat2 = r.d; await call('hv', 'POST', `/attempts/${cat2.id}/submit`);
  r = await call('hv', 'POST', '/attempts', { assignment_id: cas1 }); ok(r.s === 403, 'hết số lượt làm bài');
  r = await call('gv', 'GET', `/admin/classes/${cls.id}/gradebook`); ok(r.d.rows.length === 2 && r.d.assignments.length === 1 && r.d.rows.find((x) => x.email === 'hocvien@nihongo.local').cells[0].pct != null, 'bảng điểm lớp');
  r = await call('gv', 'GET', `/admin/classes/${cls.id}/gradebook.xlsx`);
  ok(r.s === 200 && typeof r.d === 'string' && r.d.startsWith('PK'), 'xuất bảng điểm Excel');
  // hết hạn mà không cho nộp muộn
  r = await call('gv', 'POST', `/admin/classes/${cls.id}/assignments`, { exam_id: 2, due_at: Date.now() - 1000, allow_late: false }); const cas2 = r.d.id;
  r = await call('u3', 'POST', '/attempts', { assignment_id: cas2 }); ok(r.s === 403, 'quá hạn, không cho nộp muộn');
  r = await call('gv', 'GET', `/admin/assignments/${cas2}`); ok(r.d.students.every((x) => x.status === 'missing'), 'quá hạn chưa nộp → "không nộp"');
  // mở khóa đáp án khi hết hạn
  await call('gv', 'PATCH', `/admin/assignments/${cas1}`, { due_at: Date.now() - 1000 });
  r = await call('hv', 'GET', `/attempts/${cat1.id}`); ok(r.d.answers_locked_until === null && r.d.questions[0].answer !== undefined, 'hết hạn thì học viên xem được đáp án');
  r = await call('gv', 'PATCH', `/admin/classes/${cls.id}`, { new_code: true }); ok(r.d.code && r.d.code !== cls.code, 'đổi mã lớp');
  r = await call('hv', 'POST', `/classes/${cls.id}/leave`); r = await call('hv', 'GET', '/classes'); ok(r.d.classes.length === 0, 'học viên rời lớp');
  r = await call('gv', 'DELETE', `/admin/classes/${cls.id}`); ok(r.s === 200, 'xóa lớp');
  r = await call('hv', 'GET', `/attempts/${cat1.id}`); ok(r.s === 200, 'bài đã làm vẫn còn sau khi xóa lớp');

  console.log('Tải đề PDF/Word');
  const txt = Buffer.from('問題1 ＿＿の言葉の読み方として最もよいものを、A・B・C・Dから一つ選びなさい。\n1. 学校へ行きます。\nA. がっこう B. がこう C. がっこ D. かっこう\n2. 先生に聞きます。\nA. せんせ\nB. せんせい\nC. せいせい\nD. ぜんせい\n');
  r = await call('hv', 'POST', '/admin/import/document', txt, { 'content-type': 'application/octet-stream', 'x-filename': 'de.txt' }); ok(r.s === 403, 'học viên không được tải đề');
  r = await call('gv', 'POST', '/admin/import/document', Buffer.from('xin chào'), { 'content-type': 'application/octet-stream', 'x-filename': 'a.txt' }); ok(r.s === 422, 'file gần như không có chữ → báo file scan');
  r = await call('gv', 'POST', '/admin/import/document', txt, { 'content-type': 'application/octet-stream', 'x-filename': encodeURIComponent('đề 1.txt') });
  const pd = r.d; ok(r.s === 200 && pd.count === 2 && pd.sections[0].questions[1].options.length === 4 && pd.sections[0].questions[1].options[1] === 'せんせい', 'tách câu và phương án (cùng dòng / xuống dòng)');
  r = await call('gv', 'POST', '/admin/import/document/commit', { title: 'Đề tải lên', level: 'N5', minutes: 30, sections: pd.sections }); ok(r.s === 422 && r.d.errors.length === 2, 'chưa chọn đáp án → báo từng câu');
  r = await call('gv', 'POST', '/admin/import/document/key', { doc: pd, key: '1.A 2.B' }); ok(r.d.applied === 2 && r.d.doc.sections[0].questions[1].answer === 1, 'dán bảng đáp án');
  r = await call('gv', 'POST', '/admin/import/document/commit', { title: 'Đề tải lên', level: 'N5', minutes: 30, sections: r.d.doc.sections }); const dEx = r.d;
  ok(r.s === 200 && dEx.questions === 2 && dEx.status === 'published', 'tạo câu hỏi + đề từ file');
  r = await call('hv', 'POST', '/attempts', { exam_id: dEx.id, mode: 'practice' }); ok(r.s === 200 && r.d.questions.length === 2, 'học viên làm được đề vừa tải');

  console.log('Đề scan + phiếu trả lời');
  r = await call('gv', 'POST', '/admin/media', Buffer.from('%PDF-1.4\n%test\n'), { 'content-type': 'application/octet-stream', 'x-filename': 'de-scan.pdf' }); const pdfU = r.d.url; ok(r.s === 200 && /\.pdf$/.test(pdfU), 'tải file đề PDF vào kho');
  const groups = [{ name: 'Trắc nghiệm', from: 1, to: 3, type: 'mcq', n: 4 }, { name: 'Đúng sai', from: 4, to: 5, type: 'tf' }, { name: 'Điền từ', from: 6, to: 6, type: 'text', points: 2 }, { name: 'Viết', from: 7, to: 7, type: 'essay', points: 5, section: 'writing' }];
  const sheet = { title: 'Đề scan', level: 'N4', minutes: 45, doc_url: pdfU, groups, answers: { 1: 2, 2: 0, 3: 3, 4: 0, 5: 1, 6: 'たべます' } };
  r = await call('gv', 'POST', '/admin/import/sheet', { ...sheet, doc_url: 'https://example.com/x.pdf' }); ok(r.s === 400, 'file đề phải nằm trong kho');
  r = await call('gv', 'POST', '/admin/import/sheet', { ...sheet, groups: [...groups, { name: 'Trùng', from: 3, to: 4, type: 'mcq' }] }); ok(r.s === 400, 'nhóm câu trùng số bị từ chối');
  r = await call('gv', 'POST', '/admin/import/sheet', { ...sheet, answers: { 1: 2 } }); ok(r.s === 422 && r.d.missing.join() === '2,3,4,5,6', 'báo câu chưa có đáp án');
  r = await call('gv', 'POST', '/admin/import/sheet', sheet); const shEx = r.d; ok(r.s === 200 && shEx.questions === 7, 'tạo đề phiếu trả lời');
  r = await call('hv', 'GET', '/exams'); ok(r.d.find((e) => e.id === shEx.id)?.doc === true, 'kho đề đánh dấu đề có file');
  r = await call('hv', 'POST', '/attempts', { exam_id: shEx.id, mode: 'real' }); const shA = r.d;
  ok(shA.doc_url === pdfU && shA.questions.length === 7 && shA.questions[0].options.join('') === 'ABCD' && shA.questions[0].stem === 'Câu 1' && shA.sections.length === 4, 'bài làm có file đề, phương án giữ nguyên A-B-C-D');
  const qn = (n) => shA.questions[n - 1].id;
  r = await call('gv', 'GET', `/admin/questions/${qn(1)}`); ok(r.d.catalog === 'chuyen', 'câu của phiếu trả lời được gắn danh mục của đề');
  await call('hv', 'PUT', `/attempts/${shA.id}/answers`, { answers: { [qn(1)]: { c: 2 }, [qn(2)]: { c: 1 }, [qn(3)]: { c: 3 }, [qn(4)]: { c: 0 }, [qn(6)]: { t: 'タベマス' }, [qn(7)]: { t: '私の町は…' } } });
  await call('hv', 'POST', `/attempts/${shA.id}/submit`);
  r = await call('hv', 'GET', `/attempts/${shA.id}`); const it = r.d.result.items;
  ok(it[0].ok && !it[1].ok && it[2].ok && it[3].ok && !it[4].ok && it[5].ok && r.d.result.pending_grading === 1, 'chấm phiếu trả lời (trắc nghiệm, đúng/sai, điền ngắn tự chấm, tự luận chờ chấm)');
  r = await call('hv', 'GET', '/practice/options'); ok(!r.d.some((o) => o.qtype.startsWith('Phiếu trả lời')), 'câu phiếu trả lời không lẫn vào luyện tập');

  console.log('Loại đề, mức khó, giới hạn chữ');
  const sc10 = { groups: [{ key: 'all', name: 'Toàn bài', sections: ['vocab', 'conversation', 'grammar', 'reading', 'listening', 'writing'], max: 10, min: 0 }], total_pass: 5, decimals: 1 };
  r = await call('gv', 'POST', '/admin/questions', { kind: 'essay', level: 'N4', section: 'writing', qtype: 'Dịch', stem: '日本語をベトナム語に訳しなさい。', model_answer: 'Tôi là sinh viên.', etype: 'ja_vi', max_len: 5, difficulty: 3, catalog: 'chuyen' });
  const lq = r.d.id; await call('gv', 'POST', `/admin/questions/${lq}/status`, { status: 'published' });
  r = await call('gv', 'GET', `/admin/questions/${lq}`); ok(r.d.etype === 'ja_vi' && r.d.max_len === 5 && r.d.difficulty === 3 && r.d.catalog === 'chuyen', 'câu tự luận lưu dạng (dịch Nhật → Việt), giới hạn và mức khó');
  r = await call('gv', 'POST', '/admin/questions', { kind: 'essay', level: 'N4', section: 'writing', stem: 'x', model_answer: 'y', difficulty: 7 }); ok(r.s === 422, 'mức khó ngoài 1-5 bị từ chối');
  const exB = { title: 'Đề dịch N4', exam_type: 'CUSTOM', level: 'N4', duration_min: 20, scoring: sc10, difficulty: 3, sections: [{ key: 'writing', question_ids: [lq] }] };
  for (const k of ['jlpt', 'bjt']) { r = await call('gv', 'POST', '/admin/exams', { ...exB, exam_kind: k }); ok(r.s === 422 && /JLPT và BJT/.test(r.d.error), `đề ${k} không nhận câu tự luận`); }
  r = await call('gv', 'POST', '/admin/exams', { ...exB, title: 'Đề EJU', exam_kind: 'eju' }); ok(r.s === 200 && r.d.id, 'đề EJU nhận câu tự luận');
  r = await call('gv', 'POST', '/admin/exams', exB); const lex = r.d.id; await call('gv', 'POST', `/admin/exams/${lex}/status`, { status: 'published' });
  r = await call('hv', 'GET', '/exams?exam_kind=chuyen&difficulty=3'); ok(r.d.length >= 1 && r.d.every((e) => e.exam_kind === 'chuyen' && e.difficulty === 3) && r.d.some((e) => e.id === lex), 'không chọn loại thì đề có tự luận thành đề chuyên; lọc theo loại + mức khó');
  r = await call('hv', 'GET', '/exams?exam_kind=jlpt'); ok(r.d.length > 0 && r.d.every((e) => e.exam_kind === 'jlpt'), 'lọc đề JLPT');
  r = await call('hv', 'POST', '/attempts', { exam_id: lex, mode: 'practice' }); const la = r.d;
  ok(la.questions[0].etype === 'ja_vi' && la.questions[0].max_len === 5, 'học viên nhận dạng câu và giới hạn chữ');
  await call('hv', 'PUT', `/attempts/${la.id}/answers`, { answers: { [lq]: { t: 'Tôi là một sinh viên năm nhất' } } });
  r = await call('hv', 'GET', `/attempts/${la.id}`); ok(r.d.answers[lq].t === 'Tôi là một sinh viên', 'bài dịch bị cắt về đúng 5 từ');
  r = await call('hv', 'POST', '/attempts', { practice: { difficulty: 3 } }); ok(r.s === 200 && r.d.questions.every((q) => q.id === lq), 'luyện tập theo mức khó');
  r = await call('hv', 'POST', '/attempts', { practice: { difficulty: 3, catalog: 'chuyen' } }); ok(r.s === 200 && r.d.questions.some((q) => q.id === lq), 'luyện tập theo danh mục');
  r = await call('hv', 'POST', '/attempts', { practice: { difficulty: 3, catalog: 'bjt' } }); ok(r.s === 404, 'danh mục không có câu thì báo trống');
  r = await call('gv', 'POST', '/admin/import/questions', 'Loại,Cấp độ,Phần thi,Câu hỏi,Đáp án mẫu,Mức độ,Dạng tự luận,Giới hạn chữ\ntự luận,N3,writing,作文を書きなさい。,Gợi ý,Rất khó,Viết văn,400\n', { 'content-type': 'text/csv' });
  r = await call('gv', 'GET', `/admin/questions/${r.d.ids?.[0]}`); ok(r.d.etype === 'composition' && r.d.difficulty === 5 && r.d.max_len === 400, 'nhập Excel/CSV với cột mức độ, dạng tự luận, giới hạn chữ');

  const xcsv = 'kind,level,section,part,stem,option1,option2,answer,explanation\nmcq,N4,vocab,問題1,Câu A,a,b,1,gt\nmcq,N4,vocab,問題1,Câu B,a,b,2,gt\nmcq,N4,grammar,,Câu C,a,b,1,gt\n';
  const xh = { 'content-type': 'text/csv' };
  r = await call('gv', 'POST', '/admin/import/questions?exam=1&level=N4&title=', xcsv, xh); ok(r.s === 400, 'tạo đề từ file: thiếu tên đề bị từ chối');
  r = await call('gv', 'POST', '/admin/import/questions?exam=1&level=N4&title=' + encodeURIComponent('Đề từ Excel') + '&exam_kind=jlpt&minutes=30&difficulty=2', xcsv, xh);
  ok(r.s === 200 && r.d.imported === 3 && r.d.parts === 2 && r.d.status === 'published', 'tạo đề từ file Excel/CSV, nhóm theo cột part rồi section');
  const xex = r.d.exam_id; r = await call('hv', 'GET', '/exams?exam_kind=jlpt'); const xe = r.d.find((e) => e.id === xex); ok(xe && xe.question_count === 3 && xe.difficulty === 2, 'học viên thấy đề JLPT vừa tạo từ file');
  r = await call('gv', 'POST', '/admin/import/questions?exam=1&level=N4&title=x&exam_kind=bjt', xcsv + 'essay,N4,writing,,Viết,,,,\n', xh); ok(r.s === 422, 'đề BJT từ file không nhận câu tự luận');

  console.log('Tách học viên theo kỳ thi');
  r = await call('kx', 'POST', '/auth/register', { email: 'kx@x.vn', password: 'matkhau123' }); ok(r.s === 400 && /kỳ thi/.test(r.d.error), 'đăng ký bắt buộc chọn kỳ thi');
  r = await call('kx', 'POST', '/auth/register', { email: 'kx@x.vn', password: 'matkhau123', exam_kind: 'abc' }); ok(r.s === 400, 'kỳ thi không hợp lệ bị từ chối');
  r = await call('kx', 'POST', '/auth/register', { email: 'kx@x.vn', password: 'matkhau123', exam_kind: 'jlpt' }); const kxId = r.d.id; ok(r.s === 200 && r.d.exam_kind === 'jlpt', 'đăng ký chọn kỳ thi JLPT');
  r = await call('kx', 'GET', '/exams'); ok(r.d.length > 0 && r.d.every((e) => e.exam_kind === 'jlpt') && !r.d.some((e) => e.id === lex), 'học viên JLPT chỉ thấy đề JLPT');
  r = await call('kx', 'GET', '/exams?exam_kind=chuyen'); ok(r.d.every((e) => e.exam_kind === 'jlpt'), 'không lọc ra đề kỳ thi khác được');
  r = await call('kx', 'POST', '/attempts', { exam_id: lex, mode: 'practice' }); ok(r.s === 403, 'không mở được đề của kỳ thi khác');
  r = await call('kx', 'GET', '/search?q=' + encodeURIComponent('Đề dịch N4')); ok(!r.d.exams.some((e) => e.id === lex), 'tìm kiếm không ra đề kỳ thi khác');
  r = await call('kx', 'GET', '/practice/options'); ok(r.d.length > 0 && r.d.every((o) => o.catalog === 'jlpt'), 'luyện tập chỉ có câu của kỳ thi mình');
  r = await call('kx', 'POST', '/attempts', { practice: { catalog: 'chuyen', count: 5 } }); ok(r.s === 200 && r.d.questions.every((q) => q.id !== lq), 'luyện tập bị ép về kỳ thi của mình');
  const jl = (await call('kx', 'GET', '/exams')).d[0]; r = await call('kx', 'POST', '/attempts', { exam_id: jl.id, mode: 'practice' }); const kxA = r.d.id; ok(r.s === 200, 'làm đề của kỳ thi mình');
  r = await call('kx', 'GET', '/attempts'); ok(r.d.some((a) => a.id === kxA), 'lịch sử có bài vừa làm');
  r = await call('adm', 'PATCH', `/admin/users/${kxId}`, { exam_kind: 'chuyen' }); ok(r.s === 200, 'quản trị viên chuyển sang Thi chuyên');
  r = await call('kx', 'GET', '/me'); ok(r.d.exam_kind === 'chuyen', 'tài khoản đã chuyển kỳ thi');
  r = await call('kx', 'GET', '/attempts'); const old = r.d.find((a) => a.id === kxA); ok(old && old.locked && old.exam_kind === 'jlpt' && old.title, 'sau khi chuyển, bài kỳ thi cũ vẫn có tên và điểm nhưng bị khóa');
  r = await call('kx', 'GET', `/attempts/${kxA}`); ok(r.s === 403 && /kỳ thi cũ/.test(r.d.error), 'không mở lại được đề/bài làm kỳ thi cũ');
  r = await call('kx', 'GET', '/stats'); ok(!r.d.history.some((h) => h.id === kxA), 'thống kê không tính kỳ thi cũ');
  r = await call('kx', 'GET', '/exams'); ok(r.d.length > 0 && r.d.every((e) => e.exam_kind === 'chuyen'), 'giờ chỉ thấy đề Thi chuyên');
  r = await call('adm', 'PATCH', `/admin/users/${kxId}`, { exam_kind: 'jlpt' }); r = await call('kx', 'GET', '/attempts'); ok(r.d.some((a) => a.id === kxA && !a.locked), 'chuyển về thì bài làm cũ mở lại được (không bị xóa)');
  r = await call('hv', 'GET', '/exams'); ok(new Set(r.d.map((e) => e.exam_kind)).size > 1, 'học viên cũ chưa chọn kỳ thi vẫn thấy tất cả');
  r = await call('adm', 'POST', '/admin/users', { email: 'kz@x.vn', password: 'matkhau123', role: 'learner', exam_kind: 'eju' }); r = await call('adm', 'GET', '/admin/users?q=kz@x'); ok(r.d[0]?.exam_kind === 'eju', 'quản trị viên tạo học viên với kỳ thi');

  console.log('Thay đề mẫu');
  r = await call('gv', 'GET', '/admin/sample'); ok(r.s === 403, 'chỉ quản trị viên được thay đề mẫu');
  r = await call('adm', 'GET', '/admin/sample'); ok(r.s === 200 && r.d.old.length === 8 && r.d.has_new === false, 'liệt kê 8 đề cài sẵn');
  const nBefore = (await call('adm', 'GET', '/admin/questions')).d.total;
  r = await call('adm', 'POST', '/admin/sample/replace'); const rep = r.d;
  ok(r.s === 200 && rep.deleted_exams === 8 && rep.deleted_questions > 50 && rep.created?.questions === 153, 'xóa đề cài sẵn, nạp đề Chuyên 10 số 01');
  r = await call('hv', 'GET', '/exams'); ok(!r.d.some((e) => /Đề mô phỏng rút gọn/.test(e.title)) && r.d.some((e) => e.id === rep.created.id && e.question_count === 153), 'kho đề chỉ còn đề thật + đề mẫu mới');
  r = await call('adm', 'GET', '/admin/questions'); ok(r.d.total === nBefore - rep.deleted_questions + 153, 'câu hỏi của đề cài sẵn bị xóa theo');
  r = await call('adm', 'GET', '/admin/courses'); ok(!r.d.some((c) => c.steps.some((s) => s.type === 'exam' && /Đề mô phỏng rút gọn/.test(s.ref))), 'khóa học bỏ bước làm đề đã xóa');
  r = await call('hv', 'POST', '/attempts', { exam_id: rep.created.id, mode: 'practice' }); ok(r.s === 200 && r.d.questions.length === 153, 'học viên làm được đề mẫu mới');
  ok(r.d.questions.some((q) => q.etype === 'composition' && q.max_len === 500) && r.d.questions.some((q) => q.etype === 'ja_vi'), 'đề mẫu có dạng dịch, viết văn và giới hạn chữ');
  r = await call('adm', 'GET', `/admin/questions/${r.d.questions[0].id}`); ok(r.d.catalog === 'chuyen', 'câu đề mẫu thuộc danh mục Thi chuyên');
  r = await call('hv', 'GET', '/exams'); ok(r.d.find((e) => e.id === rep.created.id)?.exam_kind === 'chuyen', 'đề mẫu là đề thi chuyên');
  r = await call('adm', 'POST', '/admin/sample/replace'); ok(r.d.deleted_exams === 0 && r.d.created === null, 'bấm lại không làm gì thêm');

  console.log('Quyền riêng tư');
  r = await call('u2', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'c@d.vn', password: 'matkhau123' });
  r = await call('u2', 'DELETE', '/me'); ok(r.s === 200, 'người dùng tự xóa tài khoản + dữ liệu');
  r = await call('u2', 'POST', '/auth/login', { email: 'c@d.vn', password: 'matkhau123' }); ok(r.s === 401, 'tài khoản đã xóa không đăng nhập lại được');
  for (let i = 0; i < 9; i++) await call('x', 'POST', '/auth/login', { email: 'zz@zz.vn', password: 'sai' });
  r = await call('x', 'POST', '/auth/login', { email: 'zz@zz.vn', password: 'sai' }); ok(r.s === 429, 'giới hạn thử đăng nhập sai');

  console.log('Thi chuyên THCS / THPT');
  { const X = require('xlsx'); const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['kind', 'level', 'section', 'stem', 'model_answer', 'catalog', 'part'], ['essay', 'N4', 'writing', 'Dịch: 私は学生です。', 'Tôi là sinh viên.', 'Thi chuyên THPT', 'Phần 1']]), 'S');
    r = await call('adm', 'POST', '/admin/import/questions?exam=1&title=De%20chuyen%20THPT&level=N4&minutes=30&scale=10&publish=1', X.write(wb, { type: 'buffer', bookType: 'xlsx' }), { 'content-type': 'application/octet-stream' });
    ok(r.s === 200 && r.d.exam_id, 'nhập đề có cột kỳ thi "Thi chuyên THPT"'); const thpt = r.d.exam_id;
    r = await call('t3', 'POST', '/auth/register', { exam_kind: 'chuyen_thpt', email: 'thpt@x.vn', password: 'matkhau123' }); ok(r.s === 200 && r.d.exam_kind === 'chuyen_thpt', 'đăng ký chọn Thi chuyên THPT');
    r = await call('t3', 'GET', '/exams'); ok(r.d.some((e) => e.id === thpt) && r.d.every((e) => e.exam_kind === 'chuyen_thpt'), 'học viên THPT chỉ thấy đề THPT');
    r = await call('hv2', 'POST', '/auth/register', { exam_kind: 'chuyen', email: 'thcs@x.vn', password: 'matkhau123' });
    r = await call('hv2', 'GET', '/exams'); ok(!r.d.some((e) => e.id === thpt), 'học viên THCS không thấy đề THPT'); }

  console.log('EJU 3 môn');
  { const X = require('xlsx'); const mk = async (cat, title) => { const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['kind', 'level', 'section', 'stem', 'option1', 'option2', 'answer', 'explanation', 'catalog', 'part'], ['mcq', 'N2', 'reading', title + ' câu 1', 'A', 'B', 1, 'x', cat, 'Phần 1']]), 'S');
      const r = await call('adm', 'POST', `/admin/import/questions?exam=1&title=${encodeURIComponent(title)}&level=N2&minutes=30&scale=100&publish=1`, X.write(wb, { type: 'buffer', bookType: 'xlsx' }), { 'content-type': 'application/octet-stream' }); return r.d.exam_id; };
    const tm = await mk('EJU Toán 1', 'EJU toan thu'), sg = await mk('Sogo', 'EJU sogo thu'), jp = await mk('EJU', 'EJU tieng nhat thu');
    r = await call('adm', 'GET', '/admin/exams'); ok(r.d.find((e) => e.id === tm)?.exam_kind === 'eju_toan1' && r.d.find((e) => e.id === sg)?.exam_kind === 'eju_sogo' && r.d.find((e) => e.id === jp)?.exam_kind === 'eju', 'nhập đề EJU theo từng môn');
    r = await call('ej', 'POST', '/auth/register', { exam_kind: 'eju', email: 'eju@x.vn', password: 'matkhau123' }); ok(r.s === 200, 'đăng ký kỳ thi EJU');
    r = await call('ej2', 'POST', '/auth/register', { exam_kind: 'eju_toan1', email: 'eju2@x.vn', password: 'matkhau123' }); ok(r.s === 400, 'không đăng ký riêng một môn EJU');
    r = await call('ej', 'GET', '/exams'); ok([tm, sg, jp].every((id) => r.d.some((e) => e.id === id)) && r.d.every((e) => /^eju/.test(e.exam_kind)), 'học viên EJU thấy cả 3 môn, không thấy kỳ thi khác');
    r = await call('ej', 'GET', '/exams?exam_kind=eju_toan1'); ok(r.d.length && r.d.every((e) => e.exam_kind === 'eju_toan1'), 'lọc riêng môn Toán 1');
    r = await call('ej', 'POST', '/attempts', { exam_id: tm, mode: 'practice' }); ok(r.s === 200, 'học viên EJU làm được đề Toán 1');
    r = await call('t3', 'POST', '/attempts', { exam_id: tm, mode: 'practice' }); ok(r.s === 403, 'học viên kỳ thi khác không làm được đề EJU');
    r = await call('ej', 'POST', '/attempts', { practice: { catalog: 'eju_sogo', count: 5 } }); ok(r.s === 200 && r.d.questions.length >= 1, 'luyện tập riêng môn Sogo'); }

  console.log('Quản trị cao nhất (ẩn)');
  r = await call('sx', 'POST', '/auth/register', { exam_kind: 'jlpt', email: 'boss@test.vn', password: 'keodanhtruoc1' });   // ai đó đăng ký trước email này
  process.env.SUPER_ADMIN_EMAIL = 'Boss@test.vn'; process.env.SUPER_ADMIN_PASSWORD = 'Sieu@quan2026';
  await require('../lib/super').ensureSuper();
  r = await call('sx', 'GET', '/admin/users'); ok(r.s === 401 || r.s === 403, 'phiên của người đăng ký trước bị hủy');
  r = await call('sx', 'POST', '/auth/login', { email: 'boss@test.vn', password: 'keodanhtruoc1' }); ok(r.s === 401, 'mật khẩu cũ không còn dùng được');
  r = await call('sup', 'POST', '/auth/login', { email: 'boss@test.vn', password: 'Sieu@quan2026' }); ok(r.s === 200 && r.d.role === 'admin', 'đăng nhập tài khoản cao nhất');
  r = await call('sup', 'GET', '/admin/users'); const boss = r.d.find((u) => u.email === 'boss@test.vn'); ok(!!boss, 'tài khoản cao nhất thấy chính mình');
  r = await call('adm', 'GET', '/admin/users'); ok(!r.d.some((u) => u.email === 'boss@test.vn'), 'admin khác không thấy tài khoản cao nhất');
  r = await call('adm', 'PATCH', `/admin/users/${boss.id}`, { locked: true }); ok(r.s === 404, 'admin khác không khóa được');
  r = await call('adm', 'POST', `/admin/users/${boss.id}/reset-link`); ok(r.s === 404, 'admin khác không lấy link đặt lại mật khẩu được');
  r = await call('adm', 'POST', `/admin/users/${boss.id}/logout-all`); ok(r.s === 404, 'admin khác không đăng xuất được');
  const nm = mails.length; await call('anon', 'POST', '/auth/forgot', { email: 'boss@test.vn' }); ok(mails.length === nm, 'không gửi thư quên mật khẩu cho tài khoản cao nhất');
  delete process.env.SUPER_ADMIN_EMAIL; delete process.env.SUPER_ADMIN_PASSWORD;

  srv.close();
  console.log(`\nKết quả: ${pass} đạt, ${fail} lỗi`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
