import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

const PUBLIC_ROUTES = ['/login'];

const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
  Expires: '0',
  Pragma: 'no-cache',
};

function createSafeRedirect(
  target: URL,
  sourceResponse?: NextResponse,
): NextResponse {
  const redirectRes = NextResponse.redirect(target);

  if (sourceResponse) {
    sourceResponse.cookies.getAll().forEach((cookie) => {
      redirectRes.cookies.set(cookie);
    });
  }

  Object.entries(NO_STORE_HEADERS).forEach(([key, value]) => {
    redirectRes.headers.set(key, value);
  });

  return redirectRes;
}

/**
 * Proxy de autenticação (Next.js 16 — substitui middleware.ts).
 * - Bloqueia acesso não autenticado ou de operadores inativos fora de /login.
 * - Preserva cookies renovados do @supabase/ssr e headers no-store em redirects.
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isPublicRoute = PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    if (!isPublicRoute) {
      return createSafeRedirect(new URL('/login', request.url));
    }
    const res = NextResponse.next();
    Object.entries(NO_STORE_HEADERS).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        if (headers) {
          Object.entries(headers).forEach(([key, value]) => {
            response.headers.set(key, value);
          });
        }
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let isOperadorAtivo = false;
  if (user) {
    const { data: operador } = await supabase
      .from('operadores')
      .select('ativo')
      .eq('id', user.id)
      .maybeSingle();
    isOperadorAtivo = Boolean(operador?.ativo);
  }

  if ((!user || !isOperadorAtivo) && !isPublicRoute) {
    return createSafeRedirect(new URL('/login', request.url), response);
  }

  if (user && isOperadorAtivo && pathname === '/login') {
    return createSafeRedirect(new URL('/', request.url), response);
  }

  Object.entries(NO_STORE_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value);
  });

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
