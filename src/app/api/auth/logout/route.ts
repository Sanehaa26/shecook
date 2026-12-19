import { AUTH_COOKIE_NAME, getSessionCookieOptions } from "@/lib/auth/session";
import { apiSuccess } from "@/lib/apiResponse";

export async function POST() {
  const response = apiSuccess(
    { message: "Signed out successfully." },
    200
  );

  const cookieOptions = getSessionCookieOptions(0);
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    ...cookieOptions,
    maxAge: 0,
    expires: new Date(0),
  });

  return response;
}
