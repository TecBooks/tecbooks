import bcrypt from 'bcryptjs';
import { PASSWORD_SALT_ROUNDS } from '../utils/constants/auth.js';


export async function hashPassword(plainTextPassword) {
  try {
    return await bcrypt.hash(plainTextPassword, PASSWORD_SALT_ROUNDS);
  } catch (error) {
    console.error('[password.service] hashPassword failed:', error);
    throw error;
  }
}

export async function verifyPassword(plainTextPassword, hashedPassword) {
  try {
    if (!hashedPassword) return false;
    return await bcrypt.compare(plainTextPassword, hashedPassword);
  } catch (error) {
    console.error('[password.service] verifyPassword failed:', error);
    throw error;
  }
}
