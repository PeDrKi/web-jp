#!/usr/bin/env node
// XÓA HẲN mọi đề thi trong Kho đề (kèm câu hỏi chỉ thuộc các đề đó) và mọi file trong Kho audio/ảnh.
// Không hoàn tác được. Bài học viên đã làm vẫn nằm trong lịch sử của họ.
//
//   node scripts/xoa-de-va-media.js --base https://<web>.onrender.com --email <admin> --password <mật khẩu>
//
// Tùy chọn: --chi-de (chỉ xóa đề)  --chi-media (chỉ xóa file)  --giu-cau (xóa đề nhưng giữ câu hỏi trong ngân hàng)
// Script liệt kê số lượng rồi bắt gõ XOA để xác nhận.
const readline = require('readline');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const has = (k) => process.argv.includes(k);
const base = arg('--base').replace(/\/+$/, ''), email = arg('--email'), password = arg('--password');
if (!base || !email || !password) { console.log('Cách dùng: node scripts/xoa-de-va-media.js --base https://<web>.onrender.com --email <admin> --password <mật khẩu>'); process.exit(1); }
const doExams = !has('--chi-media'), doMedia = !has('--chi-de');

let cookie = '';
async function api(method, url, body) {
  const r = await fetch(base + '/api' + url, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${url}: ${d.error || r.status}`);
  return { d, r };
}
const ask = (q) => new Promise((ok) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); ok(a); }); });

(async () => {
  const { d: me, r } = await api('POST', '/auth/login', { email, password });
  cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  if (me.role !== 'admin') throw new Error('Tài khoản này không phải quản trị viên.');
  const exams = doExams ? (await api('GET', '/admin/exams')).d : [];
  const media = doMedia ? (await api('GET', '/admin/media/usage')).d : { files: 0 };
  console.log(`Web: ${base}`);
  if (doExams) console.log(`- ${exams.length} đề thi${has('--giu-cau') ? '' : ' (và các câu hỏi chỉ nằm trong các đề này)'}`);
  if (doMedia) console.log(`- ${media.files} file trong Kho audio/ảnh`);
  if (!exams.length && !media.files) return console.log('Không có gì để xóa.');
  if ((await ask('Xóa hẳn, KHÔNG hoàn tác được. Gõ XOA để tiếp tục: ')).trim() !== 'XOA') return console.log('Đã hủy, chưa xóa gì.');

  let ne = 0, nq = 0, nm = 0;
  for (const e of exams) {
    try {
      if (e.status === 'published') await api('POST', `/admin/exams/${e.id}/status`, { status: 'removed' });   // đề đang đăng phải gỡ trước
      const { d } = await api('DELETE', `/admin/exams/${e.id}${has('--giu-cau') ? '' : '?questions=1'}`);
      ne++; nq += d.deleted_questions || 0; console.log(`  đã xóa đề: ${e.title}`);
    } catch (er) { console.log(`  LỖI đề "${e.title}": ${er.message}`); }
  }
  for (let round = 0; doMedia && round < 100; round++) {   // mỗi lần lấy tối đa 200 file
    const list = (await api('GET', '/admin/media')).d;
    if (!list.length) break;
    let ok = 0;
    for (const m of list) { try { await api('DELETE', `/admin/media/${m.id}?force=1`); ok++; nm++; } catch (er) { console.log(`  LỖI file "${m.filename}": ${er.message}`); } }
    if (!ok) break;
    console.log(`  đã xóa ${nm} file...`);
  }
  console.log(`Xong: xóa ${ne} đề, ${nq} câu hỏi, ${nm} file.`);
})().catch((e) => { console.error('Lỗi:', e.message); process.exit(1); });
