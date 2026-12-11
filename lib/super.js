// Tài khoản quản trị cao nhất, ẩn khỏi hệ thống. Chỉ cấu hình qua biến môi trường trên Render,
// không bao giờ ghi email/mật khẩu vào mã nguồn:
//   SUPER_ADMIN_EMAIL     email đăng nhập
//   SUPER_ADMIN_PASSWORD  mật khẩu; mỗi lần khởi động web sẽ đặt lại đúng mật khẩu này
// Quyền như admin, nhưng admin khác không thấy, không sửa/khóa/đặt lại mật khẩu được tài khoản này.
const { db } = require('./db');
const A = require('./auth');

const email = () => String(process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
const isSuper = (u) => !!u && !!email() && String(u.email || '').toLowerCase() === email();

async function ensureSuper() {
  const em = email(), pw = String(process.env.SUPER_ADMIN_PASSWORD || '');
  if (!em || !pw) return;
  const bad = A.passwordProblem(pw);
  if (bad) { console.warn('SUPER_ADMIN_PASSWORD chưa đủ mạnh, bỏ qua:', bad); return; }
  const u = await db.prepare('SELECT * FROM users WHERE email=?').get(em);
  if (!u) {
    await db.prepare("INSERT INTO users(email,name,pass_hash,role,created_at) VALUES(?,?,?,'admin',?)").run(em, em.split('@')[0], A.hashPassword(pw), Date.now());
    return console.log('Đã tạo tài khoản quản trị cao nhất.');
  }
  // email đã có người đăng ký trước: ép đúng mật khẩu và đăng xuất mọi phiên cũ để không ai khác giữ được tài khoản
  const same = u.pass_hash && A.verifyPassword(pw, u.pass_hash);
  await db.prepare(`UPDATE users SET role='admin', locked=0${same ? '' : ', pass_hash=?, token_ver=token_ver+1'} WHERE id=?`).run(...(same ? [] : [A.hashPassword(pw)]), u.id);
}

module.exports = { isSuper, ensureSuper, email };
