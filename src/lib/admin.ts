/**
 * Admins may change the Default list that every new rider starts with (Jesse, Dec 26). There is one rider for now, who is the
 * admin. Once other riders can sign up, answer this from the signed-in rider's own admin switch: every screen and action asks here.
 */
export async function isAdmin(): Promise<boolean> {
  return true;
}
