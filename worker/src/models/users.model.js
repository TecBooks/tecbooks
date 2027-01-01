export async function findUserByEmail(database, email) {
  try {
    return await database
      .prepare(
        'SELECT id, school_id, email, first_name, last_name, role_id, hashed_password, status FROM users WHERE email = ?'
      )
      .bind(email)
      .first();
  } catch (error) {
    console.error('[users.model] findUserByEmail failed:', error);
    throw error;
  }
}

export async function createUser(database, { school_id, email, first_name, last_name, role_id, hashed_password, status }) {
  try {
    const row = await database
      .prepare(
        `INSERT INTO users (school_id, email, first_name, last_name, role_id, hashed_password, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         RETURNING id`
      )
      .bind(school_id, email, first_name, last_name, role_id, hashed_password, status)
      .first();
    return row.id;
  } catch (error) {
    console.error('[users.model] createUser failed:', error);
    throw error;
  }
}

export async function findUserById(database, id) {
  try {
    return await database
      .prepare(
        'SELECT id, school_id, email, first_name, last_name, role_id, hashed_password, status FROM users WHERE id = ?'
      )
      .bind(id)
      .first();
  } catch (error) {
    console.error('[users.model] findUserById failed:', error);
    throw error;
  }
}

export async function updateUserPassword(database, id, hashedPassword) {
  try {
    await database.prepare('UPDATE users SET hashed_password = ? WHERE id = ?').bind(hashedPassword, id).run();
  } catch (error) {
    console.error('[users.model] updateUserPassword failed:', error);
    throw error;
  }
}

export async function findRoleIdByName(database, roleName) {
  try {
    const row = await database.prepare('SELECT id FROM roles WHERE role = ?').bind(roleName).first();
    return row?.id ?? null;
  } catch (error) {
    console.error('[users.model] findRoleIdByName failed:', error);
    throw error;
  }
}

export async function findSchoolIdBySlug(database, slug) {
  try {
    const row = await database.prepare('SELECT id FROM schools WHERE slug = ?').bind(slug).first();
    return row?.id ?? null;
  } catch (error) {
    console.error('[users.model] findSchoolIdBySlug failed:', error);
    throw error;
  }
}
