import { NextRequest, NextResponse } from 'next/server'

/**
 * Two small guards. APP_PASSWORD, when set, puts the whole app behind one shared
 * password. Changes sent from another website's page are always refused.
 */
export function middleware(req: NextRequest) {
  // Website visits arrive server to server and carry their own token.
  if (req.nextUrl.pathname === '/api/visitors') return NextResponse.next()

  const password = process.env.APP_PASSWORD
  if (password) {
    const [scheme, encoded] = (req.headers.get('authorization') ?? '').split(' ')
    let given = ''
    try {
      given = scheme === 'Basic' ? new TextDecoder().decode(Uint8Array.from(atob(encoded ?? ''), (c) => c.charCodeAt(0))) : ''
    } catch {
      // Not valid base64: treated as no password.
    }
    if (given.slice(given.indexOf(':') + 1) !== password) {
      return new NextResponse('Password required', {
        status: 401,
        headers: { 'www-authenticate': 'Basic realm="FirstMile", charset="UTF-8"' },
      })
    }
  }

  const origin = req.headers.get('origin')
  if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const host = req.headers.get('host')
    if (!URL.canParse(origin) || new URL(origin).host !== host) {
      return NextResponse.json({ detail: 'Requests from other sites are not allowed.' }, { status: 403 })
    }
  }
  return NextResponse.next()
}

export const config = { matcher: '/((?!_next/static|_next/image|favicon.ico|icon.svg).*)' }
