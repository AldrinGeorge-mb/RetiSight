export const ROLES = {
  WORKER: 'Healthcare Worker',
  OPHTHALMOLOGIST: 'Ophthalmologist',
  ADMIN: 'Administrator',
};

export function calculateAgeFromDOB(dobStr) {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}
