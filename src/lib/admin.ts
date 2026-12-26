import { rider } from "./riders";

/** Admins may change the Default list that every new rider starts with (Jesse, Dec 26), check tips and invite riders. */
export async function isAdmin(): Promise<boolean> {
  return (await rider()).is_admin;
}
